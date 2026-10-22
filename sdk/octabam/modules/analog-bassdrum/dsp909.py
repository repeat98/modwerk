#!/usr/bin/env python3
"""The 909 voice on the DSP: tables, the assembled engine and its reference.

fit909.json holds the private TR-909 reference candidate. The body, pulse
and short Tune endpoint use Skee Mask's supplied recordings; other controls
and the shared desk retain the approved model. From them this builds:

  tables()        the 128-entry knob tables and fixed coefficients, 24-bit
  source(layout)  bd909.asm with every placeholder filled
  assemble()      dsp_asm, then its listing checked for su/uu multiplies and
                  the max/rnd encodings AGENTS.md warns about
  Voice           a float reference with the engine's exact structure (the
                  tolerance gate compares the DSP against it)

No plugin state, recording or Elektron byte is used or written.
"""
from __future__ import annotations

import functools
import json
import math
import pathlib
import re
import subprocess
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIT = json.loads((HERE / 'fit909.json').read_text())
RATE = 44100
OUT = 0.4                     # output scale: Drumazon's init peak 0.98 -> 0.39
OUTPUT_GAIN = 4                # +12.04 dB after the desk, before stock AMP
VLAW = (128 / 100) ** 2        # body level (ACCNT/100)^2 = (ACCNT/128)^2 * VLAW
VAS = 1.92                    # T_VA = va/VAS
SHIFT = 16                    # the attack path's final x16 (four asl)
NODES = FIT['nodes']
B = FIT['body']
PU = FIT['pulse']
NZ = FIT['noise']
MK = FIT['mackie']

# State block: X words at r5+k. The 48-bit states are hi/lo pairs (LMH/LML the
# VCA, THH/THL the thump, HPH/HPL the desk's coupling): X only, no Y.
STATE = ['EP', 'U', 'O', 'C', 'PULSE', 'LR', 'UPPREV', 'HP', 'BX1', 'BX2',
         'BY1', 'BY2', 'LPU', 'LCG', 'NPREV', 'NH', 'N1', 'N2', 'E2', 'E3',
         'YL', 'ACC', 'PT', 'SEG', 'INCB', 'INCA', 'DKP', 'DKD', 'GBODY',
         'GDC', 'GP', 'GN', 'KLPF', 'LMH', 'LML', 'THH', 'THL',
         'TIN', 'PAD', 'GB', 'OB', 'GH', 'OH', 'LB', 'M2', 'KHP', 'HPH', 'HPL']
OFF = {name: k for k, name in enumerate(STATE)}
# Reuse the per-sample scratch words for depth history; scratch moves into
# MODEL/hidden-control transport slots after the glue has consumed MODEL.
OFF.update(SINCA=OFF['ACC'], SGDC=OFF['PT'], ACC=54, PT=59,
           SSAT=61, FAST=62, GS=63)
SWORDS = len(STATE)


def u_of(i):
    """OT knob 0..127 -> Drumazon's 0..1 (64 is its 50 %)."""
    return i / 128 if i <= 64 else .5 + (i - 64) / 126


def _pchip(xs, ys):
    """Monotone cubic (Fritsch-Carlson), so no scipy is needed at build time."""
    n = len(xs)
    h = [xs[k + 1] - xs[k] for k in range(n - 1)]
    d = [(ys[k + 1] - ys[k]) / h[k] for k in range(n - 1)]
    m = [d[0]] + [0.0] * (n - 2) + [d[-1]]
    for k in range(1, n - 1):
        if d[k - 1] * d[k] > 0:
            w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])

    def f(x):
        k = min(max(0, next((j for j in range(n - 1) if x <= xs[j + 1]), n - 2)), n - 2)
        t = (x - xs[k]) / h[k]
        h00, h10 = 2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t
        h01, h11 = -2*t**3 + 3*t**2, t**3 - t**2
        return h00*ys[k] + h10*h[k]*m[k] + h01*ys[k+1] + h11*h[k]*m[k+1]
    return f


_LOG = lambda vals: [math.log(v) for v in vals]
FB = _pchip(NODES, _LOG(FIT['pitch']['fb_hz']))
AP = _pchip(NODES, _LOG(FIT['pitch']['A_hz']))
A_REF = FIT['pitch']['A_hz'][NODES.index(.5)]
GT = _pchip(NODES, _LOG([a / A_REF for a in FIT['tune']['A_hz']]))
TAUP = _pchip(NODES, _LOG(FIT['tune']['tau_s']))
_GD = _pchip(NODES, _LOG([a / A_REF for a in FIT['depth']['A_hz']]))
TAUD = _pchip(NODES, _LOG(FIT['decay']['tau_s']))
PK, DK = FIT['pitch']['knob'], FIT['decay']['knob']


