# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the two generated frame entries up to the taker or stock replay, with synthetic records."""
import importlib.util
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1] / 'machines/octatrack/elekloader/runtime_events.s'
CODE, ROWS, STACK = 0x100000, 0x120000, 0x13f000
TOOLS = ('as', 'ld', 'nm', 'objcopy')


@unittest.skipUnless(importlib.util.find_spec('unicorn') and all(shutil.which('m68k-elf-' + x) for x in TOOLS),
                     'ColdFire tools and Unicorn required')
class FrameDispatch(unittest.TestCase):
    def test_hot_entries_and_ordered_fallback(self):
        import unicorn
        from unicorn import m68k_const as reg
        with tempfile.TemporaryDirectory() as folder:
            def tool(name, *args):
                return subprocess.check_output(['m68k-elf-' + name, *args], cwd=folder, text=True)
            predicates = Path(folder) / 'predicates.s'
            predicates.write_text('''.text
        .global accept, reject
accept: moveq #1,%d0
        bra.s scratch
reject: moveq #0,%d0
scratch:
        moveq #9,%d1
        movea.l %a6,%a1
        movea.l %a6,%a0
        rts
''')
            tool('as', '-mcpu=5475', SOURCE, predicates, '-o', 'sites.o')
            tool('ld', '-Ttext', hex(CODE), '--defsym', f'modwerk_runtime_event_row={ROWS}',
                 '--defsym', 'modwerk_machine_usb_disk_recent=0', '-e', 'modwerk_events_code',
                 'sites.o', '-o', 'sites.elf')
            tool('objcopy', '-O', 'binary', 'sites.elf', 'sites.bin')
            image = (Path(folder) / 'sites.bin').read_bytes()
            symbols = {r[2]: int(r[0], 16) for r in map(str.split, tool('nm', 'sites.elf').splitlines()) if len(r) == 3}
        for site, index, jsr in ((0x4000d03e, 66, True), (0x4000d514, 85, False)):
            begin = symbols[f'modwerk_site_{site:08x}']
            stock = symbols[f'modwerk_stock_{site:08x}_8']
            first, second = ROWS + 0x900, ROWS + 0xa00
            yes, no = symbols['accept'], symbols['reject']
            row = ROWS + 0x400
            cpu = unicorn.Uc(unicorn.UC_ARCH_M68K, unicorn.UC_MODE_BIG_ENDIAN)
            cpu.ctl_set_cpu_model(reg.UC_CPU_M68K_CFV4E)
            cpu.mem_map(CODE, 0x40000)
            cpu.mem_write(CODE, image)
            def write(at, *words):
                cpu.mem_write(at, struct.pack('>' + 'I' * len(words), *words))
            write(ROWS + 4 * index, row)
            # Predicates overwrite caller scratch. Their result alone selects a handler.
            registers = [getattr(reg, 'UC_M68K_REG_' + r + str(k)) for r in 'DA' for k in range(8)]
            visits = []
            cpu.hook_add(unicorn.UC_HOOK_CODE, lambda uc, pc, n, data: visits.append(pc))
            for records, destination, predicates in [
                ([], stock, []), ([(0, 0), (0, second)], stock, []),
                ([(0, first), (yes, second)], first, []), ([(0, second)], second, []),
                ([(no, first), (0, second)], second, [no]), ([(no, first)], stock, [no]),
                ([(yes, first), (0, second)], first, [yes]), ([(yes, 0)], stock, [yes]),
                ([(no, first), (yes, second)], second, [no, yes]), ([], stock, [])
            ]:
                ptrs = [ROWS + 0x500 + i * 8 for i in range(len(records))]
                for at, record in zip(ptrs, records):
                    write(at, *record)
                write(row, *ptrs, 0)
                write(STACK, 0xabc12345)
                start = [0x75432100 + i for i in range(15)] + [STACK]
                for r, value in zip(registers, start):
                    cpu.reg_write(r, value)
                visits.clear()
                cpu.emu_start(begin, destination, count=256)
                self.assertEqual(cpu.reg_read(reg.UC_M68K_REG_PC), destination)
                self.assertEqual([x for x in visits if x in (yes, no)], predicates)
                if jsr and destination != stock:
                    start[-1] -= 4
                    self.assertEqual(cpu.mem_read(start[-1], 4), struct.pack('>I', site + 8))
                self.assertEqual([cpu.reg_read(r) for r in registers], start)
                self.assertEqual(cpu.mem_read(STACK, 4), struct.pack('>I', 0xabc12345))
                if destination == first and not predicates:
                    self.assertLessEqual(len(visits), 13 if jsr else 12, 'first unconditional record')
                    print(f'{site:#x} unconditional entry {len(visits)} instructions')
