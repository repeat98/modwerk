# SPDX-License-Identifier: GPL-3.0-or-later
"""Run compiled ColdFire functions on upstream ot_emu's V4e core, with Python in place of the stock ones they call.

    cpu = ColdFire({0x40004008: flex_render})   # called with the stack's arguments; its result goes to d0
    cpu.load(0x47000000, image)
    cpu.call(address, 1, 2, 3)                   # d0; cpu.spent holds the instructions, never cycles
Needs c++ and octabam's emulator build (npm run upstream:tools, then its out/emu; OT_EMU_BUILD names another).
"""
import ctypes
from pathlib import Path
import struct
import subprocess
import tempfile

from source_engine import EMU

STACK, STOP = 0x47f00000, 0x47f80000
_lib = None


def available():
    return (EMU / 'libot_machine.a').is_file()


def _library():
    global _lib
    if _lib is None:
        top, here = EMU.parents[1], Path(__file__).resolve().parent
        libs = [EMU / n for n in ('libot_machine.a', 'mc68k/lib68kEmu.a', 'dsp56300/dsp56kEmu/libdsp56kEmu.a',
                                  'dsp56300/dsp56kBase/libdsp56kBase.a', 'dsp56300/asmjit/libasmjit.a')]
        with tempfile.TemporaryDirectory() as work:
            out = Path(work) / 'coldfire_core.so'
            subprocess.run(['c++', '-std=c++17', '-O2', '-fPIC', '-shared', '-I', top / 'tools/emu/ot_emu', '-I', top / 'vendor',
                            '-I', top / 'vendor/dsp56300/source', here / 'coldfire_core.cpp', *libs, '-lpthread', '-o', out], check=True)
            _lib = ctypes.CDLL(str(out))
        word, m, many = ctypes.c_uint32, ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint32)
        _lib.cf_new.restype = m
        for f, args in ((_lib.cf_free, [m]), (_lib.cf_put, [m, word, ctypes.c_char_p, word]), (_lib.cf_get, [m, word, ctypes.c_char_p, word]),
                        (_lib.cf_set, [m, ctypes.c_int, word]), (_lib.cf_reg, [m, ctypes.c_int]),
                        (_lib.cf_run, [m, many, ctypes.c_int, many, word])):
            f.argtypes = args
        _lib.cf_reg.restype = word
    return _lib


class ColdFire:
    def __init__(self, stock=None):
        self.lib, self.stock = _library(), stock or {}
        self.m = self.lib.cf_new()
        self.spent = 0

    def __del__(self):
        if getattr(self, 'm', None):
            self.lib.cf_free(self.m)

    def load(self, at, data):
        self.lib.cf_put(self.m, at, bytes(data), len(data))

    def read(self, at, n):
        out = ctypes.create_string_buffer(n)
        self.lib.cf_get(self.m, at, out, n)
        return out.raw

    def put(self, at, *longs):
        self.load(at, struct.pack('>%dI' % len(longs), *(v & 0xffffffff for v in longs)))

    def long(self, at):
        return struct.unpack('>I', self.read(at, 4))[0]

    def call(self, address, *args, limit=2000000):
        """The C call; the callee-saved registers and the stack must come back."""
        kept = [r for r in range(2, 15) if r not in (8, 9)]
        for r in kept:
            self.lib.cf_set(self.m, r, 0x5a5a0000 + r)
        self.put(STACK, STOP, *args)
        self.lib.cf_set(self.m, 17, 0x2700)
        self.lib.cf_set(self.m, 15, STACK)
        self.lib.cf_set(self.m, 16, address)
        stops = (ctypes.c_uint32 * (1 + len(self.stock)))(STOP, *self.stock)
        spent = ctypes.c_uint32()
        while True:
            how = self.lib.cf_run(self.m, stops, len(stops), ctypes.byref(spent), limit)
            if how < 0:
                raise AssertionError('the ColdFire %s at $%x' % ('stopped' if how == -1 else 'did not return', self.lib.cf_reg(self.m, 16)))
            if how == 0:
                break
            sp = self.lib.cf_reg(self.m, 15)
            got = self.stock[stops[how]](*struct.unpack('>4I', self.read(sp + 4, 16)))
            self.lib.cf_set(self.m, 0, got or 0)
            self.lib.cf_set(self.m, 15, sp + 4)
            self.lib.cf_set(self.m, 16, self.long(sp))
        self.spent = spent.value
        assert self.lib.cf_reg(self.m, 15) == STACK + 4 and all(self.lib.cf_reg(self.m, r) == 0x5a5a0000 + r for r in kept), 'a register was lost'
        return self.lib.cf_reg(self.m, 0)
