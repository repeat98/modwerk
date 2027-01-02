"""Write local 24-bit mono comparisons. Recordings are optional and stay private."""
import argparse
import io
from pathlib import Path
import tempfile
import wave
import zipfile

import numpy as np

from bench import Bench, Q, RATE, current, db, patch, rms, sequence
from engine import rewrite

BEAT = RATE * 60 // 70
PRE = 441      # 10 ms from the cut to the first excitation
EDGE = 113     # sample of steepest fall in the synthetic 909
LENGTH = 2 * BEAT
SWEEPS = [('Attack', 0, 0), ('Attack', 0, 127),
          ('Tune', 127, 0), ('Tune + Attack', 127, 127)]


def wav(file, pairs):
    # Half a beat between takes. One master gain across the whole file.
    frames = []
    for label, a, b in pairs:
        assert a.shape == b.shape
        print(f'{label:23} A {sum(map(len, frames))/RATE:5.2f}s', end=' ')
        for i, signal in enumerate((a, b)):
            if i:
                print(f'B {sum(map(len, frames))/RATE:5.2f}s')
            take = signal.copy()
            fade = np.sin(np.linspace(0, np.pi/2, PRE))**2
            take[:PRE] *= fade
            take[-PRE:] *= fade[::-1]
            frames.extend((take, np.zeros(BEAT // 2)))
    x = np.concatenate(frames[:-1])
    assert np.isfinite(x).all() and np.max(np.abs(x)) > 0
    data = np.rint(x * (.88 * Q / np.max(np.abs(x)))).astype('<i4')
    with wave.open(str(file), 'wb') as out:
        out.setparams((1, 3, RATE, 0, 'NONE', 'PCM'))
        out.writeframes(data.view('u1').reshape(-1, 4)[:, :3].tobytes())


def machines(bench):
    for name, model, changes in (
        ('909 Attack', 909, [dict(tune=0, attack=a, accent=72) for a in (0, 40, 85, 127)]),
        ('909 Tune', 909, [dict(tune=t, attack=0, accent=72) for t in (0, 40, 85, 127)]),
        ('808 Tone and Attack', 808, [dict(tune=t, attack=a) for t, a in
                                     ((25, 16), (80, 64), (100, 96), (127, 127))]),
        ('808 Pitch and Decay', 808, [dict(pitch=p, decay=d) for p, d in
                                     ((64, 20), (52, 65), (76, 80), (64, 118))]),
        ('909 retriggers', 909, [dict(tune=80, attack=88, decay=96, accent=v)
                                for v in (72, 60, 72, 64, 72, 64, 60, 72)]),
    ):
        step = 4 * BEAT // len(changes)
        events = [(PRE + i*step, patch(model, fixed=1, **k)) for i, k in enumerate(changes)]
        blocks = sequence(4 * BEAT, events)
        a, _ = bench.render('current', blocks)
        b, _ = bench.render('rewrite', blocks)
        yield name, a, b


def attacks(bench):
    for tone, attack in ((80, 64), (100, 96), (127, 127)):
        k = patch(808, tune=tone, attack=attack, fixed=1)
        blocks = sequence(LENGTH, [(PRE, k), (PRE+BEAT, k)])
        a, _ = bench.render('rewrite', blocks)
        b, _ = bench.render('soft', blocks)
        yield f'808 Tone {tone} Attack {attack}', a, b


def read(archive, sweep):
    """Align the capture's main edge, including the preceding beat's last few samples."""
    with wave.open(io.BytesIO(archive.read(f'909 70BPM/BD {sweep} Rise.wav'))) as f:
        assert (f.getframerate(), f.getsampwidth(), f.getnchannels()) == (RATE, 3, 2)
        b = np.frombuffer(f.readframes(f.getnframes()), 'u1').reshape(-1, 3).astype(np.int32)
    v = (b[:, 0] + (b[:, 1] << 8) + (b[:, 2] << 16)) ^ Q
    x = (v - Q).reshape(-1, 2).mean(axis=1) / Q
    hits = x.reshape(-1, BEAT)
    edges = np.argmin(np.diff(hits[:, :570]), axis=1)
    # First beat can start part-way through the initial rise. Never wrap the file.
    padded = np.pad(x, (PRE + EDGE, BEAT))
    return np.array([padded[n*BEAT+i:(n+1)*BEAT+i] for n, i in enumerate(edges)])


def recordings(bench, archive):
    with zipfile.ZipFile(archive) as f:
        takes = {s: read(f, s) for s, _, _ in SWEEPS}
    print(f'{sum(map(len, takes.values()))} recorded hits')
    window = slice(PRE+EDGE+5733, PRE+EDGE+22050)
    # Gain from the full Attack sweep and one fixed engine patch, never
    # per hit or per peak. The recording comparison uses free variation.
    reference = np.median([rms(r[window]) for r in takes['Attack']])
    voice = patch(tune=0, attack=0, accent=72, fixed=1)
    base, _ = bench.render('rewrite', sequence(BEAT, [(PRE, voice)]))
    scale = reference / rms(base[window])
    print(f'Fixed synth gain {scale:.5f} ({db(scale):+.2f} dB)')
    for name, tune, attack in SWEEPS:
        hits = takes[name]
        pair = hits[2:4] if not (tune or attack) else hits[-2:]
        a = pair.ravel()
        k = patch(tune=tune, attack=attack, accent=72)
        b, _ = bench.render('rewrite', sequence(LENGTH, [(PRE, k), (PRE+BEAT, k)]))
        yield f'Tune {tune} Attack {attack}', a, scale*b


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--recordings', type=Path)
    args = parser.parse_args()
    args.directory.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as work:
        bench = Bench(work)
        bench.add('current', current)
        bench.add('rewrite', rewrite)
        wav(args.directory / 'Analog-BD-AB.wav', machines(bench))
        bench.add('soft', lambda: rewrite(soft=True))
        wav(args.directory / 'Analog-BD-Attacks-AB.wav', attacks(bench))
        if args.recordings:
            wav(args.directory / '909-Recording-vs-Rewrite-AB.wav', recordings(bench, args.recordings))


if __name__ == '__main__':
    main()
