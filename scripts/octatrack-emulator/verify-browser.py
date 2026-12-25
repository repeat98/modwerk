#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Test the linked sample browser paths on a private OS 1.40C build."""
from pathlib import Path
import struct
import sys

from unicorn.m68k_const import UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'sdk/machines/octatrack/elekloader/stock-fixes'))
from verify_stability import machine  # noqa: E402

cpu = machine(False)
cpu.mem_map(0x460e0000, 0x10000)
FOLDER, NAME, ROW = 0x460e4c00, 0x46104000, 0x46c8d1b8
STACK, BACK = 0x4610f000, 0x40000500
CAT, FIRST, SECOND = 0x460e48f0, 0x460e4afc, 0x460e49f8
SENTINEL = b'\xa5' * 4


def call(entry, *args):
    cpu.mem_write(STACK, struct.pack('>I' + 'I' * len(args), BACK, *args))
    cpu.reg_write(UC_M68K_REG_A7, STACK)
    cpu.emu_start(entry, BACK, count=20000)
    assert cpu.reg_read(UC_M68K_REG_PC) == BACK
    assert cpu.reg_read(UC_M68K_REG_A7) == STACK + 4
    return cpu.reg_read(UC_M68K_REG_D0)


def operand(site):
    return int.from_bytes(cpu.mem_read(site, 4), 'big')


def check(folder, name):
    path = folder + b'/' + name
    expect = path if len(path) <= 259 else b''
    # Exercise stock's bounded folder copy and both indirect calls, including
    # a full 260-byte folder with no NUL in the copied bytes.
    cpu.mem_write(FOLDER, folder + b'\0')
    cpu.mem_write(NAME, name + b'\0')
    cpu.mem_write(ROW, struct.pack('>II', NAME, 0))
    for dst, site in ((CAT, 0x4006a59a), (FIRST, 0x4006a7e0), (SECOND, 0x4006a8a0)):
        cpu.mem_write(dst - 4, SENTINEL + b'\xcc' * 260)
        # FIRST ends exactly where the current folder starts.
        if dst != FIRST:
            cpu.mem_write(dst + 260, SENTINEL)
        after = cpu.mem_read(dst + 260, 4)
        if dst == CAT:
            assert call(0x4006a554, 0) == dst
        else:
            assert call(operand(site), dst, 0, FOLDER, NAME) == len(expect)
        actual = bytes(cpu.mem_read(dst, 260)).split(b'\0', 1)[0]
        assert actual == expect, (hex(site), len(path), actual[:16], expect[:16])
        assert cpu.mem_read(dst - 4, 4) == SENTINEL
        assert cpu.mem_read(dst + 260, 4) == after
        assert cpu.mem_read(FOLDER, len(folder) + 1) == folder + b'\0'
        assert cpu.mem_read(NAME, len(name) + 1) == name + b'\0'


cases = [(b'F' * size, b'kick.wav') for size in range(245, 266)]
cases += [(b'', b'root.wav'), (b'SETS', b'k' * 250 + b'.wav'),
          (b'SETS', b'k' * 250 + b'.wavx'),  # valid prefix above
          (b'F' * 252, 'ß.wav'.encode()), (b'F' * 253, 'ß.wav'.encode()),
          (b'SETS', b'k' * 600), (b'OK', b'next.wav')]
for item in cases:
    check(*item)
print(f'Browser OK. {len(cases)} paths through all three linked builders, including 259/260 and recovery.')
