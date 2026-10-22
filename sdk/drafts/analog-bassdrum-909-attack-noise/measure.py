"""Measure the private 70 BPM TR-909 recordings against Analog BD's 909 model.

python measure.py --reference-dir '.../909 70BPM' --output new-report.json [--refit]

Writes numbers only; the recordings, renders and any audio stay private.
Needs numpy and scipy. The model is the module's own float reference
(dsp909.Voice), which the native gates hold to the DSP at -60 dB or better.

  noise      the random part of same-setting hits (each hit minus the mean of
             the others), band power over time, 909 against the model
  sweep      per-hit pitch-sweep depth from zero crossings, tau fixed
  cycle      the steady body cycle as complex harmonics H1..H40, checked
             against fit909.json's body.cycle
  onset      edge-aligned deterministic error in the first 10 ms
  bands      third-octave per-hit power over five windows
  --refit    also rerun the noise fit (analytic band power) and the click fit
             (time residual) and print their parameters
"""
import argparse
import hashlib
import importlib.util
import json
import math
import wave
from pathlib import Path

import numpy as np
from scipy.ndimage import shift as fshift
from scipy.optimize import least_squares, minimize_scalar
from scipy.signal import butter, sosfiltfilt, sosfreqz

HERE = Path(__file__).resolve().parent
MODULE = HERE.parents[1] / 'octabam/modules/analog-bassdrum'
GRID, PRE, RATE = 37800, 512, 44100          # one 70 BPM quarter note
K = [64, 80, 0, 0, 64, 0, 1, 72, 0, 64, 64, 0]  # the direct-out comparison patch (PITCH 64, DECAY 80 = the recording)
LOW, HIGH = range(1, 9), range(40, 48)       # Attack Rise hits held at the endpoints


def read(path):
    with wave.open(str(path)) as w:
        if (w.getframerate(), w.getsampwidth()) != (RATE, 3):
            raise ValueError('Expected 44.1 kHz 24-bit PCM: ' + path.name)
        ch = w.getnchannels()
        b = np.frombuffer(w.readframes(w.getnframes()), dtype=np.uint8).reshape(-1, 3).astype(np.int32)
    x = ((b[:, 0] + (b[:, 1] << 8) + (b[:, 2] << 16)) ^ 0x800000) - 0x800000
    return x.reshape(-1, ch).mean(axis=1) / 8388608


def model(patch=None):
    """dsp909 loaded fresh, its fit909.json sections updated from patch."""
    fit = json.loads((MODULE / 'fit909.json').read_text())
    for section, values in (patch or {}).items():
        fit[section].update(values)
    text = (MODULE / 'dsp909.py').read_text().replace(
        "FIT = json.loads((HERE / 'fit909.json').read_text())", 'FIT = __FIT__')
    spec = importlib.util.spec_from_loader('dsp909_measure', loader=None)
    m = importlib.util.module_from_spec(spec)
    m.__file__, m.__FIT__ = str(MODULE / 'dsp909.py'), fit
    exec(compile(text, m.__file__, 'exec'), m.__dict__)
    return m


def edge(x):
    """The steepest falling sample in the first 400: the click edge."""
    return max(0, int(np.argmin(np.diff(x[:400]))) - 2)


def recorded(signal, indices):
    """Hits from the recording, each starting PRE samples before its edge."""
    hits, padded = signal.reshape(-1, GRID), np.pad(signal, (PRE, GRID))
    return np.array([padded[e:e + GRID] for e in (i * GRID + edge(hits[i]) for i in indices)])


