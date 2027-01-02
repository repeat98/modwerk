# SPDX-License-Identifier: MIT
"""Compare the DT2 renderer with the pinned OT model, and interleave 16 state blocks."""
import ctypes as c
from pathlib import Path
import random
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "src"
sys.path.insert(0, str(HERE.parent))
import bank

Q = 1 << 23
Block = c.c_float * 64
Params = c.c_int32 * 16


def params(i, controls=(64, 64, 64, 64), mix=127):
    pos = (i * 128 + len(bank.IDS)-1) // len(bank.IDS)
    return Params(*(k << 8 for k in (pos, *controls, mix)))


def build(work):
    bank.generate(work / "qverb_bank.h")
    path = work / "test.c"
    path.write_text('#include "fx_qverb.c"\n'
                    'unsigned state_bytes(void){return sizeof(struct fx_qverb);}\n'
                    'int peek(struct fx_qverb *s,int i){return s->ring[i];}\n')
    subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-fPIC", "-shared", "-O2",
                    "-std=c11", "-ffp-contract=off", "-I"+str(work), "-I"+str(SRC),
                    str(path), "-o", str(work/"test.so")], check=True)
    lib = c.CDLL(str(work/"test.so"))
    lib.fx_qverb_init.argtypes = [c.c_void_p, Params]
    lib.fx_qverb_init.restype = None
    lib.fx_qverb.argtypes = [Block, c.c_void_p, Params]
    lib.fx_qverb.restype = None
    lib.peek.argtypes = [c.c_void_p, c.c_int]
    return lib


def voice(lib, row, fill=0xab):
    s = c.create_string_buffer(lib.state_bytes())
    c.memset(s, fill, len(s))
    lib.fx_qverb_init(s, row)
    for _ in range(16):
        out = Block()
        lib.fx_qverb(out, s, row)
        assert not any(out)
    return s


def compare(lib, samples):
    assert samples > 0 and samples % 32 == 0
    qvc, _, programs, _, fade = bank.load()
    for i, (p, steps, row, knobs) in enumerate(programs):
        for controls in [(64, 64, 64, 64), (0, 0, 127, 127), (127, 127, 0, 0)]:
            k = params(i, controls)
            s = voice(lib, k)
            changed = knobs.program_at(steps, *controls[:2])
            if row:
                moving = dict(row, steps=changed)
                if knobs.sweep:
                    _, _, rate, depth, centre = knobs.sweep_values(*controls[2:])
                    moving["params"] = dict(row["params"], rate=rate, depth=depth, centre=centre)
                model = qvc.Moving(moving, fade, 65536, [x["a"] for x in changed], None, qvc.tick_timing(row))
                machine = model.m
            else:
                model = machine = qvc.raw_machine(changed)
            rng = random.Random(12)
            for n in range(0, samples, 32):
                data = [rng.randrange(-Q, Q) for _ in range(64)]
                out = Block(*(x/Q for x in data))
                lib.fx_qverb(out, s, k)
                for j in range(32):
                    pair = model.sample((data[j]+data[j+32]) >> 1)
                    gain = min(n+j+1, 256) / (Q*256)
                    for ch in range(2):
                        expected = c.c_float(pair[ch]*gain).value
                        assert out[j+32*ch] == expected, (p, controls, n+j, ch, expected, out[j+32*ch])
            # Compare all written cells, even taps whose tails haven't reached the outputs yet.
            for j, v in enumerate(machine.mem):
                assert lib.peek(s, j) == v, (p, controls, j, lib.peek(s, j), v)
    print(f"{len(programs)} programs x 3 knob settings, {samples} samples and entire ring match the OT raw model")


def interleave(lib):
    # Different paths. Include programs 51 and 60, missing in the OT package.
    selection = [0, 5, 6, 8, 10, 15, 19, 20, 33, 40, 44, 51, 53, 59, 60, 89]
    knobs = [params(bank.IDS.index(p)) for p in selection]
    assert len(set(selection)) == len(knobs) == 16

    def render(s, i, step):
        row = knobs[i]
        if i & 1 and 200 < step < 500:
            row = params((i*3) % len(bank.IDS), (12, 64, 31, 98))
        if i == 5 and step == 640:
            lib.fx_qverb_init(s, row)
        bus = Block()
        if step % 113 == i and step < 1900:
            bus[i] = 0.6
            bus[63-i] = -0.3
        dry = bytes(bus)
        if step % 71 == 0:
            row = Params(*row)
            row[5] = 0
        lib.fx_qverb(bus, s, row)
        if not row[5]:
            assert bytes(bus) == dry
        assert all(-1.0 <= x <= 1.0 for x in bus)
        return bytes(bus)

    states = [voice(lib, row, i+1) for i, row in enumerate(knobs)]
    blocks = 2200
    actual = [bytearray() for _ in states]
    for step in range(blocks):
        for i, s in enumerate(states):
            actual[i].extend(render(s, i, step))
    for i, row in enumerate(knobs):
        alone = voice(lib, row, 0xff)
        expected = b"".join(render(alone, i, step) for step in range(blocks))
        assert any(expected) and expected == actual[i], selection[i]
    print(f"16 interleaved voices matched isolated renders across {blocks} blocks each. Host state {lib.state_bytes()} bytes.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        module = build(Path(tmp))
        interleave(module)
        compare(module, int(sys.argv[1]) if len(sys.argv)>1 else 1024)
