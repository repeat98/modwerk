# SPDX-License-Identifier: GPL-3.0-or-later
"""A private candidate must have the same version in its name and controller."""
from pathlib import Path
import runpy
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
candidate_version = runpy.run_path(str(ROOT / 'scripts/digitakt-ii-candidate.py'))['candidate_version']


class CandidateVersion(unittest.TestCase):
    def test_rehearsal(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'version.c'
            original = '#define MAJOR 0\n#define MINOR 3\n#define PATCH 7\n#define TEXT(n) #n\n'
            source.write_text(original)
            self.assertEqual(candidate_version(source, None), '0.3.7')
            for invalid in ['0.3.6', '0.3.7', '1.0', '1.0.0.0', '0.03.8', '0.3.256', '../1.2.3']:
                with self.subTest(version=invalid), self.assertRaises(ValueError):
                    candidate_version(source, invalid)
            self.assertEqual(source.read_text(), original)
            self.assertEqual(candidate_version(source, '0.4.0'), '0.4.0')
            self.assertEqual(candidate_version(source, None), '0.4.0')
            self.assertEqual(source.read_text(), original.replace('MINOR 3', 'MINOR 4').replace('PATCH 7', 'PATCH 0'))
            source.write_text('#define MAJOR 0\n')
            with self.assertRaises(ValueError):
                candidate_version(source, '1.0.0')
