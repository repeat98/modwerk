# SPDX-License-Identifier: GPL-3.0-or-later
"""The Digitakt II development base's USB engines and sparse FX lists."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

APP = Path(__file__).resolve().parents[2]


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class PackageTests(unittest.TestCase):
    def driver(self, folder, name, *args):
        program = Path(folder) / name
        flags = []
        if name == 'dt2_fx_packages_host':
            flags = ['-DRUNTIME_POOL_BYTES=0xa0000', 'sdk/runtime/loader/loader.c', 'sdk/runtime/upload/sha256.c']
        if name in ('dt2_fx_voices_host', 'dt2_fx_missing_host', 'dt2_fx_short_list_host'):
            flags = ['-ffunction-sections', '-fdata-sections', '-Wl,-dead_strip' if sys.platform == 'darwin' else '-Wl,--gc-sections']
            if sys.platform == 'win32':
                flags += ['-flto', '-fwhole-program']
        subprocess.run(['cc', Path(__file__).with_name('dt2_host_output.c'),
                            *flags, '-std=c11', '-O1', '-Isdk/machines/digitakt-ii/include', '-Isdk/runtime/loader',
                        '-Isdk/runtime/upload', '-I' + str(folder), 'sdk/tests/' + name + '.c', '-o', program], cwd=APP, check=True)
        return subprocess.check_output([program, *args])

    def test_unavailable_inserts_do_not_drive_stock_effects(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(self.driver(tmp, 'dt2_fx_missing_host'), b'ok\n')

    def test_working_copy_receives_only_the_edited_fields(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(self.driver(tmp, 'dt2_fx_startup_host'), b'ok\n')

    def test_sparse_lists_and_saved_assignments(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(self.driver(tmp, 'dt2_fx_persistence_host'), b'ok\n')

    @unittest.skipUnless(shutil.which('node'), 'needs Node')
    def test_short_lists_take_more_travel_a_choice(self):
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.check_output(['node', 'scripts/digitakt-ii-fx-packages.mjs', 'records', Path(tmp) / 'dt2-usb-records.c'], cwd=APP)
            self.assertEqual(self.driver(tmp, 'dt2_fx_short_list_host'), b'ok\n')

    @unittest.skipUnless(shutil.which('node') and shutil.which('cargo'), 'needs Node and Selache')
    def test_fourteen_images_and_the_controller(self):
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.check_output(['node', 'scripts/digitakt-ii-fx-packages.mjs', 'records', Path(tmp) / 'dt2-usb-records.c'], cwd=APP)
            self.assertEqual(self.driver(tmp, 'dt2_fx_voices_host'), b'ok\n')
            # Exercise the importer in a temporary directory on every run. Compare
            # with the pinned reference export, never a developer's private cache.
            bank = Path(tmp) / 'bank.json'
            env = dict(os.environ, MODWERK_MIDIVERB_BANK=str(bank))
            subprocess.check_output([sys.executable, '-B', 'sdk/digitakt-ii/midiverb/tests/mvot.py',
                                     'sdk/octatrack/modules/midiverb'], cwd=APP, env=env)
            self.assertEqual(hashlib.sha256(bank.read_bytes()).hexdigest(),
                             '273723d395a603e2bf37b35aaab6bd6b8c5a6f416782db74dceb2c0605f5b406')
            rows = json.loads(subprocess.check_output(['node', 'scripts/digitakt-ii-fx-packages.mjs', 'packages', tmp],
                                                      cwd=APP, env=env))
            self.assertEqual(len(set(row['module'] for row in rows)), 14)
            self.assertEqual([r['id'] for r in rows[-2:]], ['midiverb', 'scat-johnson'])
            files = [Path(tmp) / row['path'] for row in rows]
            stream = self.driver(tmp, 'dt2_fx_packages_host', *files)
            expected = bytearray()
            for row, file in zip(rows, files):
                data = file.read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(), row['sha256'])
                self.assertEqual(data[28:32], hashlib.sha256(row['id'].encode()).digest()[:4])
                self.assertEqual(data[80:84], b'DFX1')
                expected.extend(data[96:])
            self.assertEqual(b''.join(stream[i+16:i+48] for i in range(0, len(stream), 64)), bytes(expected))
