#!/usr/bin/env python3
"""ECHO HALL's render gates, through the native builder and dsp_host. Not hardware.

    python3 modules/echohall/verify.py                  # from sdk/octabam; make check runs it as this module's gate
    python3 modules/echohall/verify.py wav <dir>        # also writes the listening renders

Needs your own OS 1.40C extraction at out/raw/section_3_MAIN_OS.bin and the patched DSP56300 tools
(vendor/dsp56300). It builds a private image in a temporary folder, with the module in the space of
stock reverbs it gives up. The image and the memory dumps are deleted afterwards.

The harness's shape (the private image, Host, the zipper census) follows E-Verb's verify.py (MIT,
@user1303836), copied because a module's gate never imports another module.

Gates:
  source     echohall.asm is generate.py's output; init leaves r1/n1/m1 alone; cycle_count.py prices the
             loop, and four instances fit a core's usable cycles
  dry        REV and DLY are sends: both at 0 are the input sample for sample, static and with every other knob moving and trig splits
  echo       an impulse at DLY 127, REV 0, FDBK 0: the first repeats land where TIME's note says at several tempos, both sides together; the echoes are mono
  hall       an impulse: decays faster at lower DCY; the two channels are decorrelated
  sends      DLY 0 has no echoes and REV 0 no hall, exactly
  ringout    REV or DLY turned to 0 as a burst ends: the hall or the repeats ring out as if the send stayed open
  feedback   FDBK 110 and DCY 127 still decay; FDBK 127 rings on but never grows; once the input stops; no sample on the limit from a -12 dB burst
  drift      the hall moves: an impulse a second later rings differently; a held tone stays within 16 dB
  fx         BLUR at 127 never grows or reaches the limit
  idle       after a noise burst at the defaults the output settles
  isolation  eight instances, four per core, under -guard -dirty: no stray write, no clobber, each alone identical
  stress     eight instances, every knob new every block, loud stems and a split, under -guard and -dirty: no stray write or clobber
  garbage    from a garbage instance block, silence in is silence out
  zipper     every continuous knob jumped and turned under a steady tone: no block-rate step above -70 dBFS
             and 6 dB over the knob held still
  splits     a trig split in every block: no hang, and the same level as unsplit
  window     on T7 and T3, never writes or reads Sidechain Compressor's key window
"""
import array
import contextlib
import importlib
import io
import math
import os
import pathlib
import random
import re
import shutil
import statistics
import struct
import subprocess
import sys
import tempfile
import wave

FOLDER = pathlib.Path(__file__).resolve().parent
ROOT = FOLDER.parents[1]
STOCK = ROOT / 'out/raw/section_3_MAIN_OS.bin'
HOST = ROOT / 'vendor/dsp56300/build/source/dsp_host/dsp_host'
for need, how in ((STOCK, 'your own OS 1.40C MAIN OS'), (HOST, 'the patched DSP56300 tools')):
    if not need.is_file():
        sys.exit(f'[FAIL] echohall: missing {need} ({how})')
sys.path[:0] = [str(ROOT / 'tools/build'), str(ROOT / 'tools/harness'), str(ROOT / 'tools/verify'), str(ROOT / 'tools')]
os.environ.update(XBUS='1', SPEC='1', DEV='0', NOROUNDTRIP='0', OCTABAM_STATIC_STOCK='1', OCTABAM_NO_CACHE='1')
os.environ.setdefault('BUILD', '79')
import toolpath  # noqa: E402,F401
import dsp_modmap  # noqa: E402
from remix import registry, stock  # noqa: E402
from remix.schema import Remix  # noqa: E402

dsp_modmap.IMG = STOCK
KNOWN = registry.modules()
MOD = KNOWN['ECHOHALL']
NAMES = [p.name.decode() if p.name else '' for p in MOD.params]
DONORS = ('SPRING REV', 'DARK REV')
FR = 16
WARM = 256                                  # blocks of silence before a signal: 128 dry calls clear the ring
FS = 8388607
SC_WINDOW = (0x3dfe, 0x4000)


def remix_for(donors):
    ids = {m.menu.fx2_id: m.key for m in KNOWN.values() if m.is_stock and m.menu is not None}
    fx1 = [ids[i] for i in stock.fx1_order() if i]
    fx2 = [ids[i] for i in stock._chooser_order(stock.FX2_CHOOSER) if i]
    return registry.with_platform(Remix(name='echohall-verify', doc='Private gate image; never flashed.',
                                        modules=tuple(k for k in fx2 if k not in donors) + ('ECHOHALL',),
                                        fx1=tuple(fx1), fallback='NONE'), KNOWN)


def build_image(work, donors=DONORS):
    remix = remix_for(donors)
    registry.remix = lambda _: remix
    tree = work / 'tree'
    tree.mkdir()
    for name in ('modules', 'platform', 'dsp', 'vendor'):
        os.symlink(ROOT / name, tree / name, target_is_directory=True)
    (tree / 'out').mkdir()
    cwd = os.getcwd()
    os.chdir(tree)
    log = io.StringIO()
    try:
        sys.modules.pop('build_bus', None)
        build = importlib.import_module('build_bus')
        build.IMG = STOCK
        build.OUT = work / 'echohall.bin'
        with contextlib.redirect_stdout(log):
            build.main()
    finally:
        if 'build' in locals() and build._SCRATCH is not None:
            shutil.rmtree(build._SCRATCH, ignore_errors=True)
        os.chdir(cwd)
    return work / 'echohall.bin', log.getvalue()


