"""Default-empty mandatory board policy; no controller admission or MMIO."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
POLICY = ROOT / 'sdk/machines/octatrack/module-adapters/controller-policy'
RESIDENT = ROOT / 'sdk/machines/octatrack/module-adapters/resident-runtime'
RUNTIME = ROOT / 'sdk/machines/octatrack/module-adapters/resident-runtime'


def reviewed_rows():
    """The reviewed table: package hash to words."""
    return {bytes(int(x, 16) for x in row.split(',')): int(words) for row, words in
            re.findall(r'\{\{(0x[0-9a-f]{2}(?:,0x[0-9a-f]{2}){31})\}, (\d+)u\}', (POLICY / 'controller_policy.c').read_text())}


class ControllerPolicy(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'Native C compiler unavailable')
    def test_exact_association_owned_job_partial_ack_and_retirement_contract(self):
        with tempfile.TemporaryDirectory() as tmp:
            executable = Path(tmp) / 'association'
            result = subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-pedantic',
                '-I' + str(RUNTIME), str(RUNTIME / 'stock_hook_resources.c'),
                str(POLICY / 'controller_association.c'), str(POLICY / 'test_controller_association.c'),
                '-o', str(executable)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            result = subprocess.run([str(executable)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)

    @unittest.skipUnless(shutil.which('cc'), 'Native C compiler unavailable')
    def test_only_reviewed_exact_packages_narrow_a_buffer_and_everything_else_is_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            executable = Path(tmp) / 'closed-policy'
            result = subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-pedantic', '-I' + str(RESIDENT),
                str(POLICY / 'controller_policy.c'), str(POLICY / 'test_controller_policy.c'),
                '-o', str(executable)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            result = subprocess.run([str(executable)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_a_reviewed_row_has_the_words_its_released_package_declares(self):
        """With any other number the row never applies. Rows of superseded versions have no package here."""
        rows = reviewed_rows()
        released = {hashlib.sha256(data).digest(): int.from_bytes(data[48:50], 'big') for data in
                    (path.read_bytes() for path in (ROOT / 'public/octatrack-modules').glob('*/*.mwrm'))}
        both = rows.keys() & released.keys()
        self.assertTrue(both)
        self.assertEqual({row: rows[row] for row in both}, {row: released[row] for row in both})

    def test_every_shipped_buffered_package_has_its_row_and_every_row_a_package(self):
        """A new release or a mistyped hash leaves an effect its whole block, so beside a key-bus reader a core runs two."""
        rows = {row.hex() for row in reviewed_rows()}
        shipped = json.loads((ROOT / 'src/engine/assets/octatrack-module-packages.json').read_text())['packages']
        buffered = [p for p in shipped if any((ROOT / 'public' / p['path']).read_bytes()[48:50])]
        self.assertEqual({p['id'] for p in buffered if p['sha256'] not in rows}, {'airwindows-chorus'},  # it reaches the bus
                         'review the buffer extent of these packages and add their rows to controller_policy.c')
        records = ''.join(path.read_text() for path in (ROOT / 'docs/verification').iterdir() if path.suffix in ('.csv', '.json', '.md'))
        released = {p['sha256'] for p in shipped} | set(re.findall(r'\b[0-9a-f]{64}\b', records))
        self.assertEqual(rows - released, set(), 'these rows match no package shipped now or recorded in docs/verification')

    @unittest.skipUnless(shutil.which('m68k-elf-gcc') and shutil.which('m68k-elf-nm'),
                         'ColdFire compiler/binutils unavailable')
    def test_mcf54455_bridge_symbols_are_strong_and_default_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            obj = Path(tmp) / 'closed-policy.o'
            result = subprocess.run(['m68k-elf-gcc', '-mcpu=54455', '-Os', '-Wall', '-Wextra', '-Werror',
                '-ffreestanding', '-fno-builtin', '-I' + str(RESIDENT), '-c', str(POLICY / 'controller_policy.c'), '-o', str(obj)],
                capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            symbols = subprocess.run(['m68k-elf-nm', str(obj)], capture_output=True, text=True, check=True).stdout
            for name in ('modwerk_controller_policy_entries', 'modwerk_stock_hook_buffer_policy',
                         'modwerk_stock_hook_fixed_ranges_idle'):
                self.assertRegex(symbols, r'(?m)^[0-9a-f]+ T ' + name + r'$')
            self.assertNotIn(' W ', symbols)
            result = subprocess.run(['m68k-elf-gcc', '-mcpu=54455', '-Os', '-Wall', '-Wextra', '-Werror',
                '-ffreestanding', '-fno-builtin', '-I' + str(RUNTIME), '-c', str(POLICY / 'controller_association.c'), '-o', str(obj)],
                capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == '__main__': unittest.main()
