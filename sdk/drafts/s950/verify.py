#!/usr/bin/env python3
"""S950's gate: s950_crunch from s950.c compiled for the host.

    python3 -B verify.py            # needs cc; m68k-elf-gcc for the generated-unit check

It checks the engine only. The START and render glue, the page and the machine
list need the base: the emulator or a unit (TESTING.md).
"""
import ctypes
import math
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


class Voice(ctypes.Structure):
    _fields_ = [('l', ctypes.c_int32), ('r', ctypes.c_int32), ('phase', ctypes.c_uint32), ('al', ctypes.c_int32),
                ('ar', ctypes.c_int32), ('count', ctypes.c_uint32), ('ic', ctypes.c_int32 * 12)]


with tempfile.TemporaryDirectory() as tmp:
    so = pathlib.Path(tmp) / 's950.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DS950_HOST', '-o', str(so), str(HERE / 's950.c')], check=True)
    lib = ctypes.CDLL(str(so))

    def crunch(samples, srr, bits, filt=127, voice=None):
        voice = voice or Voice(phase=0x10000)
        a = (ctypes.c_int32 * len(samples))(*samples)
        lib.s950_crunch(ctypes.byref(voice), a, len(samples) // 2, srr, bits, filt)
        return list(a)

    ramp = [((i * 0x01234567) & 0x7fffffff) - 0x40000000 for i in range(64)]
    check('SRR 0, BITS 16, FILT open leaves every sample as it was', crunch(ramp, 0, 12) == ramp)
    out = crunch(ramp, 0, 8)
    check('BITS 12 keeps the top 12 bits', all(v & 0xfffff == 0 for v in out))
    check('BITS 12 rounds to nearest (within half a step)', all(abs(o - i) <= 0x80000 for o, i in zip(out, ramp)))
    check('BITS 4 keeps the top 4 bits', all(v & 0x0fffffff == 0 for v in crunch(ramp, 0, 0)))
    top = crunch([0x7fffffff, -0x80000000], 0, 8)
    check('full scale does not wrap', top[0] > 0 and top[1] == -0x80000000, str(top))
    out = crunch(ramp, 16, 12)  # half the storage rate
    pair = lambda i: [((ramp[4 * i - 2 + c] >> 4) + (ramp[4 * i + c] >> 4)) // 2 << 4 for c in (0, 1)]
    check('SRR 16 holds each stored sample for two frames', all(out[4 * i:4 * i + 2] == out[4 * i + 2:4 * i + 4] for i in range(16)))
    check('SRR 16 stores the average of the two frames it replaces (the input filter)',
          out[:2] == ramp[:2] and all(max(abs(o - e) for o, e in zip(out[4 * i:4 * i + 2], pair(i))) <= 32 for i in range(1, 16)))
    out = crunch(ramp, 127, 12)
    runs = sum(1 for i in range(2, 64, 2) if out[i] != out[i - 2]) + 1
    check('SRR 127 stores about one frame in nine', 3 <= runs <= 4, str(runs))
    for filt in (127, 60):
        v = Voice(phase=0x10000)
        whole = crunch(ramp, 40, 8, filt)
        parts = crunch(ramp[:22], 40, 8, filt, v) + crunch(ramp[22:], 40, 8, filt, v)
        check(f'split into two calls it renders the same (FILT {filt})', whole == parts)
    garbage = Voice(0x5a5a5a5a, 0x5a5a5a5a, 0xa5a5a5a5, 1, 2, 0xa5a5a5a5)
    check('a garbage state takes a sample at once', crunch(ramp, 127, 12, 127, garbage)[:2] == ramp[:2])
    check('out-of-range controls are clamped', crunch(ramp, 255, 255, 255) == crunch(ramp, 127, 12, 127))

    def tone(hz, n=4096, amp=0.5):
        return [int(amp * 0x7fffffff * math.sin(2 * math.pi * hz * (i // 2) / 44100)) for i in range(2 * n)]

    def level(hz, filt):  # dB against the input, left channel, after the filter has settled
        out = crunch(tone(hz), 0, 12, filt)[2048::2]
        rms = lambda x: math.sqrt(sum(v * v for v in x) / len(x))
        return 20 * math.log10(max(rms(out), 1) / rms(tone(hz)[2048::2]))

    fc = lambda filt: 150 * (11000 / 150) ** (filt / 126)
    for filt in (0, 40, 80, 110, 126):
        f = fc(filt)
        check(f'FILT {filt} ({f:.0f} Hz): flat an octave below', abs(level(f / 2, filt)) < 1.0, f'{level(f / 2, filt):.1f} dB')
        check(f'FILT {filt}: about -3 dB at the cutoff', -4.5 < level(f, filt) < -1.5, f'{level(f, filt):.1f} dB')
        if 2 * f < 20000:  # near half the sample rate the response falls faster still
            check(f'FILT {filt}: about -36 dB an octave above', (-42 if 2 * f < 8000 else -70) < level(2 * f, filt) < -30, f'{level(2 * f, filt):.1f} dB')
    st = [v if i % 2 == 0 else -v // 3 for i, v in enumerate(tone(700))]
    both = crunch(st, 20, 8, 70)
    check('a stereo sample filters each channel on its own', both[0::2] == crunch(tone(700), 20, 8, 70)[0::2] and both[1::2] != both[0::2])
    loud = crunch(tone(1000, amp=1.0), 0, 12, 126)
    check('full scale through the filter neither wraps nor loses level', max(loud) > 0x70000000 and min(loud) < -0x70000000
          and all(abs(loud[i] - loud[i - 2]) < 0x30000000 for i in range(2, len(loud))))
    quiet = crunch(tone(100, amp=0.002), 0, 12, 0)[2048::2]
    check('a quiet sound survives the lowest cutoff', max(quiet) - min(quiet) > 0.002 * 0x7fffffff, str(max(quiet) - min(quiet)))
    check('and gets no DC offset', abs(sum(quiet) / len(quiet)) < 0.0002 * 0x7fffffff, str(sum(quiet) / len(quiet)))
    silence = crunch([0] * 8192, 0, 12, 0)
    check('silence stays silent through the filter', max(map(abs, silence)) == 0, str(max(map(abs, silence))))

    # The cyclic stretch: m frames in, n out, a call at a time as the render does.
    class Stretch(ctypes.Structure):
        _fields_ = [('write', ctypes.c_uint32), ('read', ctypes.c_uint32), ('other', ctypes.c_uint32), ('total', ctypes.c_uint32),
                    ('fade', ctypes.c_uint32), ('last', ctypes.c_int16 * 2), ('buf', ctypes.c_int16 * 4096)]
    lib.s950_speed.restype = ctypes.c_uint
    check('STRH 64 is off, 0 half speed, 127 just under double', (lib.s950_speed(64), lib.s950_speed(0), lib.s950_speed(127)) == (4096, 2048, 8191))

    def stretch(speed, seconds=0.5, hz=441.0):
        x = Stretch(); lib.s950_stretch_reset(ctypes.byref(x))
        out, fed, t = [], 0.0, 0
        for _ in range(int(seconds * 44100 / 16)):
            fed += 16 * speed; m = int(fed); fed -= m
            src = [int(0.5 * 0x7fffffff * math.sin(2 * math.pi * hz * ((t + i // 2) / 44100))) for i in range(2 * m)]
            t += m
            buf = (ctypes.c_int32 * 80)(*src)
            lib.s950_stretch(ctypes.byref(x), buf, m, buf, 16)
            out += list(buf[:32:2])
        return out

    def pitch_of(x):  # zero crossings a second
        ups = sum(1 for i in range(1, len(x)) if x[i - 1] < 0 <= x[i])
        return ups * 44100 / len(x)

    for speed in (0.5, 0.75, 1.5, 2.0):
        out = stretch(speed)[4410:]
        check(f'speed {speed}: the pitch stays (441 Hz in, the same out)', abs(pitch_of(out) - 441) < 12, f'{pitch_of(out):.1f} Hz')
        check(f'speed {speed}: full level, no dropouts', max(out) > 0.45 * 0x7fffffff and
              all(max(map(abs, out[i:i + 110])) > 0.3 * 0x7fffffff for i in range(0, len(out) - 110, 110)))
        check(f'speed {speed}: no click at a splice (a step no bigger than twice the tone\'s own)',
              max(abs(out[i] - out[i - 1]) for i in range(1, len(out))) < 2.2 * 0.5 * 0x7fffffff * 2 * math.pi * 441 / 44100 + 0x20000)
    same = stretch(1.0)
    check('speed 1 passes the sound through', pitch_of(same[4410:]) and max(abs(a - b) for a, b in zip(same[64:6000], [int(0.5 * 0x7fffffff * math.sin(2 * math.pi * 441 * i / 44100)) for i in range(64, 6000)])) < 0x20000)
    start = stretch(0.5, seconds=0.05)
    check('a note\'s first frames sound at once when slowed', max(map(abs, start[:64])) > 0)

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('s950_core.s matches s950.c', r.returncode == 0, (r.stdout + r.stderr).strip()[-300:])
else:
    print('[SKIP] s950_core.s regeneration: m68k-elf-gcc not on PATH')

sys.exit(1 if failed else 0)
