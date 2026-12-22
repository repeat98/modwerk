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

    def without_grain(self):
        """The registry with its last bit free for a test's own feature."""
        reg = copy.deepcopy(self.reg)
        self.assertEqual(reg['features'].pop()['name'], 'grain')
        reg['sites'][5]['features'].remove(128)
        reg['regions'] = [r for r in reg['regions'] if r['feature'] != 128]
        return reg

    def test_each_cores_feature_mask_comes_from_the_ledger(self):
        # The first four features give the masks the board and the transport once spelled as 15 and 13; Amiga, FM Synth, CX OSC and Grain add 16, 32, 64 and 128 to both.
        self.assertIn('#define MW_DSP_CORE_FEATURES(c) ((c) ? 253u : 255u)', dsp_sites.header(self.reg))
        # A feature on one core lands in that core's mask only.
        reg = self.without_grain()
        reg['features'] += [{'bit': 128, 'name': 'core-a', 'cores': ['A'], 'implies': [], 'packaged': True, 'about': 'test'}]
        reg['regions'] += [{'feature': 128, 'space': 'x', 'cores': ['A'], 'start': '0x7f00', 'words': '0x8', 'about': 'test'}]
        self.assertIn('#define MW_DSP_CORE_FEATURES(c) ((c) ? 125u : 255u)', dsp_sites.header(reg))

    def test_only_packaged_preprocessors_can_omit_the_site_exit(self):
        self.assertIn('#define MW_DSP_RETURN_ONLY 144u', dsp_sites.header(self.reg))  # Amiga and Grain
        reg = self.without_grain()
        self.assertIn('#define MW_DSP_RETURN_ONLY 16u', dsp_sites.header(reg))
        reg['features'].append(dict(bit=128, name='preprocessor', cores=['A', 'B'], implies=[],
                                    packaged=True, returnOnly=True))
        reg['sites'][5]['features'].append(128)
        reg['regions'].append(dict(feature=128, space='x', cores=['A', 'B'], start='0x7f00', words='0x8', about='test'))
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / 'dsp-sites.json'
            path.write_text(json.dumps(reg))
            header = dsp_sites.header(dsp_sites.load(path))
            self.assertIn('#define MW_DSP_PACKAGED 244u', header)
            self.assertIn('#define MW_DSP_RETURN_ONLY 144u', header)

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