class Gates:
    def __init__(self):
        self.failed = []

    def check(self, name, ok, detail=''):
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}{': ' + detail if detail else ''}", flush=True)
        if not ok:
            self.failed.append(name)


def time_value(note):
    """TIME's note index 0..5 as the knob value in the middle of its zone (TIME holds 0..127 in six zones)."""
    lo, hi = (-(-m * 128 // len(BEATS)) for m in (note, note + 1))
    return (lo + hi - 1) // 2


def knobs(**kw):
    vals = [p.default or 0 for p in MOD.params] + [0] * (12 - len(MOD.params))
    for k, v in kw.items():
        if k == 'TIME':
            v = time_value(v)
        vals[NAMES.index(k)] = v
    return vals


def write_raw(path, frames):
    a = array.array('i', [0] * (2 * len(frames)))
    for i, (l, r) in enumerate(frames):
        a[2 * i] = max(-FS - 1, min(FS, int(round(l * FS))))
        a[2 * i + 1] = max(-FS - 1, min(FS, int(round(r * FS))))
    path.write_bytes(a.tobytes())
    return path


def read_raw(path):
    a = array.array('i')
    a.frombytes(path.read_bytes())
    return a


class Host:
    """dsp_host on the image's two payloads; the module on FX2 at positions 0..3 of each core."""

    def __init__(self, mems, work):
        import send_probe
        self.mems, self.work, self.n = mems, work, 0
        self.tempo = 120                        # BPM, published at r6+$13 as stock does
        self.ep = {c: send_probe.entry_points(mems[c], MOD.menu.fx2_id) for c in (0, 1)}

    def run(self, insts, blocks, inputs, extra=(), mems=None, wet=False):
        """wet: REV and DLY are sends, so the dry input is taken back out of the first output, leaving the effect alone."""
        mems = mems or self.mems
        self.n += 1
        out = self.work / f'r{self.n}.raw'
        cmd = [str(HOST), '-mem', str(mems[0]), '-memB', str(mems[1]),
               '-init', ','.join('%x' % self.ep[i['core']][0] for i in insts),
               '-proc', ','.join('%x' % self.ep[i['core']][1] for i in insts),
               '-inst', str(len(insts)), '-core', ','.join(str(i['core']) for i in insts),
               '-alloc', ','.join(str(1 + 2 * i['pos']) for i in insts),
               '-r7', ','.join(str(2 + 3 * i['pos']) for i in insts),
               '-audioidx', ','.join(str(k) for k in range(len(insts))), '-audio', '9000',
               '-in', ','.join(str(p) for p in inputs), '-stereo',
               '-frames', str(FR), '-blocks', str(blocks), '-out', str(out)]
        for i in insts:
            cmd += ['-params', ','.join(map(str, i.get('knobs', knobs())))]
        for i in insts:
            if 'paramfile' in i:
                cmd += ['-paramfile', str(i['paramfile'])]
        cmd += list(extra)
        if '-tempo' not in extra:
            cmd += ['-tempo', str(self.tempo)]
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        if r.returncode or 'HANG' in r.stdout:
            raise RuntimeError(f'dsp_host failed ({r.returncode}):\n{r.stdout[-3000:]}{r.stderr[-1000:]}')
        outs = [read_raw(out if k == 0 else pathlib.Path(f'{out}.i{k}')) for k in range(len(insts))]
        for p in [out] + [pathlib.Path(f'{out}.i{k}') for k in range(1, len(insts))]:
            p.unlink(missing_ok=True)
        if wet:
            dry = read_raw(pathlib.Path(inputs[0]))
            outs[0] = array.array('i', (o - d for o, d in zip(outs[0], dry)))
        return r.stdout, outs


def noise(n, level, seed):
    rnd = random.Random(seed)
    return [((rnd.random() * 2 - 1) * level, (rnd.random() * 2 - 1) * level) for _ in range(n)]


def moving_file(path, blocks, seed, fixed=None, step=37):
    rnd = random.Random(seed)
    kn = knobs()
    rows = []
    for b in range(0, blocks, step):
        for k, p in enumerate(MOD.params):
            if p.name and rnd.random() < 0.5:
                kn[k] = rnd.randrange(p.count or 128)
        for name, v in (fixed or {}).items():
            kn[NAMES.index(name)] = v
        rows.append(','.join(map(str, [b, *kn])))
    path.write_text('\n'.join(rows) + '\n')
    return path


def rms_db(x, a, b):
    seg = x[a:b]
    return 20 * math.log10(max(math.sqrt(sum(v * v for v in seg) / max(1, len(seg))), 1) / FS)


def gate_source(g):
    r = subprocess.run([sys.executable, str(FOLDER / 'generate.py'), '--check'], capture_output=True, text=True)
    g.check("source: echohall.asm is generate.py's output", r.returncode == 0, (r.stdout + r.stderr).strip())
    import verify_initregs
    block = verify_initregs.init_block((FOLDER / 'echohall.asm').read_text())
    g.check('source: init leaves r1/n1/m1 alone', bool(block) and not verify_initregs.WRITE.search(block))
    remix = Remix(name='echohall-verify', doc='cycle count', modules=('ECHOHALL',), fallback='NONE')
    registry.remix = lambda _: remix
    import cycle_count
    row = cycle_count.measure('echohall')
    same = cycle_count.verify('echohall', row)
    per = row['cycles']
    g.check('source: static cycles', same and 4 * per <= cycle_count.USABLE,
            f'{per} cycles/sample per instance (dearer arm), 4 per core = {4 * per} of {cycle_count.USABLE}; marker no-op {same}')


def gate_dry(g, host, work):
    blocks = 1500
    sig = [(0.5 * math.sin(2 * math.pi * 211 * i / 44100) + 0.3 * l, 0.4 * math.sin(2 * math.pi * 3001 * i / 44100) + 0.3 * r)
           for i, (l, r) in enumerate(noise(blocks * FR, 1.0, 7))]
    inp = write_raw(work / 'dry_in.raw', sig)
    want = read_raw(inp)
    pf = moving_file(work / 'dry_auto.csv', blocks, 3, fixed={'REV': 0, 'DLY': 0})
    for label, extra in (('static', ()), ('moving knobs', ()), ('moving knobs, split 5', ('-split', '5'))):
        inst = dict(core=0, pos=1, knobs=knobs(REV=0, DLY=0))
        if label != 'static':
            inst['paramfile'] = pf
        _, (out,) = host.run([inst], blocks, [inp], extra)
        g.check(f'dry: REV and DLY at 0 are the input sample for sample ({label})', out == want,
                f'{sum(1 for a, b in zip(out, want) if a != b)} of {len(want)} words differ')


def impulse(host, work, seconds=3.0, **kw):
    blocks = WARM + int(seconds * 44100 / FR)
    sig = [(0.0, 0.0)] * (blocks * FR)
    sig[WARM * FR] = (0.5, 0.5)
    inp = write_raw(work / 'imp.raw', sig)
    _, (out,) = host.run([dict(core=0, pos=0, knobs=knobs(**{'REV': 127, 'DLY': 127, **kw}))], blocks, [inp], wet=True)
    return out[0::2][WARM * FR:], out[1::2][WARM * FR:]


BEATS = (1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2)   # TIME's notes, each side's repeat


def time_law(v, bpm=120):
    """Each side's repeat as a fraction of the 13,430 ticks between the heads at full speed:
    the note at the tempo, halved until it fits 1286 ms."""
    r = BEATS[v] * 31752000 // round(bpm * 24)
    while r > 28347:
        r //= 2
    return max(r, 402) / 13430


def gate_echo(g, host, work):
    rows, ok = [], True
    for time, bpm in ((0, 120), (1, 120), (2, 120), (3, 120), (4, 120), (5, 120), (5, 90), (4, 174), (5, 60), (0, 300), (2, 133.33)):
        host.tempo = bpm
        L, R = impulse(host, work, 1.5, TIME=time, FDBK=0, REV=0, DLY=127, DCY=0, LCUT=0, DAMP=0, WIDE=127)
        host.tempo = 120
        want = time_law(time, bpm) * 13430 * 2    # frames, TIME's note at this tempo
        share = 1.0
        # the hall's first taps answer the other channel's echo earlier and quieter
        tl = next((i for i in range(200, len(L)) if abs(L[i]) > max(map(abs, L[200:])) * 0.5), -1)
        tr = next((i for i in range(200, len(R)) if abs(R[i]) > max(map(abs, R[200:])) * 0.5), -1)
        here = abs(tl - want) < 80 and abs(tr - want * share) < 80
        ok &= here
        rows.append(f'TIME {time} at {bpm} BPM: left {tl / 44.1:.1f} ms (want {want / 44.1:.1f}), right {tr / 44.1:.1f} ms (want {share * want / 44.1:.1f})')
    g.check("echo: the repeats land where TIME's note says, both sides together, at every tempo", ok, '; '.join(rows))
    half = time_law(3) * 13430
    a, b = (impulse(host, work, 1.0, TIME=3, FDBK=40, REV=0, DLY=127, DCY=0, LCUT=0, DAMP=0, WIDE=w) for w in (0, 127))
    g.check('echo: the echoes are mono, whatever WIDE says', a[0] == a[1] and b == a,
            f'{sum(x != y for x, y in zip(a[0], a[1]))} samples differ between left and right, {sum(x != y for x, y in zip(a[0], b[0]))} between WIDE 0 and 127')
    # and what a slow tape cannot hold must not fold down at full level
    blocks = WARM + int(2.0 * 44100 / FR)
    high = write_raw(work / 'high.raw', [(0.25 * math.sin(2 * math.pi * 8000 * i / 44100),) * 2 for i in range(blocks * FR)])
    host.tempo = 71                             # 1/4. at 71 BPM: 1268 ms, the tape near its slowest
    _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(TIME=5, FDBK=0, REV=0, DLY=127, DCY=0, LCUT=0, DAMP=0, WIDE=127))], blocks, [high], wet=True)
    host.tempo = 120
    x = o[1::2][-17640:]
    db = rms_db(x, 0, len(x)) - rms_db([0.25 * FS * math.sin(2 * math.pi * 8000 * i / 44100) for i in range(17640)], 0, 17640)
    g.check('echo: an 8 kHz tone at the slowest tape comes out at least 12 dB down', db < -12, f'{db:.1f} dB')
    # a slowing tape must keep a held tone a tone: a 440 Hz at the speeds between full and half
    blocks = WARM + int(2.2 * 44100 / FR)
    tone = write_raw(work / 'tape.raw', [(0.25 * math.sin(2 * math.pi * 440 * i / 44100),) * 2 for i in range(blocks * FR)])
    w, rows, clean = 2 * math.pi * 440 / 44100, [], True
    for time, bpm in ((4, 75), (4, 64), (5, 150), (5, 115), (5, 71)):   # full speed to the slowest
        host.tempo = bpm
        _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(TIME=time, FDBK=0, REV=0, DLY=127, DCY=0, LCUT=0, DAMP=0, WIDE=127))], blocks, [tone], wet=True)
        x = o[1::2][-26460:]
        s_, c_ = (2 * sum(a * f(w * i) for i, a in enumerate(x)) / len(x) for f in (math.sin, math.cos))
        left = sum((a - s_ * math.sin(w * i) - c_ * math.cos(w * i)) ** 2 for i, a in enumerate(x))
        db = 10 * math.log10(max(left, 1e-9) / sum(a * a for a in x))
        clean &= db < -35
        host.tempo = 120
        rows.append(f'TIME {time} at {bpm} BPM: {db:.0f} dB')
    g.check('echo: the slowing tape keeps a held 440 Hz clean', clean, ', '.join(rows))
    L, R = impulse(host, work, 3.6, TIME=3, FDBK=80, REV=0, DLY=127, DCY=0, LCUT=0, DAMP=0, WIDE=127)
    peaks = [max(map(abs, (R if k % 2 else L)[int(2 * k * half) - 60:int(2 * k * half) + 60])) for k in range(1, 7)]
    g.check('echo: each repeat is quieter than the one before',
            all(a > b for a, b in zip(peaks, peaks[1:])) and peaks[-1] > 0, ' '.join(f'{20 * math.log10(max(a, 1) / FS):.1f}' for a in peaks) + ' dBFS')


