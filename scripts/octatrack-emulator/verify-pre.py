#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Execute the package adapter's actual high-speed PRE stores, with independent ring and register checks."""
import random
from pathlib import Path
import subprocess
import sys
import tempfile

from unicorn import UC_HOOK_INTR, Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN
from unicorn.m68k_const import (UC_M68K_REG_D0, UC_CPU_M68K_CFV4E, UC_M68K_REG_PC, UC_M68K_REG_A0, UC_M68K_REG_A1,
                                UC_M68K_REG_A3, UC_M68K_REG_D1, UC_M68K_REG_D4, UC_M68K_REG_D6)
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'sdk/machines/octatrack/module-adapters'))
from usb_audio_configurable import pre_high_speed  # noqa: E402

code, tracks, ring = 0x10000, 0x11000, 0x12000
with tempfile.TemporaryDirectory() as work:
    asm, obj, binary = [Path(work) / ('trial.' + ext) for ext in ('s', 'o', 'bin')]
    asm.write_text('.text\n' + pre_high_speed() + '    nop\n.Lstems_done:\n    nop\n')
    subprocess.run(['m68k-elf-as', '-mcpu=54455', '-o', obj, asm], check=True)
    subprocess.run(['m68k-elf-objcopy', '-j', '.text', '-O', 'binary', obj, binary], check=True)
    program = binary.read_bytes()

cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
cpu.mem_map(code, 0x4000)
cpu.mem_write(code, program)
# Unicorn CFV4E raises illegal instruction for ColdFire ISA_C BYTEREV.
# Model just this register operation, leaving all address and MOVEM behavior
# to the CPU. Refuse every other exception.
def reverse_word(uc, interrupt, _):
    pc = uc.reg_read(UC_M68K_REG_PC)
    opcode = int.from_bytes(uc.mem_read(pc, 2), 'big')
    assert interrupt == 4 and opcode & 0xfff8 == 0x02c0, (interrupt, hex(pc), hex(opcode))
    reg = UC_M68K_REG_D0 + (opcode & 7)
    uc.reg_write(reg, int.from_bytes(uc.reg_read(reg).to_bytes(4, 'little'), 'big'))
    uc.reg_write(UC_M68K_REG_PC, pc + 2)


cpu.hook_add(UC_HOOK_INTR, reverse_word)
rng = random.Random(1515)
for high in (0, 255):
    for frame in range(16):
        data = rng.randbytes(1024)
        cpu.mem_write(tracks, data)
        cpu.mem_write(ring - 16, b'\xa5' * 96)
        kept = {UC_M68K_REG_A0: tracks + 8 * frame, UC_M68K_REG_A1: high,
                UC_M68K_REG_D1: 8, UC_M68K_REG_D4: 0xfffffff0, UC_M68K_REG_D6: 15 - frame}
        for reg, value in kept.items():
            cpu.reg_write(reg, value)
        cpu.reg_write(UC_M68K_REG_A3, ring)
        stop = code + len(program) - (2 if high else 4)
        cpu.emu_start(code, stop, count=120)
        assert cpu.reg_read(UC_M68K_REG_PC) == stop
        assert all(cpu.reg_read(reg) == value for reg, value in kept.items())
        expected = b''.join(b'\0' + data[i:i+3][::-1] for t in range(8)
                            for i in [128*t + 8*frame, 128*t + 8*frame + 4])
        assert cpu.reg_read(UC_M68K_REG_A3) == ring + (64 if high else 0)
        assert cpu.mem_read(ring - 16, 96) == b'\xa5' * 16 + (expected if high else b'\xa5' * 64) + b'\xa5' * 16
print('PASS all PRE frames, ring bounds, registers and full-speed bypass')
