# SPDX-License-Identifier: GPL-3.0-or-later
"""The Python builder's ELE2 family (sdk/firmware_builder/ele2.py, the Analog Rytm MKI's OS files) through formats.py,
with the MKI as scripts/machine-base.py carries it. Synthetic files only: no firmware."""
import dataclasses
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import struct
import sys
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.append(str(ROOT / 'sdk'))
import firmware_codec  # noqa: E402

firmware_codec.use_elekloader()
from elekloader import devices, ele2, formats, store  # noqa: E402
from firmware_codec import aplib, transport  # noqa: E402

spec = importlib.util.spec_from_file_location('machine_base', ROOT / 'scripts/machine-base.py')
machine_base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(machine_base)

MKI = json.loads((ROOT / 'sdk/machines/analog-rytm-mki/elekloader/device.json').read_text())['device']


def framing(count=0):
    return bytes([0xF0, 0x00, 0x20, 0x3C, 0x07, 0x00, 0x7F, 0x00, 0x02, 0x01, 0x02, 0x03,
                  (count >> 14) & 0x7F, (count >> 7) & 0x7F, count & 0x7F, 0xF7])


def encode(container):
    stream = struct.pack('>II', len(container), transport.content_checksum(container)) + container
    return transport.encode_syx(stream, 0x07, framing(), framing())


def synthetic(image, version=b'TEST'):
    """An ELE2 file of a synthetic image: the header, the packed stream, zeros to 4 bytes."""
    container = b'ELE20176' + b' ' * 8 + version + struct.pack('>I', 0x40000400) + aplib.pack_section(image)
    return encode(container + bytes(-len(container) % 4))


IMAGE = bytes((i * 13 + (i >> 5)) & 0xFF for i in range(9000))
RAW = synthetic(IMAGE)
# The MKI's profile with a synthetic release and one protected range inside the synthetic image.
DEV = devices.Device(key='ele2-test', name='ELE2 test', sysex_id=0x07,
                     releases={'0.1': devices.Release('0.1', hashlib.sha256(RAW).hexdigest(),
                                                      hashlib.sha256(IMAGE).hexdigest(), len(IMAGE))},
                     main_section=3, main_load=0x40000400, stage=0x40200000, flash_at=0x20000, flash_limit=0x780000,
                     trailer=None, isa='coldfire', container='ele2',
                     protected=((0x40000500, 0x40000540, 'the test range'),))


