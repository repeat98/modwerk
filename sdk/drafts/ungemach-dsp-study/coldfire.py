"""Count original renderer vs control producer on ot_emu's ColdFire V4e."""
from pathlib import Path
import sys
import tempfile

import numpy as np

from rig import HERE, MODULE, Rig

sys.path.insert(0, str(MODULE.parent / "syntiz/tools"))
import cf_probe as cf

# Use SYNTIZ's existing emulator runner. Export one channel or one packet
# parity at a time through the probe's dual-mono observation port.
ADAPTER = """
#define UG_CF
#include "bridge.c"
static Ungemach state;

__attribute__((used)) void wave_render_track(unsigned control, unsigned heavy, unsigned i, unsigned side)
{
    static UgControls c;
    if (!i) {
        c.ptch = 28<<8;
        c.diss = 40;
        c.tone = 80;
        c.wave = 24<<8;
        c.rate = 20;
        c.move = 64;
        c.sprd = 2;
        c.dirt = 12;
        c.pnch = 0;
        c.frames = 1;
    }
    if (!i) ug_reset(&state);
    if (heavy) {
        c.ptch = 96<<8;
        c.wave = (i & 64) ? 127<<8 : 0;
        c.dirt = c.pnch = c.tone = 127;
        if (!(i & 63)) ug_punch(&state);
    }
    volatile uint32_t *buffer = (volatile uint32_t *)0x80200000;
    volatile uint32_t *out = buffer + 4;
    if (control) packet(&state, &c, out);
    else ug_render_out(&state, &c, out, 16, 1);

    /* Count with observation disabled, then replay each side for validation. */
    if (!side) {
        buffer[0] = 0;
        *(volatile uint32_t *)0x80001c80 = 0x80200010;
        return;
    }
    --side;
    for (unsigned j = 0; j < 32; j += 2)
        out[j] = out[j+1] = out[j + side];
    buffer[0] = 16;
    *(volatile uint32_t *)0x80001c80 = 0x80200090;
}
"""


def main():
    with tempfile.TemporaryDirectory(prefix="ug-cf-") as directory:
        tmp = Path(directory)
        rig = Rig(tmp)
        (tmp / "engine.c").write_text(ADAPTER)
        for empty in ("machine_map.c", "machine.c"):
            (tmp / empty).touch()
        cf.build.CFLAGS.extend(["-I", str(MODULE), "-I", str(HERE), "-I", str(tmp)])
        exe, image = cf.probe(tmp), cf.image(tmp, tmp)
        for heavy in (0, 1):
            script = [f"call {control} {heavy} {i} 0" for control in range(2) for i in range(256)]
            result = cf.run(exe, image, script, tmp / "counts")
            assert all(row[0] == 0 for row in result)
            costs = np.asarray(result)[:, 1].reshape(2, 256)[:, 64:]
            before, after = costs.mean(axis=1)
            print("moving + punch" if heavy else "default",
                  f"{before:.1f} -> {after:.1f} ({100*(1-after/before):.1f}% fewer)",
                  "peaks", costs.max(axis=1))
            assert after < before
            script = [f"call {control} {heavy} {i} {side}" for control in range(2)
                      for side in (1, 2) for i in range(256)]
            data = cf.run(exe, image, script, tmp / "samples")
            a, p = np.array(data)[:, 2:].reshape(2, 2, 256, 16).transpose(0, 2, 3, 1)
            (b,), _ = rig.run([p.reshape(-1, 32).astype(np.uint16)])
            np.testing.assert_array_equal(a.reshape(-1, 2), b)


if __name__ == "__main__":
    main()
