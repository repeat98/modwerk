# SPDX-License-Identifier: GPL-3.0-or-later
"""USB Audio's producer and packet reader (module-adapters/usb_audio_configurable.py), run under Unicorn's ColdFire
V4e on synthetic track, MAIN and CUE words with a modelled EP3 IN host: every packet the host reads is the routed
pairs of consecutive frames, MAIN and CUE aligned with the tracks, across the ring's wrap."""
import ctypes
import importlib.util
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ADAPTERS = ROOT / 'sdk/machines/octatrack/module-adapters'
ORIGIN, UNCACHED, EP3 = 0x41000000, 0x08000000, 0x00080000
RB_BASE, RB_PREV, MAIN_CUE, MASTER_TRACK_ON, SNAP_PTR = 0x80003190, 0x800000e4, 0x80005e60, 0x80000034, 0x80003c10
SAVED, SILENCE = 0x80000000, 10


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def outbox(layout, pairs):
    return SAVED | 1 << 6 | layout << 2 | sum(v << (8 + 4 * k) for k, v in enumerate(pairs))


def unit(usb_input):
    """The configurable package's units, linked at ORIGIN: (image, symbols)."""
    sys.path.insert(0, str(ADAPTERS)); sys.path.insert(0, str(ROOT / 'sdk/runtime/loader'))
    import build as loader
    p = load('usb_audio_package', ADAPTERS / 'usb_audio_package.py')
    usb = p.load('modwerk_usb_base', ROOT / 'sdk/machines/octatrack/elekloader/usb_base.py')
    functions = p.load('modwerk_base_usb_functions', ADAPTERS / 'base_usb_functions.py')
    configurable = p.load('modwerk_usb_configurable', ADAPTERS / 'usb_audio_configurable.py')
    port = p.load('modwerk_usb_input', ADAPTERS / 'usb_audio_input.py') if usb_input else None
    records, _ = configurable.records(ROOT, p.MODULE, p.SUPPORTED, functions, usb, p.function_block, p._records, usb_input=port)
    text = configurable.source(ROOT, p.MODULE, p.SUPPORTED[0], functions, p.load, p.sine_curve, p.package_hooks, usb_input=port)
    settings = (ADAPTERS / 'usb_audio_settings.c').read_text()
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        (tmp / 'usbaudio.s').write_text(text + records)
        (tmp / 'settings.c').write_text(port.settings_source(settings) if port else settings)
        subprocess.run(['m68k-elf-as', '-mcpu=54455', '--defsym', 'MW_USB_EP0_SEND=0x4001d498', str(tmp / 'usbaudio.s'),
                        '-o', str(tmp / 'usbaudio.o')], check=True)
        subprocess.run(['m68k-elf-gcc', *loader.CFLAGS, '-I', str(ROOT / 'sdk/machines/octatrack/include'), '-c',
                        str(tmp / 'settings.c'), '-o', str(tmp / 'settings.o')], check=True)
        image, _, _, _ = loader.link_units([tmp / 'usbaudio.o', tmp / 'settings.o'], 'm68k-elf-', ORIGIN, tmp, anywhere=True)
        symbols = {line.split()[2]: int(line.split()[0], 16) for line in subprocess.check_output(
            ['m68k-elf-nm', str(tmp / ('%x.elf' % ORIGIN))], text=True).splitlines()}
    return image, symbols


