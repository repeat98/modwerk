# SPDX-License-Identifier: GPL-3.0-or-later
"""Check the panel bytes the OS 1.17 build sends before the normal key view starts."""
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
static uint8_t keys[50];
static unsigned tick, releases, pulses, red_pulses;

static void panel_write(unsigned key, unsigned value)
{
    assert(key > 0 && key <= 41 && key != 3);
    /* 0x01 lights a red key during the intro, including after a white wave. */
    assert(value != 1);
    if (!value) {
        assert(keys[key]);
        ++releases;
    } else {
        assert(!keys[key]);
        if (value == 0x11) {
            assert(tick >= 42 && tick < 71);
            ++red_pulses;
        } else {
            assert(value == 0x6a);
            assert((tick >= 23 && tick < 39) || (tick >= 87 && tick < 102));
            ++pulses;
        }
    }
    keys[key] = value;
}

#include "spiral.c"

int main(void)
{
    uint8_t bitmap[SIZE];
    struct canvas screen = {0, 128, 64, 2, bitmap};
    for (tick = 0; tick < TICKS; ++tick) {
        mw_intro[0].render(tick, TICKS, &screen);
        unsigned lit = 0;
        for (unsigned i = 1; i < sizeof keys; ++i) lit += !!keys[i];
        if ((tick >= 23 && tick < 39) || (tick >= 87 && tick < 102)) assert(lit <= 13);
        else if (tick >= 42 && tick < 71) assert(lit <= 3);
        else assert(!lit);
    }
    assert(pulses == 80 && red_pulses == 19 && releases == pulses + red_pulses);
    return 0;
}
"""


class SpiralBoot(unittest.TestCase):
    def test_release_every_light_before_handoff(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        flags = json.loads((PROFILE / 'base.json').read_text())['dev']['cflags']
        # Substitute only the OS call address. Preserve all timing and palette options.
        intro = ['-DINTRO_LED_AT=panel_write' if f.startswith('-DINTRO_LED_AT=') else f
                 for f in flags if f.startswith('-DINTRO_')]
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'boot'
            subprocess.run([cc, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
                            '-I', PROFILE / 'base', *intro, '-x', 'c', '-', '-o', exe],
                           input=DRIVER.encode(), check=True)
            subprocess.run([exe], check=True)
