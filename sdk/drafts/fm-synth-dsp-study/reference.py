"""Capture FM Synth's pre-AMP PCM and control decisions in its existing test rig."""
import struct
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from unicorn import UC_HOOK_CODE

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
sys.path.insert(0, str(SDK / "octatrack/modules/synth"))
from test_envelope import Voice, T, build


@dataclass(frozen=True)
class Note:
    inc: int
    gain: int
    step: int
    reset: bool


@dataclass(frozen=True)
class Block:
    mono: bool
    ratio: int
    feedback: int
    notes: tuple


class Reference(Voice):
    """Use the published machine's frame logic and both oscillator kernels."""

    def __init__(self, compiled, voices, attack=3, release=26):
        super().__init__(compiled, voices=voices, attack=attack, release=release)
        self.voices = voices
        self.ratios = struct.unpack(">32H", self.u.mem_read(self.sym["sy_ratio"], 64))
        self.old = [None]*4
        for label in ("sy_mono", "po_fill"):
            addr = self.sym[label]
            self.u.hook_add(UC_HOOK_CODE, self.capture, begin=addr, end=addr)

    def legato(self):
        part = self.read(self.sym["PART_PTR"], 4)
        self.u.mem_write(part + self.sym["AMP_P2_OFF"] + 30*T + self.sym["LEG_SLOT2"], b"\x01")

    def capture(self, uc, address, size, data):
        mono = address == self.sym["sy_mono"]
        assert self.block is None
        self.entered = self.count
        notes = [None]*4
        ratio = self.ratios[self.params[1] >> 2]
        fb = self.params[4] * 516
        for i in range(1 if mono else 4):
            addr = (self.sym["sy_state"] + 128*T if mono else
                    self.sym["po_voices"] + 256*T + 64*i)
            state = uc.mem_read(addr, 128 if mono else 64)
            if not mono and not state[36]:
                continue
            pc, pm, _, inc, mi, index, gain, feedback, last = struct.unpack_from(">9I", state)
            step, = struct.unpack_from(">h", state, 126 if mono else 38)
            prev, = struct.unpack_from(">H", state, 38 if mono else 60)
            assert feedback == fb and mi == ((inc >> 8)*ratio & 0xffffffff)
            reset = not (pc or pm or index or last or prev)
            if not reset:
                assert self.old[i] == (pc, pm, index, prev), (self.old[i], pc, pm, index, prev)
            self.old[i] = ((pc + inc*16) & 0xffffffff, (pm + mi*16) & 0xffffffff,
                           index + 16*step, gain)
            notes[i] = Note(inc, gain, step, reset)
        self.block = Block(mono, ratio, fb, tuple(notes))

    def play(self, start=False, release=False, glide=0):
        self.block = None
        self.entered = None
        if release:
            if self.voices == 1:
                self.event("po_rel", 0x40)
            else:
                # The synthetic note-off expires each sounding note's HOLD.
                # po_frame then runs the real per-note release and free logic.
                for i in range(4):
                    addr = self.sym["po_voices"] + 256*T + 64*i
                    if self.read(addr + self.sym["V_STATE"], 1) == 1:
                        self.u.mem_write(addr + self.sym["V_HOLD"], struct.pack(">I", 1))
        samples = np.asarray(self.render(0 if start else None, glide), dtype=np.int32) << 8
        # Include the render epilogue, exclude the frame and note setup.
        self.kernel = 0 if self.entered is None else self.count - self.entered
        if self.block is None:
            assert not np.any(samples)
            self.block = Block(self.voices == 1, 0, 0, (None,)*4)
        return samples, self.block