def fb_hz(i):
    """PITCH i: one octave, exponential, 64 on the recorded 909."""
    lo, hi = (PK['min_hz'], i / 64) if i <= 64 else (PK['max_hz'], (127 - i) / 63)
    return lo * (PK['ref_hz'] / lo) ** hi


def a_hz(i):
    """PITCH i's sweep excursion: the nodes' A at the knob position with the same settled pitch."""
    target, lo, hi = math.log(fb_hz(i)), 0.0, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if FB(mid) < target else (lo, mid)
    return math.exp(AP(lo))


def tau_decay(i):
    """DECAY i: log-linear through min_s, ref_s at ref_knob, max_s."""
    r = DK['ref_knob']
    lo, hi = (DK['min_s'], i / r) if i <= r else (DK['max_s'], (127 - i) / (127 - r))
    return lo * (DK['ref_s'] / lo) ** hi
VA = _pchip(FIT['velocity']['attack_v'], FIT['velocity']['attack_gain'])
# The click (pulse and noise gate) fires DCLK samples after the trig, so the
# opening body leads it as in the recordings; the sweep depth varies per hit.
DCLK = FIT['pulse']['delay_samples']
KEJIT = FIT['pitch']['sweep_jitter']
KEBASE = 1 - KEJIT - 2 ** -22


def GD(u):
    """TUNE DEPTH: the fitted nodes from 0.125, the power law below (A -> 0)."""
    if u >= .125:
        return math.exp(_GD(u))
    return math.exp(_GD(.125)) * (max(u, 1e-9) / .125) ** FIT['depth']['below_0.125_exponent']


def thump(A):
    t = FIT['thump_vs_A']
    s = lambda a: t['a'] + t['b'] * (1 - math.exp(-a / t['A0_hz']))
    return s(A) / s(t['A_ref_hz'])


def k_exp(tau):
    return math.exp(-1 / (tau * RATE))


def k_pole(fc):
    return math.exp(-2 * math.pi * fc / RATE)


def biquad_lp(f0, q):
    w = 2 * math.pi * f0 / RATE
    al = math.sin(w) / (2 * q)
    a0 = 1 + al
    b0 = (1 - math.cos(w)) / 2 / a0
    return b0, 2 * b0, b0, -2 * math.cos(w) / a0, (1 - al) / a0


# The 909 service notes' output network (R473/474 + R530/532, C511/512 into
# R531/533): the existing LPF knob. 0 = off, 64 = the drawn network.
_NOMINAL = 1 / (2 * math.pi * (3200 * 10000 / (3200 + 10000)) * 10e-9)
LPF_HZ = [0] + [500 * (_NOMINAL / 500) ** ((i - 1) / 63) if i <= 64 else
                _NOMINAL * (18000 / _NOMINAL) ** ((i - 64) / 63) for i in range(1, 128)]

LCG_M = 1664525                       # = 2K + 1, 1 mod 4: full period with an odd c
LCG_K = (LCG_M - 1) // 2
LCG_C = 1013904223 & 0xffffff
SEED = 0x5a5a5b
assert LCG_C & 1 and LCG_M % 4 == 1 and LCG_K < 1 << 23


def _white_rms_through_filters():
    """RMS of the LCG through the noise HP and two LPs (normalises NOISE g)."""
    s = SEED
    anh, kl1, kl2 = k_pole(NZ['f_hp']), 1 - k_pole(NZ['f_lp1']), 1 - k_pole(NZ['f_lp2'])
    nh = prev = n1 = n2 = acc = 0.0
    n = 0
    for i in range(300000):
        s = (s * LCG_M + LCG_C) & 0xffffff
        w = (s - (1 << 24) if s & 0x800000 else s) / 8388608
        nh = anh * nh + (1 + anh) / 2 * (w - prev); prev = w
        n1 += kl1 * (nh - n1); n2 += kl2 * (n1 - n2)
        if i > 10000:
            acc += n2 * n2; n += 1
    return math.sqrt(acc / n)


NOISE_RMS = _white_rms_through_filters()


PADMAX = 1 / (1 - MK['k_sat'])   # the curve tops out at 1 - k_sat: never a hard clip
_RISE = _pchip(MK['rise_knots'], MK['rise_db'])


