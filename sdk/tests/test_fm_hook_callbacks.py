# SPDX-License-Identifier: GPL-3.0-or-later
"""Execute the FM call adapters against authored state, without firmware."""
import importlib.util
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ADAPTERS = ROOT / 'sdk/machines/octatrack/module-adapters'
sys.path.insert(0, str(ADAPTERS))
from fm_runtime import source_variant


@unittest.skipUnless(shutil.which('m68k-elf-as') and importlib.util.find_spec('unicorn'),
                     'ColdFire binutils and Unicorn required')
class Callbacks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN
        from unicorn import m68k_const as m
        cls.m = m
        original = (ROOT / 'sdk/octatrack/modules/synth/upstream/synth/poly.s').read_text()
        adapted = source_variant('poly.s', original, composition=True)
        stop = adapted.split('fm_hook_transport_stop:\n', 1)[1].split('\n| ---- po_kill:', 1)[0]
        amp = adapted.split('\npo_ampedit:\n', 1)[1].split('        cmpi.l  #11,%d2', 1)[0]
        gates = adapted[adapted.index('\n        .text\n        .balign 4\n        .global fm_hook_midi_chromatic_on_gate'):]
        fixture = ('.text\n.set S_ON,36\n.set V_STATE,36\n.set ST_STRIDE,128\n.set V_STRIDE,64\n'
                   '.set AMP_P,0x72000\namp_replay:\n' + amp + '        rts\n'
                   'fm_hook_transport_stop:\n' + stop + gates + '''
po_is_synth:
        move.l fixture_tracks,%d0
        btst %d2,%d0
        beq 1f
        moveq #1,%d0
        rts
1:      moveq #0,%d0
        rts
.balign 4
fixture_tracks: .long 0x55
sy_state: .space 1024
po_voices: .space 2048
''')
        cls.temp = tempfile.TemporaryDirectory()
        work = Path(cls.temp.name)
        (work / 't.s').write_text(fixture)
        for command in (['m68k-elf-as', '-mcpu=54455', work/'t.s', '-o', work/'t.o'],
                        ['m68k-elf-ld', '-Ttext=0x10000', work/'t.o', '-o', work/'t.elf'],
                        ['m68k-elf-objcopy', '-O', 'binary', work/'t.elf', work/'t.bin']):
            subprocess.run(command, check=True, capture_output=True)
        cls.symbols = {f[2]: int(f[0], 16) for line in subprocess.check_output(
            ['m68k-elf-nm', work/'t.elf'], text=True).splitlines() if len(f := line.split()) == 3}
        cls.cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cls.cpu.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
        for at, size in ((0x10000, 0x10000), (0x70000, 0x10000), (0x80000000, 0x1000), (0x46c80000, 0x1000)):
            cls.cpu.mem_map(at, size)
        cls.cpu.mem_write(0x10000, (work/'t.bin').read_bytes())

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'temp'):
            cls.temp.cleanup()

    def call(self, label, note=0, mask=0, off=False, d0=0):
        cpu, m = self.cpu, self.m
        cpu.reg_write(m.UC_M68K_REG_SR, 0x2700)
        kept = {getattr(m, 'UC_M68K_REG_' + name): 0x1200 + i for i, name in enumerate(
            ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A2', 'A3', 'A4', 'A5', 'A6'])}
        kept[m.UC_M68K_REG_D2] = note if off else 0x12345678
        kept[m.UC_M68K_REG_D4 if off else m.UC_M68K_REG_D3] = mask
        kept[m.UC_M68K_REG_A3] = 0x71000
        cpu.mem_write(0x71000, bytes([note]))
        for reg, value in kept.items():
            cpu.reg_write(reg, value)
        cpu.reg_write(m.UC_M68K_REG_D0, d0)
        cpu.mem_write(0x7f000, struct.pack('>II', 0x7e000, 0x71004))
        cpu.reg_write(m.UC_M68K_REG_A7, 0x7f000)
        cpu.emu_start(self.symbols[label], 0x7e000, count=10000)
        self.assertEqual(cpu.reg_read(m.UC_M68K_REG_PC), 0x7e000)
        self.assertEqual(cpu.reg_read(m.UC_M68K_REG_A7), 0x7f004)
        self.assertEqual({r: cpu.reg_read(r) for r in kept}, kept)

    def test_amp_replay_preserves_the_editor_pointer_and_handler(self):
        for slot in range(6, 12):
            offset = slot * 4
            expected = 0x72000 + offset
            handler = 0x12340000 + slot
            self.cpu.mem_write(expected + 0x12a, struct.pack('>I', handler))
            self.call('amp_replay', d0=offset)
            self.assertEqual(self.cpu.reg_read(self.m.UC_M68K_REG_D0), expected)
            self.assertEqual(self.cpu.reg_read(self.m.UC_M68K_REG_A1), expected)
            self.assertEqual(self.cpu.reg_read(self.m.UC_M68K_REG_A0), handler)

    def test_gate_union_boundaries_auto_channel_and_preserved_registers(self):
        for off in (False, True):
            for note in (0, 71, 72, 84, 96, 97, 127):
                for mask in (0, 5, 10, 255, 256):
                    for active in (0, 1):
                        with self.subTest(off=off, note=note, mask=mask, active=active):
                            self.cpu.mem_write(0x80000000, bytes([active]))
                            self.cpu.mem_write(0x71004, struct.pack('>I', 0x80))
                            self.call('fm_hook_midi_chromatic_' + ('off' if off else 'on') + '_gate', note, mask, off)
                            extra = (256 if active == 0 else 0) if mask & 256 else mask & 0x55
                            expected = 0x80 | (extra if note < 72 or note > 96 else 0)
                            self.assertEqual(struct.unpack('>I', self.cpu.mem_read(0x71004, 4))[0], expected)

    def test_stop_releases_private_voices_without_replaying_stock_clear(self):
        states, voices = bytearray(1024), bytearray(2048)
        for track in range(8):
            states[track * 128 + 36] = track & 1
            for voice in range(4):
                voices[(track * 4 + voice) * 64 + 36] = voice
        self.cpu.mem_write(self.symbols['sy_state'], bytes(states))
        self.cpu.mem_write(self.symbols['po_voices'], bytes(voices))
        self.cpu.mem_write(0x46c80350, struct.pack('>I', 0x12345678))
        self.call('fm_hook_transport_stop')
        for track in range(8):
            if track & 1:
                states[track * 128 + 36] |= 6
            voices[(track * 4 + 1) * 64 + 36] = 2
        self.assertEqual(self.cpu.mem_read(self.symbols['sy_state'], 1024), states)
        self.assertEqual(self.cpu.mem_read(self.symbols['po_voices'], 2048), voices)
        self.assertEqual(self.cpu.mem_read(0x46c80350, 4), struct.pack('>I', 0x12345678))
