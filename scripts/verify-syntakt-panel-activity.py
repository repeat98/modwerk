# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the linked Panel Activity image, native drawing and USB lifecycle."""
from collections import Counter
from importlib import import_module
import json
from pathlib import Path
import struct
import sys

from unicorn import UC_HOOK_CODE
from unicorn.m68k_const import UC_M68K_REG_A2, UC_M68K_REG_A6, UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC

module = import_module('verify-syntakt-usb-modules')
stock, linked = module.stock, module.linked


class PanelProbe(module.ModuleProbe):
    KEY, ENC, TICK = 0x4000b420, 0x4000b468, 0x4000a220
    BITMAP, PIXELS, PREVIOUS, CTRL = (stock.STACK + at for at in (0x600, 0x800, 0xc00, 0x200))
    LCD_BACK, LCD_FRONT = 0x402d7110, 0x402d7114
    FRAME_BYTES = 1024
    BACKGROUND = (109, 2, 125, 12)
    KEY_MARK = (114, 4, 120, 10)
    ENCODER_MARK = (111, 6, 123, 8)

    def __init__(self, image, card):
        super().__init__(image, card)
        cpu = self.cpu
        self.calls = Counter()
        self.rectangles = []
        self.display = bytearray(self.FRAME_BYTES)
        stock.write_word(cpu, self.CTRL + 0x1c, self.CTRL + 0x14)  # empty stock view list
        stock.write_word(cpu, self.LCD_BACK, self.PIXELS)
        stock.write_word(cpu, self.LCD_FRONT, self.PREVIOUS)
        stock.write_word(cpu, 0x405d4a18, self.PIXELS)
        cpu.mem_write(0x405d4a20, b'\1')  # one-time LCD initialization has run

        def native(machine, pc, _size, _context):
            if pc == 0x400f7fb6:
                sp = machine.reg_read(UC_M68K_REG_A7)
                args = struct.unpack('>6I', machine.mem_read(sp + 4, 24))
                assert args[0] == self.BITMAP, f'rectangle received {args[0]:#x} instead of bitmap {self.BITMAP:#x}'
                self.rectangles.append(args)
            if pc not in (0x4000839e, 0x400083f0, 0x4016e92e, 0x4016e954, 0x4011384c, 0x40113834):
                return
            self.calls[pc] += 1
            sp = machine.reg_read(UC_M68K_REG_A7)
            end, first, second, third = struct.unpack('>4I', machine.mem_read(sp, 16))
            if pc in (0x4000839e, 0x400083f0):
                assert (first, second) == (0x40012340, 0x40012342)
            elif pc == 0x4011384c:
                assert first % 8 == 0 and first < 128 and second < 8
                for i, value in enumerate(machine.mem_read(third, 8)):
                    self.display[(first + i) * 8 + second] = value
            machine.reg_write(UC_M68K_REG_A7, sp + 4)
            machine.reg_write(UC_M68K_REG_D0, 0x1234)
            machine.reg_write(UC_M68K_REG_PC, end)

        for address in (0x400f7fb6, 0x4000839e, 0x400083f0, 0x4016e92e, 0x4016e954, 0x4011384c, 0x40113834):
            cpu.hook_add(UC_HOOK_CODE, native, begin=address, end=address)

    def tick(self):
        return linked.tick(self.cpu, 6_000_000, redraw_values=(0x35, 1))

    def site(self, address, arg, first):
        assert linked.run(self.cpu, address, [arg], Counter(), stop_at=address + 6,
                          return_word=first, limit=20000) == address + 6
        return self.cpu.reg_read(UC_M68K_REG_D0)

    def press(self, address):
        assert self.site(address, 0x40012342, 0x40012340) == 0x1234

    def redraw(self):
        self.cpu.mem_write(self.CTRL + 0x20, b'\0')
        return self.site(self.TICK, 0, self.CTRL) & 0xff

    def draw(self, marked=None):
        # Enter the native redraw path before tick and run through bitmap
        # construction, registered views, the display update and buffer swap.
        cpu = self.cpu
        self.rectangles.clear()
        cpu.mem_write(self.CTRL + 0x20, b'\1')
        cpu.reg_write(UC_M68K_REG_A2, self.CTRL)
        cpu.reg_write(UC_M68K_REG_A6, self.BITMAP + 28)
        assert linked.run(cpu, 0x4000a21e, [], Counter(), stop_at=0x4000a2a0,
                          limit=200000) == 0x4000a2a0
        assert self.rectangles == ([(self.BITMAP, *self.BACKGROUND, 0),
                                    (self.BITMAP, *marked, 1)] if marked else [])
        expected = bytearray(self.FRAME_BYTES)
        if marked:
            x1, y1, x2, y2 = marked
            for x in range(x1, x2 + 1):
                for y in range(y1, y2 + 1):
                    expected[x * 8 + y // 8] |= 0x80 >> (y % 8)
        front = stock.read_word(cpu, self.LCD_FRONT)
        assert bytes(cpu.mem_read(front, len(expected))) == self.display == expected, self.rectangles


def verify(image, package, base_sha, build):
    card = {}
    probe = PanelProbe(image, card)
    assert probe.request(1) == (0, b'\x16\x01\x2a' + build.encode('ascii'))
    assert probe.command(0)[48:80].hex() == base_sha
    assert probe.diag() == (1, 0, 0, 0)
    probe.draw()
    tx, session = probe.trial(package[:-1] + bytes([package[-1] ^ 1]), result=9)
    probe.command(9, tx, session)
    assert not probe.writes

    tx, session = probe.trial(package)
    probe.command(9, tx, session)
    probe.draw()
    probe.press(probe.KEY)
    assert probe.redraw() == 1
    probe.draw(probe.KEY_MARK)
    assert probe.redraw() == 0
    probe.press(probe.ENC)
    assert probe.redraw() == 1
    probe.draw(probe.ENCODER_MARK)
    assert [probe.redraw() for _ in range(58)] == [0] * 57 + [1]
    probe.draw()
    value = probe.diag()[2]
    assert (value & 0x70000) == 0x70000 and value & 0xffff
    assert probe.calls[0x4000839e] == probe.calls[0x400083f0] == 1

    probe.press(probe.KEY)
    probe.redraw()
    probe.draw(probe.KEY_MARK)
    probe.command(1, session=session)
    probe.command(7, tx, session)
    assert probe.cpu.mem_read(probe.CTRL + 0x20, 1) == b'\1'
    probe.command(9, tx, session)
    probe.draw()
    assert probe.diag()[1] == 0 and not probe.writes

    tx, session = probe.trial(package)
    probe.command(6, tx, session)
    probe.command(9, tx, session)
    assert [lba * 512 for lba in probe.writes] == [0x02400000, 0x02bffe00]
    boot = PanelProbe(image, card)
    restore, generation, value, pending = boot.diag()
    assert (restore, generation, pending) == (0, 1, 0) and not boot.writes, (restore, generation, pending)
    assert (boot.diag()[2] & 0xffff) > (value & 0xffff)
    boot.draw()
    boot.press(boot.ENC)
    boot.redraw()
    boot.draw(boot.ENCODER_MARK)

    removal = package[:8] + bytes(20) + package[28:32]
    tx, session = boot.trial(removal)
    boot.command(6, tx, session)
    boot.command(9, tx, session)
    assert [lba * 512 for lba in boot.writes] == [0x02c00000, 0x033ffe00]
    clear = PanelProbe(image, card)
    assert clear.diag() == (0, 2, 0, 0) and not clear.writes
    clear.press(clear.ENC)
    clear.draw()
    return ['Alternate package refused; USB Trial and Undo write no sectors',
            'The native LCD update sends different key and encoder marks and clears them on expiry',
            'Key and encoder events still reach stock; Undo requests a redraw while the mark is still visible',
            'Keep, simulated reboot, Clear and a second simulated reboot preserve the expected set and generations']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked Panel Activity verification without Python optimization.')
    print(json.dumps(verify(sys.stdin.buffer.read(), Path(sys.argv[1]).read_bytes(), sys.argv[2], sys.argv[3])))
