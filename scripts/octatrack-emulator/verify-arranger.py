#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Run the actual row insert surrounding the guard. Use the same arguments as verify_stability.py.
Based on Sam Banks' verify_arr_row_cap.py (sambanks/octabam 513012d, stock-fixes/LICENSE.octabam).
"""
from pathlib import Path
import sys
from unicorn import UC_HOOK_CODE
from unicorn.m68k_const import UC_M68K_REG_PC, UC_M68K_REG_A7

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'sdk/machines/octatrack/elekloader/stock-fixes'))
from verify_stability import machine, word  # noqa: E402

pointer, first, size = 0x10000000, 0x10000004, 5652
insert, popup, sp, done = 0x4009e4c8, 0x4005a2b8, 0x40ff1000, 0x40ff8000
for stock in (True, False):
    cpu = machine(stock)
    cpu.mem_map(pointer, 0xc0000)
    cpu.mem_map(0x460d0000, 0x10000)
    cpu.mem_write(pointer, word(first))
    cpu.mem_write(popup, b'\x4e\x75')  # no panel, observe the message argument
    messages = []

    def toast(uc, *_):
        messages.append(bytes(uc.mem_read(uc.reg_read(UC_M68K_REG_A7) + 4, 4)))

    cpu.hook_add(UC_HOOK_CODE, toast, begin=popup, end=popup)
    for count, at in [(100, 100), (255, 255), (256, 256), (256, 10)]:
        messages.clear()
        mark = bytes(range(160, 182))
        cpu.mem_write(first, bytes(size) + mark)
        cpu.mem_write(first + 18, count.to_bytes(2, 'big'))
        cpu.mem_write(sp, word(done) + word(at))
        cpu.reg_write(UC_M68K_REG_A7, sp)
        cpu.emu_start(insert, done, count=50000)
        assert cpu.reg_read(UC_M68K_REG_PC) == done
        full = count == 256 and (not stock or at < count)
        assert int.from_bytes(cpu.mem_read(first + 18, 2), 'big') == count + int(not full)
        assert (cpu.mem_read(first + size, 22) != mark) == (stock and at == count == 256)
        assert messages == ([word(0x400b94ab)] if full else [])
print('PASS stock overwrote the next arrangement only on append at 256. The base preserved it in all four cases.')
