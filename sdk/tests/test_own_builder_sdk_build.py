# SPDX-License-Identifier: GPL-3.0-or-later
"""sdk/firmware_builder/sdk/elf.py on seeded synthetic objects (valid, truncated and corrupted) and on the objects the
cross toolchain writes.

The synthetic cases hash every result (the fields read, or the exception) into one SHA-256 and compare it with
SYNTHETIC, taken when they were byte for byte the upstream reader's it was written to match (6 December 2026). A
change that moves it changes what the reader returns: when that is intended, put the digest the failure names there.
"""
import hashlib
import os
from pathlib import Path
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'sdk'))
from firmware_builder.sdk import elf as own_elf  # noqa: E402

CROSS = os.environ.get('ELEKLOADER_CROSS', 'm68k-elf-')
TOOLS = bool(shutil.which(CROSS + 'gcc'))
CONSTANTS = {'SHT_SYMTAB': 2, 'SHT_RELA': 4, 'SHT_NOBITS': 8, 'SHT_REL': 9, 'SHN_UNDEF': 0, 'SHN_ABS': 0xFFF1,
             'SHN_COMMON': 0xFFF2, 'STB_LOCAL': 0, 'STB_GLOBAL': 1, 'STB_WEAK': 2, 'STT_NOTYPE': 0, 'STT_OBJECT': 1,
             'STT_FUNC': 2, 'STT_SECTION': 3, 'STT_FILE': 4, 'R_68K_NONE': 0, 'R_68K_32': 1, 'R_68K_16': 2, 'R_68K_8': 3,
             'R_68K_PC32': 4, 'R_68K_PC16': 5, 'R_68K_PC8': 6,
             'RNAMES': {1: 'abs32', 4: 'pc32', 5: 'pc16', 2: 'abs16', 3: 'abs8', 6: 'pc8'}}
SYNTHETIC = '41a096940ec26005f6f2679fd9e06d7b51e8656f06b9422d70f916e6db6e85b6'


def describe(mod, raw):
    try:
        e = mod.Elf(raw)
    except Exception as error:  # noqa: BLE001 - the exception itself is hashed
        return ('raises', type(error).__name__, str(error))
    return (e.etype,
            [(s.idx, s.name, s.type, s.flags, s.offset, s.size, s.link, s.info, s.align, bytes(s.data))
             for s in e.sections],
            [(y.idx, y.name, y.value, y.size, y.bind, y.type, y.shndx) for y in e.symbols],
            {k: [(o, t, y.idx, a) for o, t, y, a in v] for k, v in e.relocs.items()},
            [(n, getattr(e.section(n), 'idx', None)) for n in ('.text', '.symtab', '.nope', '')])


def synthetic_elf(rng):
    """A random 32-bit big-endian relocatable object: string tables, a symbol table, data, NOBITS and RELA (or REL)."""
    names = [''] + ['.s%d' % i for i in range(rng.randrange(1, 6))]
    strtab = b'\0' + b''.join(('sym%d' % i).encode() + b'\0' for i in range(12))
    nsyms = rng.randrange(0, 12)
    symtab = b''.join(struct.pack('>IIIBBH', rng.choice([0, 1, 6, 11]), rng.getrandbits(32), rng.getrandbits(8),
                                  rng.getrandbits(8), 0, rng.choice([0, 1, 4, 0xFFF1, 0xFFF2]))
                      for _ in range(nsyms))
    body, shdrs = bytearray(52), []
    shstr = b''.join(n.encode() + b'\0' for n in names + ['.shstrtab', '.strtab', '.symtab', '.rela', '.bss'])
    offs, at = {}, 0
    for n in names + ['.shstrtab', '.strtab', '.symtab', '.rela', '.bss']:
        offs[n], at = at, at + len(n) + 1

    def add(name, typ, data, link=0, info=0, size=None):
        off = len(body)
        body.extend(data)
        shdrs.append((offs[name], typ, rng.choice([0, 2, 6]), 0, off, len(data) if size is None else size,
                      link, info, rng.choice([1, 2, 4, 16]), 0))
    shdrs.append((0,) * 10)
    for n in names[1:]:
        add(n, 1, bytes(rng.getrandbits(8) for _ in range(rng.randrange(0, 24))))
    add('.shstrtab', 3, shstr)
    stri = len(shdrs)
    add('.strtab', 3, strtab)
    add('.symtab', 2, symtab, link=stri)
    rels = b''.join(struct.pack('>IIi', rng.randrange(64), (rng.randrange(max(1, nsyms + 1)) << 8) | rng.randrange(8),
                                rng.randrange(-99, 99)) for _ in range(rng.randrange(0, 6)))
    add('.rela', rng.choice([4, 4, 4, 9]), rels, info=rng.randrange(len(shdrs)))
    add('.bss', 8, b'', size=rng.randrange(64))
    shoff = len(body)
    for h in shdrs:
        body.extend(struct.pack('>IIIIIIIIII', *h))
    body[:52] = (b'\x7fELF\x01\x02\x01' + bytes(9) + struct.pack('>HHIIIIIHHHHHH', 1, 4, 1, 0, 0, shoff, 0, 52, 0,
                                                                   0, 40, len(shdrs), stri - 1))
    return bytes(body)          # e_shstrndx: .shstrtab sits right before .strtab


