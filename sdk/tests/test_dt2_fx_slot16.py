# SPDX-License-Identifier: GPL-3.0-or-later
"""Stage layout 5 without a bank. Optionally exercise a local QVerb package."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

APP = Path(__file__).resolve().parents[2]
MACHINE = APP / 'sdk/machines/digitakt-ii'


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class DevelopmentSlots(unittest.TestCase):
    def test_controller(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            shutil.copytree(MACHINE / 'elekloader', work, dirs_exist_ok=True)
            for overlay in ['fx-loader', 'menu-empty', 'trial-hello', 'fx-slot15', 'fx-slot16']:
                subprocess.run(['git', 'apply', overlay + '.patch'], cwd=work, check=True)
            source = work / 'qverb'
            (source / 'src').mkdir(parents=True)
            (source / 'src/test.c').touch()
            (source / 'LICENSE').touch()
            fixture = dict(tag='QVRB', name='QVERB', order=25, sendOnly=False,
                           main=[None]*5 + [dict(name='Mix', label='MIX', kind='plain', initial=40)],
                           setup=[None]*6, license='GPL-3.0-or-later', credits='test',
                           price=dict(first=155000, each=155000, provisional=True, note='fixture'),
                           sound=dict(api='params', sources=['src/test.c'], stateBytes=263424))
            (source / 'effect.json').write_text(json.dumps(fixture))
            env = dict(os.environ)
            env.setdefault('MODWERK_DT2_QVERB', str(source))
            rows = json.loads(subprocess.check_output(
                ['node', 'scripts/digitakt-ii-fx-packages.mjs', 'records', work / 'records.c', '--slot16'],
                cwd=APP, env=env))
            (work / 'rows.h').write_text(''.join('&' + row['relocs'][0][2][4:] + ',\n' for row in rows))
            # Stand-in image exceeds the original 64 KiB maximum. Never execute it.
            pkg = work / 'fixture.mwrm'
            data = bytearray(96 + 88640)
            struct.pack_into('>I', data, 8, len(data) - 80)
            data[28:32] = hashlib.sha256(b'qverb').digest()[:4]
            struct.pack_into('>Hxx8sII', data, 76, 0x8000, b'DFX1QVRB', 16, len(data) - 96)
            pkg.write_bytes(data)
            # Reuse the stock-free queue driver against the staged overlay.
            tests = work / 'tests'
            tests.mkdir()
            for filename in ['dt2_insert_fx_host.c', 'dt2_fx_slot16_frame.c']:
                shutil.copyfile(APP / 'sdk/tests' / filename, tests / filename)
            staged = work / 'machines/digitakt-ii/elekloader/base'
            shutil.copytree(work / 'base', staged)
            for mode in ('frame', 'transfer', 'guard'):
                out = work / 'test'
                flags = ['-DTEST_TRANSFER'] if mode == 'transfer' else []
                driver = tests / 'dt2_fx_slot16_frame.c' if mode == 'frame' else 'sdk/tests/dt2_fx_slot16_host.c'
                subprocess.run(['cc', '-std=c11', '-O1', '-ffunction-sections', '-fdata-sections',
                                '-Wl,-dead_strip' if sys.platform == 'darwin' else '-Wl,--gc-sections',
                                '-DMODWERK_FX_PACKAGES', '-DMODWERK_FX_SLOT15', '-DMODWERK_FX_SLOT16',
                                '-Isdk/machines/digitakt-ii/include', '-Isdk/runtime/loader', '-Isdk/runtime/upload',
                                '-I' + tmp, *flags, driver, '-o', out], cwd=APP, check=True)
                subprocess.run([out, env.get('MODWERK_QVERB_PACKAGE', pkg)], check=True)


if __name__ == '__main__':
    unittest.main()
