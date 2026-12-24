# SPDX-License-Identifier: GPL-3.0-or-later
"""A STEPPED select may give its own widget word and keep its labels (schema.Param.only_widget_word)."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'sdk/octabam/tools'))
from remix.schema import Formatter, Param  # noqa: E402

SW4 = 0x40046c28  # stock's 3-4 position switch


def select(**kw):
    return Param(name=b'RAT', count=4, active=True, labels=('2', '4', '8', '20'), **kw)


class SelectOwnWidget(unittest.TestCase):
    def test_a_stepped_select_with_only_a_widget_word_keeps_its_labels(self):
        p = select(formatter=Formatter.STEPPED, widget_word=SW4)
        self.assertTrue(p.only_widget_word)
        self.assertTrue(p.prints_labels)

    def test_a_stepped_select_without_raw_words_is_unchanged(self):
        p = select(formatter=Formatter.STEPPED)
        self.assertFalse(p.only_widget_word)
        self.assertTrue(p.prints_labels)

    def test_raw_words_alone_still_draw_the_slot(self):
        p = select(widget_word=SW4)
        self.assertFalse(p.only_widget_word)
        self.assertFalse(p.prints_labels)

    def test_every_other_mix_of_raw_words_and_a_formatter_is_refused(self):
        with self.assertRaises(ValueError):
            select(formatter=Formatter.STEPPED, widget_word=SW4, formatter_word=0x40000000)
        with self.assertRaises(ValueError):
            select(formatter=Formatter.STEPPED, formatter_word=0x40000000)
        with self.assertRaises(ValueError):
            select(formatter=Formatter.WIDE_STEPPED, widget_word=SW4)

    def test_a_named_widget_is_refused_beside_a_formatter(self):
        # The package builder carries named widgets only for stock-DSP modules.
        with self.assertRaises(ValueError):
            select(formatter=Formatter.STEPPED, widget_word=('core', 'some_widget'))


if __name__ == '__main__':
    unittest.main()
