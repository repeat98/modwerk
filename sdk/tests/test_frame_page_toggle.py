# SPDX-License-Identifier: GPL-3.0-or-later
"""build_core.py's PAGE_TOGGLE: the frame interrupt never builds voice records in the page the bus is sending, also after
a frame the DSP skipped, when its bank word comes twice. Runs the replacement's own bytes; no stock byte is needed."""
import importlib.util
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ELEK = ROOT / 'sdk/machines/octatrack/elekloader'
_spec = importlib.util.spec_from_file_location('frame_page_toggle_core', ELEK / 'build_core.py')
CORE = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(CORE)
BUILD, SENT, PORT = 0x800000e0, 0x800000e4, 0x2000001c


def run(code, memory, port):
    """The eight instructions the site uses, one frame entry; anything else fails."""
    d, a0, at, reads = [0xdeadbeef, 0xdeadbeef], 0, 0, 0
    def take(n):
        nonlocal at
        at += n
        return int.from_bytes(code[at - n:at], 'big')
    while at < len(code):
        op = take(2)
        if op == 0x41f9: a0 = take(4)
        elif op == 0x2010: d[0] = memory[a0]
        elif op == 0x2140: memory[a0 + take(2)] = d[0]
        elif op == 0x3239:
            if take(4) != PORT: raise AssertionError('reads another port')
            d[1] = d[1] & 0xffff0000 | port; reads += 1
        elif op == 0x7201: d[1] = 1
        elif op == 0x5280: d[0] = d[0] + 1 & 0xffffffff
        elif op == 0xc081: d[0] &= d[1]
        elif op == 0x2080: memory[a0] = d[0]
        else: raise AssertionError('unexpected opcode %04x' % op)
    return reads


class PageToggle(unittest.TestCase):
    def test_a_skipped_frame_never_builds_in_the_page_being_sent(self):
        address, size, guard, new = CORE.PAGE_TOGGLE
        code = bytes.fromhex(new)
        self.assertEqual((address, size, len(code)), (0x4000aaee, 26, 26))
        self.assertRegex(guard, r'^[0-9a-f]{64}$')
        for start in (0, 1):                                      # the DSP's phase against ours at boot
            for words in ([0, 1, 0, 0, 1, 0, 1], [1, 0, 1, 1, 1, 0], [0, 0, 1, 1, 0, 0]):   # one, two in a row, again
                # Stock builds in the word's page and sends the one before it, so each of these makes it build and send one page.
                self.assertTrue(any(a == b for a, b in zip(words, words[1:])))
                memory, last = {BUILD: start, SENT: 0}, start
                for word in words:
                    self.assertEqual(run(code, memory, word), 1)  # the read releases the DSP: once a frame
                    self.assertEqual(memory[SENT], last)          # the page built last is the one sent
                    self.assertNotEqual(memory[BUILD], memory[SENT])
                    self.assertIn(memory[BUILD], (0, 1))
                    last = memory[BUILD]
                self.assertEqual(set(memory), {BUILD, SENT})

    def test_every_base_gets_the_site_and_no_hook_or_fix_shares_it(self):
        address, size, *_ = CORE.PAGE_TOGGLE
        source = (ELEK / 'build_core.py').read_text(encoding='utf-8')
        # Declared at the level PART_READ is: no build flag decides it.
        self.assertTrue(re.search(r"^    addr, n, guard, new = PAGE_TOGGLE$", source, re.M))
        spans = [(a, n) for a, n, *_ in CORE.FRAME_SITES] + [CORE.PART_READ[:2]]
        spans += [(a, n) for a, n, *_ in CORE.STOCK_FIXES.SITES] + [(a, 8) for a, *_ in CORE.STOCK_FIXES.STABILITY]
        for at, n in spans:
            self.assertFalse(address < at + n and at < address + size, hex(at))


if __name__ == '__main__':
    unittest.main()
