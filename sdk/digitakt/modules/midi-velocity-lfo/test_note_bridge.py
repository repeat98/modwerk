#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Synthetic ColdFire ABI checks. No stock firmware is loaded or executed."""
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest

try:
    from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN
    from unicorn import m68k_const as reg
except ImportError:
    Uc = None
    UC_ARCH_M68K = UC_MODE_BIG_ENDIAN = reg = None

ROOT = Path(__file__).resolve().parent
TOOLS = ('m68k-elf-gcc', 'm68k-elf-as', 'm68k-elf-ld', 'm68k-elf-objcopy', 'm68k-elf-nm')


@unittest.skipUnless(Uc and all(shutil.which(x) for x in TOOLS),
                     'Needs Unicorn and the ColdFire toolchain')
class NoteBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='modwerk-mvl-abi-')
        cls.addClassCleanup(cls.temp.cleanup)
        folder = Path(cls.temp.name)
        def run(*args):
            return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT)
        for name in ('main', 'velocity'):
            run('m68k-elf-gcc', '-mcpu=54455', '-msoft-float', '-Os', '-ffreestanding',
                '-fno-asynchronous-unwind-tables', '-c', str(ROOT / ('src/' + name + '.c')),
                '-o', str(folder / (name + '.o')))
        run('m68k-elf-as', '-mcpu=54455', str(ROOT / 'src/note.s'), '-o', str(folder / 'note.o'))
        linker = folder / 'link.ld'
        linker.write_text('ENTRY(mvl_note_hook)\nSECTIONS { . = 0x100000; '
                          '.text : { *(.text*) *(.run*) } .data : { *(.data*) } '
                          '.bss : { *(.bss*) *(COMMON) } /DISCARD/ : { *(.comment*) *(.eh_frame*) } }\n')
        elf = folder / 'bridge.elf'
        run('m68k-elf-ld', '-T', str(linker), str(folder / 'main.o'),
            str(folder / 'velocity.o'), str(folder / 'note.o'), '-o', str(elf))
        binary = folder / 'bridge.bin'
        run('m68k-elf-objcopy', '-O', 'binary', str(elf), str(binary))
        cls.code = binary.read_bytes()
        cls.entry = next(int(line.split()[0], 16) for line in run('m68k-elf-nm', str(elf)).splitlines()
                         if line.endswith(' mvl_note_hook'))

    def execute(self, track, destination, velocity, offset):
        cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(reg.UC_CPU_M68K_CFV4E)
        for address, size in ((0x100000, 0x10000), (0x200000, 0x4000), (0x300000, 0x1000),
                              (0x421c9000, 0x1000), (0x421f4000, 0x2000)):
            cpu.mem_map(address, size)
        cpu.mem_write(0x100000, self.code)
        # Authored MOVE.W SR,D0 to inspect the returned CCR after register checks.
        cpu.mem_write(0x10ff00, bytes.fromhex('40c0'))
        # Distinct tracks catch accidental channel-based lookup or wrong strides.
        for other in range(8):
            cpu.mem_write(0x421c9188 + 106 * other + 8, struct.pack('>H', 42 << 8))
            cpu.mem_write(0x421f4bac + 80 * other, struct.pack('>i', -16384))
        if 0 <= track < 8:
            cpu.mem_write(0x421c9188 + 106 * track + 8, struct.pack('>H', destination << 8))
            cpu.mem_write(0x421f4bac + 80 * track, struct.pack('>i', offset))
        cpu.mem_write(0x300000 + 31, bytes([velocity]))
        original_sp, stop = 0x203000, 0x10ff00
        cpu.reg_write(reg.UC_M68K_REG_SR, 0x2000)
        saved = {}
        for i in range(8):
            register = getattr(reg, 'UC_M68K_REG_D' + str(i))
            saved[register] = (track & 0xffffffff) if i == 2 else 0x12340000 + i
        for i in range(7):
            register = getattr(reg, 'UC_M68K_REG_A' + str(i))
            saved[register] = 0x300000 if i == 2 else 0x23450000 + i
        for register, value in saved.items():
            cpu.reg_write(register, value)
        cpu.mem_write(original_sp - 4, struct.pack('>I', stop))
        cpu.mem_write(original_sp + 64, b'\xa5' * 24)
        cpu.reg_write(reg.UC_M68K_REG_A7, original_sp - 4)
        cpu.emu_start(self.entry, stop, count=10000)
        self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_PC), stop)
        self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_A7), original_sp)
        for register, value in saved.items():
            self.assertEqual(cpu.reg_read(register), value)
        output = cpu.mem_read(original_sp + 75, 1)[0]
        expected_frame = bytearray(b'\xa5' * 24)
        expected_frame[11] = output
        self.assertEqual(cpu.mem_read(original_sp + 64, 24), expected_frame)
        self.assertEqual(cpu.mem_read(0x300000 + 31, 1)[0], velocity)
        # Original byte store sets N/Z; the wrapper must leave those for its caller.
        cpu.emu_start(stop, stop + 2, count=2)
        self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_D0) & 0x0c,
                         (8 if output & 128 else 0) | (4 if not output else 0))
        return output

    def test_track_isolation_and_stack_abi(self):
        for track in range(8):
            for destination, offset, expected in ((41, 0, 100), (41, -8192, 50),
                                                   (41, 16384, 127), (42, 0, 64),
                                                   (42, -8192, 32), (42, 16384, 127)):
                self.assertEqual(self.execute(track, destination, 100, offset), expected)

    def test_bypass_and_invalid_track(self):
        for track in (-1, 8):
            self.assertEqual(self.execute(track, 41, 100, -16384), 100)
        for destination in (0, 21, 32, 40):
            self.assertEqual(self.execute(0, destination, 100, -16384), 100)
        for velocity in (0, 128, 255):
            self.assertEqual(self.execute(0, 41, velocity, 16384), velocity)


if __name__ == '__main__':
    unittest.main()
