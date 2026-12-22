# SPDX-License-Identifier: GPL-3.0-or-later
"""Run a packaged source engine (dsp-sites.json site 5) in the DSP56300 interpreter, called as the base's chain calls it.

    engine = SourceEngine(text, init={0x7c00: words})      # the authored engine text, @CONT@ still in it
    out, spent = engine.track(record, slot=2)               # 168 record words; None when it returned to the chain
    engine.x(address)                                       # any X word

Every call checks what site 5 promises the stock code (hook_engines.py's exit engines): a foreign record costs only b,
r4 and x0; an owned one keeps r2, r3, r7, n0, n2-n6, m2, m3 and m7, leaves one return on the stack, and writes only the
engine's own X words, X:$0-$1f and X:$20b. It is the interpreter's instruction count, never chip cycles.
Needs c++ and octabam's emulator build (npm run upstream:tools, then its out/emu; OT_EMU_BUILD names another).
"""
import ctypes
import os
from pathlib import Path
import random
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / 'machines/octatrack/module-adapters')]
import dsp_gate as G  # noqa: E402
import resident_dsp  # noqa: E402

EMU = Path(os.environ.get('OT_EMU_BUILD', Path.home() / '.cache/modwerk-upstream/octabam/out/emu'))
CONT, ORG, RECORD, M = 0x426, 0x2000, 0x6000, 0xffffff
_lib = None


def available():
    return G.tools_present() and (EMU / 'dsp56300/dsp56kEmu/libdsp56kEmu.a').is_file()


def _library():
    global _lib
    if _lib is None:
        source = EMU.parents[1] / 'vendor/dsp56300/source'
        libs = [EMU / 'dsp56300' / n for n in ('dsp56kEmu/libdsp56kEmu.a', 'dsp56kBase/libdsp56kBase.a', 'asmjit/libasmjit.a')]
        with tempfile.TemporaryDirectory() as work:
            out = Path(work) / 'source_engine.so'
            subprocess.run(['c++', '-std=gnu++17', '-O2', '-DNDEBUG', '-flto', '-fPIC', '-shared', '-fwrapv', '-DDSP56300_DEBUGGER=0', '-DTE_HOST=1',
                            '-DASMJIT_STATIC', '-w', '-I', source, '-I', source / 'asmjit/src', HERE / 'source_engine.cpp', *libs,
                            '-lpthread', '-o', out], check=True)
            _lib = ctypes.CDLL(str(out))
        _lib.se_new.restype = ctypes.c_void_p
        word, words = ctypes.c_uint32, ctypes.POINTER(ctypes.c_uint32)
        for f, rest in ((_lib.se_free, []), (_lib.se_p, [word] * 2), (_lib.se_set, [word] * 2), (_lib.se_get, [word]),
                        (_lib.se_call, [word, word, words, words, word])):
            f.argtypes = [ctypes.c_void_p] + rest
        _lib.se_get.restype = word
    return _lib


def assemble(text, work, org=ORG, forms=('x0,y1',)):
    """(words, labels, trap problems) of an engine text, as hook_engines assembles it."""
    last = []

    def one(source, origin, folder):
        last.append(G.assemble(source, folder, org=origin, name='engine%x' % origin))
        return last[-1].words, last[-1].syms
    words, labels = resident_dsp.assemble_authored(text.replace('@CONT@', '$%x' % CONT), org, Path(work), one)
    return words, labels, G.trap_problems(last[-1], forms)


class SourceEngine:
    def __init__(self, text, init, tables=(), forms=('x0,y1',)):
        """`tables`: P words that replace the text's last word, as hook_engines.exit_engine's tables_p.
        `forms`: the products' operand orders (dsp_gate.trap_problems); None takes any the disassembler finds signed."""
        with tempfile.TemporaryDirectory() as work:
            self.words, self.labels, problems = assemble(text, work, forms=forms)
        if problems:
            raise ValueError(problems)
        if tables:
            self.words = self.words[:-1] + list(tables)
        self.lib, self.init = _library(), init
        self.h = ctypes.c_void_p(self.lib.se_new())
        for i, w in enumerate(self.words):
            self.lib.se_p(self.h, ORG + i, w)
        self.random = random.Random(5)
        self.reset()

    def __del__(self):
        if getattr(self, 'h', None):
            self.lib.se_free(self.h)

    def reset(self):
        """The base's reset: the package's initial X words."""
        for at, words in self.init.items():
            for i, w in enumerate(words):
                self.lib.se_set(self.h, at + i, w)

    def x(self, at):
        return self.lib.se_get(self.h, at)

    def track(self, record, slot=0, offset=0xbad20c, top=None):
        """One call for the core's track `slot`, 0-3: (its 32 output words or None, instructions). The record's high
        bytes are filled at random: the host port promises only 16 bits; `top` is one byte for all of them. `offset` is
        stock's split point, X:$20c."""
        assert len(record) == 168 and all(0 <= w < 65536 for w in record)
        put, rnd = self.lib.se_set, self.random
        guards = [at + d for at, words in self.init.items() for d in (-1, len(words))] + [RECORD - 1, RECORD + 168, 0x20, 0x20a]
        for at in guards + list(range(0x20)):
            put(self.h, at, 0xbad000 + (at & 0xfff))
        put(self.h, 0x209, RECORD); put(self.h, 0x418, slot * 0x20); put(self.h, 0x20b, 0x1e00); put(self.h, 0x20c, offset)
        for i, w in enumerate(record):
            put(self.h, RECORD + i, w | (rnd.randrange(256) if top is None else top) << 16)
        regs = [rnd.randrange(0x4000) for _ in range(16)] + [M] * 8
        got, spent = (ctypes.c_uint32 * 24)(*regs), ctypes.c_uint32()
        how = self.lib.se_call(self.h, ORG, CONT, got, ctypes.byref(spent), 100000)
        assert how in (0, 1), 'the engine did not leave the site: %d' % how
        free = {4} if how == 0 else {0, 1, 4, 5, 6, 8 + 1, 8 + 7}
        assert all(got[i] == regs[i] for i in range(24) if i not in free), 'the engine lost a register'
        assert all(self.x(at) == 0xbad000 + (at & 0xfff) for at in guards), 'the engine wrote outside its words'
        assert (self.x(0x20b), self.x(0x20c)) == (0x1e00 if how == 0 else 0x1e80, offset)
        if how == 0:
            assert all(self.x(at) == 0xbad000 + at for at in range(0x20)), 'a refused record reached the audio'
            return None, spent.value
        return [self.x(i) for i in range(0x20)], spent.value
