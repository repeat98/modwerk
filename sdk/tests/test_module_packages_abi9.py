# SPDX-License-Identifier: GPL-3.0-or-later
"""ABI 9 packages in the published list: the publication builder reads them, and its host entry point refuses any
`requires` bit but the key bus, the only one the site accepts (module-set.ts BASE_DSP_FEATURES), and reads ABI 10
engines (a base-bound controller's). Synthetic: a published ABI 6 package made ABI 9, and the published Analog BD
controller given a made-up engine, by abi9.py; no firmware."""
import importlib.util
import json
from pathlib import Path
import struct
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


abi9 = load('test_mp_abi9', ROOT / 'sdk/runtime/loader/abi9.py')
builder = load('test_mp_builder', ROOT / 'sdk/machines/octatrack/elekloader/module_packages.py')
entry = load('test_mp_entry', ROOT / 'scripts/octatrack-module-packages.py')
EVERB = (ROOT / 'public/octatrack-modules/everb/0.1.2-experimental.mwrm').read_bytes()
CLAIMS = [abi9.parse_claim(c) for c in ('y:0:r:0x800:0x200', 'y:1:r:0x800:0x200', 'y:0:r:0x33dfe:0x202', 'y:1:r:0x3bdfe:0x202')]


class PublishedAbi9(unittest.TestCase):
    def test_a_reader_reads_as_abi_9_with_its_requires_and_claims(self):
        data = abi9.upgrade(EVERB, abi9.base_features(['keybus']), CLAIMS)
        self.assertEqual(builder.capabilities(data), dict(abi=9, features=0, sites=0, copies=0, fills=0, requires=8, claims=4))
        self.assertEqual(entry.only_key_bus(builder.capabilities)(data)['requires'], 8)
        self.assertEqual(builder.capabilities(EVERB), dict(abi=6, features=0, sites=0, copies=0, fills=0))  # unchanged

    def test_an_effect_with_program_areas_is_published_as_abi_9(self):
        data = abi9.upgrade(EVERB, abi9.base_features(['programs']))
        self.assertEqual(entry.only_key_bus(builder.capabilities)(data)['requires'], 0x100)

    def test_any_other_base_feature_is_refused_before_it_reaches_the_list(self):
        checked = entry.only_key_bus(builder.capabilities)
        for names in (['sidechain'], ['matrix'], ['analog-bd'], ['keybus', 'sidechain']):
            with self.subTest(names=names):
                data = abi9.upgrade(EVERB, abi9.base_features(names))
                with self.assertRaisesRegex(ValueError, 'only the key bus'):
                    checked(data)

    def test_hook_entries_are_never_published(self):
        data = abi9.upgrade(EVERB, abi9.base_features(['keybus']), entries=[(0, 3, 0)])
        with self.assertRaises(ValueError):
            builder.capabilities(data)

    def test_an_abi_10_engine_reads_with_its_entries_and_its_words_are_scanned(self):
        """A base-bound controller's engine (hook_engines.py): its entry count in the manifest, and its words and
        initial words both in the stock-free scan."""
        published = (ROOT / 'public/octatrack-modules/analog-bassdrum/0.1.7-experimental.mwrm').read_bytes()
        capabilities, dsp_words = entry.engines(builder.capabilities, builder.dsp_words)  # the host entry point's
        self.assertEqual({k: capabilities(published)[k] for k in ('abi', 'requires', 'claims', 'entries')},
                         dict(abi=10, requires=0, claims=1, entries=1))
        self.assertEqual(len(dsp_words(published)[0]), 3 * (1004 + 3776))  # its engine and its X tables
        # Its controller, as the ABI 8 package it was before its engine joined it.
        controller = published[:4] + (8).to_bytes(2, 'big') + published[6:32] + bytes(18) + published[50:76] + \
            published[80:abi9._claims_end(published)]
        self.assertEqual(builder.capabilities(controller)['copies'], capabilities(published)['copies'])
        words, init = [0x111111 + i for i in range(8)], [0x222222 + i for i in range(5)]
        words[5] = 0x0d10c0
        data = abi9.engine(controller, words, [1 | 0x8000], 5, 3, 6, [('x', 2, 0x2840, init)], cycles=414, kind='executed')
        found = capabilities(data)
        self.assertEqual((found['abi'], found['requires'], found['claims'], found['entries']), (10, 0, 1, 1))
        self.assertEqual({k: v for k, v in found.items() if k not in ('abi', 'requires', 'claims', 'entries')},
                         {k: v for k, v in builder.capabilities(controller).items() if k != 'abi'})
        self.assertEqual(capabilities(controller), builder.capabilities(controller))  # older ABIs as the builder reads them
        big, little = dsp_words(data)
        self.assertEqual(big, b''.join(w.to_bytes(3, 'big') for w in words + init))
        self.assertEqual(little, b''.join(w.to_bytes(3, 'little') for w in words + init))
        # What a trust row pins stays with the controller: another engine, the same digest.
        other = abi9.engine(controller, [0] + words[1:], [1 | 0x8000], 5, 3, 6, [('x', 2, 0x2840, init[:3])], cycles=414,
                            kind='executed')
        self.assertEqual(abi9.controller_sha256(other), abi9.controller_sha256(data))
        self.assertNotEqual(abi9.controller_sha256(abi9.engine(controller[:-1] + b'\x01', words, [1 | 0x8000], 5, 3, 6,
                                                                [('x', 2, 0x2840, init)], cycles=414, kind='executed')),
                            abi9.controller_sha256(data))
        # Its price per voice is the header's cycles and kind, outside the controller digest: a new price is a new
        # package and never a new trust row. Executed or hardware only, never 0 and never modeled.
        self.assertEqual((int.from_bytes(data[44:46], 'big'), data[46], data[40:44], data[47:50]), (414, 1, bytes(4), bytes(3)))
        priced = abi9.engine(controller, words, [1 | 0x8000], 5, 3, 6, [('x', 2, 0x2840, init)], cycles=191, kind='hardware')
        self.assertEqual((int.from_bytes(priced[44:46], 'big'), priced[46]), (191, 3))
        self.assertNotEqual(priced, data)
        self.assertEqual(abi9.controller_sha256(priced), abi9.controller_sha256(data))
        for cycles, kind in ((0, 'executed'), (414, 'modeled'), (414, None), (0x10000, 'hardware')):
            with self.assertRaises(ValueError):
                abi9.engine(controller, words, [1 | 0x8000], 5, 3, 6, [('x', 2, 0x2840, init)], cycles=cycles, kind=kind)


    def test_an_engine_joins_a_controller_whose_sites_rest(self):
        """FM Synth: two data sites rest with it, and the digest the base trusts it by is over those flags."""
        row = next(r for r in json.loads((ROOT / 'src/engine/assets/octatrack-module-packages.json').read_text())['packages'] if r['id'] == 'synth')
        data = (ROOT / 'public' / row['path']).read_bytes()
        image, _, count, hooks, sites = struct.unpack_from('>IIIII', data, 8)
        at, flags = 80 + 4 * hooks + image + 4 * count, []
        for _ in range(sites):
            flags.append(data[at + 4]); at += 40 + (data[at + 4] & 0x7f) + 2 * data[at + 7]
        self.assertEqual(flags, [0x84, 0x84])
        self.assertEqual(abi9._claims_end(data), at + 44 * row['copies'] + 12 * row['fills'])
        binding = json.loads((ROOT / 'sdk/machines/octatrack/base-binding.json').read_text())
        self.assertEqual(abi9.controller_sha256(data), binding['controllers']['synth'])

if __name__ == '__main__':
    unittest.main()