def t_to(L, R, drop):
    """seconds until the 50 ms RMS stays below its peak by drop dB"""
    w = 2205
    env = [rms_db(L, i, i + w) for i in range(0, len(L) - w, w)]
    peak = max(env)
    last = max((k for k, v in enumerate(env) if v > peak - drop), default=0)
    return (last + 1) * w / 44100, peak


def gate_hall(g, host, work):
    base = dict(DLY=0, FDBK=0)
    t = {}
    for label, kw in (('short', dict(DCY=30)), ('long', dict(DCY=110))):
        L, R = impulse(host, work, 14.0, **base, **kw)
        t[label], peak = t_to(L, R, 30)
        t[label + ' peak'] = peak
    g.check('hall: higher DCY rings longer', t['short'] < t['long'],
            f"-30 dB after: DCY 30 {t['short']:.2f} s, DCY 110 {t['long']:.2f} s; peak {t['long peak']:.1f} dBFS")
    L, R = impulse(host, work, 2.0, **base, DCY=110, WIDE=127)  # the tank itself, at full width
    a, b = 4410, 44100
    dot = sum(x * y for x, y in zip(L[a:b], R[a:b]))
    nl = math.sqrt(sum(x * x for x in L[a:b]) * sum(y * y for y in R[a:b])) or 1
    g.check('hall: left and right are decorrelated', abs(dot / nl) < 0.4, f'correlation {dot / nl:+.3f}')


