# SPDX-License-Identifier: GPL-3.0-or-later
"""The Model:Cycles sample pool (0x43000000-0x46000000) is the base's alone (owner, repeat98/modwerk#2795): only
sample.c and mc/sample.h address it, the contract and the machine page name it, and nothing else in the base, the
core, an example, a module or a draft for the Model:Cycles claims an address or a memory range inside it. Reads
source only; no firmware."""
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
MACHINE = ROOT / 'sdk/machines/model-cycles'
PROFILE = ROOT / 'sdk/model-cycles/core-profile'
MODULES = ROOT / 'sdk/model-cycles/modules'
DRAFTS = ROOT / 'sdk/drafts'
POOL = (0x43000000, 0x46000000)
TEXT = {'.c', '.h', '.s', '.S', '.inc', '.ld', '.json', '.py', '.mjs', '.js', '.ts'}
# Where the pool may be named: its owner, its header, and the two records that publish it.
OWNERS = {MACHINE / 'elekloader/base/sample.c', MACHINE / 'include/mc/sample.h', MACHINE / 'machine.json',
          PROFILE / 'interface.json'}
HEX = re.compile(r'0x([0-9a-fA-F]{8})\b')


def inside(value):
    return POOL[0] <= value < POOL[1]


def overlaps(lo, hi):
    return lo < POOL[1] and POOL[0] < hi


def cycles_drafts():
    """Drafts whose manifest names the Model:Cycles."""
    if not DRAFTS.is_dir():
        return []
    found = []
    for folder in sorted(p for p in DRAFTS.iterdir() if p.is_dir()):
        for manifest in folder.glob('*.json'):
            try:
                text = manifest.read_text(encoding='utf-8')
            except (OSError, UnicodeDecodeError):
                continue
            if '"model-cycles"' in text:
                found.append(folder)
                break
    return found


def sources():
    for top in [MACHINE, PROFILE, MODULES, *cycles_drafts()]:
        if not top.exists():
            continue
        for path in sorted(top.rglob('*')):
            if path.is_file() and path.suffix in TEXT and 'node_modules' not in path.parts:
                yield path


class ModelCyclesSamplePool(unittest.TestCase):
    def test_nothing_but_the_base_s_pool_addresses_it(self):
        claims = []
        for path in sources():
            if path in OWNERS:
                continue
            # A host test's fill words (test_link.c: 0x44444444) never reach the unit.
            if path.name.startswith('test_') and path.suffix == '.c':
                continue
            for n, line in enumerate(path.read_text(encoding='utf-8', errors='replace').splitlines(), 1):
                for match in HEX.finditer(line):
                    if inside(int(match.group(1), 16)):
                        claims.append(f'{path.relative_to(ROOT)}:{n}: 0x{match.group(1)}')
        self.assertEqual(claims, [], 'the sample pool 0x43000000-0x46000000 is the base\'s alone (mc/sample.h): '
                                     'use mw_sample_take, keep and state instead of its addresses')

    def test_the_owner_names_exactly_the_pool(self):
        sample = (MACHINE / 'elekloader/base/sample.c').read_text(encoding='utf-8')
        self.assertIn('0x43000000', sample)
        self.assertIn('0x46000000', sample, 'sample.c: the pool ends at 0x46000000')

    def test_the_contract_publishes_it_and_no_other_range_overlaps(self):
        memory = json.loads((PROFILE / 'interface.json').read_text(encoding='utf-8'))['memory']
        self.assertEqual(memory.get('samplePool'), '0x43000000-0x46000000')
        names = {entry['name'] for entry in json.loads((PROFILE / 'interface.json').read_text(encoding='utf-8'))['exports']
                 if isinstance(entry, dict)}
        self.assertLessEqual({'mw_sample_take', 'mw_sample_keep', 'mw_sample_state', 'mw_sample_of', 'mw_sample_choose'}, names)
        for key, value in memory.items():
            if key == 'samplePool' or not isinstance(value, str):
                continue
            span = re.fullmatch(r'\s*0x([0-9a-fA-F]+)\s*-\s*0x([0-9a-fA-F]+)\s*', value)
            if span:
                self.assertFalse(overlaps(int(span.group(1), 16), int(span.group(2), 16)), f'memory.{key}: {value}')

    def test_the_machine_page_budgets_it(self):
        budgets = json.loads((MACHINE / 'machine.json').read_text(encoding='utf-8'))
        found = [b for b in _budgets(budgets) if b.get('name') == 'Sample pool']
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]['value'], POOL[1] - POOL[0])


def _budgets(node):
    """Every budget record in machine.json, wherever its section puts them."""
    if isinstance(node, dict):
        if isinstance(node.get('budgets'), list):
            yield from (b for b in node['budgets'] if isinstance(b, dict))
        for value in node.values():
            yield from _budgets(value)
    elif isinstance(node, list):
        for value in node:
            yield from _budgets(value)


if __name__ == '__main__':
    unittest.main()
