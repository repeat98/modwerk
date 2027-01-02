"""El motor en C y la voz DSP ensamblada, con los mismos mandos.

Herramientas: $DSP_ASM, $DSP_HOST, $DSP_DISASM y $MODWERK_SDK (la carpeta sdk/ de un checkout, por dsp_gate.py)."""
import ctypes as C
import os
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ENGINE = HERE / "engine"
sys.path.insert(0, str(Path(os.environ.get("MODWERK_SDK", HERE.parents[1])) / "octatrack/tools"))
import dsp_gate as G

FIELDS = "ptch rtio rtio_frac dept beat fdbk dist voic brng move dtyp sprd fresh".split()
# los de la pagina del modulo (machine/fdrone_machine.c, defaults), sprd WIDE
DEFAULTS = [28 << 8, 24, 0, 40, 30, 0, 0, 3, 0, 24, 0, 90, 1]


class Rig:
    def __init__(self, work):
        work = Path(work)
        library = work / "bridge.so"
        subprocess.run(["gcc", "-Wall", "-Wextra", "-Wno-unused-function", "-fPIC", "-shared", "-O2", "-I", ENGINE,
                        HERE / "bridge.c", ENGINE / "fd_tables.c", "-o", library], check=True)
        self.lib = C.CDLL(str(library))
        self.lib.stream.argtypes = [C.c_void_p, C.c_uint, C.c_void_p, C.c_void_p]
        s1k, s4k, ph = np.empty(1025, np.int16), np.empty(4096, np.int16), np.empty(8, np.uint32)
        self.lib.tables(s1k.ctypes.data_as(C.c_void_p), s4k.ctypes.data_as(C.c_void_p))
        self.lib.seeds(ph.ctypes.data_as(C.c_void_p))
        seeds = [w for v in ph.tolist() for w in (v >> 8, (v & 255) << 16)]
        tables = [(G.P, 0x2800, seeds), (G.P, 0x3000, [int(v) & 0xffffff for v in s1k]),
                  (G.P, 0x3800, [int(v) & 0xffffff for v in s4k])]
        source = work / "voice.asm"
        shutil.copy(HERE / "voice.asm", source)
        self.asm = G.assemble(source.read_text(), work)
        errors = G.trap_problems(self.asm)
        assert not errors, errors[:10]
        assert self.asm.org + len(self.asm.words) <= 0x2800, len(self.asm.words)
        self.image = self.asm.image(extra=tables + [(G.X, G.STATE_X[0], G.garbage(522, G.STATE_X[1]))])
        self.table_words = sum(len(t) for _, _, t in tables)

    def rows(self, n, **values):
        rows = np.tile(np.array(DEFAULTS, np.uint16), (n, 1))
        for field, value in values.items():
            rows[:, FIELDS.index(field)] = value
        return rows

    def prepare(self, rows):
        """referencia en C (n*16, 2) y paquetes (n, 32)"""
        rows = np.ascontiguousarray(rows, np.uint16)
        n = len(rows)
        assert rows.shape == (n, len(FIELDS)) and n
        pcm = np.zeros((n, 32), np.int16)
        words = np.zeros((n, 32), np.uint32)
        self.lib.stream(rows.ctypes.data, n, None, pcm.ctypes.data)
        self.lib.stream(rows.ctypes.data, n, words.ctypes.data, None)
        assert not (words & 0xffff).any()
        return pcm.reshape(-1, 2).astype(np.int32), (words >> 16).astype(np.uint16)

    def run(self, packets, seed=0x5a5a):
        instances = []
        for i, words in enumerate(packets):
            v = words.ravel().tolist()
            instances.append(G.Instance(v[::2], v[1::2], knobs=[0] * 12, core=i // 4))
        result = G.run(self.asm, instances, image=self.image, dirty=seed, guard=True, extra=("-audio", 0),
                       timeout=900)
        assert not any(result.stray + result.clobbers), result.stdout[-1500:]
        return [np.array([l, r], dtype=np.int32).T >> 8 for l, r in result.outputs], result


def as_machine(rows):
    """fresh como lo pone la maquina: 2 cuando los mandos llevan 40 frames quietos."""
    still = 0
    for i in range(len(rows)):
        still = still + 1 if i and (rows[i, :12] == rows[i - 1, :12]).all() else 0
        rows[i, 12] = 2 if still >= 40 else 1
    return rows