def mk_drive(i):
    """SAT i: the stage's gain, 0 dB .. top_db over 1/PADMAX (so SAT 0 is transparent)."""
    return 10 ** (i / 127 * MK['top_db'] / 20) / PADMAX


def mk_pad(i):
    """SAT i: the make-up; the init patch's level rises target_rise_db over the knob."""
    return PADMAX * 10 ** (-max(0.0, _RISE(i) - MK['target_rise_db'] * i / 127) / 20)


def mk_sat(v):
    """The Mackie curve: clip at 1, then v - k_sat v^5."""
    v = max(-1.0, min(1 - 2 ** -23, v))
    return v - MK['k_sat'] * v ** 5


def tables():
    """Every table and constant, as floats. q24() quantises for the DSP."""
    ap = [a_hz(i) for i in range(128)]
    # The body releases DCLK samples later while ep already decays: scale the
    # excursion by exp(DCLK/tau) so the released sweep is unchanged.
    gt = [math.exp(GT(u_of(i)) + DCLK / (math.exp(TAUP(u_of(i))) * RATE)) for i in range(128)]
    gd = [GD(u_of(i)) for i in range(128)]
    # a hair above each maximum: a 24-bit fraction cannot hold 1.0
    ap_max, gt_max, gd_max = (max(v) * (1 + 2 ** -20) for v in (ap, gt, gd))
    a_max = ap_max * gt_max * gd_max
    k_inc = 2 * a_max / RATE / KEBASE   # ep starts at KEBASE on average
    assert k_inc < 1
    t = dict(
        T_INCB=[2 * fb_hz(i) / RATE for i in range(128)],
        T_AP=[a / ap_max for a in ap],
        T_GT=[g / gt_max for g in gt],
        T_GD=[g / gd_max for g in gd],
        T_DKP=[1 - k_exp(math.exp(TAUP(u_of(i)))) for i in range(128)],
        T_DKD=[1 - k_exp(tau_decay(i)) for i in range(128)],
        # thump level by sweep size: index = floor(q*128), A = mid-bin
        # level tables carry (128/100)^2: the block's body level is (ACCNT/128)^2
        T_THS=[OUT * B['k_dc'] * thump((i + .5) / 128 * a_max) * VLAW for i in range(128)],
        T_VA=[VA(max(i, 1)) / VAS for i in range(128)],
        T_ATP=[OUT * (B['k0'] + u_of(i)) * VAS / PU['gain_scale'] for i in range(128)],
        T_LPF=[1 - 2 ** -23] + [1 - k_pole(f) for f in LPF_HZ[1:]],
        # SAT: drive / stage / 32 (five asl) and the make-up / 2 (one asl)
        T_TIN=[mk_drive(i) / MK['stage'] / 32 for i in range(128)],
        T_PAD=[mk_pad(i) / 2 for i in range(128)],
        T_KHP=[MK['k_hp'] * min(1.0, i / MK['hp_full']) for i in range(128)],
        # LOW / HIGH: the band's drive / 4 (two asl; u = 1 clamps a hair
        # under 4) and its output, stage / 16 folded in
        T_GB=[min(u_of(i) ** 2, 1 - 2 ** -23) for i in range(128)],
        T_OB=[math.sqrt(2 * u_of(i)) * MK['stage'] / 16 for i in range(128)],
    )
    # Noise gain follows Attack on the same line as T_ATP, so it is decoded as
    # KN0 + KN1 * T_ATP. The noise chain runs at half scale: its HP swings
    # (w - prev), up to 2.
    p0, p1 = OUT * B['k0'] * VAS / PU['gain_scale'], OUT * VAS / PU['gain_scale']
    n0, n1 = (2 * OUT * w * NZ['g'] / NOISE_RMS * VAS / SHIFT
              for w in (NZ['attack_floor'], 1 - NZ['attack_floor']))
    kn1 = n1 / p1
    kn0 = n0 - kn1 * p0
    assert all(0 < kn0 + kn1 * v < 1 for v in t['T_ATP'])
    tfb=2*FIT['tune']['base_delta_hz']/RATE/(t['T_GT'][-1]-t['T_GT'][0])
    b0, b1, b2, a1, a2 = biquad_lp(PU['f0'], PU['q'])
    ahp, anh = k_pole(PU['f_hp']), k_pole(NZ['f_hp'])
    c = dict(
        KTFB=tfb,KTFB0=-tfb*t['T_GT'][0],
        KA_INC=k_inc, K_BODY=4 * OUT * B['G'] * VLAW,
        NREL=math.ceil(B['t_r'] * RATE) + DCLK, DCLK=DCLK,
        # the click and the noise rest once below -90 dB, 100 ms after the trig
        NEND=round(0.1 * RATE), KEBASE=KEBASE, KEJIT=KEJIT, FRAC=B.get('release_fraction', 1 - (math.ceil(B['t_r'] * RATE) - B['t_r'] * RATE)),
        U0=B.get('phase_reset', -0.5 + B['x_r'] / 2), THETA=FIT['theta'], NHOLD=round(B['t_h'] * RATE),
        KA=1 - k_exp(B['tau_a']), DKDROOP=1 - k_exp(B['tau_droop']), KTH=1 - k_exp(B['tau_dc']),
        KPR=k_exp(PU['tau_decay']),
        KPBASE=PU['jitter_base'], KPJIT=PU['jitter_depth'],
        KFAST=k_exp(PU['fast_tau']), KGS=PU['fast_gain']*OUT*VAS/PU['gain_scale'], KFDR=PU['fast_depth']/4,
        AHP=ahp, BHP=(1 + ahp) / 2, KU=1 - k_pole(PU['f_u']),
        KW16=PU['k_w'] / 128, KU16=PU['k_u'] / 128,
        KN0=kn0, KN1=kn1,
        # the shape scales, halved: lR/2 = KL0 + KLE*ep - KLM*m, (lF - lR)/2 = 1/2 + KKF*ep - lR/2
        KL0=SS['L0'] / 2, KLE=-SS['LE'] / 2, KLM=SS['LM'] / 2, KKF=SS['KF'] / 2,
        ANH=anh, BNH=(1 + anh) / 4, KL1=1 - k_pole(NZ['f_lp1']), KL2=1 - k_pole(NZ['f_lp2']),
        K2=k_exp(NZ['t2']), K3=k_exp(NZ['t2']) * k_exp(NZ['t1']),
        LCGK=LCG_K, LCGC=LCG_C, SEED=SEED,
        KSAT=MK['k_sat'], KB=MK['kb'], KM=MK['km'], KMS=2 * MK['stage'] / 16,
    )
    cbody, cfund = body_table(), body_fundamental()
    cbiq = [b0, b1, b2, -a1 / 2, -a2]
    for name, v in list(t.items()) + [('CBODY', cbody), ('CFUND', cfund), ('CBIQ', cbiq)]:
        assert all(-1 <= x < 1 for x in v), name
    assert 0 < c['K_BODY'] < 1
    for ep in (0, 1):
        for m in (0, 1):
            lr = c['KL0'] + c['KLE'] * ep - c['KLM'] * m
            assert 0 < lr < 1 and -1 < 0.5 + c['KKF'] * ep - lr < 1, 'shape scales leave the fraction range'
    return t, c, dict(CBODY=cbody, CFUND=cfund, CBIQ=cbiq), dict(a_max=a_max, k_inc=k_inc)


