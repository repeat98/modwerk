"""DSP regression, sound comparisons and instruction counts. No OS image."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np

from audition import BEAT, EDGE, PRE, SWEEPS, read
from bench import Bench, RATE, Q, SDK, gate, current, db, patch, rms, sequence
from engine import rewrite


def compare(bench, model):
    k = patch(model, fixed=1)
    muted = sequence(16*32, [], k)
    hit = sequence(BEAT, [(0, k)])
    print(f'{model} — instructions per sample. Mean, peak, tail (200–500 ms), idle')
    clips = {}
    for key in bench.engines:
        silence, idle = bench.render(key, muted)
        assert not silence.any()
        x, m = bench.render(key, hit)
        clips[key] = x
        print(f'{key:10s} {m.mean():6.2f} {m.max():6.2f} {m[552:1378].mean():6.2f} {idle.mean():6.2f}')
        if key != 'current':
            assert m.mean() < 95 and m.max() < 165 and idle.max() < 4
    assert np.array_equal(clips['rewrite'], clips['direct'])
    a, b = clips['current'], clips['rewrite']
    delay = 96 if model == 909 else 0
    assert 0.1 < abs(b).max() < .9
    for start, end in [(0, 1103), (1103, 33075)]:
        ref, test = a[start:end], b[start+delay:end+delay]
        residual = db(rms(ref-test) / rms(ref))
        print(f'  samples {start}..{end-1} difference {residual:.2f} dB')
        assert residual < (-60 if model == 808 else (-16 if not start else -48))

    # Exercise all offset splits, including a new hit during the 909 rise.
    # An opening must move by the exact offset including at boundaries 96/112/144.
    events = [(n*1024+n, k) for n in range(16)]
    blocks = sequence(16384, events)
    x, _ = bench.render('rewrite', blocks, seed=0x5a5a5a)
    y, _ = bench.render('rewrite', blocks, seed=0x3c96e1)
    assert np.array_equal(x, y)
    for i, _ in events:
        if model == 909:
            assert np.argmin(np.diff(x[i:i+200])) == EDGE
        else:
            assert abs(x[i]-x[i-1]) > .01
    for i in range(16):
        events.extend([(16384 + i*48 + i, k), (16384 + i*48 + 31, k)])
    rolls = sequence(19000, events)
    x, _ = bench.render('rewrite', rolls)
    assert np.array_equal(x, bench.render('direct', rolls)[0])

    # Attack extremes and a strongly coloured voice, including filter bypass.
    for index in (0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11):
        cases = []
        for v in (0, 127 if index != 7 else 1):
            knobs = list(k)
            knobs[index] = v
            cases.extend(sequence(2048, [(15, knobs)]))
        result, _ = bench.render('rewrite', cases)
        assert np.any(result) and np.isfinite(result).all() and abs(result).max() <= 1
        if index != 7:
            assert not np.array_equal(result[:2048], result[2048:])

    # Sweep the entire range under retrigger, no static control assumptions.
    moves = []
    for i in range(2048):
        v = (i // 8) % 256
        v = min(v, 255-v)
        moves.append((*patch(model, pitch=v, decay=127-v, tune=v, attack=127-v, depth=v,
                             sat=v, low=127-v, high=v, lpf=127-v), i//128 if i % 128 == 0 else -1))
    for key in ('current', 'rewrite'):
        signal, m = bench.render(key, moves)
        assert .01 < rms(signal) < .9
        print(f'  moving, mixer in use, {key}: {m.mean():.2f} mean, {m.max():.2f} peak')
    # Give the bare build the same pitch, sweep, Attack, accent and decay changes.
    neutral = [(*row[:5], 0, *row[6:9], 64, 64, 127, row[12]) for row in moves]
    dry, m = bench.render('direct', neutral)
    assert np.array_equal(dry, bench.render('rewrite', neutral)[0])
    print(f'  moving, direct: {m.mean():.2f} mean, {m.max():.2f} peak')
    # A short voice must really go to zero, then start again after a gap.
    short = patch(model, decay=0, fixed=1)
    events = [(0, short), (RATE, short)]
    for key in ('rewrite', 'direct'):
        x, m = bench.render(key, sequence(2*RATE, events))
        assert not x[30000:RATE].any() and not x[-4000:].any()
        assert m[-1] < 4 and rms(x[RATE:RATE+1000]) > .05
    # FIXD must repeat after rest, while free strikes vary. Use block-aligned
    # spacing here so both hits encounter the same control update times.
    spacing = 44160
    fixed, _ = bench.render('rewrite', sequence(2*spacing, [(0, short), (spacing, short)]))
    assert np.array_equal(fixed[:spacing], fixed[spacing:])
    free = patch(model, decay=0, fixed=0)
    y, _ = bench.render('rewrite', sequence(2*RATE, [(0, free), (RATE, free)]))
    assert rms(y[:3000] - y[RATE:RATE+3000]) > 1e-5


def transients(bench):
    # Compare retriggered tails at every split. A future accent must not leak
    # backwards into the old kick, even by a single sample.
    old = patch(909, decay=96, accent=72, tune=80, attack=88, fixed=1)
    events = [(0, old)]
    for i in range(16):
        events.append(((i+1)*4096 + i, patch(909, decay=96, accent=40 if i % 2 else 95,
                                             tune=80, attack=88, fixed=1)))
    blocks = sequence(17*4096, events)
    x, _ = bench.render('rewrite', blocks)
    # Start each pair from identical history. Earlier retriggers would
    # otherwise change the filter state we are comparing.
    base = sequence(4096, [(0, old)])
    uninterrupted, _ = bench.render('rewrite', base)
    for i in range(16):
        alternate = list(base)
        alternate[200] = (*events[i+1][1], i)
        struck, _ = bench.render('rewrite', alternate)
        np.testing.assert_array_equal(struck[:3200+i], uninterrupted[:3200+i])
        j = events[i+1][0]
        assert abs(x[j]-x[j-1]) < 2/Q
        assert np.argmin(np.diff(x[j:j+180])) == EDGE
    for tune in (0, 127):
        for attack in (0, 127):
            k = patch(909, tune=tune, attack=attack, accent=72, fixed=1)
            y, _ = bench.render('rewrite', sequence(512, [(0, k)]))
            assert -.01 < y[96]-y[95] < 0
            assert np.argmin(np.diff(y[:180])) == EDGE
    print('909 accents stayed on their side of all 16 splits. Rise joins descend at all four endpoints.')

    bench.add('soft', lambda: rewrite(soft=True))
    for tone, attack in ((80, 64), (100, 96), (127, 127)):
        k = patch(808, tune=tone, attack=attack, fixed=1)
        events = [(i*1024+i, k) for i in range(16)]
        blocks = sequence(16384, events)
        original, _ = bench.render('rewrite', blocks)
        soft, _ = bench.render('soft', blocks)
        unchanged = np.ones(len(original), dtype=bool)
        for pos, _ in events:
            unchanged[pos:pos+11] = False
            last = soft[pos-1] if pos else 0
            assert abs(soft[pos]-last) < .04*abs(original[pos]-last) + 2/Q
        np.testing.assert_array_equal(soft[unchanged], original[unchanged])
    print('808 option changes only the first 11 samples at neutral settings.')


def reference(bench, path):
    import zipfile
    from scipy.signal import butter, sosfilt
    with zipfile.ZipFile(path) as f:
        hits = {name: read(f, name) for name, _, _ in SWEEPS}
    edge = PRE + EDGE
    band = butter(3, [2000, 8000], fs=RATE, btype='bandpass', output='sos')

    def click_level(signal):
        return db(rms(sosfilt(band, signal[:edge+66])[edge-66:]))

    tail = slice(edge+5733, edge+22050)
    ref = np.median([rms(r[tail]) for r in hits['Attack']])
    for name in ('current', 'rewrite'):
        offset = PRE + (96 if name == 'current' else 0)
        def synthetic(tune, attack):
            k = patch(tune=tune, attack=attack, fixed=1, accent=72)
            return bench.render(name, sequence(BEAT, [(offset, k)]))[0]
        scale = ref / rms(synthetic(0, 0)[tail])
        for sweep, tune, attack in SWEEPS:
            group = hits[sweep][-4:] if tune or attack else hits[sweep][1:7]
            target = np.median(group, axis=0)
            voice = scale * synthetic(tune, attack)
            step = abs(np.diff(voice[edge-9:edge+27])).max()
            recorded = np.median(abs(np.diff(group[:, edge-9:edge+27])).max(axis=1))
            level_error = click_level(voice) - np.median([click_level(hit) for hit in group])
            if name == 'rewrite':
                assert abs(step-recorded) < .007 and abs(level_error) < .5
            print(f'{name:8} {tune:3}/{attack:3} step {step:.4f} vs {recorded:.4f} '
                  f'2–8 kHz {level_error:+.2f} dB', end='')
            for section in (slice(PRE, PRE+96), slice(edge, edge+1103)):
                r, v = target[section], voice[section]
                residual = db(rms(r-v) / rms(r))
                if name == 'rewrite':
                    assert residual < (-8 if section.start == PRE else -18)
                print(f'  {residual:6.2f} dB', end='')
            print()


def isolation(bench):
    """Match eight concurrent outputs with the dedicated source host."""
    # dsp_host passes r7 instead of the source ABI's r5. Transport a clean
    # 13-word source record through the first half of each synthetic buffer.
    wrapper = """
