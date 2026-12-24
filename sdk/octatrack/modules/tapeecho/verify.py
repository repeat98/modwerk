"""Exercise the actual Tape Echo DSP insert with no device or firmware."""

from pathlib import Path
import math
import random
import re
import sys

HERE = Path(__file__).resolve().parent
TOOLS = next(
    p / "sdk/octatrack/tools"
    for p in HERE.parents
    if (p / "sdk/octatrack/tools/dsp_gate.py").exists()
)
sys.path[:0] = [str(HERE), str(TOOLS)]
import dsp_gate as G
from voice import TABLE, DIVISIONS

DATA = [(G.P, 0x3000, TABLE)]
REPLACE = {"$fab1e0": "$3000"}
BOUND = "0x3dc0"
BUDGET = 414


def moving(blocks, seed):
    rng = random.Random(seed)
    rows = {}
    for i in range(blocks):
        v = [
            127 - abs(((i * (j * 2 + 1) + 17 * j + seed) % 254) - 127) for j in range(3)
        ]
        if i % 29 == 0:
            locks = [rng.randrange(128) for _ in range(6)]
            locks[4] = rng.randrange(2)
            row = locks.copy()
        else:
            row = [v[0], locks[1], v[1], v[2], (i // 37) % 2, locks[5]]
        if i % 137 == 0:
            row = [127, 127, 127, 127, 1, 127]
        if i % 137 == 1:
            row = [0] * 6
        # Write the inactive setup slots too. Old locks here must have no effect.
        row.extend((i // 29 + 19 * j + seed) % 128 for j in range(6))
        rows[i] = row
    return rows


def layout(second):
    return {
        0x256: 0x4000,
        0x258: 0x8000,
        0x25A: 0x38000 if second else 0x30000,
        0x25C: 0x3C000 if second else 0x34000,
    }


def check():
    G.require_tools(HERE)
    gate = G.Gates("tapeecho")
    with G.workdir("tapeecho-") as tmp:
        tmp = Path(tmp)
        asm = G.assemble(HERE / "engine.asm", tmp, replace=REPLACE)
        # dsp_host calls proc directly. The on-device dispatcher uses the
        # r1 left by init to find the effect's proc entry point.
        init = asm.source.read_text().split("init:", 1)[1].split("proc:", 1)[0]
        gate(
            "Preserve the dispatcher's effect ID during init",
            not re.search(r"\b[rnm]1\b", re.sub(r";.*", "", init), re.I),
        )
        # TRAPS.md: these operand orders all encode signed products.
        issues = G.trap_problems(asm, forms=("x0,y1", "y0,x0", "y1,x1", "y1,y0"))
        gate(
            "Disassembly, signed products and interruptible loops",
            not issues,
            str(issues[:3]),
        )
        gate(
            "Bounded program and state",
            len(asm.words) + len(TABLE) <= 4096
            and max(G.state_offsets(asm.source.read_text())) < 131,
            f"{len(asm.words)} code words + {len(TABLE)} table words",
        )
        img = asm.image(extra=DATA, x=layout(False))
        imgb = asm.image(extra=DATA, x=layout(True), name="b.mem")

        def render(k, s, bpm=120, **kw):
            inst = G.Instance(s, s, knobs=k, rows=kw.pop("rows", None))
            r = G.run(
                asm,
                [inst],
                image=img,
                guard=BOUND,
                extra=("-audio", "0", "-tempo", bpm),
                **kw,
            )
            assert not any(r.clobbers + r.stray)
            return r

        # Observe the computed Q5 target at the end of the actual control path.
        probe = G.assemble(
            HERE / "engine.asm",
            tmp,
            name="goals",
            replace={
                **REPLACE,
                "havegoal:": "havegoal:\n        move a1,x:(r0)\n        move #>$ffffff,m3\n        rts",
            },
        )
        selectors = {i: [i, 0, 0, 64, 1, 127] for i in range(128)}
        sig = [0] * (128 * 16)
        for bpm in (30, 120, 133.5, 300):
            r = G.run(
                probe,
                [G.Instance(sig, sig, rows=selectors)],
                image=probe.image(extra=DATA),
                extra=("-tempo", bpm),
            )
            expect = [
                1323000 * DIVISIONS[i * 12 // 128] * 32 // round(bpm * 24)
                for i in range(128)
            ]
            gate(f"All TIME values at {bpm} BPM", r.outputs[0][0][::16] == expect)
        l = G.noise(5760, 0.84, 3)
        dry = [
            G.Instance(l, l[::-1], knobs=[127, 127, 127, 127, 1, 0], split=5, core=i)
            for i in (0, 1)
        ]
        out = G.run(asm, dry, image=img, image_b=imgb, guard=BOUND, dirty=0x5A)
        gate(
            "Both cores dry at MIX zero, stereo preserved",
            all(o == (l, l[::-1]) for o in out.outputs),
        )
        for sync, t, bpm, d in [
            (0, 0, 120, 2048),
            (0, 64, 120, 6144),
            (0, 127, 120, 10176),
            (1, 0, 300, 551),
            (1, 80, 120, 11025),
            (1, 126, 120, 33075),
            (1, 127, 30, 132300),
        ]:
            s = [0] * ((d + 4095) // 16 * 16)
            s[256] = 2097152
            y = render([t, 0, 0, 64, sync, 127], s, bpm, split=7, dirty=0x5A).outputs[
                0
            ][0]
            idx = max(range(len(y)), key=lambda i: abs(y[i])) - 256
            gate(
                f"Impulse at {d} samples",
                abs(idx - d) < 10
                and abs(y[idx + 256]) > 20000
                and max(map(abs, y[: d + 192])) < 300,
                f"peak at {idx}",
            )
        # A repeat of a quiet tone is that tone. Reading the wrong half of a pair
        # holds samples, which an impulse's peak position does not show.
        for name, sync, t, d in [("full-rate", 0, 60, 5888), ("sixth-rate", 1, 80, 11025)]:
            s = G.tone(300, 0.05, d) + [0] * 5120
            y = render([t, 0, 0, 0, sync, 127], s).outputs[0][0][d + 1000 : d + 3940]
            w = 2 * math.pi * 300 / G.FS
            re_, im = (2 / len(y) * sum(v * f(w * i) for i, v in enumerate(y)) for f in (math.cos, math.sin))
            power = (re_ * re_ + im * im) / 2
            rest = sum((v - re_ * math.cos(w * i) - im * math.sin(w * i)) ** 2 for i, v in enumerate(y)) / len(y)
            clean = 10 * math.log10(power / rest)
            gate(f"Clean tone from the {name} tape", clean > 45, f"{clean:.1f} dB")
        # Unlocking or changing rate must not reset the tape. A note recorded
        # while in FREE is already in the archive when switched to 500 ms.
        sig = [0] * 29504
        sig[160] = 2097152
        k = [64, 0, 0, 64, 0, 127]
        changes = {0: k, 800: [112, 0, 0, 64, 1, 127]}
        y = render(k, sig, rows=changes).outputs[0][0]
        gate("FREE to BEAT keeps older audio", max(map(abs, y[22080:22336])) > 20000)
        # One return without regeneration. High feedback must grow the same note.
        s = G.tone(470, 0.18, 2048) + [0] * (32768 - 2048)
        tails = []
        for fb in [0, 112]:
            y = render([0, fb, 40, 64, 0, 127], s).outputs[0][0]
            tails.append(max(map(abs, y[-4096:])))
        gate(
            "Regeneration and oscillation",
            tails[0] < 400 and tails[1] > 2000000,
            str(tails),
        )
        sig = G.noise(24576, 0.65, 171)
        ins = G.Instance(sig, sig[::-1], rows=moving(len(sig) // 16, 11))
        # The base packs DSP code by moving a running effect: proc continues in
        # the new copy, init does not rerun and the old copy is reused.
        moved = G.assemble(
            HERE / "engine.asm", tmp, org=0x5000, name="moved", replace={"$fab1e0": "$6000"}
        )
        moved.syms["init"] = asm.syms["init"]
        old = asm.words[: asm.syms["proc"] - asm.org]
        junk = G.garbage(0x5A5A5A, len(TABLE))
        # init needs its own table once; proc must not touch it again.
        stale = moved.image(
            extra=[(G.P, asm.org, old), (G.P, 0x3000, [0] * 931 + list(TABLE[931:992]) + junk[992:]),
                   (G.P, 0x6000, TABLE)]
        )
        gate.same(
            "Keeps playing after the base moves its code",
            G.run(moved, [ins], image=stale, guard=BOUND).outputs[0],
            G.run(asm, [ins], image=img, guard=BOUND).outputs[0],
        )
        clean = gate.two_seeds(
            "Automation and both ring reads ignore dirty memory",
            asm,
            [ins],
            extra=DATA,
            guard=BOUND,
            split=1,
        )
        gate("Clean writes", not any(clean.clobbers + clean.stray))
        print("Single-instance automation, split 1", clean.meter, flush=True)
        gate.finish()


def stress():
    with G.workdir("tapeecho-perf-") as tmp:
        asm = G.assemble(HERE / "engine.asm", Path(tmp), replace=REPLACE)
        img = asm.image(extra=DATA, x=layout(False))
        imgb = asm.image(extra=DATA, x=layout(True), name="b.mem")
        n = 16384
        s = G.noise(n, 0.8, 33)
        ins = G.Instance(s, s, rows=moving(n // 16, 29))
        peaks = []
        for split in range(16):
            r = G.run(
                asm, [ins], image=img, split=split, guard=BOUND, extra=("-tempo", 300)
            )
            assert not any(r.clobbers + r.stray)
            peaks.append(r.meter)
        print("Moving controls, unsplit then split 1..15", peaks, flush=True)
        assert max(peaks) <= BUDGET
        # Keep changing BEAT time after the history has filled. Both
        # crossfade taps can land in the decimated part of the tape.
        for tempo, n in [(120, 81920), (30, 155648), (300, 36864)]:
            s = G.noise(n, 0.8, 33)
            rows = moving(n // 16, 31)
            for i, k in rows.items():
                k[0] = (112, 127, 116, 79)[i // 34 % 4]
                k[4] = 1
                if i % 34 == 0:
                    k[1:4] = [0, 0, 0] if i % 68 else [127, 127, 127]
            ins = G.Instance(s, s[::-1], rows=rows)
            r = G.run(
                asm, [ins], image=img, split=15, guard=BOUND, extra=("-tempo", tempo)
            )
            print("Long BEAT changes", tempo, r.meter, flush=True)
            assert not any(r.clobbers + r.stray) and r.meter <= BUDGET
        n = 88208
        xs = []
        for i in range(8):
            sig = G.noise(n, 0.55, 48 + i) if i != 6 else [0] * n
            rows = moving(n // 16, 11 + i)
            if i == 6:
                for k in rows.values():
                    k[1] = 0
            xs.append(
                G.Instance(
                    sig,
                    sig[::-1],
                    rows=rows,
                    core=i // 4,
                    split=(1, 3, 7, 8, 12, 15, 0, 5)[i],
                )
            )
        r = G.run(
            asm,
            xs,
            image=img,
            image_b=imgb,
            guard=BOUND,
            dirty=0x5A,
            extra=(
                "-tempo",
                120,
                "-r7",
                "2,5,8,11,2,5,8,11",
                "-audioidx",
                "0,1,2,3,0,1,2,3",
                "-guard-shared",
            ),
            check=False,
        )
        print(
            "Eight inserts, four per core",
            r.returncode,
            r.meters,
            r.clobbers,
            r.stray,
            flush=True,
        )
        assert not r.returncode and not any(r.clobbers + r.stray)
        assert max(map(abs, r.outputs[6][0])) < 500
        assert all(
            max(map(abs, o[0])) > 100000 for j, o in enumerate(r.outputs) if j != 6
        )
        assert max(r.meters.values()) < 4 * BUDGET


if __name__ == "__main__":
    if "--stress" in sys.argv:
        stress()
    else:
        check()
