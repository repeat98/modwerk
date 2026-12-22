"""Run the stock module engine and the assembled study from identical controls."""
import ctypes as C
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
MODULE = SDK / "octatrack/modules/syntiz"
sys.path.insert(0, str(SDK / "octatrack/tools"))
import dsp_gate as G

NAMES = ("SAW", "PULSE", "ENS", "TABLE", "MORPH", "CHOIR")
FIELDS = ("model det uni wide sub sub2 pw pwm pws n2 n3 n4 chor drive rtrg "
          "table morph msweep sync wav2 mix wid fade bit1 bit2").split()


class Rig:
    def __init__(self, work):
        library = Path(work) / "bridge.so"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-Wno-unknown-pragmas", "-fPIC", "-shared",
                        "-O2", "-I", MODULE, HERE / "bridge.c", "-o", library], check=True)
        self.lib = C.CDLL(str(library))
        self.lib.stream.argtypes = [C.c_void_p]*3 + [C.c_uint, C.c_void_p, C.c_void_p]
        self.lib.stream.restype = None
        self.lib.copy_tables.argtypes = [C.c_void_p]
        self.lib.copy_tables.restype = None
        self.defaults = np.ctypeslib.as_array(
            (C.c_uint8 * len(FIELDS) * 6).in_dll(self.lib, "wave_defaults"))
        tables = np.empty(16384, np.int16)
        self.lib.copy_tables(tables.ctypes.data)
        # Two offset-binary 12-bit samples per P word. This preserves the
        # nearest-neighbour sound, including the TABLE model's aliasing.
        cells = tables.astype(int) + 2048
        assert cells.min() >= 0 and cells.max() < 4096
        bank = cells[0::2] | (cells[1::2] << 12)
        self.asm = G.assemble(HERE / "voice.asm", work, replace={"@BANK@": "$4000"})
        errors = G.trap_problems(self.asm)
        assert not errors, errors[:10]
        # Independent 1024-word chorus lines at the harness's four allocator slots.
        alloc = {G.ALLOC_AT + i*2: 0x4000 + i*1024 for i in range(4)}
        self.image = self.asm.image(extra=[(G.P, 0x4000, bank.tolist())], x=alloc)
        assert self.asm.org + len(self.asm.words) <= 0x4000
        print(len(self.asm.words), "code words +", len(bank), "table words", flush=True)

    def controls(self, model, n, **values):
        rows = np.tile(self.defaults[model], (n, 1))
        for field, value in values.items():
            rows[:, FIELDS.index(field)] = value
        return rows

    def prepare(self, rows, hz, triggers):
        n = len(rows)
        controls = np.ascontiguousarray(rows, np.uint8)
        inc = np.broadcast_to(np.rint(np.asarray(hz)*2**32/44100), (n,)).astype(np.uint32)
        trig = np.ascontiguousarray(triggers, np.uint8)
        assert controls.shape == (n, len(FIELDS)) and trig.shape == (n,) and n
        assert controls[:, 0].max() < 6 and controls.max() <= 127
        args = controls.ctypes.data, inc.ctypes.data, trig.ctypes.data, n
        pcm = np.empty(n*16, np.int16)
        words = np.zeros((n, 32), np.uint16)
        self.lib.stream(*args, None, pcm.ctypes.data)
        self.lib.stream(*args, words.ctypes.data, None)
        return pcm.astype(np.int32), words

    def run(self, packets, seed=0x5a5a):
        instances = []
        for i, words in enumerate(packets):
            values = words.ravel().tolist()
            instances.append(G.Instance(values[::2], values[1::2], knobs=[0]*12, core=i//4))
        result = G.run(self.asm, instances, image=self.image, dirty=seed, guard=1024,
                       extra=("-audio", 0), timeout=300)
        assert not any(result.stray + result.clobbers), result.stdout[-1500:]
        outputs = []
        for left, right in result.outputs:
            assert left == right
            outputs.append(np.array(left, dtype=np.int32) >> 8)
        return outputs, result