def gate_feedback(g, host, work):
    blocks = WARM + int(30 * 44100 / FR)
    burst = int(1.0 * 44100)
    rnd = random.Random(5)
    level = 10 ** (-12 / 20)
    sig = [(rnd.uniform(-level, level), rnd.uniform(-level, level)) if WARM * FR <= i < WARM * FR + burst else (0.0, 0.0)
           for i in range(blocks * FR)]
    inp = write_raw(work / 'fb.raw', sig)
    for label, kw in (('the echoes alone: FDBK 110, DAMP 0', dict(FDBK=110, DAMP=0, REV=0, DLY=127, TIME=5)),
                      ('the hall alone: DCY 127, DAMP 0', dict(DCY=127, DAMP=0, REV=127, DLY=0)),
                      ('and full drift', dict(FDBK=110, DCY=127, DAMP=0, REV=127, DLY=127, TIME=0))):
        _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(**kw))], blocks, [inp], wet=True)
        o = o[(WARM * FR + burst) * 2:]
        n = len(o)
        early = rms_db(o, 0, 44100)
        late = rms_db(o, n - 88200, n)
        limited = sum(1 for v in o if abs(v) >= FS)
        g.check(f'feedback: {label} decays', late < early - 20 and limited == 0,
                f'{early:.1f} dBFS after the burst, {late:.1f} dBFS at the end of 29 s, {limited} samples on the limit')
    # above 110, on purpose, the repeats ring on for minutes: they must never grow or reach the limit
    # Repeats at 1/16 (it was 1/32) ringing into the hall at DCY 127, all four knobs at the top, touch the limit for moments:
    # the user heard nothing of it on the unit and approved it (2026-12-03), so there only growth fails.
    for label, kw, touch in (('FDBK 127, DAMP 0', dict(FDBK=127, DAMP=0, REV=0, DLY=127, TIME=5), False),
                             ('FDBK 127 into the hall at DCY 127', dict(FDBK=127, DCY=127, DAMP=0, REV=127, DLY=127, TIME=0), True)):
        _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(**kw))], blocks, [inp], wet=True)
        o = o[(WARM * FR + burst) * 2:]
        n = len(o)
        early = rms_db(o, 0, 44100)
        late = rms_db(o, n - 88200, n)
        limited = sum(1 for v in o if abs(v) >= FS)
        g.check(f'feedback: {label} rings on, never grows', late <= early + 1 and (touch or limited == 0),
                f'{early:.1f} dBFS after the burst, {late:.1f} dBFS at the end of 29 s, {limited} samples on the limit')


