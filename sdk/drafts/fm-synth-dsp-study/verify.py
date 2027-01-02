"""Exercise the actual FM source and the assembled DSP on identical controls."""
from dataclasses import replace

import numpy as np

from reference import Block, Note, Reference, build
from dsp import G, assemble, instance, measure, run


REST = Block(False, 0, 0, (None,)*4)


def check_controls(engine, asm, image, voices):
    source = Reference(engine, voices, attack=0, release=20)
    audio, commands = [], []
    for i in range(512):
        if i % 64 == 0:
            source.u.mem_write(source.lane + 11, bytes([20 + i//64]))
        # Keep feedback history alive across off/on transitions and change
        # ratio through the entire table, including Q32 modulator wraps.
        source.params = [40 + 7*(i//64), (i//16)*4, (i*3) % 128,
                         64, 127 if i % 96 < 64 else 0, 40]
        samples, block = source.play(start=i % 64 == 0, release=i % 128 == 95)
        commands.append(block)
        audio.append(samples)
    output, perf = run(asm, image, commands)
    error = np.abs(output - np.concatenate(audio))
    assert np.max(error) <= (0 if voices == 1 else 256)
    assert np.max(np.abs(output)) > 10000
    sounding = [sum(n is not None for n in b.notes) for b in commands]
    # A retrigger may use spare slots to fade the preceding chord.
    print(f"VOIC {voices}, first {sounding[0]}, busiest {max(sounding)}, {perf.meter} peak, {np.max(error)//256} LSB peak error")
    assert sounding[0] == voices and max(sounding) <= 4
    assert perf.meter < (70 if voices == 1 else 240)


def chords(track):
    # Four notes sounding on every track. Align resets, vary pitches within
    # tracks, change the index in both directions and test a quiet gap.
    result = []
    for i in range(256):
        pos = i % 64
        notes = tuple(Note(inc=11888459 + track*723895 + j*2253212 + i*673,
                           gain=16384 if pos < 48 else (63-pos)*1024,
                           step=512 if pos < 32 else -512, reset=pos == 0)
                      for j in range(4))
        result.append(Block(False, 362 + track, 65532, notes))
        if pos == 63:
            result.extend([REST]*4)
    return result


def cold_cost(engine, voices):
    """Count the portion of a held note spent from oscillator entry to return."""
    source = Reference(engine, voices)
    source.params = [52, 12, 32, 64, 59, 40]
    source.u.mem_write(source.lane + 11, bytes([20]))
    calls = []
    for i in range(256):
        source.play(start=i == 0)
        if i >= 128:
            calls.append([source.cost, source.kernel])
    total, kernel = np.mean(calls, axis=0)
    print(f"VOIC {voices}, ColdFire {kernel:.1f} of {total:.1f} instructions/block "
          f"from oscillator entry ({kernel/total:.1%})")


def main():
    engine = build([])
    for n in (1, 4):
        cold_cost(engine, n)
    with G.workdir("fm-test-") as tmp:
        asm, image = assemble(tmp)
        for n in (1, 2, 3, 4):
            check_controls(engine, asm, image, n)
        silent, idle = run(asm, image, [REST]*8)
        assert not np.any(silent) and idle.meter < 3
        print(f"Rest {idle.meter} peak")

        tracks = [chords(i) for i in range(8)]
        solos = []
        for blocks in tracks:
            result = measure(asm, image, [instance(blocks)])
            assert result.meter < 240 and np.std(result.outputs[0][0]) > 10000
            assert not any(result.outputs[0][0][-64:])
            solos.append(result.outputs[0])
        both = measure(asm, image, [instance(b, i//4) for i, b in enumerate(tracks)],
                       dirty=0x65a55a)
        assert set(both.meters) == {0, 1} and both.outputs == solos
        assert both.meter < 4*240
        print(f"Four chord tracks per core, peaks {both.meters}, means {both.means}")

        # Mono leaves three slots free. No old chord samples may leak in.
        mono = [replace(b, mono=True, notes=(b.notes[0], None, None, None)) for b in tracks[0]]
        single, _ = run(asm, image, mono)
        switch, _ = run(asm, image, tracks[0] + mono)
        np.testing.assert_array_equal(single, switch[-len(single):])


if __name__ == "__main__":
    main()
