#!/usr/bin/env python3
"""Is this engine the published one, sample for sample? No firmware and no hardware.

    python3 identity.py                    # against identity.json, the published engine's renders (verify.py runs this)
    python3 identity.py --against <folder> # against another copy of this module, naming the first sample that differs
    python3 identity.py --stamp <folder>   # write identity.json from another copy of this module (the published one)

Take the published copy with `git worktree add` or `git archive` of the version identity.json names. Each case renders
one to eight copies through dsp_host in 16-frame blocks: every value of every select, every knob at both ends, knobs
that jump and ramp, LFO dirt under the knob words, a trig split after 1 to 15 frames, both cores, eight copies on one
core, silence, full scale, -1.0, clicks and DC. Every case runs twice, the state memory filled from another seed
each time; both must be the published render. The address registers r1 to r5 enter every call set to wrap.
"""
import hashlib
import json
import pathlib
import random
import sys
from runpy import run_path

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in HERE.parents if (p / "sdk/octatrack/tools/dsp_gate.py").is_file()) / "sdk"
sys.path[:0] = [str(SDK / "octatrack/tools"), str(SDK / "octabam/tools")]
import dsp_gate as G  # noqa: E402

PINS = HERE / "identity.json"
TABLE_AT = 0x3000
BLOCKS = 300
N = BLOCKS * G.FRAMES
TOP = G.Q - 1


def module(folder):
    """The manifest's module, read as `folder`'s own (its helpers beside it)."""
    sys.path.insert(0, str(folder))
    try:
        return run_path(str(folder / "manifest.py"))["MODULE"]
    finally:
        sys.path.remove(str(folder))
        for name in [n for n, m in sys.modules.items() if str(getattr(m, "__file__", None) or "").startswith(str(folder))]:
            del sys.modules[name]


def build(folder, work, name):
    mod = module(folder)
    asm = folder / pathlib.Path(mod.dsp.asm).relative_to(f"modules/{mod.name}")
    text = mod.dsp.source_for("A", asm.read_text())
    if folder == HERE:      # this engine makes r1 to r5 step linearly itself: enter every call with them set to wrap
        assert text.count("\nproc:\n") == 1
        text = text.replace("\nproc:\n", "\nproc:\n        move    #>$1,x0\n" + "".join(f"        move    x0,m{k}\n" for k in range(1, 6)))
    return G.assemble(text, work, replace={"$fab1e0": f"${TABLE_AT:x}"}, name=name), list(mod.dsp.ptable or ())


