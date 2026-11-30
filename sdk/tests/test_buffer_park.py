# SPDX-License-Identifier: GPL-3.0-or-later
"""A buffer-reading effect brought back by a Part change waits for its own Y block (host, ASan/UBSan), #2274.

An effect that keeps audio in a Y buffer (a reverb, a delay) reads its block's base once, in its init, from the
slot's table entry. When a Part change brought such an effect into a slot while its code was already bound on that
core, manager.c's reinit() let it init at once, on whatever the entry held: the block the slot had last, which the
planner may have given another slot since. Both effects then shared one block. reinit() now parks the reader at
NONE until the entry holds the block the plan gives it there (build_core.py's BUFFER_PARK_EDITS).

This builds reinit(), follow() and buffer_ready() as the base build generates them (build_core.py's seams and the
resident transforms, in build_core.py's order) beside stubs for the transaction state, the live FX array, the Part and
the transport. Without BUFFER_PARK_EDITS, mode 1 fails: the reader keeps its id on the Part change. No DSP, transfer
or table write is modelled.
"""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ADAPTER = ROOT / 'sdk/machines/octatrack/module-adapters'
ELEK = ROOT / 'sdk/machines/octatrack/elekloader'
sys.path.insert(0, str(ADAPTER))
sys.path.insert(0, str(ELEK))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import resident_engines  # noqa: E402
import resident_journal  # noqa: E402
import resident_placement  # noqa: E402
import zero_state  # noqa: E402
from host_flags import SANITIZE  # noqa: E402


def manager_text(buffer_park=True):
    """manager.c as build_core.py writes it for the beta base (--dsp-loader --resident-stock-hooks --resident-on-demand)."""
    spec = importlib.util.spec_from_file_location('buffer_park_core', ELEK / 'build_core.py')
    core = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(core)
    text = reference = (core.DYNLOAD / 'manager.c').read_text()
    for old, new in core.DSP_EDITS.get('manager.c', ()) + core.WIDTH_EDITS.get('manager.c', ()):
        assert text.count(old) == 1, old[:60]
        text = text.replace(old, new)
    text = resident_engines.manager(resident_journal.manager(resident_placement.manager(text)))
    late = core.REFUSAL_EDITS['manager.c'] + core.PART_FOLLOW_EDITS['manager.c']
    if buffer_park:
        late += core.BUFFER_PARK_EDITS['manager.c']
    for old, new in late:
        assert text.count(old) == 1, old[:60]
        text = text.replace(old, new)
    text = resident_engines.refusal(text)
    if 'manager.c' in zero_state.UNITS:
        text = zero_state.unit('manager.c', text, reference)
    return text


def reinit_unit(text):
    """From reinit()'s state (`last`) to the end of reinit(), reading the test's Part, transport and live FX array."""
    start = text.index('static uint8_t last[16]=')
    at = text.index('static void reinit(void) {', start)
    depth = 0
    while True:
        depth += {'{': 1, '}': -1}.get(text[at], 0)
        if depth == 0 and text[at] == '}':
            break
        at += 1
    body = text[start:at + 1]
    for stock, test in (('*(volatile uint32_t *)0x46c82456u', 'test_bank'), ('*(volatile uint8_t *)0x80000003u', 'test_part'),
                        ('*(volatile uint32_t *)0x800065b8u', 'test_playing'), ('(volatile uint8_t *)0x80000ec4u', 'test_live')):
        assert stock in body, 'reinit() no longer reads %s; review this test' % stock
        body = body.replace(stock, test)
    return body


