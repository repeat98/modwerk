#!/usr/bin/env python3
"""SHATTER in dsp_host: executed instructions a sample and a stress run, for evidence/performance.json. Not hardware.

    python3 perf.py     # needs dsp_asm and dsp_host, no OS file
"""
import itertools
import pathlib
import random

from identity import G, HERE, TABLE_AT, module

BLOCKS = 40
SECONDS = 2


def main():
    G.require_tools(HERE)
    mod, rnd = module(HERE), random.Random(20261226)
    tops = [(p.count or 128) - 1 if p.name else 0 for p in mod.params]
    noise = lambda n: [rnd.randrange(-G.Q, G.Q) for _ in range(n)]
    with G.workdir("shatter-perf-") as tmp:
        work = pathlib.Path(tmp)
        stub = G.run(G.assemble("init:\n        rts\nproc:\n        rts\n", work, name="stub"),
                     [G.Instance(noise(16 * BLOCKS), noise(16 * BLOCKS), [0] * G.SLOTS)]).meter
        asm = G.assemble(mod.dsp.source_for("A", (HERE / "shatter.asm").read_text()).replace("$fab1e0", f"${TABLE_AT:x}"), work)
        image = asm.image(extra=[(G.P, TABLE_AT, mod.dsp.ptable)])
        loud = noise(16 * BLOCKS), noise(16 * BLOCKS)
        for split in (None, 1, 8, 15):
            worst = max((G.run(asm, [G.Instance(*loud, (drv, fold, clip, crsh, 127, 127, mode, 127, 127, lim, 0, 0))],
                               split=split, image=image).meter - stub, mode, drv, fold, clip, crsh, lim)
                        for mode, drv, fold, clip, crsh, lim in itertools.product((0, 1, 2), *[(1, 127)] * 5))     # 0 skips a stage
            print(f"split {split}: worst {worst[0]:.1f} executed instructions/sample above an empty effect, "
                  "MODE %d DRV %d FOLD %d CLIP %d CRSH %d LIM %d" % worst[1:])
        blocks = SECONDS * 44100 // 16
        # every knob new every 17 blocks, a sixteenth at 120 BPM: three LFOs and twelve locked slots at their worst
        rows = lambda: {b: [rnd.randint(0, t) for t in tops] + [0] * (G.SLOTS - len(tops)) for b in range(0, blocks, 17)}
        r = G.run(asm, [G.Instance(noise(16 * blocks), noise(16 * blocks), rows=rows(), split=s)
                        for s in (0, 3, 8, 15, 1, 7, 12, 0)], image=image, dirty=0x5a5a5a, guard=True)
        print(f"stress: eight on one core, {SECONDS} s, peak {r.meter:.1f} instructions/sample a core, "
              f"{sum(r.stray)} stray write regions, {sum(r.clobbers)} clobbers")


if __name__ == "__main__":
    main()