BODY_N = FIT['body']['table_points']
SS = FIT['body']['shape_scale']
assert BODY_N == 128, 'bd909.asm indexes the body table as (u + 1) * 64'


@functools.lru_cache(maxsize=None)
def body_table():
    """S/4 over one cycle, u = -1 + 2k/BODY_N, and k = 0 again for interpolation.

    The polynomial wave (c0, c, quadrature) keeps its own harmonics above the
    measured ones; its H1..len(cycle) are replaced by the recorded cycle's
    (relative to H1, H1 a pure cosine), so the DC and fundamental, and with
    them the fitted body gain and thump, are unchanged. Each harmonic is
    raised against linear interpolation's sinc^2 droop; none above BODY_N/2."""
    m, n, cyc = 2048, BODY_N, B['cycle']
    us = [2 * j / m - 1 for j in range(m)]

    def wave(u):
        x = 1 - 2 * abs(u)
        return (sum(cf * x ** k for k, cf in enumerate([B['c0']] + B['c'])) +
                u * (1 + x) * sum(cf * x ** k for k, cf in enumerate(B['quadrature'])))
    ys = [wave(u) for u in us]
    harm = [(sum(ys) / m, 0.0)]
    for h in range(1, n // 2):
        harm.append((2 / m * sum(y * math.cos(h * math.pi * u) for y, u in zip(ys, us)),
                     2 / m * sum(y * math.sin(h * math.pi * u) for y, u in zip(ys, us))))
    fund = harm[1][0]
    for h, (sym, asym) in enumerate(zip(cyc['sym'], cyc['asym']), 1):
        harm[h] = (fund * sym, fund * asym)
    table = []
    for k in range(n):
        ph = math.pi * (2 * k / n - 1)
        table.append((harm[0][0] + sum((a * math.cos(h * ph) + b * math.sin(h * ph)) /
                                       (math.sin(math.pi * h / n) / (math.pi * h / n)) ** 2
                                       for h, (a, b) in enumerate(harm[1:], 1))) / 4)
    return tuple(table + table[:1])


@functools.lru_cache(maxsize=None)
def body_fundamental():
    """The body table's own H1 alone, at the same points: the part the sweep scales separately."""
    table, n = body_table(), BODY_N
    phases = [math.pi * (2 * k / n - 1) for k in range(n)]
    a = 2 / n * sum(v * math.cos(p) for v, p in zip(table, phases))
    b = 2 / n * sum(v * math.sin(p) for v, p in zip(table, phases))
    out = [a * math.cos(p) + b * math.sin(p) for p in phases]
    return tuple(out + out[:1])


def q24(x):
    """A fraction as a 24-bit word (clamped, rounded)."""
    v = max(-1 << 23, min((1 << 23) - 1, round(x * (1 << 23))))
    return v & 0xffffff


def source(layout, *, output_gain=True, shared_desk=False, include_desk=True):
    """bd909.asm with its placeholders filled. layout: table and list bases."""
    tab, con, lists, _ = tables()
    text = (HERE / 'bd909.asm').read_text()
    if shared_desk:
        # Both engines call the same unboosted desk. Gain stays at each output.
        helpers = []
        for tag, label in (('desk-decode', 'zd01'), ('desk', 'zd02')):
            start, end = text.index(';<' + tag + '>'), text.index(';</' + tag + '>')
            body = text[start:end]
            if tag == 'desk':
                body = body[:body.index('        move    a,x:(r0)+')]
                call = '        bsr     >' + label + '\n' + '        move    a,x:(r0)+\n' * 2
            else:
                call = '        bsr     >' + label + '\n'
            helpers.append(label + ':\n' + body + '        rts\n')
            text = text[:start] + call + text[end:]
        if include_desk:
            text += '\n' + '\n'.join(helpers)
    if output_gain:
        assert OUTPUT_GAIN > 0 and OUTPUT_GAIN & (OUTPUT_GAIN - 1) == 0
        # Read the original limited 24-bit sample before applying gain. The
        # final stores limit overloads; none of the voice/desk states change.
        store = '        move    a,x:(r0)+'
        stage = ('        move    a,x0\n'
                 '        move    x0,a\n' +
                 '        asl     a\n' * (OUTPUT_GAIN.bit_length() - 1))
        assert text.count(store) == 2
        text = text.replace(store, stage + store, 1)
    subs = {name: f'${k:x}' for name, k in OFF.items()}
    subs['SWORDS'] = f'${SWORDS:x}'
    for name in list(tab) + list(lists):
        subs[name] = f"${layout[name]:x}"
    for name, v in con.items():
        if name in ('NREL', 'NHOLD', 'DCLK', 'NEND'):
            subs[name] = f'${int(v):x}'
        elif name in ('LCGK', 'LCGC', 'SEED'):
            subs[name] = f'${int(v) & 0xffffff:06x}'
        else:
            subs[name] = f'${q24(v):06x}'
    out = re.sub(r'@([A-Z0-9_]+)@', lambda m: subs[m.group(1)], text)
    left = re.findall(r'@[A-Z0-9_]+@', out)
    assert not left, left
    labels = re.findall(r'^(\w+):', out, re.M)
    for a in labels:
        for b in labels:
            assert a == b or not b.startswith(a), f'label {a} prefixes {b}'
    return out


def shared_desk_source(layout):
    """Place both shared routines after the engines (forward relative calls)."""
    full = source(layout, output_gain=False, shared_desk=True)
    return full[full.index('zd01:'):]


def desk_source(layout):
    """The desk stage alone, for the stage gate: zt01 decodes SAT/LOW/HIGH
    from r6 like zq01, then runs step 12 on each input sample at x:(r0),
    writing it back as L,R. The text is bd909.asm's own, between markers."""
    full = source(layout)
    cut = lambda tag: full[full.index(f';<{tag}>'):full.index(f';</{tag}>')]
    return ('zt01:\n        move    #>$ffffff,m0\n        move    #>$ffffff,m1\n'
            '        move    #>$ffffff,m4\n' + cut('desk-decode') +
            '        do      n7,zt02\n        move    x:(r0),a\n' +
            cut('desk') + 'zt02:\n        rts\n')


def data_lines(layout):
    """Tables and coefficient lists as X data for bd909_host: 'X addr w w ...'."""
    tab, _, lists, _ = tables()
    lines = []
    for name, vals in list(tab.items()) + list(lists.items()):
        lines.append('X %x ' % layout[name] + ' '.join('%06x' % q24(v) for v in vals))
    return '\n'.join(lines) + '\n'


def default_layout(base=0x1000):
    tab, _, lists, _ = tables()
    lay, a = {}, base
    for name, vals in list(tab.items()) + list(lists.items()):
        lay[name] = a
        a += len(vals)
    return lay


DSP_ASM = ROOT / 'vendor/dsp56300/build/source/dsp_host/dsp_asm'
DISASM = ROOT / 'vendor/dsp56300/build/source/disassemble/dsp56kDisassemble'
BAD = re.compile(r'\b(mpysu|macsu|mpyuu|macuu|max|maxm|rnd)\b')
LINE = re.compile(r'^([0-9a-f]{6}): (\S+)(?:\s+(.*?))?\s*; [0-9a-f]{6}(?: [0-9a-f]{6})?$')


def _decoded(text):
    return {int(m.group(1), 16): (m.group(2), (m.group(3) or '').strip())
            for m in map(LINE.match, text.splitlines()) if m}


def assemble(org, layout, out_bin, src=None):
    """Assemble at org; return ({label: address}, listing).

    Disassembles what it assembled (AGENTS.md): every address's decoded
    mnemonic AND operands must equal the typed ones, and no su/uu/max/rnd
    form may appear in the decode. A listing echoes the SOURCE text, so it
    cannot see `mac -y0,y1,b` written as `macsu -y0,y1,b` (28 Sep 2026: an
    operand order outside the multiplier's pair table, found by the gate).
    Branch and loop operands render differently in the two tools and are
    compared by mnemonic only."""
    src = src or source(layout)
    with tempfile.TemporaryDirectory() as tmp:
        asm = pathlib.Path(tmp) / 'bd909.asm'
        asm.write_text(src)
        sym = pathlib.Path(tmp) / 'bd909.sym'
        r = subprocess.run([str(DSP_ASM), '-in', str(asm), '-org', f'{org:x}', '-out', str(out_bin),
                            '-list', '-sym', str(sym)], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stdout[-3000:] + r.stderr[-2000:])
        listing = r.stdout
        symbols = {n: int(a, 16) for n, a in (l.split() for l in sym.read_text().splitlines())}
        pathlib.Path(out_bin).with_suffix('.lst').write_text(listing)
        d = subprocess.run([str(DISASM), '-in', str(out_bin), '-pc', f'{org:x}', '-le'],
                           capture_output=True, text=True)
    typed, dec = _decoded(listing), _decoded(d.stdout)
    assert typed and len(dec) >= len(typed) * 0.9, 'no decode to compare'
    norm = lambda op: re.sub(r'\s+', '', op.split(';')[0]).replace('#>', '#').replace('#<', '#').lower()
    bad = []
    for a, (m, op) in typed.items():
        dm, dop = dec.get(a, ('?', ''))
        if BAD.search(dm) or dm != m:
            bad.append((a, m, op, dm, dop))
        elif m not in ('bsr', 'bra', 'beq', 'bne', 'blt', 'bge', 'jsr', 'jmp', 'do', 'rep') \
                and norm(op) != norm(dop) and not re.search(r'#|\$', op):
            bad.append((a, m, op, dm, dop))
    if bad:
        raise RuntimeError('disassemble-what-you-assemble:\n' + '\n'.join(
            f'  P:{a:06x} typed {m} {op}  decodes {dm} {dop}' for a, m, op, dm, dop in bad))
    return symbols, listing


def rnd24(x):
    """mpyr: the product rounded to 24 bits (ties away from zero is close
    enough here: the DSP's convergent rounding differs only on exact ties)."""
    return math.floor(x * 8388608 + 0.5) / 8388608


def fl24(x):
    """An accumulator stored to 24 bits: two's-complement truncation."""
    return math.floor(x * 8388608) / 8388608


def slew24(current, target):
    """The native signed 24-bit 1/64 slew; downward steps use arithmetic shift."""
    value, dest = round(current * 8388608), round(target * 8388608)
    return (value + ((dest - value) >> 6)) / 8388608


class Voice:
    """Float reference with the engine's structure, block by block. The
    phase path (control products, ep, inc) is quantised as the DSP does it:
    its drift is otherwise the largest DSP-vs-reference difference."""

    def __init__(self, quantized=True, *, output_gain=True):
        self.output_gain = OUTPUT_GAIN if output_gain else 1
        self.t, self.c, self.lists, self.meta = tables()
        if quantized:   # the words the DSP receives, back as fractions
            f = lambda v: ((q24(v) ^ 0x800000) - 0x800000) / 8388608
            self.t = {k: [f(v) for v in vals] for k, vals in self.t.items()}
            self.lists = {k: [f(v) for v in vals] for k, vals in self.lists.items()}
            self.c = {k: (v if k in ('NREL', 'NHOLD', 'DCLK', 'NEND', 'LCGK', 'LCGC', 'SEED') else f(v))
                      for k, v in self.c.items()}
        self.ep = self.u = self.o = self.m = self.th = 0.0
        self.cnt = (1 << 23) - 1
        self.pulse = self.fast = 0.0
        self.r = self.upp = self.hp = self.lpu = 0.0
        self.bx1 = self.bx2 = self.by1 = self.by2 = 0.0
        self.lcg = SEED
        self.nprev = self.nh = self.n1 = self.n2 = 0.0
        self.e2 = self.e3 = 0.0
        self.yl = 0.0
        self.lb = self.m2 = self.hps = 0.0
        self.sat_position = self.depth_values = None

    def block(self, k, trig=None, frames=16):
        t, c = self.t, self.c
        inc_b = fl24(t['T_INCB'][k[0]]+c['KTFB0']+c['KTFB']*t['T_GT'][k[2]])
        q = rnd24(rnd24(t['T_AP'][k[0]] * t['T_GT'][k[2]]) * t['T_GD'][k[4]])
        inc_a = rnd24(q * c['KA_INC'])
        dkp, dkd = t['T_DKP'][k[2]], t['T_DKD'][k[1]]
        vb = fl24((k[7] / 128) ** 2)
        gdc = vb * t['T_THS'][min(127, int(q * 128))]
        gbody = vb * c['K_BODY']
        va = t['T_VA'][k[7]]
        gp = va * t['T_ATP'][k[3]]
        gs = va * c['KGS'] + 4*gp*c['KFDR']
        gn = va * fl24(c['KN0'] + c['KN1'] * t['T_ATP'][k[3]])
        klpf = t['T_LPF'][k[8]]
        targets = (inc_a, rnd24(gdc))
        if self.depth_values is None:
            self.depth_values = targets
        self.desk_knobs(k)
        b0, b1, b2, na1h, na2 = self.lists['CBIQ']
        cb, cf = self.lists['CBODY'], self.lists['CFUND']
        # the shape scale above H1 follows the pitch envelope and the VCA, once a block
        lr = fl24(c['KL0'] + c['KLE'] * self.ep - c['KLM'] * self.m)
        out = []
        for i in range(frames):
            if trig is not None and i == trig:
                white = (self.lcg - (1 << 24) if self.lcg & 0x800000 else self.lcg) / 8388608
                self.ep = fl24(c['KEBASE'] + c['KEJIT'] * white)
                self.o = 0.0
                self.cnt = 0
                self.m = 1.0
                self.u = fl24(c['U0'] - c['FRAC'] * (inc_b + self.depth_values[0]))
            self.depth_values = tuple(slew24(v, target) for v, target in zip(self.depth_values, targets))
            inc_a, gdc = self.depth_values
            inc = fl24(inc_b + inc_a * self.ep)
            self.ep = fl24(self.ep - self.ep * dkp)
            if self.cnt >= c['NREL']:
                self.u += inc
                if self.u >= 1:
                    self.u -= 2
            pos = (self.u + 1) * BODY_N / 2      # the body tables, linear
            j = int(pos)
            fr = pos - j
            whole = cb[j] + fr * (cb[j + 1] - cb[j])
            fund = cf[j] + fr * (cf[j + 1] - cf[j])
            lf = fl24(0.5 + c['KKF'] * self.ep - lr)
            s4 = 2 * (whole * lr + fund * lf)
            self.o += c['KA'] * (1 - self.o)
            self.m -= self.m * (c['DKDROOP'] if self.cnt < c['NHOLD'] else dkd)
            g = self.o * self.m
            body = gbody * g * s4
            self.th += c['KTH'] * (g - self.th)
            body -= gdc * self.th
            if self.cnt == c['DCLK']:
                white = (self.lcg - (1 << 24) if self.lcg & 0x800000 else self.lcg) / 8388608
                self.pulse = rnd24(c['KPBASE'] + c['KPJIT'] * white)
                self.fast = self.pulse
                self.e2 = self.e3 = 1 - 2 ** -23
            pt = nt = 0.0                     # both sections rest once inaudible
            if self.cnt < c['NEND']:
                up8 = -(self.pulse * gp + self.fast * gs) / 4
                self.fast = fl24(self.fast * c['KFAST'])
                self.pulse = fl24(self.pulse * c['KPR'])
                self.lpu += c['KU'] * (up8 - self.lpu)
                self.hp = c['AHP'] * self.hp + c['BHP'] * (up8 - self.upp)
                self.upp = up8
                w8 = b0 * self.hp + b1 * self.bx1 + b2 * self.bx2 + 2 * na1h * self.by1 + na2 * self.by2
                self.bx2, self.bx1, self.by2, self.by1 = self.bx1, self.hp, self.by1, w8
                pt = c['KW16'] * w8 + c['KU16'] * self.lpu
            if self.cnt < c['NEND']:
                self.lcg = (self.lcg * LCG_M + LCG_C) & 0xffffff
                wn = (self.lcg - (1 << 24) if self.lcg & 0x800000 else self.lcg) / 8388608
                self.nh = c['ANH'] * self.nh + c['BNH'] * (wn - self.nprev)
                self.nprev = wn
                self.n1 += c['KL1'] * (self.nh - self.n1)
                self.n2 += c['KL2'] * (self.n1 - self.n2)
                self.e2 *= c['K2']; self.e3 *= c['K3']
                nt = gn * (self.e2 - self.e3) * self.n2
            y = body + SHIFT * (pt + nt)
            y = max(-1.0, min(1 - 2 ** -23, y))
            self.yl += klpf * (y - self.yl)
            out.append(self.desk(self.yl))
            self.cnt = min(self.cnt + 1, (1 << 23) - 1)
        return out

    def desk_knobs(self, k):
        t = self.t
        self.sat_target = k[5] << 16
        if self.sat_position is None:
            self.sat_position = self.sat_target
        self.sat_values = (t['T_TIN'][k[5]], t['T_PAD'][k[5]], t['T_KHP'][k[5]])
        self.dk = (t['T_TIN'][k[5]], t['T_PAD'][k[5]], t['T_KHP'][k[5]],
                   t['T_GB'][k[9]], t['T_OB'][k[9]], t['T_GB'][k[10]], t['T_OB'][k[10]])

    def desk(self, y):
        """The Mackie stage, one sample; the scalings are bd909.asm step 12's."""
        c = self.c
        step = (self.sat_target - self.sat_position) >> 6
        if step:                          # settled SAT keeps the block's decoded values
            self.sat_position += step
            index, fraction = self.sat_position >> 16, (self.sat_position & 65535) / 65536
            values = []
            for table in ('T_TIN', 'T_PAD', 'T_KHP'):
                lo = self.t[table][index]
                hi = self.t[table][min(127, index + 1)]
                values.append(fl24(lo + fraction * (hi - lo)))
            self.sat_values = tuple(values)
        tin, pad, khp = self.sat_values
        gb, ob, gh, oh = self.dk[3:]
        clip = lambda v: max(-1.0, min(1 - 2 ** -23, v))
        sat = lambda v: clip(v) - c['KSAT'] * clip(v) ** 5
        self.hps += khp * (y - self.hps)
        x = sat(32 * tin * (y - self.hps))
        self.lb += c['KB'] * (x - self.lb)
        rest2 = (x - self.lb) / 2
        self.m2 += c['KM'] * (rest2 - self.m2)
        high2 = rest2 - self.m2
        acc = ob * sat(4 * gb * self.lb) + oh * sat(8 * gh * high2) + c['KMS'] * self.m2
        y = clip(2 * pad * sat(16 * acc))
        return clip(self.output_gain * fl24(y)) if self.output_gain != 1 else y


if __name__ == '__main__':
    t, c, lists, meta = tables()
    print(f"A max {meta['a_max']:.1f} Hz, K_A {meta['k_inc']:.4f}, noise rms {NOISE_RMS:.4f}, "
          f"body table peak {max(map(abs, lists['CBODY'])):.3f}")
    for k in ('K_BODY', 'NREL', 'FRAC', 'U0', 'NHOLD', 'KW16', 'KU16'):
        print(k, c[k])
