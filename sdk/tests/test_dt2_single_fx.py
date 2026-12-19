# SPDX-License-Identifier: GPL-3.0-or-later
"""A late slot builds alone without the private Midiverb input or an OS file."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

APP = Path(__file__).resolve().parents[2]


@unittest.skipUnless(shutil.which('node') and shutil.which('cargo'), 'needs Node and Selache')
class SingleFxPackage(unittest.TestCase):
    def test_scat_keeps_its_slot_and_is_the_only_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            env = dict(os.environ, MODWERK_MIDIVERB_BANK=str(out / 'no-bank.json'))
            row, = json.loads(subprocess.check_output(
                ['node', 'scripts/digitakt-ii-fx-packages.mjs', 'package', 'scat-johnson', tmp],
                cwd=APP, env=env))
            self.assertEqual(row['id'], 'scat-johnson')
            self.assertEqual(row['path'], 'digitakt-ii-modules/scat-johnson/' + row['version'] + '.mwrm')
            self.assertEqual(list(out.rglob('*.mwrm')), [out / row['path']])
            data = (out / row['path']).read_bytes()
            self.assertEqual(len(data), row['bytes'])
            self.assertEqual(hashlib.sha256(data).hexdigest(), row['sha256'])
            self.assertEqual(data[28:32], hashlib.sha256(b'scat-johnson').digest()[:4])
            self.assertEqual(data[80:88], b'DFX1SCAT')
            self.assertEqual(int.from_bytes(data[88:92], 'big'), 14)
