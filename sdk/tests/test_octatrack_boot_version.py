# SPDX-License-Identifier: GPL-3.0-or-later
"""The running Octatrack version on the animated screen. No stock or unit required."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
OT = SDK / 'machines/octatrack/elekloader'


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


core = load(OT / 'build_core.py')
art = load(SDK / 'runtime/startup/base_art.py')


class BootVersionTests(unittest.TestCase):
    def test_version_bump_changes_visible_digits_only(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'base-version.json'
            frames = {}
            sizes = set()
            for patch, label in ((None, '0.8'), (0, '0.8'), (7, '0.8.7'), (8, '0.8.8')):
                numbers = dict(major=0, minor=8)
                if patch is not None:
                    numbers['patch'] = patch
                path.write_text(json.dumps(numbers))
                version = core.base_version(path)
                self.assertEqual(version, label)
                header = art.header(version, show_version=True)
                self.assertIn('#define BOOT_VERSION "%s"' % label, header)
                sizes.add(tuple(line.split(' = ')[0] for line in header.splitlines()
                                if 'boot_ink[' in line or 'boot_glyph[' in line))
                frames[patch] = art.final_pixels(version, show_version=True)
            self.assertEqual(len(sizes), 1)
            self.assertEqual(frames[None], frames[0])
            self.assertNotEqual(frames[0], frames[7])
            changed = frames[7] ^ frames[8]
            self.assertTrue(changed)
            self.assertTrue(all(y >= 54 for x, y in changed))
            for bad in (-1, 1000, True, '7'):
                path.write_text(json.dumps(dict(major=0, minor=8, patch=bad)))
                with self.assertRaises(ValueError):
                    core.base_version(path)

    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_animated_frame_on_both_models(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp)
            for label in (core.base_version(), '0.9', '888.888.888'):
                with self.subTest(version=label):
                    (out / 'boot_art.h').write_text(art.header(label, show_version=True))
                    pixels = sorted(art.final_pixels(label, show_version=True))
                    (out / 'boot_expect.h').write_text(
                        '#define BOOT_EXPECT %d\nstatic const uint8_t boot_expect[][2] = {%s};\n' %
                        (len(pixels), ', '.join('{%d, %d}' % p for p in pixels)))
                    subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', '-pedantic', '-DMODWERK_HOST',
                                    '-I', out, '-I', OT, OT / 'test_boot_anim.c', '-o', out / 'run'], check=True)
                    subprocess.run([out / 'run'], check=True)
