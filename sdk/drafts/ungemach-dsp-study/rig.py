"""Run the stock module engine and the assembled study from identical controls."""
import ctypes as C
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
MODULE = SDK / "octatrack/modules/ungemach"
sys.path.insert(0, str(SDK / "octatrack/tools"))
import dsp_gate as G

FIELDS = "ptch diss tone wave rate move sprd dirt pnch sync trig frames".split()


def control_header(work):
    # Reuse the published control laws without copying the module into the draft.
    # Split before the per-voice increments, which are calculated on the DSP.
    engine = (MODULE / "engine.c").read_text()
    start = engine.index("static void ug_frame(")
    part = engine[start:engine.index("    uint32_t sinc[UG_NSUBS];", start)]
    part = part.replace("ug_frame(", "ug_control_frame(").replace("    const unsigned osh = 1u;", "")
    part += """    k->fr.inc[0] = inc1;
    k->fr.width = c->sprd;
    for (unsigned v = 0; v < UG_NVOICES; ++v)
        k->vdrift[v] += (k->vtarget[v] - k->vdrift[v]) >> ug_vglide[v];
"""
    part += engine[engine.index("    /* the fade-in, to half", start):engine.index("/* every frame: PNCH", start)]
    (work / "ug_control.h").write_text(part)


def check_cubic(bank):
    # Every mixed sample is a convex combination rounded down by <1.
    # The largest absolute row sum is 1.25, so two counts of headroom
    # at every unmixed endpoint suffice to omit all 24 output clamps.
    short = bank.reshape(32, 768)[:, 512:].reshape(-1, 64).astype(int)
    weights = np.array([[-288, 3552, 928, -96], [-256, 2304, 2304, -256],
                        [-96, 928, 3552, -288]])
    points = sum(np.roll(short, 1-i, axis=1)[:, :, None]*weights[:, i] for i in range(4))
    assert np.abs(points >> 12).max() <= 32765


class Rig:
    def __init__(self, work):
        work = Path(work)
        control_header(work)
        library = work / "bridge.so"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-Wno-unknown-pragmas", "-fPIC", "-shared",
                        "-O2", "-I", MODULE, "-I", work, HERE / "bridge.c", "-o", library], check=True)
        self.lib = C.CDLL(str(library))
        self.lib.stream.argtypes = [C.c_void_p, C.c_uint, C.c_void_p, C.c_void_p]
        self.lib.stream.restype = None
        self.lib.tables.argtypes = [C.c_void_p]*4
        self.lib.tables.restype = None
        bank, sine, bend = [np.empty(n, np.int16) for n in (24576, 1024, 1025)]
        phase = np.empty(20, np.uint32)
        self.lib.tables(*(a.ctypes.data for a in (bank, sine, bend, phase)))
        check_cubic(bank)
        seeds = np.column_stack((phase >> 8, (phase & 255) << 16)).ravel().tolist()
        extra = [(G.P, 0x2800, seeds + [0, 1229, 2458, 4096]),
                 (G.P, 0x3000, (sine.astype(int) & 0xffffff).tolist()), (G.P, 0x3400, bend.tolist()),
                 (G.P, 0x4000, (bank.astype(int) & 0xffffff).tolist())]
        self.asm = G.assemble(HERE / "voice.asm", work)
        errors = G.trap_problems(self.asm)
        assert not errors, errors[:10]
        # The last 40 words of each Y allocation also need private X
        # at the same addresses for the L moves. Poison both X regions
        # here. The harness independently dirties and guards Y.
        alloc = {}
        for i in range(4):
            base = 0x4000 + i*0x500
            alloc[G.ALLOC_AT + i*2] = base
            extra.append((G.X, base+1024, G.garbage(723+i, 40)))
        extra.append((G.X, G.STATE_X[0], G.garbage(522, G.STATE_X[1])))
        self.image = self.asm.image(extra=extra, x=alloc)
        assert self.asm.org + len(self.asm.words) <= 0x2800
        print(len(self.asm.words), "code words +", sum(len(t) for space, _, t in extra if space == G.P),
              "table words", flush=True)

    def controls(self, n, **values):
        rows = np.tile(np.array([28<<8, 40<<8, 80, 24<<8, 20, 64, 2, 12, 0, 0, 0, 1], np.uint16), (n, 1))
        for field, value in values.items():
            rows[:, FIELDS.index(field)] = value
        return rows

    def prepare(self, rows):
        controls = np.ascontiguousarray(rows, np.uint16)
        n = len(rows)
        assert controls.shape == (n, len(FIELDS)) and n
        pcm = np.empty((n, 2, 16), np.int16)
        words = np.zeros((n, 32), np.uint32)
        self.lib.stream(controls.ctypes.data, n, None, pcm.ctypes.data)
        self.lib.stream(controls.ctypes.data, n, words.ctypes.data, None)
        return pcm.transpose(0, 2, 1).reshape(-1, 2).astype(np.int32), (words >> 16).astype(np.uint16)

    def run(self, packets, seed=0x5a5a):
        instances = []
        for i, words in enumerate(packets):
            values = words.ravel().tolist()
            instances.append(G.Instance(values[::2], values[1::2], knobs=[0]*12, core=i//4))
        result = G.run(self.asm, instances, image=self.image, dirty=seed, guard=1064,
                       extra=("-audio", 0), timeout=300)
        assert not any(result.stray + result.clobbers), result.stdout[-1500:]
        outputs = []
        for left, right in result.outputs:
            outputs.append(np.array([left, right], dtype=np.int32).T >> 8)
        return outputs, result
