"""Meter the published renderer, control producer and uploader on ColdFire."""
from pathlib import Path
import sys
import tempfile

import numpy as np
from rig import HERE, MODULE, Rig

sys.path.insert(0, str(MODULE.parent / "syntiz/tools"))
import cf_probe as cf

# Same V4e emulator and compiler settings as the SYNTIZ probe. A private
# buffer holds the synthetic stereo Flex sample. No firmware is needed.
ADAPTER = """
#define GRAIN_CF
#include "bridge.c"
static GranEngine engine;
static GranParams p;
static GranSample s;
static GranPage pg;
static Cache cache;

__attribute__((used)) void wave_render_track(unsigned path, unsigned heavy, unsigned i, unsigned side)
{
    volatile uint32_t *buffer = (volatile uint32_t *)0x80200000;
    uint32_t *out = (uint32_t *)0x80200010;
    if (!i) {
        gran_init(&engine);
        s.count = heavy == 2 ? 88200 : 4096;
        s.bytes = 2;
        s.channels = 2;
        pg.pcount = 0;
        p.pos = heavy == 2 ? 64 : 0;
        p.size = heavy == 2 ? 28 : heavy ? 127 : 64;
        p.dens = heavy ? 127 : 64;
        p.sync = heavy == 1;
        p.spray = heavy == 1 ? 127 : 0;
        p.pan = heavy ? 127 : 0;
        p.dir = heavy ? 64 : 0;
        p.scan = heavy == 1 ? 32 : 0;
        cache = select_region(&s, 4096, p.pos << 8);
        /* Place the selected 4096 frames at the synthetic PCM address. */
        s.ctx = (const void *)(0x80300000u - cache.base*4);
    }
    if (path == 2) {
        upload(&s, &pg, cache, i*CHUNK, out);
    } else {
        gran_params(&engine, 0, &p, &s, 2880);
        if (!i || (heavy && i < 6)) gran_trigger(&engine, 0);
        uint32_t frac = heavy ? 0x7f910db7u : 0;
        if (path) packet(&engine, 0, &p, &s, 1, frac, &cache, out);
        else gran_render(&engine, 0, &p, &s, 1, frac, (int32_t *)out, FRAMES);
    }
    /* Force all the original stores even on timed passes. */
    __asm__ volatile ("" : : "r"(out) : "memory");
    if (!side) {
        buffer[0] = 0;
        *(volatile uint32_t *)0x80001c80 = 0x80200010;
        return;
    }
    --side;
    for (unsigned j = 0; j < 32; j += 2)
        out[j] = out[j+1] = out[j+side];
    buffer[0] = 16;
    *(volatile uint32_t *)0x80001c80 = 0x80200090;
}
"""


def main():
    with tempfile.TemporaryDirectory(prefix="grain-cf-") as directory:
        tmp = Path(directory)
        rig = Rig(tmp, 4096)
        (tmp / "engine.c").write_text(ADAPTER)
        for empty in ("machine_map.c", "machine.c"):
            (tmp / empty).touch()
        cf.build.CFLAGS.extend(["-I", str(MODULE), "-I", str(HERE)])
        exe, image = cf.probe(tmp), cf.image(tmp, tmp)
        words = np.random.default_rng(815).integers(0, 2**32, 4096, dtype=np.uint32)
        setup = [f"w32 {0x80300000+4*i:x} {int(w):x}" for i, w in enumerate(words)]

        def run(path, heavy, n):
            script = setup + [f"call {path} {heavy} {i} {side}" for side in range(3) for i in range(n)]
            data = cf.run(exe, image, script, tmp / "counts")
            costs = np.asarray(data[:n])[:, 1]
            # Replay both sides separately through the dual-mono observation port.
            pcm = np.asarray(data[n:])[:, 2:].reshape(2, n, 16).transpose(1, 2, 0)
            return costs, pcm.reshape(n, 32)

        cost, load = run(2, 0, (4096+13)//14)
        print("Upload", len(load), "packets, mean", round(cost.mean(), 1),
              "peak after reset", cost[1:].max(), "reset", cost[0], "total", cost.sum(), flush=True)
        for heavy in (0, 1, 2):
            original, a = run(0, heavy, 384)
            control, p = run(1, heavy, 384)
            before, after = original[32:].mean(), control[32:].mean()
            voices = np.count_nonzero(p[32:, 7:13], axis=1)
            assert np.all(p[:, 1] < 0) and np.all(p[:, 3] == 4096)
            if heavy == 1:
                assert voices.min() == 6
            print(("default", "dense", "local region")[heavy], "voices", voices.min(), voices.max(),
                  f"{before:.1f} -> {after:.1f} ({100*(1-after/before):.1f}% fewer)",
                  "peaks", original[32:].max(), control[32:].max(), flush=True)
            assert after < before
            (b,), meter = rig.run([np.vstack((load, p)).astype(np.uint16)])
            assert not b[:16*len(load)].any()
            np.testing.assert_array_equal(a.reshape(-1, 2), b[16*len(load):])
            print("DSP peak", meter.meter, flush=True)


if __name__ == "__main__":
    main()
