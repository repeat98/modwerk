"""Generate coefficients and assemble the two native Analog BD entry points."""
import math
import re

from bench import HERE, nine, eight, RATE

DIP = -.246  # residual voltage relative to the 909 rise at body onset

# Keep all control values in the pitch paths. For slower, smoother curves a
# knot every four clicks is sufficient. Include a virtual 128 so
# that interpolation at the physical stop returns the original endpoint.
SPARSE = {'T_DKD', 'T_THS', 'T_VA', 'B_DE', 'B_GAIN', 'B_TONE',
          'T_TIN', 'T_PAD', 'T_GLH', 'T_LPF'}


def curves():
    controls, constants, waves, _ = nine.tables()
    values = {**controls, **eight.tables()}
    # A single drive curve, with the three band weights referred to
    # its input. LOW and HIGH coefficients represent (band gain - 1)/8.
    values['T_TIN'] = [nine.mk_drive(i)/64 for i in range(128)]
    values['T_GLH'] = [x*4/nine.MK['stage'] - .125 for x in values['T_GLH']]
    del values['B_VEL'], values['B_ATK'], values['T_ATP']
    values['T_VA'] = [v / 2 for v in values['T_VA']]

    # All six excitation gains are affine in Attack. Store intercept and
    # slope in state order so a trigger can compute all six in one loop.
    def gains(a):
        g1 = -4 * a
        g2 = -4 * (constants['KGS'] + 4 * a * constants['KFDR'])
        return (g1, g2, g1 * constants['KA1'], g1 * constants['KB1'] + g2 * constants['KB2'],
                -.0543 * g1 - .03503 * g2, constants['KN0X'] + 4 * constants['KN1Q'] * a)

    lo, hi = (gains(controls['T_ATP'][i]) for i in (0, 127))
    values['GAINPAIRS'] = [v for a, b in zip(lo, hi) for v in (a, (b-a)*128/127)]
    for name in SPARSE:
        full = values[name]
        if name == 'T_LPF':
            # 127 bypasses this pole. Extrapolate from the last active position.
            full[-1] = full[-2] + (full[-2] - full[-4]) / 2
        values[name] = full[::4] + [full[124] + (full[127] - full[124]) * 4 / 3]
    # The 808's second harmonic is fixed relative to its fundamental. Fold
    # the entire shaper into a single periodic function, indexed by phase.
    values['ROUND'] = []
    for i in range(-64, 65):
        s = 0.5 * math.cos(math.pi * i / 64)
        values['ROUND'].append(s + .03076 - .246062 * s * s)
    # A short charge and discharge just before the 909 body opens. Shape
    # generated analytically from a fit across the endpoint families.
    def pulse(i):
        u = max(0, (i - 3.43) / 32.12)
        return (u * math.exp(1-u))**3.394 - .2985 * (i / 95)**2
    values['CHARGE'] = [pulse(i) for i in range(96)]
    # Fit the 909 pulse to the four endpoints. Keep the two original slow
    # modes. Crossfade the fast part into them and include the remaining
    # voltage from the rise, so neither handoff drops a DC offset.
    raw, ka, kb, kc = nine.click_table(constants, nine.biquad_lp(5284, 2.09))
    response = []
    for i in range(112):
        p, h = constants['KPR']**i, constants['AHP']**i
        h1 = raw[2*i] + ka*p + kb*h
        h2 = raw[2*i+1] + kc*h
        slow, fast = waves['CCLK'][2*i:2*i+2]
        weight = min(1., (111-i) / 64)
        residual = DIP * .5 * (1 + math.cos(math.pi * min(i/57, 1)))
        a = .9873*h1 - .3206*h2 - constants['KA1']*p - constants['KB1']*h
        b = -.0324*h1 + 1.3774*h2 - constants['KB2']*h
        window = min(1., (111-i) / 12)
        response.extend([window * (slow + weight*(a-slow) - .0543*residual),
                         window * (fast + weight*(b-fast) - .03503*residual)])
    waves['CCLK'] = response
    values.update(waves)
    return values, constants


def rewrite(*, direct=False, soft=False):
    values, con = curves()
    onset = ('', '', '')
    if soft:
        values['ONSET'] = [math.sin(math.pi*i/24)**2 for i in range(1, 12)]
        onset = re.split(r'; @(?:save|blend)@', (HERE / 'onset.asm').read_text())
    if direct:
        for name in ('T_TIN', 'T_PAD', 'T_GLH', 'T_LPF'):
            del values[name]
    addresses, lines = {}, []
    pos = 0x2841  # X:2840 belongs to the USB load meter
    for name, curve in values.items():
        assert all(-1 <= v <= 1 for v in curve), name
        addresses[name] = pos
        lines.append(f'X {pos:x} ' + ' '.join(f'{nine.q24(v):06x}' for v in curve))
        pos += len(curve)
    assert pos <= 0x3200, hex(pos)

    # Same state and controls at the boundary as the existing source glue.
    params = dict(nine.OFF, **addresses)
    params.update(nine.addresses(addresses))
    params['CEND'] = addresses['CCLK'] + len(values['CCLK'])
    params.update(ROUND0=addresses['ROUND']+64, ROUND1=addresses['ROUND']+65,
                  LAST=61, STEP=62, POS=45, AGE=42, LEFT=43,
                  FADE=44, RANDOM=19, GAIN=10, TAU=7, LEVEL=8, FINE=9)
    for k, v in con.items():
        params[k] = int(v) if k in nine.INTS + nine.WORDS else nine.q24(v)
    params.update({k: nine.q24(v) for k, v in dict(
        DIP=DIP, PK=2*math.sin(math.pi*129.10747/RATE), PD=-math.expm1(-1/(RATE*.00203264)),
        DD=-math.expm1(-1/(RATE*.00301295)), PC0=3.27303983/4,
        PS0=-1.57554231/4, DC0=-1.09270470/4, KVJ=eight.KVJ,
        U8=(-1.3892912-math.pi/2)/math.pi, TRIM=eight.OUTPUT_TRIM,
        DRYDRIVE=nine.mk_drive(0)/64, DRYLIMIT=nine.mk_drive(0)/64+1e-5, DRYPAD=nine.mk_pad(0)/2,
        LIMIT=nine.MK['k_sat']*(1-nine.MK['k_sat'])**4*(1+nine.MK['stage']**-4),
    ).items()})
    source = (HERE / 'voice.asm').read_text()
    check = mix = ''
    if not direct:
        check, mix = (HERE / 'mixer.asm').read_text().split('; @stage@')
    source = source.replace('; @check@', check).replace('; @mix@', mix)
    for tag, code in zip(('ontrig', 'save', 'blend'), onset, strict=True):
        source = source.replace(f'; @{tag}@', code)
    source = re.sub(r'@([A-Z0-9_]+)@', lambda m: f'${params[m[1]]:x}', source)
    labels = re.findall(r'^(\w+):', source, re.M)
    assert len(set(labels)) == len(labels) and not any(
        a in b for a in labels for b in labels if a != b)
    return source, '\n'.join(lines) + '\n'
