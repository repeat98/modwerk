# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the linked Panel Activity image, native drawing and USB lifecycle."""
from collections import Counter
from importlib import import_module
import json
from pathlib import Path
import struct
import sys

from unicorn import UC_HOOK_CODE
from unicorn.m68k_const import UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC

module = import_module('verify-syntakt-usb-modules')
stock, linked = module.stock, module.linked


class PanelProbe(module.ModuleProbe):
    DRAW, KEY, ENC, TICK = 0x4000a286, 0x4000b420, 0x4000b468, 0x4000a220
    BITMAP, PIXELS, CTRL = (stock.STACK + at for at in (0x600, 0x800, 0x200))
    FRAME = bytes([0xa5]) * 1024

    def __init__(self, image, card):
        super().__init__(image, card)
        cpu = self.cpu
        self.calls = Counter()
        self.rectangles = []
        cpu.mem_write(self.BITMAP, struct.pack('>5I', 0, 128, 64, 2, self.PIXELS))

        def native(machine, pc, _size, _context):
            if pc == 0x400f7fb6:
                sp = machine.reg_read(UC_M68K_REG_A7)
                self.rectangles.append(struct.unpack('>6I', machine.mem_read(sp + 4, 24)))
            if pc not in (0x40100992, 0x4000839e, 0x400083f0):
                return
            self.calls[pc] += 1
            sp = machine.reg_read(UC_M68K_REG_A7)
            end, first, second = struct.unpack('>3I', machine.mem_read(sp, 12))
            if pc == 0x40100992:
                assert (first, second) == (self.BITMAP, self.CTRL)
                machine.mem_write(self.PIXELS, self.FRAME)
            else:
                assert (first, second) == (0x40012340, 0x40012342)
            machine.reg_write(UC_M68K_REG_A7, sp + 4)
            machine.reg_write(UC_M68K_REG_D0, 0x1234)
            machine.reg_write(UC_M68K_REG_PC, end)

        cpu.hook_add(UC_HOOK_CODE, native, begin=0x4000839e, end=0x40100992)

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
        self.rectangles.clear()
        self.site(self.DRAW, self.CTRL, self.BITMAP)
        assert self.rectangles == ([(self.BITMAP, 118, 56, 126, 62, 0),
                                    (self.BITMAP, marked[0], 58, marked[1], 60, 1)] if marked else [])
        expected = bytearray(self.FRAME)
        if marked:
            for x in range(118, 127):
                for y in range(56, 63):
                    byte, bit = x * 8 + y // 8, 0x80 >> (y % 8)
                    expected[byte] &= ~bit
                    if marked[0] <= x <= marked[1] and 58 <= y <= 60:
                        expected[byte] |= bit
        pixels = bytes(self.cpu.mem_read(self.PIXELS, len(expected)))
        assert pixels == expected, (self.rectangles, [(i, f'{a:02x}', f'{b:02x}') for i, (a, b) in
                                                      enumerate(zip(pixels, expected)) if a != b][:16])


def verify(image, package, base_sha):
    card = {}
    probe = PanelProbe(image, card)
    assert probe.request(1) == (0, b'\x16\x01\x2aMWP1')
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
    probe.draw((121, 123))
    assert probe.redraw() == 0
    probe.press(probe.ENC)
    assert probe.redraw() == 1
    probe.draw((119, 125))
    assert [probe.redraw() for _ in range(17)] == [0] * 16 + [1]
    probe.draw()
    value = probe.diag()[2]
    assert (value & 0x70000) == 0x70000 and value & 0xffff
    assert probe.calls[0x4000839e] == probe.calls[0x400083f0] == 1

    probe.press(probe.KEY)
    probe.redraw()
    probe.draw((121, 123))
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
    boot.draw((119, 125))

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
            'Native stock drawing produces different key and encoder marks with clean stock pixels on expiry',
            'Key and encoder events still reach stock; Undo requests a redraw while the mark is still visible',
            'Keep, simulated reboot, Clear and a second simulated reboot preserve the expected set and generations']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked Panel Activity verification without Python optimization.')
    print(json.dumps(verify(sys.stdin.buffer.read(), Path(sys.argv[1]).read_bytes(), sys.argv[2])))
