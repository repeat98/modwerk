# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the linked EP2 pair with a simulated controller and a recording encoder."""
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.append(str(Path(__file__).resolve().parent))
import test_usb_midi_shared_framer as framer

LOADER = framer.ROOT / 'sdk/machines/octatrack/elekloader'
ENCODER, COMPLETE, POLL = 0x4001d204, 0xfc0b01bc, 0x7fff0
OUT, IN = 4, 4 << 16
RETIRE = 0x7ffe0
CLEAR_HALT = 0x7ffd0


def sources():
    return ((framer.ROOT / 'sdk/octabam/platform/usb-midi/usbmidi.s').read_text(),
            (LOADER / 'usbmidi_rx.s').read_text(), (LOADER / 'usbmidi_tx.s').read_text())


def assemble():
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        for name, source in zip(('tx', 'rx'), framer.functions.midi_transport(*sources())):
            (root / f'{name}.s').write_text(source)
            subprocess.run(['m68k-elf-as', '-mcpu=54455', '-o', name + '.o', name + '.s'], cwd=root, check=True)
        subprocess.run(['m68k-elf-ld', '-Ttext=0x10000', '-Tbss=0x18000', '-e', 'usbmidi_rx_isr_shim',
                        f'--defsym=modwerk_usb_retire_replies={RETIRE}',
                        f'--defsym=modwerk_ep1_clear_halt={CLEAR_HALT}',
                        f'--defsym=modwerk_ep0_poll_shim={POLL}', '-o', 'pair', 'tx.o', 'rx.o'], cwd=root, check=True)
        subprocess.run(['m68k-elf-objcopy', '-O', 'binary', '-j', '.text', 'pair', 'pair.bin'], cwd=root, check=True)
        symbols = {name: int(value, 16) for value, _, name in (line.split() for line in
                   subprocess.check_output(['m68k-elf-nm', 'pair'], cwd=root, text=True).splitlines())}
        return (root / 'pair.bin').read_bytes(), symbols


class Transport(unittest.TestCase):
    def test_import_changes_require_review(self):
        for i in (0, 1):
            inputs = list(sources())
            inputs[i] += '\n'
            with self.assertRaises(ValueError):
                framer.functions.midi_transport(*inputs)

    @unittest.skipUnless(framer.shutil.which('m68k-elf-as'), 'ColdFire binutils unavailable')
    def test_linked_reset_offset_and_reserved_space(self):
        _, symbols = assemble()
        self.assertEqual(symbols['usbmidi_tx_acc_len'], symbols['usbmidi_up'] + 4)
        self.assertEqual(symbols['_end'] - symbols['mw_tx_slots'], 4096)


