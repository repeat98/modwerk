"""Measure the ColdFire packet producer with the repository's native lease fixture."""
from pathlib import Path
import random
import struct
import subprocess
import sys
import tempfile

import unicorn
from unicorn import m68k_const as reg

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
MODULE = SDK / 'octatrack/modules/analog-bassdrum'
ADAPTER = SDK / 'machines/octatrack/module-adapters'
sys.path.insert(0, str(ADAPTER))
import analog_bd_write_lease
from machine_composition import FLAGS

CODE, RETURN, SP = 0x100000, 0x11ff00, 0x46c7f800
BANK, FP, CURSOR = 0x40200000, 0x80006500, 0x80001c80
FLEX, SILENT = 0x40004008, 0x400047f0


def build(path, fast):
    # Use the USB adapter, not the old card renderer. Identical signature,
    # early segment, refusal, Begin and End paths around both producers.
    text = analog_bd_write_lease.source((MODULE/'control.c').read_text())
    if fast:
        start = text.index('    volatile uint32_t *cursor=', text.index('int ab_render('))
        stop = text.index('        return ab_lease_end(&lease);', start)
        end = text.index('\n}', stop)
        text = text[:start] + (HERE/'packet.inc').read_text() + '    return ab_lease_end(&lease);' + text[end:]
    (path/'controller.c').write_text(text)
    for name, src in [('controller', path/'controller.c'), ('fixture', ADAPTER/'analog_bd_write_lease_fixture.c')]:
        subprocess.run(['m68k-elf-gcc', *FLAGS, '-ffunction-sections', '-I', MODULE, '-I', ADAPTER,
                        '-S', src, '-o', name+'.s'], cwd=path, check=True)
        subprocess.run(['m68k-elf-as', '-mcpu=54455', name+'.s', '-o', name+'.o'], cwd=path, check=True)
    subprocess.run(['m68k-elf-ld', '-Ttext', hex(CODE), '-e', 'ab_render', '--gc-sections',
                    'controller.o', 'fixture.o', '-o', 'bench.elf'], cwd=path, check=True)
    subprocess.run(['m68k-elf-objcopy', '-O', 'binary', 'bench.elf', 'bench.bin'], cwd=path, check=True)
    rows = subprocess.check_output(['m68k-elf-nm', '-S', 'bench.elf'], cwd=path, text=True)
    symbols = {row[3]: (int(row[0], 16), int(row[1], 16)) for row in map(str.split, rows.splitlines())
               if len(row) == 4}
    return (path/'bench.bin').read_bytes(), symbols


