"""The private cave/table candidate recipes (module-adapters/candidate-recipes.json) pin every input of CC Map's and Mute Modes'
builds by hash, the module's own evidence and manifest included. A change to one of those files leaves the recipe stale, and
`npm run octatrack:module-packages` refuses every build with "does not name the exact source inputs". That build needs the
m68k toolchain, which CI does not have, so the drift hid until a module author ran it (11 December 2026: Mute Modes 0.2.5's
manifest, CPU price, performance and capture records changed after their pin). Comparing the pins needs no toolchain."""
import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RECIPES = ROOT / 'sdk/machines/octatrack/module-adapters/candidate-recipes.json'


def checkout_path(pinned):
    """sdk/octabam/modules is a generated mirror of sdk/octatrack/modules (12 November 2026); read the tracked source."""
    return ROOT / pinned.replace('sdk/octabam/modules/', 'sdk/octatrack/modules/', 1)


class CandidateRecipePins(unittest.TestCase):
    def test_every_port_pins_the_files_the_checkout_holds(self):
        for port, recipe in json.loads(RECIPES.read_text())['ports'].items():
            with self.subTest(port=port):
                stale = sorted(path for path, digest in recipe['sources'].items()
                               if not checkout_path(path).is_file()
                               or hashlib.sha256(checkout_path(path).read_bytes()).hexdigest() != digest)
                self.assertEqual(stale, [],
                                 '%s: candidate-recipes.json pins other inputs than the checkout holds. When the change leaves the '
                                 'package as it was, pin the new hashes and check that `npm run octatrack:module-packages -- --check` '
                                 'rebuilds every package identically with the m68k toolchain.' % port)


if __name__ == '__main__':
    unittest.main()
