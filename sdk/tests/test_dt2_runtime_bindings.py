"""The Digitakt II's OS 1.17 runtime-loader bindings (#2525) are not linked into any base yet, so no base build
compiles them. These checks keep them compiling against the loader's current machine contract, and keep them
unlinked and fail closed until the shared glue (#2443) and a unit qualify them."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
BINDINGS = ROOT / 'sdk/machines/digitakt-ii/elekloader/base/runtime-os117.c'
BASE = ROOT / 'sdk/machines/digitakt-ii/elekloader/base.json'
LOADER = ROOT / 'sdk/runtime/loader/loader.c'
INCLUDES = ['-I', ROOT / 'sdk/runtime/loader', '-I', ROOT / 'sdk/runtime/upload']
FLAGS = ['-mcpu=5475', '-Os', '-ffreestanding', '-nostdlib', '-std=gnu11', '-Wall', '-Wextra', '-Werror']
# What a base supplies beside the loader and its machine bindings: libgcc, the C library's two, the upload digest.
SUPPLIED = {'__clzsi2', 'memcpy', 'memset', 'mu_sha256'}


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


class Dt2RuntimeBindings(unittest.TestCase):
    def test_no_base_links_them_yet(self):
        named = [s for s in strings(json.loads(BASE.read_text())) if 'runtime-os117' in s]
        self.assertEqual(named, [], 'linking the DT2 runtime bindings needs #2443 and a qualified unit run first')

    def test_stopped_state_stays_closed(self):
        self.assertIn('int modwerk_machine_stopped(void) { return 0; }', BINDINGS.read_text())

    def test_the_development_base_reserves_two_spans_per_task(self):
        self.assertIn('-DRUNTIME_PAUSED=34u', json.loads(BASE.read_text())['dev'].get('cflags', []))


@unittest.skipUnless(shutil.which('m68k-elf-gcc') and shutil.which('m68k-elf-ld'), 'no ColdFire toolchain')
class Dt2RuntimeBindingsBuild(unittest.TestCase):
    def compile(self, source, out, paused):
        return subprocess.run(['m68k-elf-gcc', *FLAGS, *INCLUDES, f'-DRUNTIME_PAUSED={paused}', '-c', source, '-o', out],
                              capture_output=True, text=True)

    def test_they_meet_the_loaders_machine_contract(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            for source, name in ((BINDINGS, 'bindings.o'), (LOADER, 'loader.o')):
                result = self.compile(source, tmp / name, '34u')
                self.assertEqual(result.returncode, 0, result.stderr)
            subprocess.run(['m68k-elf-ld', '-r', tmp / 'loader.o', tmp / 'bindings.o', '-o', tmp / 'both.o'], check=True)
            nm = subprocess.run(['m68k-elf-nm', '-u', tmp / 'both.o'], capture_output=True, text=True, check=True)
            missing = {line.split()[-1] for line in nm.stdout.splitlines() if line.strip()} - SUPPLIED
            self.assertEqual(missing, set(), 'machine functions the loader calls and the DT2 bindings lack')

    def test_too_few_paused_spans_refuse_to_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = self.compile(BINDINGS, Path(tmp) / 'bindings.o', '32u')
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('two paused spans per stock task', result.stderr)


if __name__ == '__main__':
    unittest.main()
