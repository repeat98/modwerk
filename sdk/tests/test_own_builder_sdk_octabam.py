# SPDX-License-Identifier: GPL-3.0-or-later
"""The Octatrack source ports (firmware_builder.sdk.octabam): the hook bus glue they generate for seeded random hooks.

The glue of every case is hashed into one SHA-256 and compared with GLUE, taken when it was byte for byte the upstream
generator's, in the builder's wording (6 December 2026). A change that moves it changes the generated glue: when that
is intended, put the digest the failure names there."""
import hashlib
from pathlib import Path
import random
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'sdk'))
from firmware_builder.sdk import octabam  # noqa: E402

GLUE = '17eee1c73a0a3b29b4aa3ebecaacf8ca14ed572ab593a64a5adbb40b933e2829'


class OctabamGlue(unittest.TestCase):
    def test_bus_glue_random(self):
        rng, seen = random.Random(42), hashlib.sha256()
        word = lambda: ''.join(rng.choice('abcxyz_019') for _ in range(rng.randrange(1, 12)))
        for _ in range(3000):
            hooks = []
            for _k in range(rng.randrange(4)):
                kind = rng.choice(('call', 'stub', 'cc'))
                h = dict(event=word(), kind=kind, entry=word(), site=rng.randrange(1 << 32), sym=word(), ret=word(),
                         flag=word(), next=word(), name=word(), times=rng.randrange(4), skip=rng.choice((0, 2, 6)),
                         pops=rng.choice((0, 4)))
                hooks.append(h)
            ob = type('Ob', (), {'commit': word()})()
            mkey = word() + ', ' + word()
            seen.update(octabam._bus_glue(ob, mkey, hooks) + b'\n')
        self.assertEqual(seen.hexdigest(), GLUE, 'the generated glue changed')


if __name__ == '__main__':
    unittest.main()
