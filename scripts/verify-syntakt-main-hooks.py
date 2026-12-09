# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the MAIN hooks through a linked MWH1 build and a USB-loaded MWRM."""
from collections import Counter
from importlib import import_module
import json
from pathlib import Path
import struct
import sys

from unicorn import UC_HOOK_CODE, UcError
from unicorn.m68k_const import UC_M68K_REG_A0, UC_M68K_REG_A2, UC_M68K_REG_A7, UC_M68K_REG_D0

module = import_module('verify-syntakt-usb-modules')
stock, linked = module.stock, module.linked


def verify(image, package, base_sha):
    probe = module.ModuleProbe(image, {})
    cpu = probe.cpu
    assert probe.request(1) == (0, b'\x16\x01\x2aMWH1')
    assert probe.command(0)[48:80].hex() == base_sha
    assert probe.diag() == (1, 0, 0, 0)
    calls = Counter()
    menu, item, closure = (stock.STACK + offset for offset in (0x600, 0x800, 0xa00))
    stock.write_word(cpu, menu, 0x40077a10)
    selected = 0

    def native(machine, pc, _size, _context):
        nonlocal selected
        if pc not in (0x40100992, 0x4000839e, 0x400083f0, 0x4010394c, 0x400fa84c, 0x400fa082):
            return
        calls[pc] += 1
        sp = machine.reg_read(UC_M68K_REG_A7)
        ret, first, second = struct.unpack('>3I', machine.mem_read(sp, 12))
        if pc == 0x40100992:
            assert (first, second) == (0x40012340, 0x40012342)
        elif pc in (0x4000839e, 0x400083f0):
            assert (first, second) == (0x40012340, 0x40012342)
        elif pc == 0x4010394c:
            assert first == 0x54
        elif pc == 0x400fa84c:
            assert first == item
            select = stock.read_word(machine, sp + 12)
            machine.mem_write(closure, bytes(machine.mem_read(select, 16)))
            assert stock.read_word(machine, closure) == menu
            selected = stock.read_word(machine, closure + 12)
            assert 0x46000000 <= selected < 0x46010000
        elif pc == 0x400fa082:
            assert (first, second) == (menu, item)
        machine.reg_write(UC_M68K_REG_A7, sp + 4)
        machine.reg_write(UC_M68K_REG_D0, item if pc == 0x4010394c else 0x1234)
        machine.reg_write(module.UC_M68K_REG_PC, ret)

    cpu.hook_add(UC_HOOK_CODE, native, begin=0x4000839e, end=0x4010394c)

    def site(address, arg=0x40012342, result=0x1234):
        assert linked.run(cpu, address, [arg], Counter(), stop_at=address + 6,
                          return_word=0x40012340) == address + 6
        assert cpu.reg_read(UC_M68K_REG_D0) == result

    def settings():
        cpu.reg_write(UC_M68K_REG_A2, menu)
        assert linked.run(cpu, 0x4005f176, [], Counter(), stop_at=0x4005f17c) == 0x4005f17c
        assert cpu.reg_read(UC_M68K_REG_A0) == 0x40077a10
        assert stock.read_word(cpu, stock.STACK - 4) == 2

    for address in (0x4000a286, 0x4000b420, 0x4000b468):
        site(address)
    settings()
    assert not selected and not probe.diag()[2]

    try:
        tx, session = probe.trial(package)
    except UcError as error:
        pc = cpu.reg_read(module.UC_M68K_REG_PC)
        raise RuntimeError(f'MWRM trial stopped at 0x{pc:08x} ({bytes(cpu.mem_read(pc, 4)).hex()})') from error
    probe.command(9, tx, session)
    assert probe.diag()[2] & 0xffff
    for address, flag in ((0x4000a286, 0x10000), (0x4000b420, 0x20000), (0x4000b468, 0x40000)):
        site(address)
        assert probe.diag()[2] & flag
    for address in (0x4000b420, 0x4000b468):
        site(address, arg=0, result=1)
    settings()
    assert calls[0x400fa082] == 1 and probe.diag()[2] & 0x80000

    def select():
        assert linked.run(cpu, selected, [closure], Counter()) == stock.RETURN

    select()
    assert probe.diag()[2] & 0x100000
    assert all(calls[pc] == 2 for pc in (0x40100992, 0x4000839e, 0x400083f0))
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    tx, session = probe.trial(package)
    probe.command(9, tx, session)
    assert not probe.diag()[2] & 0x1f0000
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    value = probe.diag()[2]
    select()
    settings()
    for address in (0x4000a286, 0x4000b420, 0x4000b468):
        site(address)
    assert probe.diag()[2] == value and calls[0x400fa082] == 1 and not probe.writes
    return ['USB Trial dispatches MAIN tick, draw, key and encoder',
            'Stock draw runs first, unclaimed input reaches stock, and consumed input stops',
            'SETTINGS inserts a base-owned row and dispatches its selection',
            'Undo stops all callbacks and leaves an already built SETTINGS row safe']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked MAIN hook verification without Python optimization.')
    print(json.dumps(verify(sys.stdin.buffer.read(), Path(sys.argv[1]).read_bytes(), sys.argv[2])))
