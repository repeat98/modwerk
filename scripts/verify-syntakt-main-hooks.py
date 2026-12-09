# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the MAIN hooks through the linked image and a USB-loaded MWRM."""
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
    calls = Counter()
    menu, item, closure = (stock.STACK + offset for offset in (0x600, 0x800, 0xa00))
    stock.write_word(cpu, menu, 0x40077a10)
    selected, label = 0, 0
    string = stock.STACK + 0xb00

    def native(machine, pc, _size, _context):
        nonlocal selected, label
        if pc not in (0x40100992, 0x4000839e, 0x400083f0, 0x4010394c, 0x400fa84c, 0x400fa082, 0x401bf082):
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
            label = stock.read_word(machine, second + 12)
            select = stock.read_word(machine, sp + 12)
            machine.mem_write(closure, bytes(machine.mem_read(select, 16)))
            assert stock.read_word(machine, closure) == menu
            selected = stock.read_word(machine, closure + 12)
            assert 0x46000000 <= selected < 0x46010000
        elif pc == 0x400fa082:
            assert (first, second) == (menu, item)
        elif pc == 0x401bf082:
            assert first == string and bytes(machine.mem_read(second, 8)) == b'MODWERK\0'
        machine.reg_write(UC_M68K_REG_A7, sp + 4)
        machine.reg_write(UC_M68K_REG_D0, item if pc == 0x4010394c else 0x1234)
        machine.reg_write(module.UC_M68K_REG_PC, ret)

    cpu.hook_add(UC_HOOK_CODE, native, begin=0x4000839e, end=0x401bf082)

    def site(address, arg=0x40012342, result=0x1234):
        assert linked.run(cpu, address, [arg], Counter(), stop_at=address + 6,
                          return_word=0x40012340) == address + 6
        assert cpu.reg_read(UC_M68K_REG_D0) == result

    def settings():
        cpu.reg_write(UC_M68K_REG_A2, menu)
        assert linked.run(cpu, 0x4005f176, [], Counter(), stop_at=0x4005f17c) == 0x4005f17c
        assert cpu.reg_read(UC_M68K_REG_A0) == 0x40077a10
        assert stock.read_word(cpu, stock.STACK - 4) == 2

    def select():
        assert linked.run(cpu, selected, [closure], Counter()) == stock.RETURN

    # Stock constructs SETTINGS during initialization, before the loader has
    # seen a tick. The same row can later dispatch a USB-loaded subscriber.
    settings()
    assert selected and label and calls[0x400fa082] == 1
    cpu.reg_write(UC_M68K_REG_A0, string)
    assert linked.run(cpu, label, [closure], Counter()) == stock.RETURN
    assert calls[0x401bf082] == 1 and cpu.reg_read(UC_M68K_REG_D0) == string
    select()
    assert probe.request(1) == (0, b'\x16\x01\x2aMWH2')
    assert probe.command(0)[48:80].hex() == base_sha
    assert probe.diag() == (1, 0, 0x80000, 0)
    for address in (0x4000a286, 0x4000b420, 0x4000b468):
        site(address)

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
    select()
    assert probe.diag()[2] & 0x180000 == 0x180000 and calls[0x400fa082] == 1
    assert all(calls[pc] == 2 for pc in (0x40100992, 0x4000839e, 0x400083f0))
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    tx, session = probe.trial(package)
    probe.command(9, tx, session)
    assert probe.diag()[2] & 0x1f0000 == 0x80000
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    value = probe.diag()[2]
    select()
    for address in (0x4000a286, 0x4000b420, 0x4000b468):
        site(address)
    assert probe.diag()[2] == value and calls[0x400fa082] == 1 and not probe.writes
    return ['USB Trial dispatches MAIN tick, draw, key and encoder',
            'Stock draw runs first, unclaimed input reaches stock, and consumed input stops',
            'SETTINGS inserts a base-owned row before the first tick and its selection dispatches a later subscriber',
            'Undo stops all callbacks and leaves an already built SETTINGS row safe']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked MAIN hook verification without Python optimization.')
    print(json.dumps(verify(sys.stdin.buffer.read(), Path(sys.argv[1]).read_bytes(), sys.argv[2])))
