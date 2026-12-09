#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Authored selector adapters with synthetic OS bodies; no stock image needed."""
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest
from test_note_bridge import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, reg, TOOLS

ROOT = Path(__file__).resolve().parent


@unittest.skipUnless(Uc and all(shutil.which(x) for x in TOOLS),
                     'Needs Unicorn and the ColdFire toolchain')
class SelectorBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='modwerk-mvl-selector-')
        cls.addClassCleanup(cls.temp.cleanup)
        folder = Path(cls.temp.name)
        def run(*args):
            return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT)
        run('m68k-elf-gcc', '-mcpu=54455', '-msoft-float', '-Os', '-ffreestanding',
            '-Wall', '-Wextra', '-Werror', '-fno-asynchronous-unwind-tables', '-c',
            str(ROOT / 'src/selector.c'), '-o', str(folder / 'c.o'))
        run('m68k-elf-as', '-mcpu=54455', str(ROOT / 'src/selector.s'), '-o', str(folder / 's.o'))
        linker = folder / 'link.ld'
        linker.write_text('ENTRY(mvl_midi_destination)\nSECTIONS { . = 0x100000; '
                          '.text : { *(.text*) *(.rodata*) } .data : { *(.data*) } '
                          '.bss : { *(.bss*) *(COMMON) } /DISCARD/ : { *(.comment*) *(.eh_frame*) } }\n')
        elf = folder / 'selector.elf'
        run('m68k-elf-ld', '-T', str(linker), str(folder / 'c.o'), str(folder / 's.o'), '-o', str(elf))
        run('m68k-elf-objcopy', '-O', 'binary', str(elf), str(folder / 'selector.bin'))
        cls.code = (folder / 'selector.bin').read_bytes()
        cls.symbols = {line.split()[2]: int(line.split()[0], 16)
                       for line in run('m68k-elf-nm', str(elf)).splitlines() if len(line.split()) == 3}

    @classmethod
    def cpu(cls):
        cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(reg.UC_CPU_M68K_CFV4E)
        for start, size in ((0x100000, 0x10000), (0x200000, 0x10000), (0x300000, 0x10000),
                            (0x40000000, 0x300000), (0x41970000, 0x10000), (0x41990000, 0x20000)):
            cpu.mem_map(start, size)
        cpu.mem_write(0x100000, cls.code)
        cpu.reg_write(reg.UC_M68K_REG_SR, 0x2000)
        return cpu

    @classmethod
    def call(cls, cpu, name, *args, a0=0):
        sp, stop = 0x208000, 0x10ff00
        cpu.reg_write(reg.UC_M68K_REG_A0, a0)
        cpu.reg_write(reg.UC_M68K_REG_A7, sp)
        cpu.mem_write(sp, struct.pack('>' + 'I' * (len(args) + 1), stop, *args))
        saved = {}
        for group, count in (('D', 6), ('A', 5)):
            for i in range(2, 2 + count):
                register = getattr(reg, 'UC_M68K_REG_' + group + str(i))
                saved[register] = 0x300100 + 16 * i
                cpu.reg_write(register, saved[register])
        entry = cls.symbols[name] if isinstance(name, str) else name
        cpu.emu_start(entry, stop, count=200000)
        if cpu.reg_read(reg.UC_M68K_REG_PC) != stop:
            raise AssertionError('The adapter did not return')
        if cpu.reg_read(reg.UC_M68K_REG_A7) != sp + 4:
            raise AssertionError('The adapter changed the caller stack')
        for register, value in saved.items():
            if cpu.reg_read(register) != value:
                raise AssertionError('The adapter clobbered a nonvolatile register')
        return cpu.reg_read(reg.UC_M68K_REG_D0)

    def test_custom_destinations_round_trip(self):
        cpu = self.cpu()
        for slot, ui_id in ((41, 164), (42, 165)):
            self.assertEqual(self.call(cpu, 'mvl_midi_destination', slot), ui_id)
            self.assertEqual(self.call(cpu, 'mvl_destination_slot', ui_id), slot)
            self.assertEqual(self.call(cpu, 'mvl_destination_flags', ui_id), 0x0e00)

    def test_fallback_reestablishes_stock_inputs_and_carry(self):
        cpu = self.cpu()
        # Authored MOVE.W SR,D0; RTS inspects the CCR consumed by stock's body.
        for address in (0x40078d8a, 0x400790f4):
            cpu.mem_write(address, bytes.fromhex('40c04e75'))
        cpu.mem_write(0x40078fac, bytes.fromhex('4e75'))
        for value in (0, 1, 21, 40, 43, 52, 53, 163, 166, 0xffffffff):
            self.assertEqual(self.call(cpu, 'mvl_midi_destination', value), value)
            self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_D1), 52)
            for name in ('mvl_destination_slot', 'mvl_destination_flags'):
                sr = self.call(cpu, name, value)
                self.assertEqual(bool(sr & 1), value < 164)
                self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_D1), value)

    def test_row_constructor_and_stock_delegation(self):
        from unicorn import UC_HOOK_CODE
        cpu = self.cpu()
        # Authored getter: MOVEA.L 4(SP),A0; MOVE.L (A0),D0; RTS.
        cpu.mem_write(0x400c41e0, bytes.fromhex('206f000420104e75'))
        cpu.mem_write(0x4017af20, bytes.fromhex('4e75'))
        cpu.mem_write(0x400a4448, bytes.fromhex('203c000012344e75'))
        seen = []
        def ctor(uc, address, size, data):
            sp = uc.reg_read(reg.UC_M68K_REG_A7)
            result, label, allocator = struct.unpack('>III', uc.mem_read(sp + 4, 12))
            text = bytes(uc.mem_read(label, 8)).split(b'\0')[0].decode('ascii')
            seen.append((result, text))
            self.assertEqual(uc.mem_read(allocator, 1), b'\0')
        cpu.hook_add(UC_HOOK_CODE, ctor, begin=0x4017af20, end=0x4017af20)
        for value, label in ((164, 'VEL REL'), (165, 'VEL ABS')):
            cpu.mem_write(0x300000, struct.pack('>I', value))
            self.assertEqual(self.call(cpu, 'mvl_destination_row', 0x300100, 0x300000,
                                       a0=0x300200), 0x300200)
            self.assertEqual(seen[-1], (0x300200, label))
        cpu.mem_write(0x300000, struct.pack('>I', 143))
        self.assertEqual(self.call(cpu, 'mvl_destination_row', 0x300100, 0x300000,
                                   a0=0x300200), 0x1234)
        self.assertEqual(len(seen), 2)

    def test_compact_label_is_midi_only(self):
        from unicorn import UC_HOOK_CODE
        cpu = self.cpu()
        cpu.mem_write(0x40060b80, bytes.fromhex('203c000012344e75'))
        cpu.mem_write(0x40060baa, bytes.fromhex('588f4e75'))  # discard pushed name; RTS
        seen = []
        def put(uc, address, size, data):
            sp = uc.reg_read(reg.UC_M68K_REG_A7)
            pointer = struct.unpack('>I', uc.mem_read(sp, 4))[0]
            seen.append(bytes(uc.mem_read(pointer, 8)).split(b'\0')[0].decode('ascii'))
        cpu.hook_add(UC_HOOK_CODE, put, begin=0x40060baa, end=0x40060baa)
        for track in range(8, 16):
            cpu.mem_write(0x4197c6b4, struct.pack('>I', track))
            for slot, label in ((41, 'VEL REL'), (42, 'VEL ABS')):
                self.call(cpu, 'mvl_destination_label', 0x300200, slot << 8, 1, 2)
                self.assertEqual(seen[-1], label)
        for track in (*range(8), 16, 0xffffffff):
            cpu.mem_write(0x4197c6b4, struct.pack('>I', track))
            self.assertEqual(self.call(cpu, 'mvl_destination_label', 0x300200, 41 << 8, 1, 2), 0x1234)
        cpu.mem_write(0x4197c6b4, struct.pack('>I', 8))
        self.assertEqual(self.call(cpu, 'mvl_destination_label', 0x300200, 21 << 8, 1, 2), 0x1234)
        self.assertEqual(len(seen), 16)


if __name__ == '__main__':
    unittest.main()
