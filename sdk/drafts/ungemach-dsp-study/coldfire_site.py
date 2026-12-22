"""The ColdFire cost of the site engine's sender (send.c), counted as coldfire.py counts the first study's producer."""
from pathlib import Path
import sys
import tempfile

import numpy as np

import coldfire as first
from rig import HERE, MODULE, Rig
from verify_site import Site, play

cf = first.cf
HALVES = 112
ADAPTER = first.ADAPTER.replace('#include "bridge.c"', f'''#include "{MODULE}/engine.c"
#include "ug_control.h"
#include "lease_stub.h"
static uint32_t memory[84*16], ping;
#define RECORDS memory
#define PING ping
#define FEATURE 1u
#include "send.c"''')
ADAPTER = ADAPTER[:ADAPTER.index("    if (control) packet")] + '''    if (control) ug_dsp(&state, &c, 0, (uint32_t *)memory, 0, 16);
    else ug_render_out(&state, &c, out, 16, 1);
    buffer[0] = 0;
    *(volatile uint32_t *)0x80001c80 = 0x80200010;
    if (!side) return;
    for (unsigned j = 0; j < 32; j += 2)
        out[j] = out[j+1] = control ? (uint32_t)((uint16_t *)memory)[(side - 1)*16 + j/2] << 16 : out[j + side - 1];
    buffer[0] = 16;
    *(volatile uint32_t *)0x80001c80 = 0x80200090;
}
'''


def main():
    with tempfile.TemporaryDirectory(prefix="ug-cf-") as directory:
        tmp = Path(directory)
        rig = Rig(tmp)
        engine = Site(tmp, rig).engine()
        (tmp / "engine.c").write_text(ADAPTER)
        for empty in ("machine_map.c", "machine.c"):
            (tmp / empty).touch()
        cf.build.CFLAGS.extend(["-I", str(MODULE), "-I", str(HERE), "-I", str(tmp)])
        exe, image = cf.probe(tmp), cf.image(tmp, tmp)

        def run(control, heavy, side):
            return np.array(cf.run(exe, image, [f"call {control} {heavy} {i} {side}" for i in range(256)], tmp / "counts"))
        for heavy in (0, 1):
            before, after = (run(control, heavy, 0)[64:, 1] for control in (0, 1))
            want = np.stack([run(0, heavy, side)[:, 2:] for side in (1, 2)], axis=2).reshape(-1, 2)
            records = np.zeros((256, 168), int)
            records[:, :HALVES] = np.concatenate([run(1, heavy, 1 + at)[:, 2:] for at in range(HALVES//16)], axis=1) & 0xffff
            engine.reset()
            np.testing.assert_array_equal(play(engine, records)[0], want)
            print("moving + punch" if heavy else "default", f"{before.mean():.1f} -> {after.mean():.1f} "
                  f"({100*(1 - after.mean()/before.mean()):.1f}% fewer), peaks {before.max()} -> {after.max()}, samples equal", flush=True)


if __name__ == "__main__":
    main()
