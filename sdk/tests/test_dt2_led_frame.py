# SPDX-License-Identifier: GPL-3.0-or-later
"""Final key LED frame, without stock bytes or an attached unit."""
import importlib.util
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
DT2 = SDK / 'machines/digitakt-ii'
SPEC = importlib.util.spec_from_file_location('led_package', DT2 / 'tools/build_package.py')
tool = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tool)


class LedFrame(unittest.TestCase):
    def test_independent_registries(self):
        sdk = json.loads((SDK / 'digitakt-ii/core-profile/interface.json').read_text())['events']
        runtime = tool.events.raw()['events']
        self.assertEqual(sdk[7]['name'], 'ev_key_leds')
        self.assertEqual(runtime[7]['event'], 'core_project_archive')
        self.assertEqual(sdk[11]['name'], 'ev_led_frame')
        self.assertEqual(runtime[11]['event'], 'ev_led_frame')
        base = json.loads((DT2 / 'elekloader/base.json').read_text())['add']
        self.assertEqual(base['collections']['ev_led_frame'], 4)  # bytes per pointer
        self.assertEqual(runtime[11]['room'], 4)  # live package slots
        site, = [s for s in base['sites'] if s['target'] == 'mw_led_frame']
        self.assertEqual((site['addr'], site['op'], site['len'], site['stockSha256']),
                         ('0x400309f0', 'jmp', 6, sdk[11]['site']['sha256']))

    @unittest.skipUnless(shutil.which('cc'), 'host compiler required')
    def test_panel(self):
        with tempfile.TemporaryDirectory() as tmp:
            exe = Path(tmp) / 'panel'
            subprocess.run(['cc', '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-I', DT2 / 'include',
                            SDK / 'tests/dt2_led_frame_host.c', '-o', exe], check=True)
            subprocess.run([exe], check=True)

    @unittest.skipUnless(sys.platform.startswith('linux') and shutil.which('cc'), 'Linux host compiler required')
    def test_loader_order_removal_and_paused_callback(self):
        shared = json.loads((DT2 / 'elekloader/base.json').read_text())['add']['shared']['base']
        loader, = [SDK.parent / f for f in shared if f.endswith('/loader.c')]
        with tempfile.TemporaryDirectory() as tmp:
            exe = Path(tmp) / 'rows'
            subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-ffunction-sections',
                            '-fdata-sections', '-Wl,--gc-sections', '-I', DT2 / 'elekloader/base',
                            '-I', loader.parent, '-I', loader.parent.parent / 'upload',
                            SDK / 'tests/dt2_led_loader_host.c', '-o', exe], check=True)
            subprocess.run([exe], check=True)

    @unittest.skipUnless(shutil.which('m68k-elf-gcc'), 'ColdFire compiler required')
    def test_usb_subscription(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / 'led-test'
            folder.mkdir()
            (folder / 'build.json').write_text(json.dumps({
                'sources': ['led.c'], 'releases': {'1.17': {}},
                'subscribe': [{'event': 'ev_led_frame', 'fn': 'paint', 'order': 31}]}))
            (folder / 'led.c').write_text(
                '#include "mk2/led-frame.h"\n'
                'void paint(const struct dt2_led_frame *f, struct dt2_led_colours *p)\n'
                '{ if (f->value[1] == 0x11) p->colour[1] = 4; }\n')
            data = tool.build_package(folder, '1.17')
            self.assertEqual(data[:6], b'MWRM\x00\x08')
            self.assertEqual(struct.unpack_from('>I', data, 20)[0], 12)
            self.assertEqual(data[76 + 4 * 11], 31)