def gate_sends(g, host, work):
    """DLY 0 has no echoes and REV 0 no hall, exactly: renders with the other side's knobs changed are identical."""
    blocks = WARM + 900
    inp = write_raw(work / 'b.raw', noise(blocks * FR, 0.25, 31))
    for label, sends, kw in (('DLY 0 has no echoes', dict(REV=127, DLY=0), dict(TIME=0, FDBK=127)),
                             ('REV 0 has no hall', dict(REV=0, DLY=127), dict(DCY=127))):
        _, (a,) = host.run([dict(core=0, pos=0, knobs=knobs(**sends))], blocks, [inp])
        _, (b,) = host.run([dict(core=0, pos=0, knobs=knobs(**sends, **kw))], blocks, [inp])
        g.check(f'sends: {label}', a == b,
                f'{sum(x != y for x, y in zip(a, b))} of {len(a)} words change with {" and ".join(kw)}')


def gate_ringout(g, host, work):
    """REV and DLY are sends: turned to 0 as a burst ends, the hall and the repeats ring out as if held."""
    blocks = WARM + int(3.0 * 44100 / FR)
    stop = WARM + int(0.5 * 44100 / FR)
    sig = [v if WARM * FR <= i < stop * FR else (0.0, 0.0) for i, v in enumerate(noise(blocks * FR, 0.25, 41))]
    inp = write_raw(work / 'ro.raw', sig)
    for name, held in (('REV', dict(REV=127, DLY=0, DCY=110)), ('DLY', dict(DLY=127, REV=0, FDBK=90, TIME=3))):
        pf = work / f'ro_{name}.csv'
        rows = [[0, *knobs(**held)], [stop, *knobs(**{**held, name: 0})]]
        pf.write_text(''.join(','.join(map(str, r)) + chr(10) for r in rows))
        _, (a,) = host.run([dict(core=0, pos=0, knobs=knobs(**held))], blocks, [inp], wet=True)
        _, (b,) = host.run([dict(core=0, pos=0, knobs=knobs(**held), paramfile=pf)], blocks, [inp], wet=True)
        lo, hi = (stop * FR + 4410) * 2, len(a)
        ta, tb = rms_db(a, lo, hi), rms_db(b, lo, hi)
        g.check(f'ringout: {name} down to 0 lets its tail ring out', tb > -70 and abs(ta - tb) < 1.0,
                f'tail after the send closed {tb:.1f} dBFS, held open {ta:.1f} dBFS')


def gate_drift(g, host, work):
    def tail(later):
        at = WARM + later
        blocks = at + int(2.0 * 44100 / FR)
        sig = [(0.0, 0.0)] * (blocks * FR)
        sig[at * FR] = (0.5, 0.5)
        inp = write_raw(work / 'drift.raw', sig)
        _, (out,) = host.run([dict(core=0, pos=0, knobs=knobs(REV=127, DLY=0, DCY=110))], blocks, [inp], wet=True)
        return out[0::2][at * FR:]
    L0, L1 = tail(0), tail(int(44100 / FR))
    diff = [a - b for a, b in zip(L0, L1)]
    g.check('drift: the tail of an impulse a second later differs', rms_db(diff, 22050, 88200) > rms_db(L0, 22050, 88200) - 20,
            f'tail {rms_db(L0, 22050, 88200):.1f} dBFS, difference {rms_db(diff, 22050, 88200):.1f} dBFS')
    # A held sine at the defaults. A slow sweep moves the hall's resonances across it, so the level
    # moves; the limit is a judgement, set after E-Verb's steady tone and 20 dB of audible pumping. With the drift
    # held at DRFT 25 and RATE 40 it moves about 15 dB, which the user heard on the unit as no pumping and
    # approved as the limit (2026-12-03).
    blocks = WARM + int(16 * 44100 / FR)
    for hz in (440, 523.25, 1500):
        tone = write_raw(work / 'dr.raw', [(0.25 * math.sin(2 * math.pi * hz * i / 44100),) * 2 for i in range(blocks * FR)])
        _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(REV=127, DLY=0))], blocks, [tone], wet=True)
        L = o[0::2]
        env = [rms_db(L, i, i + 22050) for i in range(WARM * FR + 88200, len(L) - 22050, 22050)]
        g.check(f'drift: a held {hz} Hz at the defaults stays within 16 dB', max(env) - min(env) < 16,
                f'{min(env):.1f} to {max(env):.1f} dBFS over {len(env) / 2:.0f} s')


