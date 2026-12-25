# SPDX-License-Identifier: GPL-3.0-or-later
"""Disposable SAVE TO NEW controls. No card, stock files or emulated hardware required."""
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/octatrack-emulator'))
from project_files import compare, snapshot  # noqa: E402


class Preservation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.before = root / 'BEFORE'
        self.before.mkdir()
        for ext in ['work', 'strd']:
            for name in ['kits', 'kitsedit', 'scenes', 'arrlists', 'arrbook', 'arr09', 'arr128']:
                (self.before / f'{name}.{ext}').write_bytes((name + ext).encode())
            (self.before / f'project.{ext}').write_bytes(b'NAME=A\r\n#MODWERK_FX=27:12345678:1:TEST\r\n')
        self.original = shutil.copytree(self.before, root / 'ORIGINAL')
        self.saved = shutil.copytree(self.before, root / 'NEW')
        self.expected = shutil.copytree(self.before, root / 'CONTROL')

    def test_clean_and_dirty(self):
        (self.saved / 'project.work').write_bytes(b'NAME=OTHER\n#MODWERK_FX=27:12345678:1:TEST\n')
        self.assertEqual(compare(self.before, self.original, self.saved), [])
        for name in ['kits.work', 'kitsedit.work', 'arr128.strd', 'scenes.work']:
            (self.saved / name).write_bytes(b'edited')
            (self.expected / name).write_bytes(b'edited')
        self.assertEqual(len(compare(self.before, self.original, self.saved)), 4)
        self.assertEqual(compare(self.before, self.original, self.saved, self.expected), [])

    def test_long_names_many_entries_and_nested_samples(self):
        (self.saved / ('x' * 123 + '.wav')).touch()
        for i in range(520):
            (self.saved / f'sample-{i}').touch()
        shutil.copytree(self.before, self.saved / 'samples')
        (self.saved / 'kitsedit.work').unlink()
        (self.saved / 'project.strd').write_bytes(b'NAME=NEW\n')
        self.assertEqual(compare(self.before, self.original, self.saved),
                         ['new Kits edit pool kitsedit.work missing', 'new FX map project.strd changed'])

    def test_interrupted_write_or_disk_mode(self):
        # A partial destination cannot count as success, even with an intact source.
        (self.saved / 'kits.work').write_bytes(b'')
        self.assertEqual(compare(self.before, self.original), [])
        self.assertEqual(compare(self.before, self.original, self.saved), ['new Kits kits.work changed'])
        (self.original / 'arr09.work').unlink()
        self.assertEqual(compare(self.before, self.original), ['original Songbook arr09.work missing'])
        with self.assertRaises(ValueError):
            compare(self.before, self.before)
        (self.original / 'project.work').unlink()
        with self.assertRaises(ValueError):
            snapshot(self.original)
