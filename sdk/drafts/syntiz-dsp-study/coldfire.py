"""Measure the control path with SYNTIZ's existing ColdFire machine probe.

Its output contract is 16 identical L/R pairs. Run the same 32-word producer
twice, observing alternate halves on dual mono. Count one call pair per frame,
using the slower observation. Recombine both halves to drive the actual DSP.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np

from audition import residual
from rig import HERE, MODULE, Rig

sys.path.insert(0, str(MODULE / "tools"))
import cf_probe as cf


def adapter(tmp):
    # Isolated translation units. Leave the machine and all probe checks intact.
    # This profile has no trigs and no split frames. For a real dispatcher the
    # reset flag must be supplied by the existing unmuted event decision.
    src = tmp / "control"
    src.mkdir()
    (src / "machine.c").write_text(f'#define wave_play send_controls\n#include "{MODULE}/machine.c"\n')
    (src / "machine_map.c").write_text(f'#include "{MODULE}/machine_map.c"\n')
    (src / "engine.c").write_text(f'#define SYNTIZ_CF_PROBE\n#include "{HERE}/bridge.c"\n' + """
/* The synthetic probe chooses which half of the same packet to observe. */
volatile unsigned observe;
void send_controls(Wave *w, const WaveControls *c, uint32_t *lr, unsigned n)
{
    uint16_t words[32];
    for (unsigned k = 0; k < 32; ++k) words[k] = 0;
    packet(w, c, 0, words);
    unsigned bit = observe & 1;
    for (unsigned k = 0; k < n; ++k)
        lr[2*k] = lr[2*k+1] = (uint32_t)words[2*k+bit] << 16;
}
""")
    return cf.image(src, tmp)


def profile(exe, image, model, heavy, path, select=None):
    src, setup = (cf.HEAVY if heavy else cf.DEFAULTS)[model]
    script = cf.env() + cf.track(1, model, src, setup)
    if select:
        script.append(select)
    for i in range(64):
        if heavy and model == 4:
            script.append(f"w16 {cf.FPREC+2:x} {(8 if i & 1 else 108) << 8:x}")
        script.extend(["call 1 0 0 0", "call 1 0 0 16"])
    result = cf.run(exe, image, script, path)
    assert [r[0] for r in result] == [0, 16]*64
    cost = sum(r[1] for r in result[2:])/63
    return cost, np.array([r[2:] for r in result[1::2]], dtype=np.int32)


def main():
    with tempfile.TemporaryDirectory(prefix="syntiz-cf-") as directory:
        tmp = Path(directory)
        rig = Rig(tmp)
        exe = cf.probe(tmp)
        original = cf.image(MODULE, tmp)
        cf.build.CFLAGS.extend(["-I", str(MODULE)])
        control = adapter(tmp)
        symbols = subprocess.check_output([cf.CROSS + "nm", control[0] / "syn.elf"], text=True)
        address = next(l.split()[0] for l in symbols.splitlines() if l.endswith(" observe"))
        for model, name in enumerate(cf.NAMES):
            for heavy in (False, True):
                def run(image, select=None):
                    return profile(exe, image, model, heavy, tmp / "counts", select)

                before, a = run(original)
                left, even = run(control, f"w32 {address} 0")
                right, odd = run(control, f"w32 {address} 1")
                words = np.column_stack((even.ravel(), odd.ravel())).reshape(-1, 32).astype(np.uint16)
                assert np.all(words[:, 1] == model+1)
                (b,), cost = rig.run([words])
                error = residual(a.ravel(), b)
                after = max(left, right)
                print(f"{name:6} {'heavy' if heavy else 'default':7} {before:4.0f} -> {after:4.0f} "
                      f"({100*(1-after/before):4.1f}% fewer), DSP {cost.meter:5.1f}, {error:6.2f} dB", flush=True)
                assert after < before and error < -50


if __name__ == "__main__":
    main()