def gate_fx(g, host, work):
    """BLUR turned to 127 as a burst ends, FDBK 110, DCY 110 and both sends open, never grows and never reaches the limit."""
    blocks = WARM + int(10 * 44100 / FR)
    burst = 22050
    sig = noise(burst, 0.3, 5)
    full = [(0.0, 0.0)] * (WARM * FR) + sig + [(0.0, 0.0)] * (blocks * FR - WARM * FR - burst)
    inp = write_raw(work / 'fx.raw', full)
    k = NAMES.index('BLUR')
    on = WARM + burst // FR
    kw = dict(REV=127, DLY=127, FDBK=110, DCY=110, TIME=3)
    _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(**kw))], blocks, [inp], ('-sched', f'{on}:0:{k}=127'))
    o = o[(WARM * FR + burst) * 2:]
    n = len(o)
    early = rms_db(o, 0, 44100)
    late = rms_db(o, n - 88200, n)
    limited = sum(1 for x in o if abs(x) >= FS)
    g.check('fx: BLUR at 127 never grows', late <= early + 1 and limited == 0,
            f'{early:.1f} dBFS after the burst, {late:.1f} dBFS after 8 s, {limited} samples on the limit')


def gate_idle(g, host, work):
    blocks = WARM + int(40 * 44100 / FR)
    burst = 44100
    sig = noise(burst, 0.3, 11)
    full = [(0.0, 0.0)] * (WARM * FR) + sig + [(0.0, 0.0)] * (blocks * FR - WARM * FR - burst)
    inp = write_raw(work / 'idle.raw', full)
    _, (o,) = host.run([dict(core=0, pos=0)], blocks, [inp])
    tail = o[-88200:]
    peak = max(abs(v) for v in tail)
    g.check('idle: settles after a burst', peak < FS * 10 ** (-90 / 20), f'last second peaks at {peak} LSB ({20 * math.log10(max(peak, 1) / FS):.1f} dBFS)')


def gate_isolation(g, host, work):
    blocks = 1600
    insts = [dict(core=c, pos=p, knobs=knobs(TIME=(3 * p + c) % 6, DCY=127 - 15 * p, REV=100, DLY=100, FDBK=90))
             for c in (0, 1) for p in range(4)]
    inputs = [write_raw(work / f'iso_{k}.raw', noise(blocks * FR, 0.4, 100 + k)) for k in range(8)]
    extra = ('-guard', '0x4000', '-guard-shared', '-dirty', '0x5a')
    text, outs = host.run(insts, blocks, inputs, extra)
    rows = re.findall(r'instance (\d+): \d+ non-zero output samples, (\d+) stray write regions, (\d+) CLOBBERING', text)
    strays, clob = sum(int(s) for _, s, _ in rows), sum(int(c) for _, _, c in rows)
    g.check('isolation: eight instances under guard and dirty', len(rows) == 8 and strays == 0 and clob == 0,
            f'{len(rows)} instances guarded, {strays} stray regions, {clob} clobbers')
    same = 0
    for k, inst in enumerate(insts):
        _, (alone,) = host.run([inst], blocks, [inputs[k]], extra)
        same += alone == outs[k]
    g.check('isolation: each instance alone renders bit-identically', same == 8, f'{same} of 8 identical')