class Controller:
    def __init__(self, compiled):
        image, self.symbols = compiled
        self.uc = u = unicorn.Uc(unicorn.UC_ARCH_M68K, unicorn.UC_MODE_BIG_ENDIAN)
        u.ctl_set_cpu_model(reg.UC_CPU_M68K_CFV4E)
        for base, size in [(CODE, 0x20000), (0x40004000, 4096), (0x100b1000, 4096),
                           (0x46104000, 4096), (0x46c7e000, 0x2000), (0x46c82000, 4096),
                           (BANK+0x8e000, 0x6000), (0x80000000, 0x10000)]:
            u.mem_map(base, size)
        u.mem_write(CODE, image)
        for entry in (FLEX, SILENT):
            u.mem_write(entry, bytes.fromhex('70004e75'))  # test stub: return 0
        self.word(0x46c82456, BANK)
        self.word(0x800062a8, FP)
        self.entry, self.size = self.symbols['ab_render']
        self.word('fixture_entry', self.entry)
        u.hook_add(unicorn.UC_HOOK_CODE, self.step)
        u.hook_add(unicorn.UC_HOOK_MEM_WRITE, self.store, begin=0x80000000, end=0x8000ffff)

    def word(self, loc, value=None):
        addr = self.symbols[loc][0] if isinstance(loc, str) else loc
        if value is not None:
            self.uc.mem_write(addr, struct.pack('>I', value))
        return int.from_bytes(self.uc.mem_read(addr, 4), 'big')

    def step(self, u, pc, size, data):
        if pc in (FLEX, SILENT):
            self.stock = pc
        # Count only the renderer. The fixture cannot price the device's
        # ownership checks, cache misses or dispatcher.
        if self.entry <= pc < self.entry+self.size:
            self.count += 1
            if self.word('fixture_phase') == 1:
                self.inside += 1

    def store(self, u, access, addr, size, value, data):
        assert self.word('fixture_phase') == 1
        assert addr == CURSOR or self.slot <= addr <= self.slot+336-size

    def run(self, track, ping, start, end, part, controls, setup, trig, begin=1, finish=1, signed=True, first=False):
        u = self.uc
        self.count = self.inside = self.stock = 0
        self.slot = slot = 0x80001c90 + (ping & 1)*0xa80 + 336*track
        pos = slot if first else slot + 16 + 8*start
        u.mem_write(slot, b'\xa5'*336)
        self.word(CURSOR, pos)
        u.mem_write(0x100b14cf, bytes([part]))
        root = BANK + 0x8ed80 + (part & 3)*0x18b2
        u.mem_write(root+0x22+track, b'\x01')
        u.mem_write(root+60+30*track, b'AB\x01' if signed else b'AB\x02')
        u.mem_write(0x46104d0c+track, bytes([trig]))
        u.mem_write(FP, struct.pack('>6H', *controls))
        u.mem_write(0x80000830+72*track, bytes(setup))
        self.word('fixture_begin_result', begin)
        self.word('fixture_end_result', finish)
        for sym in ('fixture_phase', 'fixture_begins', 'fixture_ends', 'ab_hits', 'ab_render_calls'):
            self.word(sym, 0)
        u.mem_write(SP, struct.pack('>5I', RETURN, track, ping, start, end))
        u.reg_write(reg.UC_M68K_REG_A7, SP)
        u.emu_start(self.entry, RETURN, count=5000)
        assert u.reg_read(reg.UC_M68K_REG_PC) == RETURN and u.reg_read(reg.UC_M68K_REG_A7) == SP+4
        final = signed and end == 16
        active = final and begin == 1
        assert self.word('fixture_begins') == final and self.word('fixture_ends') == active
        assert self.word('ab_render_calls') == active and self.word('ab_hits') == (active and bool(trig & 16))
        assert self.word('fixture_phase') == (2 if active else 0)
        assert self.stock == (FLEX if not signed else 0 if active else SILENT)
        assert u.reg_read(reg.UC_M68K_REG_D0) == (0xffffffff if active and finish != 1 else 0)
        expected = bytearray(b'\xa5'*336)
        if active:
            stop = pos + 16 + 8*(16-start)
            expected[pos-slot:stop-slot] = bytes(stop-pos)
            params = [v >> 8 for v in controls] + [setup[0], int(setup[1] == 1), *setup[2:]]
            expected[:40] = struct.pack('>4I12H', 0xab090000, 0x09090000 | (trig >> 4 & 1), 0, 0, *params)
            pos = stop
        assert self.word(CURSOR) == pos
        assert u.mem_read(slot, 336) == expected
        return self.count, self.inside


def main():
    with tempfile.TemporaryDirectory() as work:
        old, new = (Controller(build(Path(work), fast)) for fast in (False, True))
    rng = random.Random(909)
    counts = []
    for track in range(8):
        for ping in (0, 1):
            for split in range(16):
                controls = [rng.randrange(32768) for _ in range(6)]
                setup = [track & 1, (0, 1, 64, 127)[split % 4], *[rng.randrange(128) for _ in range(4)]]
                args = track, ping, split, 16, (track+split) % 4, controls, setup, split | (((ping + track + split) & 1) << 4)
                counts.append((*old.run(*args), *new.run(*args)))
                if not track:
                    for m in (old, new):
                        m.run(*args, first=True)
                        m.run(*args, begin=0)
                        m.run(*args, begin=2)
                        m.run(*args, finish=0)
                        m.run(*args, signed=False)
                        m.run(track, ping, 0, split, *args[4:])
    print(f'{len(counts)} final segments matched the independent packet and cursor model.')
    for label, m, i in [('current', old, 0), ('candidate', new, 2)]:
        print(label, m.size, 'bytes in ab_render')
        for field in ('entry', 'inside lease'):
            values = [row[i] for row in counts]
            print(f'  {field}: {min(values)}..{max(values)}, mean {sum(values)/len(values):.1f}')
            i += 1
    assert all(fast < base and new_span < old_span for base, old_span, fast, new_span in counts)


if __name__ == '__main__':
    main()
