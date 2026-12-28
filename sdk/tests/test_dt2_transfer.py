"""The Digitakt II transfer screens on the host. No firmware or hardware required."""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
MACHINE = SDK / 'machines/digitakt-ii'


class DigitaktTransfer(unittest.TestCase):
    def test_usb_progress_prompt_timeout_and_trial(self):
        spec = importlib.util.spec_from_file_location('dt2_link', MACHINE / 'tools/dt2_link.py')
        link = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(link)
        packets = link.rytm_link().ek_upgrade_messages(bytes(4097))
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / 'transfer'
            files = []
            for seq, packet in packets:
                path = Path(work) / str(seq)
                path.write_bytes(packet)
                files.append(path)
            subprocess.run([cc, '-std=c11', '-O1', '-Wall', '-Wextra', '-Werror',
                            '-I', SDK / 'runtime/upload', '-I', MACHINE / 'include',
                            SDK / 'tests/dt2_transfer_host.c', '-o', binary], check=True)
            subprocess.run([binary, *files], check=True)


if __name__ == '__main__':
    unittest.main()