class Ele2Family(unittest.TestCase):
    def setUp(self):
        self.stock = formats.parse(RAW, DEV)

    def test_reads_the_version_and_the_main_image(self):
        self.assertIsInstance(self.stock, ele2.Ele2File)
        self.assertEqual((self.stock.version, self.stock.load, self.stock.device_id), ('TEST', 0x40000400, 0x07))
        self.assertEqual(formats.main_image(self.stock, DEV), IMAGE)
        with self.assertRaises(KeyError):
            self.stock.section(2)

    def test_rewrites_a_stock_file_byte_for_byte_from_its_own_stream(self):
        self.assertEqual(formats.write(self.stock, self.stock.stored, DEV), {'syx': RAW})

    def test_builds_and_verifies_a_changed_main_os_with_a_new_version(self):
        changed = bytearray(IMAGE)
        changed[0x800:0x804] = b'\x01\x02\x03\x04'
        outputs = formats.write(self.stock, formats.pack_main(bytes(changed), DEV), DEV, 'MW07')
        facts = formats.verify(outputs, self.stock, bytes(changed), DEV, 'MW07')
        self.assertEqual((facts['ele2_version'], facts['main']['image']), ('MW07', len(changed)))
        self.assertGreater(facts['main']['inplace_min_gap'], 0)
        self.assertEqual(facts['container_len'] % 4, 0)
        self.assertEqual(facts['untouched'], ['the ELE2 header but for the version field'])
        self.assertEqual(formats.header_problems(self.stock, formats.parse(outputs['syx'], DEV), DEV), [])

    def test_refuses_a_change_in_a_protected_range(self):
        changed = bytearray(IMAGE)
        changed[0x120] ^= 1
        outputs = formats.write(self.stock, formats.pack_main(bytes(changed), DEV), DEV)
        with self.assertRaisesRegex(formats.FormatError, 'the test range'):
            formats.verify(outputs, self.stock, bytes(changed), DEV)

    def test_refuses_a_header_change_the_flash_and_another_image(self):
        header = bytearray(self.stock.container)
        header[5] ^= 1
        with self.assertRaisesRegex(formats.FormatError, 'outside the version field'):
            formats.verify({'syx': encode(bytes(header))}, self.stock, IMAGE, DEV)
        with self.assertRaisesRegex(formats.FormatError, 'ends at flash'):
            formats.verify({'syx': RAW}, self.stock, IMAGE, dataclasses.replace(DEV, flash_limit=DEV.flash_at + 100))
        with self.assertRaisesRegex(formats.FormatError, 'does not depack to the patched image'):
            formats.verify({'syx': RAW}, self.stock, IMAGE[:-1] + b'\0', DEV)

    def test_refuses_an_update_past_the_upgrade_buffer(self):
        room = 8 + self.stock.total
        with mock.patch.object(ele2, 'UPDATE_MAX', room):
            self.assertEqual(formats.verify({'syx': RAW}, self.stock, IMAGE, DEV)['update_headroom'], 0)
        with mock.patch.object(ele2, 'UPDATE_MAX', room - 1), self.assertRaisesRegex(formats.FormatError, 'upgrade buffer'):
            formats.verify({'syx': RAW}, self.stock, IMAGE, DEV)

    def test_takes_a_version_of_exactly_four_characters(self):
        with self.assertRaisesRegex(formats.FormatError, 'exactly 4'):
            formats.check_version(DEV, 'MW1')
        formats.check_version(DEV, 'MW01')
        with self.assertRaisesRegex(formats.FormatError, 'no ELE2 container'):
            formats.parse(encode(bytes(64)), DEV)

    def test_the_update_cap_is_the_browser_s(self):
        text = (ROOT / 'src/engine/elektron/ele2.ts').read_text()
        self.assertEqual(int(re.search(r'updateMax: (0x[0-9a-f]+)', text).group(1), 16), ele2.UPDATE_MAX)


class CarriedMki(unittest.TestCase):
    def test_the_mki_is_carried_as_an_ele2_device_with_the_mkii_s_storage(self):
        class Kit:
            Release, Device = devices.Release, devices.Device
            known = []

            @staticmethod
            def devices():
                return Kit.known
        room = {'DEVICES': dict(store.DEVICES)}
        fake_store = type('Store', (), room)
        self.assertTrue(machine_base.carry_device(Kit, 'analog-rytm-mk1', fake_store))
        mki = Kit.known[0]
        self.assertEqual((mki.container, mki.sysex_id, mki.main_section, mki.main_load, mki.stage),
                         ('ele2', 0x07, 3, 0x40000400, 0x40200000))
        self.assertEqual((mki.flash_at, mki.flash_limit, mki.trailer, mki.hmac_key_from), (0x20000, 0x780000, None, ()))
        self.assertEqual(mki.ddr, (0x47BE0000, 0x47C00000))
        self.assertEqual([r[:2] for r in mki.protected], [(0x40000592, 0x400005D8), (0x4028C768, 0x402A1B84),
                                                         (0x4011A7A4, 0x4011AA7A), (0x40096A6C, 0x40096B3E)])
        self.assertEqual(mki.releases['1.74'].main_len, 2824228)
        self.assertIs(room['DEVICES']['analog-rytm-mk1'], store.DEVICES['analog-rytm-mk2'])

    def test_the_mki_base_s_sites_are_outside_its_protected_ranges(self):
        config = json.loads((ROOT / 'sdk/machines/analog-rytm-mki/elekloader/base.json').read_text())
        self.assertEqual(config['recipe']['device'], MKI['key'])
        sites = config['recipe']['sites'] + config['common']['sites']
        for lo, hi, why in MKI['protected']:
            for site in sites:
                at = int(site['addr'], 16)
                self.assertFalse(at < int(hi, 16) and int(lo, 16) < at + site['len'], (site['addr'], why))


if __name__ == '__main__':
    unittest.main()
