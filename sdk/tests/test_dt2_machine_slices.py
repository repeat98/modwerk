# SPDX-License-Identifier: GPL-3.0-or-later
"""The SLICE sites of an added machine: each has its entry, resumes inside its own test, and overlaps no other site."""
import json
from pathlib import Path
import re
import unittest

BASE = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/elekloader'


class MachineSlices(unittest.TestCase):
    def test_sites_and_entries(self):
        add = json.loads((BASE / 'base.json').read_text())['add']
        source = (BASE / 'modwerk/machine-slices.s').read_text()
        self.assertIn('../modwerk/machine-slices.s', add['sources'])
        ours = {s['target']: s for s in add['sites'] if s.get('target', '').startswith('core_slice_')}
        entries = set(re.findall(r'\.globl\s+(core_slice_\w+)', source))
        entries |= set(re.findall(r'^\s*SLICE_ENTRY (core_slice_\w+)', source, re.M))
        self.assertEqual(len(ours), 7)
        self.assertEqual(set(ours), entries)
        resumes = {int(a, 16) for a in re.findall(r'0x4[0-9a-f]{7}', source)}
        for name, site in ours.items():
            start = int(site['addr'], 16)
            end = start + site['len']
            self.assertEqual(site['op'], 'jmp', name)
            self.assertFalse([hex(a) for a in resumes if start <= a < end], name + ' resumes in replaced code')
            self.assertIn(end, resumes, name + ' never continues after its test')
            for other in add['sites']:
                at = int(other['addr'], 16)
                if other is not site:
                    self.assertFalse(at < end and start < at + other['len'], (name, other['addr']))


if __name__ == '__main__':
    unittest.main()
