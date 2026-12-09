#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Check prototype patch ownership against checked-out modules and base sites."""
import json
from pathlib import Path
import unittest

MODULE = Path(__file__).resolve().parent
ROOT = MODULE.parents[3]


def number(value):
    return int(value, 0) if isinstance(value, str) else value


class SiteOwnership(unittest.TestCase):
    def test_patch_does_not_overlap_existing_builds(self):
        own = json.loads((MODULE / 'build.json').read_text())['releases']['1.54']['sites']
        others = []
        for path in (ROOT / 'sdk/digitakt').rglob('build.json'):
            if path.parent == MODULE:
                continue
            build = json.loads(path.read_text())
            for site in build.get('releases', {}).get('1.54', {}).get('sites', []):
                others.append((str(path.relative_to(ROOT)), number(site['addr']), site['len']))
        # Base registry sites can specify a release-specific address or one for both OSes.
        def visit(value):
            if isinstance(value, dict):
                site = value.get('site')
                if isinstance(site, dict):
                    site = site.get('1.54')
                if site and 'length' in value:
                    others.append(('Digitakt base events', number(site), value['length']))
                for child in value.values():
                    visit(child)
            elif isinstance(value, list):
                for child in value:
                    visit(child)
        visit(json.loads((ROOT / 'sdk/machines/digitakt/events.json').read_text()))
        self.assertTrue(others, 'The ownership check must not silently inspect an empty set')
        for site in own:
            start, end = number(site['addr']), number(site['addr']) + site['len']
            for owner, other_start, length in others:
                self.assertFalse(start < other_start + length and other_start < end,
                                 f'Prototype patches a stock site already owned by {owner}')

    def test_resource_claims_match_and_are_unique(self):
        manifest = json.loads((MODULE / 'modwerk.module.json').read_text())
        build = json.loads((MODULE / 'build.json').read_text())
        self.assertEqual(manifest['platform']['claims'], build['claims'])
        for path in (ROOT / 'sdk/digitakt/modules').glob('*/modwerk.module.json'):
            if path.parent == MODULE:
                continue
            other = json.loads(path.read_text())
            self.assertFalse(set(build['claims']) & set(other['platform']['claims']), str(path))


    def test_both_project_codec_directions_are_registered(self):
        build = json.loads((MODULE / 'build.json').read_text())
        sites = {s['target']: s for s in build['releases']['1.54']['sites']}
        for name, address in (('mvl_encode_destination', '0x400792b4'),
                              ('mvl_decode_destination', '0x400794fe')):
            self.assertEqual(sites[name]['addr'], address)
            self.assertEqual(sites[name]['op'], 'jmp')
            self.assertEqual(sites[name]['len'], 6)
        for value in (45, 46):
            self.assertIn('midi-lfo-file-destination:' + str(value), build['claims'])

    def test_compact_hook_uses_the_midi_not_audio_registration(self):
        sites = json.loads((MODULE / 'build.json').read_text())['releases']['1.54']['sites']
        label = [site for site in sites if site['target'] == 'mvl_destination_label']
        self.assertEqual(len(label), 1)
        self.assertEqual(label[0]['addr'], '0x40152d14')
        self.assertEqual(label[0]['op'], 'ptr')
        self.assertEqual(label[0]['len'], 4)
        self.assertNotIn('0x40152d3a', [site['addr'] for site in sites])


if __name__ == '__main__':
    unittest.main()
