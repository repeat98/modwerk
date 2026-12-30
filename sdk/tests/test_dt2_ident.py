# SPDX-License-Identifier: GPL-3.0-or-later
"""One complete Digitakt II identity, with a shorter transfer only in the USB machine preview."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class IdentityTransfers(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
    def test_idle_identity_and_whole_reply_guard(self):
        sdk = Path(__file__).resolve().parents[1]
        machine = sdk / 'machines/digitakt-ii/elekloader'
        recipe = json.loads((machine / 'base.json').read_text())
        flags = [f for stage in ('add', 'dev') for f in recipe[stage]['cflags']
                 if f.startswith('-D') and not f.split('=')[0].endswith('_AT')]
        upload = sdk / 'runtime/upload'
        for preview in (False, True):
            with self.subTest(preview=preview), tempfile.TemporaryDirectory() as work:
                exe = Path(work) / 'ident'
                subprocess.run(['cc', '-std=c11', '-O1', '-Wno-pointer-to-int-cast', '-Wno-int-to-pointer-cast',
                                *flags, *(['-DMODWERK_MACHINE_PACKAGES'] if preview else []),
                                '-I', sdk / 'runtime/loader', '-I', machine / 'base', '-I', upload,
                                sdk / 'tests/dt2_ident_host.c', upload / 'upload.c', upload / 'wire.c',
                                upload / 'sha256.c', '-o', exe], check=True)
                subprocess.run([exe], check=True)


if __name__ == '__main__':
    unittest.main()
