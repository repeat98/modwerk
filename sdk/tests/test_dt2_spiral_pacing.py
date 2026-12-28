# SPDX-License-Identifier: GPL-3.0-or-later
"""Delayed callbacks and the subsequent burst should display only live cues."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

PROFILE = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/elekloader'
DRIVER = r"""
#include <assert.h>
#include <stdint.h>
#include <string.h>
static uint8_t panel[50];
static unsigned writes;
static void panel_write(unsigned key, unsigned value)
{
    assert(key > 0 && key <= 41 && key != 3);
    assert(value != panel[key]);
    panel[key] = value;
    ++writes;
}
#include "spiral.c"

int main(void)
{
    uint8_t reference[TICKS][sizeof panel];
    assert(FRAME_CLOCKS == 4400128);
    for (unsigned i = 0; i < TICKS; ++i) {
        spiral_lights(i);
        memcpy(reference[i], panel, sizeof panel);
    }
    const uint32_t base = UINT32_MAX - 25u * FRAME_CLOCKS;
    /* An initial period at half rate, followed by pending callbacks draining
     * within a single frame, then normal timing. Counter wraps during wave 1. */
    unsigned previous = 0;
    for (unsigned i = 0; i < TICKS; ++i) {
        unsigned due = i < 16 ? i : i < 43 ? 2 * i - 16 : i <= 70 ? 70 : i;
        unsigned now = cue_time(i, base + due * FRAME_CLOCKS);
        assert(now == due);
        writes = 0;
        spiral_lights(now);
        assert(!memcmp(reference[due], panel, sizeof panel));
        unsigned changes = 0;
        for (unsigned k = 1; k < sizeof panel; ++k)
            changes += reference[due][k] != reference[previous][k];
        assert(writes == changes);
        previous = due;
    }
    assert(cue_time(0, 0) == 0);
    assert(cue_time(5, 0) == 5);
    assert(cue_time(6, UINT32_MAX) == TICKS - 1);
    /* Skip the entire chase. No red blip, and no held key survives. */
    spiral_lights(35);
    writes = 0;
    spiral_lights(80);
    assert(!memcmp(reference[80], panel, sizeof panel));
    assert(writes > 0 && writes <= 13);
    return 0;
}
"""


class SpiralPacing(unittest.TestCase):
    def test_delayed_callbacks(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        flags = json.loads((PROFILE / 'base.json').read_text())['dev']['cflags']
        intro = ['-DINTRO_LED_AT=panel_write' if f.startswith('-DINTRO_LED_AT=') else f
                 for f in flags if f.startswith('-DINTRO_')]
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'pacing'
            subprocess.run([cc, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
                            '-I', PROFILE / 'base', *intro, '-x', 'c', '-', '-o', exe],
                           input=DRIVER.encode(), check=True)
            subprocess.run([exe], check=True)