class Unit:
    """The package in memory, a host that polls EP3 IN at the bus rate, and the audio the firmware leaves each block."""
    def __init__(self, image, symbols):
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_INTR, UC_PROT_ALL
        from unicorn import m68k_const as m
        self.m, self.s = m, symbols
        uc = self.uc = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        uc.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
        self.keep = []
        for at, size in ((ORIGIN, 0x400000), (0x46c00000, 0x100000)):  # each at its cached address and its uncached alias
            buf = ctypes.create_string_buffer(size); self.keep.append(buf)
            for alias in (at, at + UNCACHED):
                uc.mem_map_ptr(alias, size, UC_PROT_ALL, ctypes.addressof(buf))
        uc.mem_map(0x80000000, 0x10000)
        uc.mem_map(0x40000000, 0x1000)
        uc.mem_write(0x40000100, b'\x4e\x71' * 4)  # the return address
        uc.mem_write(ORIGIN, image)
        self.write(SNAP_PTR, 0x80005460)
        self.stat, self.cur, self.hs, self.regs = 0, 0, True, {}
        uc.mmio_map(0xfc0b0000, 0x1000, self.mmio_read, None, self.mmio_write, None)

        def byterev(u, number, _):  # ISA_C byterev, which the CPU model lacks
            pc = u.reg_read(m.UC_M68K_REG_PC)
            op = struct.unpack('>H', u.mem_read(pc, 2))[0]
            assert op & 0xfff8 == 0x02c0, hex(op)
            reg = getattr(m, 'UC_M68K_REG_D%d' % (op & 7))
            u.reg_write(reg, int.from_bytes((u.reg_read(reg) & 0xffffffff).to_bytes(4, 'big'), 'little'))
            u.reg_write(m.UC_M68K_REG_PC, pc + 2)
        uc.hook_add(UC_HOOK_INTR, byterev)

    def read(self, at): return struct.unpack('>I', self.uc.mem_read(at, 4))[0]
    def write(self, at, value): self.uc.mem_write(at, struct.pack('>I', value & 0xffffffff))
    def byte(self, at, value): self.uc.mem_write(at, bytes([value]))

    def mmio_read(self, _, offset, size, data):
        return {0x158: 0x4ec94800, 0x184: 0x08000000 if self.hs else 0, 0x1b8: EP3 if self.stat else 0}.get(
            offset, 0 if offset in (0x1b0, 0x1b4, 0x1bc, 0x1ac) else self.regs.get(offset, 0))

    def mmio_write(self, _, offset, size, value, data):
        if offset == 0x1b0 and value & EP3:  # a prime: the controller takes the queue head's next dTD
            head = self.read(0x4ec949c0 + 8)
            if not head & 1 and self.read(head + 4) & 0x80:
                self.stat, self.cur = 1, head
        elif offset == 0x1b4 and value & EP3:
            self.stat = 0
        elif offset != 0x1bc:
            self.regs[offset] = value

    def poll(self):
        """One IN token: the active dTD's packet, which the controller retires, or a zero-length packet."""
        if not self.stat:
            return b''
        token = self.read(self.cur + 4)
        if not token & 0x80:
            self.stat = 0
            return b''
        n, page0 = token >> 16 & 0x7fff, self.read(self.cur + 8)
        first = min(n, 0x1000 - (page0 & 0xfff))
        data = bytes(self.uc.mem_read(page0, first))
        if n > first:
            data += bytes(self.uc.mem_read(self.read(self.cur + 12), n - first))
        self.write(self.cur + 4, token & ~0x7fff0080)
        after = self.read(self.cur)
        self.stat, self.cur = (0, 0) if after & 1 or not self.read(after + 4) & 0x80 else (1, after)
        return data

    def frame(self):
        sp = ORIGIN + 0x3f0000
        self.write(sp, 0x40000100)
        self.uc.reg_write(self.m.UC_M68K_REG_A7, sp)
        self.uc.emu_start(self.s['mwua_frame'], 0x40000100, count=2_000_000)

    def stream(self, word, profile, blocks, hs=True, master=0, rng=None):
        """Configure, open alt 1 after two idle blocks, run; the words of each block and every packet read."""
        self.hs, self.stat = hs, 0
        self.byte(MASTER_TRACK_ON, master)
        self.write(self.s['configuration'] + 4 * profile, word)
        self.byte(self.s['mwua_active'], profile)
        words, packets, clock, poll = [], [], 0.0, 0.0
        for i in range(blocks + 2):
            self.byte(self.s['usbaudio_alt'], int(i >= 2))
            # Signed words within 2^28, so eight tracks sum without saturating and every frame stays unique.
            bank, bus = ([(rng.getrandbits(29) - (1 << 28)) & 0xffffffff for _ in range(n)] for n in (256, 64))
            self.write(RB_PREV, i & 1)
            self.uc.mem_write(RB_BASE + (i & 1) * 1024, struct.pack('>256I', *bank))
            self.uc.mem_write(MAIN_CUE, struct.pack('>64I', *bus))
            self.frame()
            if i >= 2:
                words.append((bank, bus))
                clock += 16e6 / 44100
                while poll <= clock:
                    packets.append(self.poll()); poll += 250.0 if hs else 1000.0
        self.byte(self.s['usbaudio_alt'], 0)
        self.frame()
        return words, packets


