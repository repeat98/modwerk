# SPDX-License-Identifier: MIT
"""A stepped control gets stock's switch for its number of values, in every builder (schema.Param.switch_widget). No firmware."""
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
SDK = ROOT / 'sdk/octabam'
sys.path.insert(0, str(SDK / 'tools'))
from remix import registry  # noqa: E402
from remix.schema import Formatter, Param, SWITCH5_WIDGET, SWITCH7_WIDGET  # noqa: E402

BUILDERS = ['scripts/build-module-packages.py', 'scripts/module-dev-package.py', 'sdk/octabam/tools/build/build_bus.py']


class SwitchWidget(unittest.TestCase):
    def test_five_values_keep_the_chorus_taps_switch(self):
        cps = Param(b"CPS", 2, 5, active=True, formatter=Formatter.STEPPED, labels=("20", "30", "60", "100", "150"))
        self.assertEqual(cps.switch_widget, SWITCH5_WIDGET)

    def test_an_explicit_seven_value_switch_gets_the_seven_position_twin(self):
        kps = Param(b"KPS", 4, 7, active=True, formatter=Formatter.STEPPED, labels=("3", "4", "5", "8", "10", "12", "16"))
        self.assertEqual(kps.switch_widget, SWITCH7_WIDGET)

    def test_a_wide_seven_value_select_keeps_the_plain_dial(self):
        wide = Param(b"KPS", 4, 7, active=True, formatter=Formatter.WIDE_STEPPED, labels=tuple(str(n) for n in range(7)))
        self.assertEqual(wide.switch_widget, 0)
        module = registry._load_one(ROOT / 'sdk/octatrack/modules/resonator/manifest.py')
        kind = next(p for p in module.params if p.name == b"TYPE")
        self.assertEqual((kind.formatter, kind.count), (Formatter.WIDE_STEPPED, 7))
        self.assertEqual(kind.switch_widget, 0)

    def test_other_counts_and_plain_knobs_get_no_switch(self):
        self.assertEqual(Param(b"SIX", 0, 6, active=True, formatter=Formatter.WIDE_STEPPED, labels=tuple("abcdef")).switch_widget, 0)
        self.assertEqual(Param(b"LVL", 0, 128, active=True, formatter=Formatter.PLAIN).switch_widget, 0)

    def test_every_builder_takes_the_widget_from_the_schema(self):
        for path in BUILDERS:
            text = (ROOT / path).read_text()
            self.assertIn('switch_widget', text, path)
            self.assertIsNone(re.search(r'0x40047254 if', text), path + ' picks a switch by count itself')


if __name__ == '__main__':
    unittest.main()