def mutate(rng, raw):
    kind = rng.randrange(6)
    if kind == 0:
        return raw
    if kind == 1:
        return raw[:rng.randrange(len(raw) + 1)]
    data = bytearray(raw)
    for _ in range(rng.randrange(1, 8)):
        data[rng.randrange(len(data))] = rng.getrandbits(8)
    return bytes(data)


class Elf(unittest.TestCase):
    def test_constants(self):
        self.assertEqual({name: getattr(own_elf, name) for name in CONSTANTS}, CONSTANTS)

    def test_synthetic(self):
        rng, kinds, seen = random.Random(0x5eed), set(), hashlib.sha256()
        for case in range(6000):
            raw = mutate(rng, synthetic_elf(rng)) if case % 7 else bytes(rng.getrandbits(8) for _ in range(case % 70))
            if case % 11 == 0:
                raw = b'\x7fELF' + raw[4:]
            got = describe(own_elf, raw)
            seen.update(repr(got).encode() + b'\n')
            kinds.add(got[1] if got[0] == 'raises' else 'ok')
        self.assertIn('ok', kinds)
        self.assertGreater(len(kinds), 3, kinds)          # several refusal kinds were reached
        self.assertEqual(seen.hexdigest(), SYNTHETIC, 'the reader\'s results changed')

    @unittest.skipUnless(TOOLS, 'no %sgcc' % CROSS)
    def test_toolchain_objects(self):
        sources = {
            'a.c': 'int counter; static int hidden = 3; extern int other(int);\n'
                   '__attribute__((weak)) int soft(void) { return 1; }\n'
                   'int f(int x) { return other(x) + hidden + counter + soft(); }\n'
                   'const char *name = "abc";\n',
            'b.s': '        .section .run, "ax"\n        .globl entry\nentry:  jsr far\n        bra.w entry\n'
                   '        lea (local,%pc),%a0\n        rts\nlocal:  .long entry+4\n        .section .bss\n'
                   '        .skip 12\n        .section .fast, "ax"\n        .long ext - .\n',
        }
        with tempfile.TemporaryDirectory() as work:
            objs = []
            for name, text in sources.items():
                src = Path(work, name)
                src.write_text(text)
                obj = str(src) + '.o'
                tool = ['gcc', '-mcpu=5208', '-O2', '-c'] if name.endswith('.c') else ['as', '-mcpu=5208']
                subprocess.run([CROSS + tool[0], *tool[1:], '-o', obj, str(src)], check=True)
                objs.append(obj)
            linked = os.path.join(work, 'all.o')
            subprocess.run([CROSS + 'ld', '-r', '-o', linked, *objs], check=True)
            for obj in objs + [linked]:
                raw = Path(obj).read_bytes()
                self.assertNotEqual(describe(own_elf, raw)[0], 'raises', obj)
                self.assertEqual(describe(own_elf, raw)[:4], describe(own_elf, own_elf.Elf.load(obj).raw)[:4])
                self.assertIn('.symtab', [s.name for s in own_elf.Elf(raw).sections], obj)


if __name__ == '__main__':
    unittest.main()