@unittest.skipUnless(framer.TOOLS, 'ColdFire binutils or Unicorn unavailable')
class Transfers(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.image = assemble()

    def setUp(self):
        from unicorn import UC_HOOK_CODE, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE
        with patch.object(framer, 'build', return_value=self.image):
            u = self.u = framer.Unit(None)
        u.b(u.sym['usbmidi_up'], 1)
        u.b(u.sym['usbmidi_rx_state'], 2)
        u.uc.mem_write(ENCODER, b'\x4e\x75')
        self.packets, self.reads, self.acks = [], [], []
        self.pending = self.late = 0

        def encode(uc, *_):
            sp = uc.reg_read(u.m.UC_M68K_REG_A7)
            self.packets.append(bytes(uc.mem_read(u.r(sp + 8), u.r(sp + 4))))

        def snapshot(*_):
            self.reads.append(self.pending)
            u.w(COMPLETE, self.pending)
            self.pending |= self.late
            self.late = 0

        def ack(_uc, _kind, _at, _size, value, *_):
            self.acks.append(value)
            self.pending &= ~value

        u.uc.hook_add(UC_HOOK_CODE, encode, begin=ENCODER, end=ENCODER)
        u.uc.hook_add(UC_HOOK_MEM_READ, snapshot, begin=COMPLETE, end=COMPLETE)
        u.uc.hook_add(UC_HOOK_MEM_WRITE, ack, begin=COMPLETE, end=COMPLETE)

    def send(self, data):
        u = self.u
        u.uc.mem_write(0x31000 - len(data), data)
        u.uc.reg_write(u.m.UC_M68K_REG_A0, 0x31000 - len(data))
        u.uc.reg_write(u.m.UC_M68K_REG_D0, len(data))
        u.call('usbmidi_tx_append', 0)
        self.assertEqual(u.uc.reg_read(u.m.UC_M68K_REG_PC), POLL)

    def interrupt(self, bits):
        u = self.u
        self.pending |= bits
        u.call('usbmidi_rx_isr_shim', 0)
        self.assertEqual(u.uc.reg_read(u.m.UC_M68K_REG_PC), POLL)
        self.assertEqual(u.uc.reg_read(u.m.UC_M68K_REG_A7), 0x7ff00)

    def drain(self):
        for _ in range(16):
            if self.u.b(self.u.sym['usbmidi_tx_busy']):
                self.interrupt(IN)
        self.assertFalse(self.u.b(self.u.sym['usbmidi_tx_busy']))

    def test_wrap_and_message_boundaries(self):
        for turn in range(4):
            self.packets.clear()
            sends = [bytes((0xf8,)), bytes((0xc0, turn))] + [bytes((0x90, i % 128, 99)) for i in range(900)]
            for data in sends:
                self.send(data)
            self.assertEqual(self.packets, sends[:1])
            self.drain()
            self.assertEqual(b''.join(self.packets), b''.join(sends))
            self.assertTrue(all(packet[0] & 128 and 0 < len(packet) <= 255 for packet in self.packets))
            self.assertEqual(self.u.r(self.u.sym['usbmidi_tx_drops']), 0)

    def test_sysex_and_overflow_are_whole_sends(self):
        sysex = b'\xf0' + bytes(range(127)) * 29 + b'\xf7'
        self.send(b'\xf8')
        self.send(sysex)
        self.send(bytes(256))
        self.drain()
        self.assertEqual(b''.join(self.packets), b'\xf8' + sysex)
        self.assertTrue(all(len(p) == 255 for p in self.packets[1:-1]))
        self.assertEqual(self.u.r(self.u.sym['usbmidi_tx_drops']), 1)

    def test_late_out_is_left_for_the_bounded_receiver(self):
        u = self.u
        notes = [bytes((0x90, i, 100)) for i in range(128)]
        u.uc.mem_write(0x4ecc9000, b''.join(b'\x09' + n for n in notes))
        u.w(framer.EP2_RX_TD, 0)
        self.send(b'\xf8')
        self.send(b'\xfa')
        self.late = OUT
        self.interrupt(IN | 0x80008)
        self.assertEqual((self.reads, self.acks, self.pending), ([IN | 0x80008], [IN], OUT | 0x80008))
        self.assertEqual(self.packets, [b'\xf8', b'\xfa'])
        self.interrupt(IN)
        u.settle()
        self.assertEqual(u.messages, notes)
        self.assertEqual((self.acks[-1], self.pending), (IN | OUT, 0x80008))
        self.assertEqual(u.r(framer.EP2_RX_TD), 0x02008080)

    def test_reconfiguration_retires_disk_replies_before_endpoint_setup(self):
        # test_usb_stock_sends.c checks the real helper. Exercise its caller
        # with every C scratch register clobbered under the USB interrupt.
        from unicorn import UC_HOOK_CODE
        u = self.u
        regs = [u.m.UC_M68K_REG_D0, u.m.UC_M68K_REG_D1, u.m.UC_M68K_REG_A0, u.m.UC_M68K_REG_A1]
        saved = [101, 202, 303, 404]
        calls = []

        def retire(uc, *_):
            calls.append(u.b(u.sym['usbmidi_up']))
            for reg in regs:
                uc.reg_write(reg, 0)

        u.uc.mem_write(RETIRE, b'\x4e\x75')
        u.uc.hook_add(UC_HOOK_CODE, retire, begin=RETIRE, end=RETIRE)
        for reg, value in zip(regs, saved):
            u.uc.reg_write(reg, value)
        u.uc.reg_write(u.m.UC_M68K_REG_SR, 0x2400)
        u.uc.reg_write(u.m.UC_M68K_REG_A7, 0x7ff00)
        u.uc.emu_start(u.sym['usbmidi_rx_setcfg_shim'], u.sym['usbmidi_setcfg_shim'], count=10000)
        self.assertEqual(calls, [1])
        self.assertEqual(u.uc.reg_read(u.m.UC_M68K_REG_PC), u.sym['usbmidi_setcfg_shim'])
        self.assertEqual([u.uc.reg_read(reg) for reg in regs], saved)
        self.assertEqual(u.uc.reg_read(u.m.UC_M68K_REG_A7), 0x7ff00)
        self.assertEqual(u.b(u.sym['usbmidi_up']), 0)
        self.assertEqual(self.acks, [IN | OUT])

    def test_unplug_discards_waiting_notes(self):
        self.send(b'\xf8')
        self.send(b'\x90\x3c\x60')
        self.u.call('usbmidi_rx_bus_end', 0)
        self.interrupt(IN)
        self.assertFalse(self.reads)
        self.u.b(self.u.sym['usbmidi_up'], 1)
        self.send(b'\xfa')
        self.assertEqual(self.packets, [b'\xf8', b'\xfa'])
