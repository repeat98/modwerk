"""A panel gesture must not expire a USB trial that still has its host."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import unittest


class TrialHeartbeat(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
    def test_trial_during_knob_turns_and_on_disconnect(self):
        sdk = Path(__file__).resolve().parents[1]
        machine = sdk / 'machines/digitakt-ii/elekloader'
        recipe = json.loads((machine / 'base.json').read_text())
        flags = [f for stage in ('add', 'dev') for f in recipe[stage].get('cflags', [])
                 if f.startswith('-D') and not f.split('=')[0].endswith('_AT')]
        upload = sdk / 'runtime/upload'
        with tempfile.TemporaryDirectory() as work:
            # Stage the development-only change with the link host's relative includes.
            root = Path(work)
            staged = root / 'machines/digitakt-ii/elekloader'
            (staged / 'base').mkdir(parents=True)
            shutil.copyfile(machine / 'base/link.c', staged / 'base/link.c')
            subprocess.run(['git', 'apply', '--whitespace=error', machine / 'trial-hello.patch'],
                           cwd=staged, check=True)
            (root / 'tests').mkdir()
            for source in ('dt2_link_host.c', 'dt2_trial_heartbeat.c'):
                shutil.copyfile(sdk / 'tests' / source, root / 'tests' / source)
            exe = root / 'trial_heartbeat'
            subprocess.run(['cc', '-std=c11', '-O1', '-Wno-pointer-to-int-cast', '-Wno-int-to-pointer-cast',
                            *flags, '-I', sdk / 'runtime/loader', '-I', machine / 'base', '-I', upload,
                            root / 'tests/dt2_trial_heartbeat.c', upload / 'upload.c', upload / 'wire.c',
                            upload / 'sha256.c', '-o', exe], check=True)
            subprocess.run([exe], check=True)