HARNESS = r'''
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "fxids.h"
#define DL_PACKAGES MODWERK_FX_IDS
struct package { uint8_t resident, buffer; };
static struct package dl_catalog[DL_PACKAGES];
static fx_set stubbed[2], dl_stub_at_boot;
static unsigned phase, cancelling;
static uint8_t desired[16], planned_ids[16];
static unsigned bound_on[2][DL_PACKAGES];            /* code bound on a core: slot_bound() */
static unsigned slot_bound(unsigned c, unsigned p) { return bound_on[c][p]; }
static uint32_t test_bank = 1, test_playing = 1;
static uint8_t test_part;
static uint8_t test_live[16];
REINIT
enum { NONE = 0, FILTER = 1, REVERB = 40, CHORUS = 41 };  /* REVERB reads its Y buffer, CHORUS does not */
/* The active Part's bytes, as stock's apply copies them into the live array. */
static void part(unsigned n, const uint8_t ids[16]) { test_part = (uint8_t)n; for (unsigned i = 0; i < 16; ++i) dl_intended_override[i] = ids[i]; }
#define CHECK(x) do { if (!(x)) { fprintf(stderr, "mode %d line %d: %s\n", mode, __LINE__, #x); return 1; } } while (0)
int main(int argc, char **argv)
{
    int mode = argc > 1 ? atoi(argv[1]) : 0;
    dl_catalog[REVERB].buffer = 1;
    bound_on[1][REVERB] = bound_on[1][CHORUS] = 1;   /* both bound on core 1 (tracks 1-4) */
    /* Part 1: REVERB on T1 FX2 (slot 8), retired by the last plan; T2 FX2 (slot 9) runs CHORUS. */
    uint8_t one[16] = {FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, REVERB, CHORUS};
    uint8_t two[16] = {FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, FILTER, CHORUS, REVERB};
    memcpy(test_live, one, 16), memcpy(desired, one, 16), memcpy(planned_ids, one, 16);
    part(0, one);
    reinit();
    CHECK(test_live[8] == REVERB && !dl_parked);          /* the first look: the plan already holds it there */
    if (mode == 1) {
        /* Part 2 while playing swaps them: T2 FX2's REVERB would init on the entry slot 8's block left there. */
        part(1, two), reinit();
        CHECK(test_live[8] == CHORUS && test_live[9] == NONE && dl_buffer_parked == 1);
        phase = 1, desired[8] = CHORUS, desired[9] = REVERB, reinit();      /* the observer's plan, entries not written yet */
        CHECK(test_live[9] == NONE);
        phase = 8, reinit();                                                /* writing them */
        CHECK(test_live[9] == NONE);
        phase = 4, reinit();                                                /* written: the id comes back, its init runs on its own block */
        CHECK(test_live[9] == REVERB && dl_reinit == 1);
        phase = 0, memcpy(planned_ids, desired, 16);
        /* Part 1 again, with that plan retired: now slot 8's REVERB waits in turn, and T2's CHORUS needs nothing. */
        part(0, one), reinit();
        CHECK(test_live[8] == NONE && test_live[9] == CHORUS && dl_buffer_parked == 2);
    } else if (mode == 2) {
        /* A pick (the guarded route): the setter publishes once phase 8 wrote the entries, so nothing waits. */
        phase = 5, desired[9] = REVERB, test_live[9] = REVERB, part(0, desired), reinit();
        CHECK(test_live[9] == REVERB && !dl_buffer_parked);
    } else if (mode == 3) {
        /* An effect that reads no buffer starts at once, and so does a reader the retired plan put in that slot. */
        test_live[8] = CHORUS, part(0, test_live), reinit();
        CHECK(test_live[8] == CHORUS && !dl_parked);
        test_live[8] = REVERB, part(0, test_live), reinit();
        CHECK(test_live[8] == REVERB && !dl_parked);
    } else if (mode == 4) {
        /* A plan that is cancelled restores the old entries: the reader waits through it, then for a plan that names it. */
        part(1, two), reinit();
        CHECK(test_live[9] == NONE);
        phase = 5, cancelling = 1, desired[9] = REVERB, reinit();
        CHECK(test_live[9] == NONE);
        phase = 9, cancelling = 0, reinit();
        CHECK(test_live[9] == NONE);
        phase = 0, reinit();
        CHECK(test_live[9] == NONE);
        planned_ids[9] = REVERB, reinit();
        CHECK(test_live[9] == REVERB && dl_reinit == 1);
    } else if (mode == 5) {
        /* Part 1 again while the reader still waits: it owed Part 2's id, and Part 1's CHORUS takes the slot at once. */
        part(1, two), reinit();
        CHECK(test_live[9] == NONE);
        part(0, one), reinit();
        CHECK(test_live[9] == CHORUS && !(parked >> 9 & 1u));
    } else return 2;
    return 0;
}
'''


@unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
class BufferPark(unittest.TestCase):
    def build(self, work, text):
        (work / 'reinit.c').write_text(HARNESS.replace('REINIT', reinit_unit(text)))
        out = work / 'reinit'
        built = subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function', *SANITIZE, '-DMODWERK_FX_IDS=64',
                                '-I' + str(ELEK), str(work / 'reinit.c'), '-o', str(out)], capture_output=True, text=True)
        self.assertEqual(built.returncode, 0, built.stderr)
        return out

    def test_a_reader_brought_by_a_part_change_waits_for_its_own_block(self):
        with tempfile.TemporaryDirectory() as temp:
            out = self.build(Path(temp), manager_text())
            for mode in (1, 2, 3, 4, 5):
                with self.subTest(mode=mode):
                    run = subprocess.run([str(out), str(mode)], capture_output=True, text=True, timeout=60)
                    self.assertEqual(run.returncode, 0, run.stderr)


if __name__ == '__main__':
    unittest.main()
