# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the MAIN hooks through the linked image and a USB-loaded MWRM."""
from collections import Counter
from importlib import import_module
import json
from pathlib import Path
import struct
import sys

from unicorn import UC_HOOK_CODE, UcError
from unicorn.m68k_const import UC_M68K_REG_A0, UC_M68K_REG_A2, UC_M68K_REG_A3, UC_M68K_REG_A7, UC_M68K_REG_D0

module = import_module('verify-syntakt-usb-modules')
stock, linked = module.stock, module.linked


REDRAW = stock.STACK + 0x220


class HooksProbe(module.ModuleProbe):
    def __init__(self, image):
        super().__init__(image, {})
        self.redraws = 0

    def tick(self):
        submits = linked.tick(self.cpu, 6_000_000, redraw_values=(0x35, 1))
        self.redraws += self.cpu.mem_read(REDRAW, 1) == b'\1'
        return submits


def verify(image, package, base_sha, build):
    legacy = build == 'MWH3'
    probe = HooksProbe(image)
    cpu = probe.cpu
    calls = Counter()
    menu, item = (stock.STACK + offset for offset in (0x600, 0x800))
    string, string_rep = (stock.STACK + offset for offset in (0xb00, 0xc00))
    stock.write_word(cpu, menu, 0x40077a10)
    label, select = item + 12, item + 28
    controller, bitmap = stock.STACK + 0x200, stock.STACK + 0x400
    draw_calls = []

    def native(machine, pc, _size, _context):
        if pc not in (0x40100992, 0x4000839e, 0x400083f0, 0x4010394c, 0x400fa082, 0x401bd6aa):
            return
        calls[pc] += 1
        sp = machine.reg_read(UC_M68K_REG_A7)
        ret, first, second = struct.unpack('>3I', machine.mem_read(sp, 12))
        result = 0x1234
        if pc == 0x40100992:
            assert (first, second) == (controller, bitmap)
        elif pc in (0x4000839e, 0x400083f0):
            assert (first, second) == (0x40012340, 0x40012342)
        elif pc == 0x4010394c:
            assert first == 0x54
            result = item
        elif pc == 0x400fa082:
            assert (first, second) == (menu, item)
        elif pc == 0x401bd6aa:
            # Run the real stock string constructor and range copy. Supply
            # storage only where the stock string code would allocate it.
            assert (first, second) == (7, 0), (first, second)
            machine.mem_write(string_rep, bytes(20))
            result = string_rep
        machine.reg_write(UC_M68K_REG_A7, sp + 4)
        machine.reg_write(UC_M68K_REG_D0, result)
        machine.reg_write(module.UC_M68K_REG_PC, ret)

    cpu.hook_add(UC_HOOK_CODE, native, begin=0x4000839e, end=0x401bd6aa)

    def site(address, arg=0x40012342, result=0x1234):
        if address == 0x4000a286:
            # Execute the stock pushes that precede drawAll. A2 holds the
            # controller and A3 holds the bitmap built by the frame code.
            cpu.reg_write(UC_M68K_REG_A2, controller)
            cpu.reg_write(UC_M68K_REG_A3, bitmap)
            assert linked.run(cpu, 0x4000a282, [], Counter(), stop_at=address + 6) == address + 6
            assert cpu.reg_read(UC_M68K_REG_D0) == result
            return
        assert linked.run(cpu, address, [arg], Counter(), stop_at=address + 6,
                          return_word=0x40012340) == address + 6
        assert cpu.reg_read(UC_M68K_REG_D0) == result

    def settings():
        cpu.reg_write(UC_M68K_REG_A2, menu)
        assert linked.run(cpu, 0x4005f176, [], Counter(), stop_at=0x4005f17c) == 0x4005f17c
        assert cpu.reg_read(UC_M68K_REG_A0) == 0x40077a10
        assert stock.read_word(cpu, stock.STACK - 4) == 2

    def invoke(closure):
        callback = stock.read_word(cpu, closure + 12)
        assert 0x46000000 <= callback < 0x46010000
        assert linked.run(cpu, callback, [closure], Counter()) == stock.RETURN

    def read_label():
        stock.write_word(cpu, string, 0)
        cpu.reg_write(UC_M68K_REG_A0, string)
        invoke(label)
        data = stock.read_word(cpu, string)
        assert data == string_rep + 12 and cpu.reg_read(UC_M68K_REG_D0) == string
        assert stock.read_word(cpu, string_rep) == 7
        assert bytes(cpu.mem_read(data, 8)) == b'MODWERK\0'

    # Stock constructs SETTINGS during initialization, before the loader has
    # seen a tick. The same row can later dispatch a USB-loaded subscriber.
    settings()
    assert calls[0x400fa082] == 1 and stock.read_word(cpu, select) == menu
    read_label()
    invoke(select)
    assert probe.request(1) == (0, b'\x16\x01\x2a' + build.encode('ascii'))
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

    # Find the loaded probe's entry in the reserved RAM, then observe the ABI
    # at the actual MWRM call. The assembly probe itself only reads the API.
    draw_offset = struct.unpack_from('>I', package, 76 + 4)[0]
    image_size = struct.unpack_from('>I', package, 8)[0]
    code = package[96:96 + image_size]
    resident, size = 0x46000000, 0x10000
    memory = cpu.mem_read(resident, size)

    def observe_draw(machine, _pc, _size, _context):
        sp = machine.reg_read(UC_M68K_REG_A7)
        draw_calls.append(struct.unpack('>2I', machine.mem_read(sp + 4, 8)))

    offset = memory.find(code)
    assert offset >= 0
    while offset >= 0:
        address = resident + offset + draw_offset
        cpu.hook_add(UC_HOOK_CODE, observe_draw, begin=address, end=address)
        offset = memory.find(code, offset + 1)

    for address, flag in ((0x4000a286, 0x10000), (0x4000b420, 0x20000), (0x4000b468, 0x40000)):
        site(address)
        assert probe.diag()[2] & flag
    expected_draw = (controller, bitmap) if build == 'MWH4' else (bitmap, controller)
    assert draw_calls == [expected_draw], draw_calls
    for address in (0x4000b420, 0x4000b468):
        site(address, arg=0, result=1)
    read_label()
    invoke(select)
    assert probe.diag()[2] & 0x180000 == 0x180000 and calls[0x400fa082] == 1
    assert all(calls[pc] == 2 for pc in (0x40100992, 0x4000839e, 0x400083f0))
    probe.command(1, session=session)
    probe.command(7, tx, session)
    assert cpu.mem_read(REDRAW, 1) == (b'\x35' if legacy else b'\1')
    probe.command(9, tx, session)
    assert cpu.mem_read(REDRAW, 1) == b'\x35'
    tx, session = probe.trial(package)
    probe.command(9, tx, session)
    assert probe.diag()[2] & 0x1f0000 == 0x80000
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    value = probe.diag()[2]
    read_label()
    invoke(select)
    for address in (0x4000a286, 0x4000b420, 0x4000b468):
        site(address)
    assert probe.diag()[2] == value and calls[0x400fa082] == 1 and not probe.writes
    assert draw_calls == [expected_draw]
    cases = ['USB Trial dispatches MAIN tick, draw, key and encoder',
            'MWH4 reproduction sends swapped draw arguments' if build == 'MWH4' else 'Draw callback receives bitmap, then controller from the stock call site',
            'Stock draw runs first, unclaimed input reaches stock, and consumed input stops',
            'SETTINGS constructs a native menu item and renders its label through the stock string constructor',
            'Undo stops all callbacks and leaves an already built SETTINGS row safe']
    if not legacy:
        tx, session = probe.trial(package)
        probe.command(6, tx, session)
        probe.command(9, tx, session)
        assert probe.diag()[1] == 1
        redraws = probe.redraws
        removal = b'MWRM\0\4\0\0' + bytes(20) + package[28:32]
        tx, session = probe.trial(removal)
        probe.command(6, tx, session)
        probe.command(9, tx, session)
        assert probe.diag()[1] == 2
        assert probe.redraws == redraws + 1
        assert draw_calls == [expected_draw]
        cases.append('Undo and Clear request a redraw after the last tick subscriber is removed')
    return cases


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked MAIN hook verification without Python optimization.')
    print(json.dumps(verify(sys.stdin.buffer.read(), Path(sys.argv[1]).read_bytes(), sys.argv[2], sys.argv[3])))
