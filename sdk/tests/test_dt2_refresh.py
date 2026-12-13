"""The FX refresh order is part of the controller to sound-chip protocol."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

TESTS = Path(__file__).resolve().parent
INCLUDE = TESTS.parent / 'machines/digitakt-ii/include'
# FX21's 16 mailbox words in big-endian order for each of 65,536 frames.
REFERENCE = 'ca3ad92ddf36eb1168abf673ff5a9fabf63b4c0f6e7c064053fe472207f81157'


class RefreshOrder(unittest.TestCase):
    def test_mailboxes(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / 'refresh'
            subprocess.run([cc, '-include', Path(__file__).with_name('dt2_host_output.h'),
                            '-std=c11', '-O2', '-I', INCLUDE, TESTS / 'dt2_refresh_trace.c',
                            '-o', binary], check=True)
            data = subprocess.check_output([binary])
        self.assertEqual(len(data), 65536 * 16 * 4)
        self.assertEqual(hashlib.sha256(data).hexdigest(), REFERENCE)
