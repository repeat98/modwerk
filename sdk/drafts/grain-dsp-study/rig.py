"""Run the stock module engine and the assembled study from identical controls."""
import ctypes as C
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
MODULE = SDK / "octatrack/modules/grain"
sys.path.insert(0, str(SDK / "octatrack/tools"))
import dsp_gate as G

FIELDS = "pos size dens spray shape direction pan sync scan edge trig tempo24".split()
CAPACITY = 16384


class Rig:
    def __init__(self, work, capacity=CAPACITY):
        work = Path(work)
        self.capacity = capacity
        assert 1 <= capacity <= CAPACITY
        library = work / "bridge.so"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-fPIC", "-shared",
                        "-O2", "-I", MODULE, HERE / "bridge.c", "-o", library], check=True)
        self.lib = C.CDLL(str(library))
        self.lib.stream.argtypes = ([C.c_void_p] + [C.c_uint]*5 + [C.c_void_p] +
                                    [C.c_uint]*2 + [C.c_void_p]*4)
        self.lib.stream.restype = C.c_int
        self.lib.windows.argtypes = [C.c_void_p]
        self.lib.windows.restype = None
        windows = np.empty(1024, np.uint16)
        self.lib.windows(windows.ctypes.data)
        assert windows.max() < 32768
        self.asm = G.assemble(HERE / "voice.asm", work)
        errors = G.trap_problems(self.asm)
        assert not errors, errors[:10]
        assert self.asm.org + len(self.asm.words) <= 0x3000
        self.slots = min(4, CAPACITY // capacity)
        alloc = {G.ALLOC_AT + i*2: 0x4000 + 2*i*capacity for i in range(self.slots)}
        extra = [(G.P, 0x3000, (windows.astype(int) << 8).tolist()),
                 (G.X, G.STATE_X[0], G.garbage(522, G.STATE_X[1]))]
        self.image = self.asm.image(extra=extra, x=alloc)
        print(len(self.asm.words), "code words + 1024 window words", flush=True)

    def controls(self, n, speed=1, **values):
        rows = np.tile(np.array([24<<8, 60, 127, 50, 0, 64, 87, 0, 0, 0, 0, 2880, 0, 0], np.int64), (n, 1))
        rows[0, 10] = 1
        for field, value in values.items():
            rows[:, FIELDS.index(field)] = value
        assert np.all((np.asarray(speed) >= .5) & (np.asarray(speed) <= 2))
        step = np.rint(np.asarray(speed)*2**32).astype(np.int64)
        rows[:, 12] = step >> 32
        rows[:, 13] = step & 0xffffffff
        return rows.astype(np.int32)

    def prepare(self, sample, rows, width=2, page=257, missing=0xffffffff):
        pcm = np.ascontiguousarray(sample, np.int16).reshape(len(sample), -1)
        n, size, channels = len(rows), len(pcm), pcm.shape[1]
        assert channels in (1, 2) and width in (2, 3) and size and page
        controls = np.ascontiguousarray(rows, np.int32)
        assert controls.shape == (n, 14) and n
        assert np.all((controls[:, 11] >= 24) & (controls[:, 11] <= 24*300))
        raw = np.empty((*pcm.shape, width), np.uint8)
        raw[:, :, :2] = pcm.astype(">i2").view(np.uint8).reshape(*pcm.shape, 2)
        if width == 3:
            raw[:, :, 2] = np.arange(size*channels).reshape(pcm.shape) % 256
        ref = np.empty((n*16, 2), np.int32)
        packets = np.empty((n, 32), np.uint32)
        load = np.empty(((self.capacity+13)//14, 32), np.uint32)
        active = C.c_uint()
        count = self.lib.stream(raw.ctypes.data, size, channels, width, page, missing,
                                controls.ctypes.data, n, self.capacity, ref.ctypes.data,
                                packets.ctypes.data, load.ctypes.data, C.byref(active))
        # A miss switches to the raw PCM route at this block boundary.
        stop = active.value
        np.testing.assert_array_equal(ref[16*stop:], packets[stop:].view(np.int32).reshape(-1, 2))
        if not stop:
            return ref >> 16, None, 0
        words = np.vstack((load[:count], packets[:stop]))
        assert not np.any(words & 65535)
        return ref >> 16, (words >> 16).astype(np.uint16), count

    def run(self, packets, seed=0x5a5a):
        assert len(packets) <= 2*self.slots
        instances = []
        for i, words in enumerate(packets):
            values = words.ravel().tolist()
            instances.append(G.Instance(values[::2], values[1::2], knobs=[0]*12, core=i//self.slots))
        result = G.run(self.asm, instances, image=self.image, dirty=seed, guard=2*self.capacity,
                       extra=("-audio", 0), timeout=300)
        assert not any(result.stray + result.clobbers), result.stdout[-1500:]
        outputs = []
        for left, right in result.outputs:
            raw = np.array([left, right], dtype=np.int32).T
            assert not np.any(raw & 255)
            outputs.append(raw >> 8)
        return outputs, result
