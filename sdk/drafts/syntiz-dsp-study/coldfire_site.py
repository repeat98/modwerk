"""The ColdFire cost of the site engine's sender (send.c), counted as coldfire.py counts the first study's controls.

The probe's output is 16 equal pairs, so the record is read back 16 halfwords a run; the count is a run that reads none.
"""
from pathlib import Path
import subprocess
import tempfile

import numpy as np

from audition import residual
from coldfire import cf, profile
from rig import HERE, MODULE, Rig
from verify_site import Site, play

HALVES = 128


def adapter(tmp):
    src = tmp / "site"
    src.mkdir()
    (src / "machine.c").write_text(f'#include "{MODULE}/engine.h"\n'
                                   "#define wave_play(w, c, lr, n) send_site(track, w, c, lr, start, n)\n"
                                   "void send_site();\n" f'#include "{MODULE}/machine.c"\n')
    (src / "machine_map.c").write_text(f'#include "{MODULE}/machine_map.c"\n')
    (src / "engine.c").write_text(f'#include "{MODULE}/engine.c"\n#include "{HERE}/lease_stub.h"\n' + f"""
static uint32_t memory[84*16], ping;
#define RECORDS memory
#define PING ping
#define FEATURE 1u
#include "{HERE}/send.c"
volatile unsigned observe;
void send_site(unsigned track, Wave *w, const WaveControls *c, uint32_t *lr, unsigned start, unsigned n)
{{
    if (!wave_dsp(w, c, track, lr - 4, start, n)) wave_play(w, c, lr, n);
    if (observe < 128) for (unsigned k = 0; k < n; ++k) lr[2*k] = lr[2*k+1] = (uint32_t)((uint16_t *)memory)[168*track + observe + k] << 16;
}}
""")
    return cf.image(src, tmp)


def main():
    with tempfile.TemporaryDirectory(prefix="syntiz-cf-") as directory:
        tmp = Path(directory)
        engine = Site(tmp).engine()
        exe = cf.probe(tmp)
        original = cf.image(MODULE, tmp)
        cf.build.CFLAGS.extend(["-I", str(MODULE)])
        sender = adapter(tmp)
        symbols = subprocess.check_output([cf.CROSS + "nm", sender[0] / "syn.elf"], text=True)
        address = next(l.split()[0] for l in symbols.splitlines() if l.endswith(" observe"))
        for model, name in enumerate(cf.NAMES):
            for heavy in (False, True):
                def run(image, select=None):
                    return profile(exe, image, model, heavy, tmp / "counts", select)

                before, a = run(original)
                after, _ = run(sender, f"w32 {address} ff")
                chunks = [run(sender, f"w32 {address} {at:x}")[1] for at in range(0, HALVES, 16)]
                records = np.zeros((64, 168), int)
                records[:, :HALVES] = np.concatenate(chunks, axis=1) & 0xffff
                engine.reset()
                pcm, cost = play(engine, records)
                error = residual(a.ravel(), pcm)
                print(f"{name:6} {'heavy' if heavy else 'default':7} {before:4.0f} -> {after:4.0f} "
                      f"({100*(1-after/before):4.1f}% fewer), DSP {cost.max():5.1f}, {error:6.2f} dB", flush=True)
                assert after < before and error < -50


if __name__ == "__main__":
    main()