def cases(mod):
    """[(name, [Instance], split, pwords)], the same on every computer."""
    rnd = random.Random(20261226)
    names = [p.name.decode() if p.name else "" for p in mod.params]
    tops = [(p.count or 128) - 1 for p in mod.params]
    tops = [t if n else 0 for t, n in zip(tops, names)] + [0] * (G.SLOTS - len(tops))
    named = [k for k, n in enumerate(names) if n]
    base = [p.default or 0 for p in mod.params] + [0] * (G.SLOTS - len(mod.params))
    dear = [mod.dear.get(n, b) for n, b in zip(names + [""] * G.SLOTS, base)]

    def noise(amp):
        return [rnd.randrange(-int(amp * G.Q), int(amp * G.Q)) for _ in range(N)]

    def clicks():
        return [rnd.choice([0] * 30 + [-G.Q, TOP, 0x066666, 0x066667, -0x066666, 0x028f5c, -0x028f5d]) for _ in range(N)]

    def draw():
        return [rnd.choice((0, t, rnd.randint(0, t), rnd.randint(0, t))) for t in tops]

    def jumps(every=1):
        rows, row = {}, draw()
        for b in range(0, BLOCKS, every):
            row = list(row)
            for k in rnd.sample(named, 2):
                row[k] = rnd.choice((0, tops[k], rnd.randint(0, tops[k])))
            rows[b] = row
        return rows

    def ramp():
        up = [2 * b / BLOCKS if 2 * b < BLOCKS else 2 - 2 * b / BLOCKS for b in range(BLOCKS)]
        return {b: [round(t * u) for t in tops] for b, u in enumerate(up)}

    fixed = [("defaults", base), ("dear", dear), ("zeros", [0] * G.SLOTS), ("max", list(tops))]
    for k in named:
        values = range(tops[k] + 1) if tops[k] < 9 else (0, 1, tops[k] - 1, tops[k])
        for v in values:
            for tag, row in (("defaults", base), ("dear", dear)):
                fixed.append((f"{tag} {names[k]} {v}", row[:k] + [v] + row[k + 1:]))
    out, loud = [], (noise(0.95), noise(0.95))
    for at in range(0, len(fixed), 8):
        some = fixed[at:at + 8]
        out.append((f"{some[0][0]} to {some[-1][0]}",
                    [G.Instance(*loud, row, core=i % 2) for i, (_, row) in enumerate(some)], None, None))
    for split in range(16):
        out.append((f"split {split}, knobs that jump", [G.Instance(noise(a), noise(a), rows=jumps(e), core=c)
                    for a, e, c in ((1.0, 1, 0), (0.3, 5, 0), (1.0, 5, 1), (0.02, 1, 1))], split, None))
    out.append(("ramps", [G.Instance(noise(a), noise(a), rows=ramp(), core=c) for a, c in ((0.5, 0), (1.0, 1))], None, None))
    quiet, square = [0] * N, [TOP if (i // 50) % 2 else -G.Q for i in range(N)]
    signals = (("silence", quiet, quiet), ("full-scale square", square, square[50:] + square[:50]),
               ("clicks", clicks(), clicks()), ("a burst, then silence", noise(1.0)[:N // 4], noise(1.0)[:N // 4]),
               ("DC", [G.Q // 2] * N, [-G.Q // 3] * N), ("one side", noise(0.7), quiet))
    for name, left, right in signals:
        out.append((name, [G.Instance(left, right, row, split=s, core=c) for row, s, c in
                           ((base, 0, 0), (dear, 5, 0), (draw(), 0, 1), (tops, 11, 1))], None, None))
    out.append(("LFO dirt", [G.Instance(noise(0.5), noise(0.5), draw()) for _ in range(4)], None,
                [(i, s, rnd.randint(0, 127) << 16 | rnd.randrange(1 << 16)) for i in range(4) for s in range(6)]))
    out.append(("dirt under knobs at 0 and 1, MIX up", [G.Instance(*loud, base)] * 2, None,
                [(i, s, (127 if names[s:s + 1] == ["MIX"] else i) << 16 | (0xffff if s < 6 else 0xff))
                 for i in (0, 1) for s in (0, 1, 2, 3, 4, 5, 12, 13)]))
    for core in (0, 1):
        out.append((f"eight copies on core {core}", [G.Instance(noise(0.9), noise(0.9), rows=jumps(9), split=s, core=core)
                                                    for s in (0, 3, 8, 15, 1, 5, 0, 9)], None, None))
    return out


def digest(left, right):
    return hashlib.sha256(b"".join(v.to_bytes(4, "little", signed=True) for ch in (left, right) for v in ch)).hexdigest()[:16]


def renders(folder, listed, work, name, seeds=G.SEEDS):
    """{case: one [(left, right)] a seed}"""
    asm, table = build(folder, work, name)
    out = {}
    for case, instances, split, pwords in listed:
        out[case] = [G.run(asm, instances, split=split, pwords=pwords, dirty=seed, tag=name,
                           image=asm.image(extra=[(G.P, TABLE_AT, table)] * bool(table)
                                           + [(G.X, G.STATE_X[0], G.garbage(seed, G.STATE_X[1]))])).outputs for seed in seeds]
    return out


def compare(other=None):
    """(whether every case matches, a sentence)"""
    listed = cases(module(HERE))
    pins = None if other else json.loads(PINS.read_text())["renders"]
    with G.workdir("identity-") as tmp:
        work = pathlib.Path(tmp)
        got = renders(HERE, listed, work, "new")
        want = renders(other, listed, work, "old", G.SEEDS[:1]) if other else None
    if pins is not None and set(pins) != set(got):
        return False, "identity.json lists other cases: stamp it again from the published engine"
    copies = 0
    for case, runs in got.items():
        for seed, outputs in enumerate(runs):
            for k, pair in enumerate(outputs):
                copies += 1
                if want is None:
                    if digest(*pair) != pins[case][k]:
                        return False, f"{case}: copy {k}, seed {seed} is not the published render (--against names the sample)"
                elif (at := G.first_difference(pair, want[case][0][k])) is not None:
                    old = want[case][0][k]
                    return False, (f"{case}: copy {k}, seed {seed}, frame {at}: {(pair[0][at], pair[1][at])}, "
                                   f"was {(old[0][at], old[1][at])}")
    return True, f"{len(got)} cases, {copies} renders of {N} frames"


def main(argv):
    G.require_tools(HERE)
    if len(argv) == 2 and argv[0] == "--stamp":
        old = pathlib.Path(argv[1]).resolve()
        with G.workdir("identity-") as tmp:
            got = renders(old, cases(module(HERE)), pathlib.Path(tmp), "old")
        torn = [case for case, (a, b) in got.items() if a != b]
        if torn:
            sys.exit(f"[FAIL] the published engine depends on uninitialized state in: {', '.join(torn)}")
        version = json.loads((old / "octamod.module.json").read_text())["version"]
        PINS.write_text(json.dumps({"engine": version, "renders": {case: [digest(*p) for p in runs[0]]
                                                                    for case, runs in got.items()}}, indent=1) + "\n")
        print(f"stamped {len(got)} cases from {version}")
        return
    ok, what = compare(pathlib.Path(argv[1]).resolve() if len(argv) == 2 and argv[0] == "--against" else None)
    if not ok:
        sys.exit(f"[FAIL] {what}")
    print(f"[PASS] sample for sample the {'given' if argv else 'published'} engine: {what}")


if __name__ == "__main__":
    main(sys.argv[1:])