init:
        move    #>$ffffff,m5
        move    #>$ffffff,m1
        move    r7,r5
        bra     zq02
proc:
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    r7,r5
        move    r0,r1
        lua     (r5+$30),r6
        do      #$d,copied
        move    x:(r1)+,x0
        move    x0,x:(r6)+
copied:
        lua     (r5+$30),r6
        bra     zq01
"""
    source, data = rewrite()
    asm = gate.assemble(wrapper + source, bench.work, name='tracks')
    assert not gate.trap_problems(asm, forms=None)
    records = []
    for line in data.splitlines():
        _, addr, *words = line.split()
        records.append((gate.X, int(addr, 16), [int(word, 16) for word in words]))
    image = asm.image(extra=records)
    instances, expected = [], []
    for i in range(8):
        k = patch(808 if i % 2 else 909, pitch=40+i*7, tune=i*17, fixed=i//4,
                  attack=127-11*i, sat=(i % 4)*20)
        blocks = sequence(8192, [(j*512 + j, k) for j in range(16)])
        solo, _ = bench.render('rewrite', blocks)
        expected.append(solo * Q)
        packet = [v for row in blocks for v in (*row, *([0]*19))]
        instances.append(gate.Instance(packet[::2], packet[1::2], knobs=[0]*12, core=i//4))
    both = gate.run(asm, instances, image=image, dirty=0x65a55a, guard=True, extra=('-audio', 0))
    assert set(both.meters) == {0, 1} and not any(both.stray + both.clobbers), both.stdout[-1200:]
    for (left, right), solo in zip(both.outputs, expected):
        assert left == right
        np.testing.assert_array_equal(left, solo)
    print(f'Eight simultaneous voices matched solo. Peak per core including adapter {both.meters}')


def packaged(bench):
    """The engine as its USB package carries it (glue, initial X words, relocated), called at the source site for four
    tracks of one core: every track must match the bare voice, from the package's X words alone."""
    adapters = SDK / 'machines/octatrack/module-adapters'
    sys.path[:0] = [str(adapters), str(SDK / 'machines/octatrack/elekloader')]
    os.environ.setdefault('ELEKLOADER_DSP_ASM', str(gate.tool('dsp_asm')))
    import dsp_packages
    import hook_engines
    vendor, native = gate.tool('dsp_asm').parents[3], bench.work / 'package-host'
    libs = [vendor / 'build/source' / x for x in
            ('dsp56kEmu/libdsp56kEmu.a', 'dsp56kBase/libdsp56kBase.a', 'asmjit/libasmjit.a', 'vtuneSdk/libvtuneSdk.a')]
    subprocess.run(['c++', '-std=c++17', '-O2', '-w', '-DDSP56300_DEBUGGER=0', '-DASMJIT_STATIC', f'-I{vendor}/source',
                    f'-I{vendor}/source/asmjit/src', SDK / 'tests/resident_engines_native.cpp', *filter(Path.is_file, libs),
                    '-lpthread', '-ldl', '-o', native], check=True)
    unit = hook_engines.analog_engine(SDK / 'octabam', str(bench.work), dsp_packages.assemble)
    base, stock, record = 0x1c01, 0x426, 0x5000
    steps = [f'P {base+i} {w}' for i, w in enumerate(hook_engines.placed(unit, base, stock))]
    steps += [f'X {unit["address"]+i} {w}' for i, w in enumerate(unit['init'])]
    tracks = []
    for i in range(4):
        k = patch(808 if i % 2 else 909, pitch=40+i*7, tune=i*40, fixed=i//2, attack=127-30*i, sat=(i//2)*70)
        tracks.append(sequence(4096, [(j*512 + j, k) for j in range(8)]))
    for rows in zip(*tracks):
        for i, (*knobs, trig) in enumerate(rows):
            words = [0xab09, 0, 0x909, int(trig >= 0), 0, 0, 0, 0, *knobs]
            steps += [f'X {record+j} {w}' for j, w in enumerate(words)]
            steps += [f'X {0x209} {record}', f'X {0x418} {0x20*i}', f'X {0x20c} {max(trig, 0)}',
                      f'GO {base} 100000 {stock+1}', 'DUMP x 0 32']
    script = bench.work / 'package-steps'
    script.write_text('\n'.join(steps) + '\n')
    lines = subprocess.run([native, script], capture_output=True, text=True, check=True).stdout.splitlines()
    ran = [line.split() for line in lines if line.startswith('S ')]
    assert len(ran) == 1024 and all(int(r[3]) == stock for r in ran)
    blocks = np.array([[int(w) for w in line.split()[3:]] for line in lines if line.startswith('D ')])
    audio = (((blocks ^ 0x800000) - 0x800000) / Q).reshape(-1, 4, 16, 2)
    for i, blocks in enumerate(tracks):
        solo, _ = bench.render('rewrite', blocks)
        np.testing.assert_array_equal(audio[:, i].reshape(-1, 2), np.stack([solo, solo], axis=1))
    print(f'Package: {len(unit["words"])} P. Four tracks matched the bare voice through its glue.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--recordings', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as work:
        bench = Bench(work)
        bench.add('current', current)
        bench.add('rewrite', rewrite)
        bench.add('direct', lambda: rewrite(direct=True))
        for model in (909, 808):
            compare(bench, model)
        transients(bench)
        isolation(bench)
        packaged(bench)
        if args.recordings:
            reference(bench, args.recordings)
    print('PASS')


if __name__ == '__main__':
    main()