def expected(words, routes, master, fs_sum=False):
    """Frame k of the stream: the routed pairs, MAIN and CUE taken from the block after (one block of lag) and, with
    MASTER TRACK on, CUE from the block before; each word's top 24 bits, as the packets carry them little-endian."""
    def word(k, source, side):
        if source == SILENCE:
            return 0
        block, f = divmod(k, 16)
        if source == 8 or source == 9:
            block += 1 if source == 8 or not master else -1
        if not 0 <= block < len(words):
            return 0  # the cleared cushion
        bank, bus = words[block]
        return (bank[source * 32 + f * 2 + side] if source < 8 else bus[(source - 8) * 32 + f * 2 + side]) & ~0xff
    def summed(k, side):
        bank, _ = words[k // 16]
        total = sum((w - (1 << 32) if w >> 31 else w) >> 8 for w in bank[side + 2 * (k % 16)::32][:8])
        return (max(-0x800000, min(0x7fffff, total)) << 8) & 0xffffffff
    return lambda k: tuple(summed(k, side) for side in (0, 1)) if fs_sum else tuple(
        word(k, source, side) for source in routes for side in (0, 1))


@unittest.skipUnless(shutil.which('m68k-elf-as') and importlib.util.find_spec('unicorn'), 'ColdFire binutils or Unicorn unavailable')
class UsbAudioProducer(unittest.TestCase):
    CASES = [  # name, saved word, profile, routes (the frame's pairs), MASTER TRACK, speed, input build
        ('20 channels', SAVED | 0x432100, 0, list(range(10)), 0, True, False),
        ('MAIN + CUE ONLY', SAVED | 0x432102, 0, [SILENCE] * 8 + [8, 9], 1, True, False),
        ('16 channels', SAVED | 0x432100 | 1 << 2, 1, list(range(8)), 0, True, False),
        ('MAIN + CUE, master track', SAVED | 0x432100 | 2 << 2, 2, [8, 9], 1, True, False),
        ('MAIN', SAVED | 0x432100 | 3 << 2, 3, [8], 0, True, False),
        ('TRACK 8', SAVED | 0x432100 | 4 << 2, 3, [7], 0, True, False),
        ('Outbox', outbox(0, [10, 1, 0, 10]), 4, [9, 0, SILENCE, 9], 0, True, False),
        ('full speed, MAIN', SAVED | 0x432100 | 3 << 2, 3, [8], 0, False, False),
        ('full speed, the sum', SAVED | 0x432100, 0, None, 0, False, False),
        ('inputs AB, 20 channels', SAVED | 0x432100 | 1 << 24, 5, list(range(10)), 0, True, True),
    ]

    def test_each_packet_carries_the_routed_pairs_of_consecutive_frames(self):
        rng = random.Random(7)
        units = {}
        for name, word, profile, routes, master, hs, usb_input in self.CASES:
            with self.subTest(name):
                if usb_input not in units:
                    units[usb_input] = Unit(*unit(usb_input))
                words, packets = units[usb_input].stream(word, profile, 90, hs, master, rng)
                model = expected(words, routes or [0], master, fs_sum=routes is None)
                width = 2 * len(routes or [0])
                frames = [tuple(struct.unpack_from('<%dI' % width, p, at)) for p in packets for at in range(0, len(p), 4 * width)]
                self.assertGreater(len(frames), 1200)  # more than the 1,024-frame ring: a packet ran past its end
                live = next(j for j, f in enumerate(frames) if any(f))
                self.assertTrue(all(not any(f) for f in frames[:live]))  # silence before the first audio
                start = next(k for k in range(-32, len(words) * 16) if model(k) == frames[live])  # MAIN's lag: from -16
                for j, f in enumerate(frames[live:]):
                    self.assertEqual(f, model(start + j), (name, j))


if __name__ == '__main__':
    unittest.main()