def gate_stress(g, host, work):
    """Eight instances, four a core, every parameter word new every block (an LFO or a lock on each), 2 s of loud
    and hard stems and a 2 s tail, a trig split of 3 frames, under -guard and -dirty: no hang, no stray write, no clobber."""
    blocks = 2 * int(2 * 44100 / FR)
    live = blocks // 2 * FR
    rnd = random.Random(9)
    stems = [
        [((rnd.random() * 2 - 1) * 0.9 * math.exp(-(i % 11025) / 1500),) * 2 for i in range(live)],
        [(0.99 if (i // 110) % 2 else -0.99,) * 2 for i in range(live)],
        [(0.9 * math.sin(2 * math.pi * 20 * 1000 ** (i / live) * i / 44100),) * 2 for i in range(live)],
        [(rnd.random() * 2 - 1, rnd.random() * 2 - 1) for i in range(live)],
        [(0.99 if i % 4410 == 0 else 0.0,) * 2 for i in range(live)],
        [(0.99 if (i // 8820) % 2 else -0.99,) * 2 for i in range(live)],
        [(0.0, 0.0)] * live,
        [(0.3 * sum(math.sin(2 * math.pi * f * i / 44100) for f in (220, 277.2, 329.6)),) * 2 for i in range(live)],
    ]
    inputs = [write_raw(work / f'st_{k}.raw', st + [(0.0, 0.0)] * (blocks * FR - live)) for k, st in enumerate(stems)]
    insts = [dict(core=k // 4, pos=k % 4, paramfile=moving_file(work / f'st_{k}.csv', blocks, 11 + k, step=1)) for k in range(8)]
    text, _ = host.run(insts, blocks, inputs, ('-guard', '0x4000', '-guard-shared', '-dirty', '0x5a', '-split', '3'))
    rows = re.findall(r'instance (\d+): \d+ non-zero output samples, (\d+) stray write regions, (\d+) CLOBBERING', text)
    strays, clob = sum(int(s) for _, s, _ in rows), sum(int(c) for _, _, c in rows)
    g.check('stress: eight instances, every knob new every block, loud stems, guard and dirty', len(rows) == 8 and strays == 0 and clob == 0,
            f'{len(rows)} instances guarded, {strays} stray regions, {clob} clobbers, {blocks} blocks, no hang')


def gate_garbage(g, host, work):
    import verify_dirtystate as vd
    blocks = 600
    silent = write_raw(work / 'g_silent.raw', [(0.0, 0.0)] * (blocks * FR))
    quiet = True
    for fill in vd.FILLS:
        mems = {c: vd.mem_with_fill(host.mems[c], fill, work / f'fill_{fill:06x}_{c}.mem', 2) for c in (0, 1)}
        for kn in (knobs(), knobs(DCY=127, REV=127, FDBK=127, DLY=127)):
            _, (o,) = host.run([dict(core=0, pos=0, knobs=kn)], blocks, [silent], ('-dirty', '0x5a'), mems=mems)
            quiet &= not any(o)
    g.check('garbage: from a garbage block, silence in is silence out', quiet, f'{len(vd.FILLS)} fills x 2 knob sets, Y dirty too')


# verify_knob_clicks.py's census, copied: importing it selects the rig fixture, which this
# module's private image does not carry. Same tone, windows, metric and limits.
KC_J1, KC_J2, KC_S0, KC_END = 1500, 2000, 2500, 3000
KC_LO, KC_HI = 20, 110
KC_STEP_LIMIT, KC_MARGIN = -70.0, 6.0
KC_WINDOWS = (('up', KC_J1, KC_J2), ('down', KC_J2, KC_S0), ('turn', KC_S0, KC_END))


def kc_step_db(x, b0, b1):
    e = [0.0] * FR
    for n in range(b0 * FR, b1 * FR):
        a, b, c, d = x[n - 2], x[n - 1], x[n], x[n + 1]
        if max(abs(a), abs(b), abs(c), abs(d)) >= 0.9999:
            continue
        v = d - 3 * c + 3 * b - a
        e[n % FR] += v * v
    med = statistics.median(e)
    spread = 1.4826 * statistics.median(abs(v - med) for v in e)
    return max(-140.0, 10 * math.log10(max(max(e) - med - 3 * spread, 1e-30) / (6 * (b1 - b0))))


def gate_zipper(g, host, work):
    blocks = KC_END + 2 + WARM
    tone = write_raw(work / 'z.raw', [((0.3 * math.sin(2 * math.pi * 438.75 * (i - WARM * FR) / 44100),) * 2
                                      if i >= WARM * FR else (0.0, 0.0)) for i in range(blocks * FR)])
    flagged, rows = [], []
    for k, name in enumerate(NAMES):
        if not name or name == 'TIME' or MOD.params[k].count != 128:
            continue                            # TIME's notes are zones, no sweep to zip

        def render(at, sched=None):
            kw = dict(REV=100, DLY=100)
            kw[name] = at
            _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(**kw))], blocks, [tone], ('-sched', sched) if sched else ())
            return [[v / FS for v in o[0::2][WARM * FR:]], [v / FS for v in o[1::2][WARM * FR:]]]
        ev = [(KC_J1, KC_HI), (KC_J2, KC_LO)] + [(KC_S0 + 2 * j, v) for j, v in enumerate(range(KC_LO + 1, KC_HI + 1))]
        sched = ','.join(f'{b + WARM}:0:{k}={v}' for b, v in ev)
        move, lo, hi = render(KC_LO, sched), render(KC_LO), render(KC_HI)
        res = {w: (max(kc_step_db(v, a, b) for v in move), max(kc_step_db(v, a, b) for v in lo + hi)) for w, a, b in KC_WINDOWS}
        rows.append(f'{name}: ' + ' '.join(f'{w} {m:.0f}/{s:.0f}' for w, (m, s) in res.items()))
        if any(m > KC_STEP_LIMIT and m > s + KC_MARGIN for m, s in res.values()):
            flagged.append(name)
    for r in rows:
        print('        ' + r)
    g.check('zipper: no block-rate step on any continuous knob', not flagged, f'flagged {flagged or "none"}')


def gate_splits(g, host, work):
    blocks = WARM + 2000
    tone = write_raw(work / 's.raw', noise(blocks * FR, 0.2, 21))
    _, (a,) = host.run([dict(core=0, pos=0)], blocks, [tone])
    worst = 0.0
    for split in (1, 7, 8, 15):
        _, (b,) = host.run([dict(core=0, pos=0)], blocks, [tone], ('-split', str(split)))
        n = len(a)
        worst = max(worst, abs(rms_db(a, n // 2, n) - rms_db(b, n // 2, n)))
    g.check('splits: a trig split in every block keeps the level', worst < 0.5, f'worst {worst:.2f} dB at splits 1, 7, 8 and 15')


def gate_window(g, host, work):
    blocks = 5000
    rnd = random.Random(696)
    loud = write_raw(work / 'w.raw', [(rnd.uniform(-0.9, 0.9), rnd.uniform(-0.9, 0.9)) for _ in range(blocks * FR)])
    lo, hi = SC_WINDOW
    rows, ok = [], True
    for core in (0, 1):
        inst = dict(core=core, pos=2, knobs=knobs(TIME=5, DCY=127, REV=127, DLY=127, FDBK=127))
        text, (plain,) = host.run([inst], blocks, [loud])
        base = int(re.search(r'base = Y:0x([0-9a-f]+)', text).group(1), 16)
        mark = ','.join('%x=%x' % (base + o, 0x5a5a5a) for o in range(lo, hi))
        dump = work / 'w.bin'
        _, (marked,) = host.run([inst], blocks, [loud], ('-pokey', mark, '-dumpcore', str(core), '-dumpy', '%x,%x,%s' % (base + lo, base + hi, dump)))
        words = [w & 0xffffff for w in struct.unpack('<%dI' % (hi - lo), dump.read_bytes())]
        dump.unlink()
        written = sum(w != 0x5a5a5a for w in words)
        ok &= written == 0 and marked == plain
        rows.append(f'core {core}: {written} of {hi - lo} window words written, output {"unchanged" if marked == plain else "CHANGED"} with the window filled')
    g.check("window: Sidechain Compressor's key window is never written or read", ok, '; '.join(rows))


def write_wav(path, inter, rate=44100):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(3)
        w.setframerate(rate)
        w.writeframes(b''.join(struct.pack('<i', v << 0)[:3] for v in inter))


def render_wavs(host, work, out):
    """Original test material only: a plucked decaying chord and clicks, synthesised here."""
    out.mkdir(parents=True, exist_ok=True)
    seconds = 16
    blocks = WARM + seconds * 44100 // FR
    sig = [[0.0, 0.0] for _ in range(blocks * FR)]
    start = WARM * FR
    notes = (110.0, 164.81, 220.0, 277.18, 329.63)
    for hit in (0, 44100 * 2):
        for k, f in enumerate(notes):
            for i in range(int(0.9 * 44100)):
                s = 0.10 * math.exp(-i / 9000) * (math.sin(2 * math.pi * f * i / 44100) + 0.4 * math.sin(4 * math.pi * f * i / 44100))
                sig[start + hit + i + k * 700][0] += s
                sig[start + hit + i + k * 700][1] += s
    for i in range(int(44100 * 0.04)):
        s = 0.4 * math.exp(-i / 300) * math.sin(2 * math.pi * 1200 * i / 44100)
        sig[start + 44100 * 5 + i][0] += s
        sig[start + 44100 * 5 + i][1] += s
    inp = write_raw(work / 'listen.raw', [tuple(x) for x in sig])
    write_wav(out / '00-dry.wav', read_raw(inp)[start * 2:])
    presets = (('01-defaults', {}),
               ('02-deep-hall', dict(DCY=118, REV=110, DLY=40, DAMP=45)),
               ('03-echoes-into-hall', dict(TIME=5, FDBK=90, DCY=100, REV=80, DLY=110)),
               ('04-long-wide', dict(DCY=124, REV=120, DLY=80, DAMP=30)))
    for name, kw in presets:
        _, (o,) = host.run([dict(core=0, pos=0, knobs=knobs(**kw))], blocks, [inp])
        write_wav(out / f'{name}.wav', o[start * 2:])
        print(f'  wrote {name}.wav, peak {20 * math.log10(max(max(abs(v) for v in o), 1) / FS):.1f} dBFS, knobs {kw or "defaults"}')


def main():
    import send_probe
    g = Gates()
    print('== echohall: render gates (dsp_host, private image; not hardware)')
    gate_source(g)
    with tempfile.TemporaryDirectory(prefix='echohall-verify.') as tmp:
        work = pathlib.Path(tmp)
        try:
            image, log = build_image(work)
        except (SystemExit, AssertionError) as error:
            g.check('placement: the image builds', False, str(error))
            return 1
        for line in log.splitlines():
            if 'ECHOHALL' in line:
                print('   ', line.strip()[:150])
        mems = {c: send_probe.dump_mem(image, work / f'mem_{t}.mem', t) for c, t in ((0, 'A'), (1, 'B'))}
        host = Host(mems, work)
        if len(sys.argv) > 2 and sys.argv[1] == 'wav':
            render_wavs(host, work, pathlib.Path(sys.argv[2]))
            return 0
        for gate in (gate_dry, gate_echo, gate_hall, gate_feedback, gate_sends, gate_ringout, gate_drift, gate_fx, gate_idle, gate_isolation, gate_stress, gate_garbage,
                     gate_zipper, gate_splits, gate_window):
            gate(g, host, work)
    print(f"== echohall: {'all gates pass' if not g.failed else str(len(g.failed)) + ' failed: ' + ', '.join(g.failed)}")
    return 1 if g.failed else 0


if __name__ == '__main__':
    sys.exit(main())
