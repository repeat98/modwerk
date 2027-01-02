"""The base's DSP site catalogue and data ledger (sdk/machines/octatrack/dsp-sites.json, dsp_sites.py)."""
import copy
import json
import pathlib
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parents[1] / 'machines/octatrack'
sys.path.insert(0, str(HERE))
import dsp_sites


class DspSites(unittest.TestCase):
    def setUp(self):
        self.reg = dsp_sites.load()

    def test_registry_matches_manifests_resident_ranges_and_header(self):
        self.assertEqual(dsp_sites.check(self.reg), [])

    def test_sidechain_holds_the_key_bus_and_the_bus_runs_on_both_cores(self):
        self.assertEqual(dsp_sites.implied(self.reg, 1), 9)
        self.assertEqual(dsp_sites.implied(self.reg, 2 | 4), 6)
        bus = [s for s in dsp_sites.spans(self.reg) if s[0] == 8]
        self.assertEqual(sorted((c, a, w) for _, c, _, a, w in bus),
                         [(0, 0x7e00, 0x200), (0, 0x33dfe, 0x202), (1, 0x7e00, 0x200), (1, 0x3bdfe, 0x202)])
        header = dsp_sites.header(self.reg)
        self.assertIn('#define MW_DSP_IMPLIED(f) ((f) | ((f) & 1u ? 8u : 0u))', header)
        self.assertIn('#define MW_DSP_KEYBUS 8u', header)

    def test_each_cores_feature_mask_comes_from_the_ledger(self):
        # Today's five features (Master Thru's 16 on both cores, as a chain member must be) give 29 and 31; the first
        # four alone gave the 13 and 15 the board and the transport once spelled.
        self.assertIn('#define MW_DSP_CORE_FEATURES(c) ((c) ? 29u : 31u)', dsp_sites.header(self.reg))
        # A packaged feature past these lands in its cores' masks: one on both cores, one on core 0 only.
        reg = copy.deepcopy(self.reg)
        reg['features'] += [{'bit': 32, 'name': 'both', 'cores': ['A', 'B'], 'implies': [], 'packaged': True, 'about': 'test'},
                            {'bit': 64, 'name': 'core-a', 'cores': ['A'], 'implies': [], 'packaged': True, 'about': 'test'}]
        reg['regions'] += [{'feature': 32, 'space': 'x', 'cores': ['A', 'B'], 'start': '0x7c04', 'words': '0x8', 'about': 'test'},
                           {'feature': 64, 'space': 'x', 'cores': ['A'], 'start': '0x7c0c', 'words': '0x8', 'about': 'test'}]
        self.assertIn('#define MW_DSP_CORE_FEATURES(c) ((c) ? 61u : 127u)', dsp_sites.header(reg))

    def test_only_packaged_preprocessors_can_omit_the_site_exit(self):
        self.assertIn('#define MW_DSP_RETURN_ONLY 0u', dsp_sites.header(self.reg))
        reg = copy.deepcopy(self.reg)
        # The next free bit, so the case holds whichever features the ledger has; its region in words no region claims.
        bit = 2 * max(f['bit'] for f in reg['features'])
        packaged = sum(f['bit'] for f in reg['features'] if f.get('packaged')) | bit
        taken = [(int(r['start'], 16), int(r['start'], 16) + int(r['words'], 16)) for r in reg['regions'] if r['space'] == 'x']
        start = next(s for s in range(0x3000, 0x3840 - 0x30 + 1, 0x10) if all(s + 0x30 <= a or s >= b for a, b in taken))
        reg['features'].append(dict(bit=bit, name='preprocessor', cores=['A', 'B'], implies=[],
                                    packaged=True, returnOnly=True))
        reg['sites'][5]['features'].append(bit)
        reg['regions'].append(dict(feature=bit, space='x', cores=['A', 'B'], start=hex(start), words='0x30', about='test'))
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / 'dsp-sites.json'
            path.write_text(json.dumps(reg))
            header = dsp_sites.header(dsp_sites.load(path))
            self.assertIn('#define MW_DSP_PACKAGED %du' % packaged, header)
            self.assertIn('#define MW_DSP_RETURN_ONLY %du' % bit, header)

    def test_a_region_over_the_dispatch_tables_is_refused(self):
        home, words = dsp_sites.dispatch_tables()
        self.assertEqual((home, words), (0x7a92, 256))  # 128 ids: init[128], then proc[128]
        for start, size in ((0x7b04, 0xf8), (home - 4, 5), (home + words - 1, 1)):
            reg = copy.deepcopy(self.reg)
            reg['regions'].append({'feature': 4, 'space': 'x', 'cores': ['A', 'B'], 'start': '0x%x' % start,
                                   'words': '0x%x' % size, 'about': 'test'})
            self.assertTrue(any('dispatch tables' in p for p in dsp_sites.check(reg)), hex(start))
        # Just past them, or in Y at the same address, is no clash.
        for space, start in (('x', home + words), ('y', home)):
            reg = copy.deepcopy(self.reg)
            reg['regions'].append({'feature': 4, 'space': space, 'cores': ['A', 'B'], 'start': '0x%x' % start,
                                   'words': '0x8', 'about': 'test'})
            self.assertFalse(any('dispatch tables' in p for p in dsp_sites.check(reg)), space + hex(start))

    def test_two_features_meeting_on_a_core_are_refused(self):
        # Output Matrix owns Y $c00-$cc0 on core 0 (payload A). Another feature's words there, on that core, are refused.
        for start, size in ((0xc00, 0xc1), (0xbff, 2), (0xcc0, 1)):
            reg = copy.deepcopy(self.reg)
            reg['regions'].append({'feature': 4, 'space': 'y', 'cores': ['A', 'B'], 'start': '0x%x' % start,
                                   'words': '0x%x' % size, 'about': 'test'})
            clashes = [p for p in dsp_sites.check(reg) if 'neither feature implies' in p]
            # Output Matrix runs on core 0 only: the same words on core 1 are no clash.
            self.assertEqual([p.split(':')[0] for p in clashes], ['matrix and analog-bd'], hex(start))
            self.assertTrue(clashes[0].endswith('meet on core 0, and neither feature implies the other'), clashes[0])
        # In X, or just past them, is no clash.
        for space, cores, start in (('x', ['A', 'B'], 0xc00), ('y', ['A', 'B'], 0xcc1), ('y', ['A', 'B'], 0xbf8)):
            reg = copy.deepcopy(self.reg)
            reg['regions'].append({'feature': 4, 'space': space, 'cores': cores, 'start': '0x%x' % start,
                                   'words': '0x8', 'about': 'test'})
            self.assertFalse(any('neither feature implies' in p for p in dsp_sites.check(reg)), space + hex(start))

    def test_sidechain_and_the_key_bus_share_by_implication_only(self):
        # Their regions meet in the window and at Y $7e00: allowed because a held Sidechain holds the key bus.
        self.assertFalse(any('neither feature implies' in p for p in dsp_sites.check(self.reg)))
        reg = copy.deepcopy(self.reg)
        next(f for f in reg['features'] if f['bit'] == 1)['implies'] = []
        self.assertTrue(any(p.startswith('sidechain and keybus:') for p in dsp_sites.check(reg)))

    def test_the_bus_sits_inside_what_sidechain_always_claimed(self):
        # Sidechain stays byte-identical: splitting the bus out must not widen what a held Sidechain owns.
        spans = dsp_sites.spans(self.reg)
        for _, core, space, address, words in (s for s in spans if s[0] == 8):
            self.assertTrue(any(f == 1 and c == core and sp == space and a <= address and address + words <= a + w
                                for f, c, sp, a, w in spans))

    def test_a_changed_guard_or_address_is_refused(self):
        reg = copy.deepcopy(self.reg)
        reg['sites'][0]['guardSha256'] = '0' * 64
        reg['sites'][3]['A'] = '0x00258'
        problems = dsp_sites.check(reg)
        self.assertTrue(any('guard' in p for p in problems) and any('payload A' in p for p in problems))

    def test_malformed_registries_are_refused(self):
        for mutate in (lambda r: r['sites'][1].update(index=7),
                       lambda r: r['sites'][0].update(kind='unknown-kind'),
                       lambda r: r['features'][3].update(bit=16),
                       lambda r: r['features'][3].update(returnOnly=True),
                       lambda r: r['features'][2].update(returnOnly='true'),
                       lambda r: r['regions'][0].update(shared=True),
                       lambda r: r['regions'][1].update(start='0x7f00')):
            reg = copy.deepcopy(self.reg)
            mutate(reg)
            with tempfile.TemporaryDirectory() as d, self.subTest():
                path = pathlib.Path(d) / 'dsp-sites.json'
                path.write_text(json.dumps(reg))
                with self.assertRaises(ValueError):
                    dsp_sites.load(path)


if __name__ == '__main__':
    unittest.main()