def rendered(m, knobs, count):
    """count hits one grid apart from one voice, each PRE before its trig."""
    v, out, n = m.Voice(), [], count * GRID + PRE
    for b in range(n // 16 + 1):
        s, trig = b * 16, None
        for h in range(count):
            if s <= PRE + h * GRID < s + 16:
                trig = PRE + h * GRID - s
        out += v.block(knobs, trig=trig)
    y = np.array(out)
    return np.array([y[h * GRID:(h + 1) * GRID] for h in range(count)])


def align(x, ref, lo, hi):
    """x shifted (sub-sample) to best match ref over [lo, hi), and the shift."""
    def loss(s):
        z = fshift(x, s, order=5, mode='nearest')
        g = np.dot(z[lo:hi], ref[lo:hi]) / np.dot(z[lo:hi], z[lo:hi])
        return np.mean((g * z[lo:hi] - ref[lo:hi]) ** 2)
    best = min(range(-40, 41), key=loss)
    s = minimize_scalar(loss, bounds=(best - 1, best + 1), method='bounded').x
    return fshift(x, s, order=5, mode='nearest'), float(s)


def edge_aligned(X):
    return np.array([X[0]] + [align(x, X[0], PRE - 20, PRE + 30)[0] for x in X[1:]])


def tail(x):
    return float(np.sqrt(np.mean(x[PRE + 5733:PRE + 22050] ** 2)))


def random_part(X):
    n = len(X)
    return np.array([X[i] - np.mean(np.delete(X, i, 0), axis=0) for i in range(n)]) * math.sqrt((n - 1) / n)


NOISE_BANDS = [(1000, 2000), (2000, 4000), (4000, 8000), (8000, 12000), (12000, 20000)]
NOISE_WINS = [(1, 2), (2, 4), (4, 8), (8, 12), (12, 16), (16, 20), (20, 25), (25, 30), (30, 36)]


def band_power(R, bands=NOISE_BANDS, wins=NOISE_WINS):
    out = np.zeros((len(bands), len(wins)))
    for i, (lo, hi) in enumerate(bands):
        Y = sosfiltfilt(butter(4, (lo, hi), btype='bandpass', fs=RATE, output='sos'), R, axis=-1)
        for j, (a, b) in enumerate(wins):
            out[i, j] = np.mean(Y[..., PRE + int(a * 44.1):PRE + int(b * 44.1)] ** 2)
    return out


def noise(m, attack, scale):
    """Random-part band power (dB) of the recording and the model, and the recording's floor."""
    rows = {}
    for label, idx, atk in (('low', LOW, 0), ('high', HIGH, 127)):
        ref = edge_aligned(recorded(attack, idx))
        k = list(K); k[3] = atk
        mod = edge_aligned(rendered(m, k, 16) * scale[label])
        floor = band_power(random_part(ref), wins=[(40, 120)])[:, 0]
        r9 = band_power(random_part(ref))
        rm = band_power(random_part(mod)) + floor[:, None]
        rows[label] = dict(recordingDb=(10 * np.log10(r9)).round(2).tolist(),
                           modelMinusRecordingDb=(10 * np.log10(rm / r9)).round(2).tolist())
        rows[label]['meanAbsErrorDb'] = float(np.mean(np.abs(rows[label]['modelMinusRecordingDb'])))
    return dict(bandsHz=NOISE_BANDS, windowsMs=NOISE_WINS, **rows)


def zero_crossing_frequency(x, start=3, stop=400):
    y = x[PRE + int(start * 44.1):PRE + int(stop * 44.1)]
    up = np.where((y[:-1] < 0) & (y[1:] >= 0))[0]; up = up + (-y[up]) / (y[up + 1] - y[up])
    dn = np.where((y[:-1] >= 0) & (y[1:] < 0))[0]; dn = dn + y[dn] / (y[dn] - y[dn + 1])
    z = np.sort(np.concatenate([up, dn]))
    return (z[:-1] + z[1:]) / 2 / RATE + start / 1000, 1 / (2 * np.diff(z) / RATE)


def sweep_depths(X):
    """Per-hit sweep depth A (f = fb + A exp(-t/tau)), tau and fb shared."""
    fits = []
    for x in X:
        t, f = zero_crossing_frequency(x)
        fits.append(least_squares(lambda p: p[2] + p[0] * np.exp(-t / p[1]) - f, [60, .01, 45.6]).x)
    fits = np.array(fits); tau, fb = fits[:, 1].mean(), fits[:, 2].mean()
    depth = []
    for x in X:
        t, f = zero_crossing_frequency(x)
        depth.append(least_squares(lambda p: fb + p[0] * np.exp(-t / tau) - f, [60]).x[0])
    depth = np.array(depth) / np.mean(depth) - 1
    return dict(relativeSd=float(depth.std()), range=[float(depth.min()), float(depth.max())],
                lag1=float(np.corrcoef(depth[:-1], depth[1:])[0, 1]), tauMs=float(tau * 1e3), fbHz=float(fb))


def cycle(x, harmonics=40, start=5733, stop=22050):
    """Steady-cycle harmonics relative to H1, rotated so H1 is a pure cosine."""
    t = np.arange(start, stop) / RATE; y = x[start:stop]

    def residual(p, coefficients=False):
        ph = 2 * np.pi * p[0] * t
        bases = np.column_stack([fn(h * ph) for h in range(1, harmonics + 1) for fn in (np.cos, np.sin)])
        design = np.column_stack((bases * np.exp(-t[:, None] / np.exp(p[1])), np.exp(-t / .405), np.ones(len(t))))
        c = np.linalg.lstsq(design, y, rcond=None)[0]
        return c if coefficients else design @ c - y
    fit = least_squares(residual, [45.7, np.log(.25)], bounds=([40, np.log(.04)], [55, 0]), xtol=1e-10, ftol=1e-10)
    c = residual(fit.x, True); a, b = c[:2 * harmonics:2], c[1:2 * harmonics:2]
    phase, h = np.arctan2(b[0], a[0]), np.arange(1, harmonics + 1)
    sym, asym = a * np.cos(h * phase) + b * np.sin(h * phase), -a * np.sin(h * phase) + b * np.cos(h * phase)
    return sym / sym[0], asym / sym[0]


THIRDS = [40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000]
BAND_WINS = [(0, 5), (5, 20), (20, 60), (60, 200), (200, 800)]


def thirds(X):
    out = np.zeros((len(THIRDS), len(BAND_WINS)))
    for i, f in enumerate(THIRDS):
        Y = sosfiltfilt(butter(3, (f / 2 ** (1 / 6), f * 2 ** (1 / 6)), btype='bandpass', fs=RATE, output='sos'), X, axis=-1)
        for j, (a, b) in enumerate(BAND_WINS):
            out[i, j] = 10 * np.log10(np.mean(Y[:, PRE + int(a * 44.1):PRE + int(b * 44.1)] ** 2))
    return out


def onset(m, attack, scale):
    """Edge-aligned mean-hit error without noise or per-hit variation."""
    q = model({'noise': {'g': 1e-9}, 'pulse': {'jitter_depth': 0.0}, 'pitch': {'sweep_jitter': 0.0}})
    out = {}
    for label, idx, atk in (('low', LOW, 0), ('high', HIGH, 127)):
        ref = np.mean(edge_aligned(recorded(attack, idx)), axis=0)
        k = list(K); k[3] = atk
        y, _ = align(rendered(q, k, 1)[0] * scale[label], ref, PRE - 44, PRE + 441)
        rms = lambda a, b: float(np.sqrt(np.mean((y - ref)[PRE + int(a * 44.1):PRE + int(b * 44.1)] ** 2)))
        out[label] = {'-1..2ms': rms(-1, 2), '2..10ms': rms(2, 10), '10..60ms': rms(10, 60)}
    return out


def refit_noise(m, attack, scale):
    """Noise g, LP corners, attack/decay and Attack floor from analytic band power."""
    f = np.linspace(1, 22049, 8000); z = np.exp(-2j * np.pi * f / RATE)
    bp = [np.abs(sosfreqz(butter(4, b, btype='bandpass', fs=RATE, output='sos'), worN=f, fs=RATE)[1]) ** 4
          for b in NOISE_BANDS]
    data = []
    for label, idx, atk in (('low', LOW, 0), ('high', HIGH, 127)):
        R = random_part(edge_aligned(recorded(attack, idx)))
        data.append((atk, band_power(R), band_power(R, wins=[(40, 120)])[:, 0], scale[label]))

    def predict(p, atk, s):
        anh, k1, k2 = m.k_pole(m.NZ['f_hp']), 1 - m.k_pole(p[1]), 1 - m.k_pole(p[2])
        P = np.abs((1 + anh) / 2 * (1 - z) / (1 - anh * z) * k1 / (1 - (1 - k1) * z) * k2 / (1 - (1 - k2) * z)) ** 2
        frac = np.array([np.sum(P * b) / np.sum(P) for b in bp])
        t = np.arange(int(40 * 44.1)); K2 = np.exp(-1 / (p[4] * RATE)); K3 = K2 * np.exp(-1 / (p[3] * RATE))
        e = (K2 ** t - K3 ** t) ** 2
        env = np.array([np.mean(e[int(a * 44.1):int(b * 44.1)]) for a, b in NOISE_WINS])
        level = p[5] + (1 - p[5]) * m.u_of(atk)
        return (4 * m.OUT * m.VA(72) * level * p[0] * s) ** 2 * np.outer(frac, env)

    def residual(x):
        p = [np.exp(x[0]), np.exp(x[1]), np.exp(x[2]), np.exp(x[3]), np.exp(x[4]), x[5]]
        return np.concatenate([(10 * np.log10(predict(p, atk, s) + F[:, None]) - 10 * np.log10(T)).ravel()
                               for atk, T, F, s in data])
    nz = m.NZ
    x0 = [math.log(nz['g']), math.log(nz['f_lp1']), math.log(nz['f_lp2']), math.log(nz['t1']), math.log(nz['t2']),
          nz['attack_floor']]
    fit = least_squares(residual, x0, bounds=([math.log(1e-3), math.log(800), math.log(800), math.log(3e-5),
                                               math.log(1e-3), .1], [0, math.log(2e4), math.log(2e4),
                                                                     math.log(.02), math.log(.05), 1]))
    x = fit.x
    return dict(g=math.exp(x[0]), f_lp1=math.exp(x[1]), f_lp2=math.exp(x[2]), t1=math.exp(x[3]),
                t2=math.exp(x[4]), attack_floor=float(x[5]), rmsErrorDb=float(np.sqrt(np.mean(fit.fun ** 2))))


def refit_click(attack, scale, delay):
    """Body opening tau_a, pulse level/k0 and resonance against the edge-aligned mean hits."""
    hp = butter(2, 4000, btype='high', fs=RATE, output='sos')
    refs = {label: np.mean(edge_aligned(recorded(attack, idx)), axis=0)[:PRE + 2700]
            for label, idx in (('low', LOW), ('high', HIGH))}
    base = json.loads((MODULE / 'fit909.json').read_text())

    def residual(x):
        q = model({'noise': {'g': 1e-9}, 'pitch': {'sweep_jitter': 0.0},
                   'body': {'tau_a': math.exp(x[0]), 'k0': x[2]},
                   'pulse': {'delay_samples': delay, 'jitter_depth': 0.0, 'f0': math.exp(x[3]), 'q': x[4],
                             'k_w': base['pulse']['k_w'] * math.exp(x[1]), 'k_u': base['pulse']['k_u'] * math.exp(x[1])}})
        out = []
        for label, atk in (('low', 0), ('high', 127)):
            k = list(K); k[3] = atk
            y = np.concatenate([np.zeros(PRE), rendered(q, k, 1)[0][PRE:PRE + 2700]]) * scale[label]
            y, _ = align(y, refs[label], PRE - 44, PRE + 441)
            w = np.ones(len(y)); w[PRE - 44:PRE + 221] = 3
            out += [((y - refs[label]) * w)[PRE - 44:PRE + 2646],
                    3 * (sosfiltfilt(hp, y) - sosfiltfilt(hp, refs[label]))[PRE - 44:PRE + 221]]
        return np.concatenate(out)
    b, p = base['body'], base['pulse']
    fit = least_squares(residual, [math.log(b['tau_a']), 0.0, b['k0'], math.log(p['f0']), p['q']], diff_step=1e-3,
                        max_nfev=150, bounds=([math.log(1e-4), -1.5, 0, math.log(2000), .5],
                                              [math.log(5e-3), 1, 8, math.log(9000), 6]))
    x = fit.x
    return dict(delay_samples=delay, tau_a=math.exp(x[0]), k0=float(x[2]), f0=math.exp(x[3]), q=float(x[4]),
                k_w=p['k_w'] * math.exp(x[1]), k_u=p['k_u'] * math.exp(x[1]),
                rms=float(np.sqrt(np.mean(fit.fun ** 2))))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--reference-dir', type=Path, required=True)
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--refit', action='store_true')
    a = ap.parse_args()
    if a.output.exists():
        ap.error('Use a new output file')
    files = {n: a.reference_dir / n for n in ('BD Attack Rise.wav', 'BD Tune Rise.wav', 'BD Tune + Attack Rise.wav')}
    attack = read(files['BD Attack Rise.wav'])
    m = model()
    # one level factor per endpoint from the body tail, never from the attack peak
    scale = {}
    for label, idx, atk in (('low', LOW, 0), ('high', HIGH, 127)):
        k = list(K); k[3] = atk
        scale[label] = tail(np.median(edge_aligned(recorded(attack, idx)), axis=0)) / tail(np.median(rendered(m, k, 4), axis=0))
    measured = [cycle(attack.reshape(-1, GRID)[i]) for i in range(1, 13)]
    sym, asym = np.median([c[0] for c in measured], axis=0), np.median([c[1] for c in measured], axis=0)
    stored = m.FIT['body']['cycle']
    report = dict(
        schema=1, moduleVersion=json.loads((MODULE / 'octamod.module.json').read_text())['version'],
        referenceFiles={n: hashlib.sha256(p.read_bytes()).hexdigest() for n, p in files.items()},
        sources={n: hashlib.sha256((MODULE / n).read_bytes()).hexdigest() for n in ('dsp909.py', 'fit909.json', 'bd909.asm')},
        levelScale=scale,
        noise=noise(m, attack, scale),
        sweep=dict(recording=sweep_depths(recorded(attack, range(48))),
                   model=sweep_depths(edge_aligned(rendered(m, K, 16)))),
        cycle=dict(maxDifferenceFromFit=float(max(np.max(np.abs(sym - stored['sym'])), np.max(np.abs(asym - stored['asym'])))),
                   harmonicsDb=(20 * np.log10(np.hypot(sym, asym))).round(2).tolist()),
        onset=onset(m, attack, scale))
    bands = {}
    for label, idx, atk in (('low', LOW, 0), ('high', HIGH, 127)):
        k = list(K); k[3] = atk
        bands[label] = (thirds(rendered(m, k, 12) * scale[label]) - thirds(recorded(attack, idx))).round(2).tolist()
    report['thirdOctaves'] = dict(centersHz=THIRDS, windowsMs=BAND_WINS, modelMinusRecordingDb=bands)
    if a.refit:
        report['refit'] = dict(noise=refit_noise(m, attack, scale),
                               click=refit_click(attack, scale, m.FIT['pulse']['delay_samples']))
    report['limits'] = ['One decay-modified TR-909, one decay setting, direct out; intermediate knob positions unknown.',
                        'Model figures come from the float reference, not hardware audio.',
                        'Above about 3 kHz after 60 ms the recording is at its background floor.']
    a.output.write_text(json.dumps(report, indent=1) + '\n')
    print('Wrote', a.output)


if __name__ == '__main__':
    main()
