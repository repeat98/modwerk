"""Spiral panel cues and their handoff to the normal key view. No OS file."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

BASE = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/elekloader/base'
# The original panel study at 30 Hz, threshold 0.34, 49 logical positions per frame.
CUES = '7b308902cb76cae090abb6e774bbb7da9b4e8be4c6704d96382db4c2ea60936a'
DRIVER = r"""
#include <assert.h>
#include <stdio.h>
#include <string.h>
static unsigned char panel[49];
static unsigned calls;
static void set_led(unsigned key, unsigned value) {
    assert(key && key <= 49 && key != 3);
    assert(panel[key - 1] != value);
    panel[key - 1] = value;
    ++calls;
}
#define INTRO_LED_AT set_led
#include "spiral.c"

int main(void) {
    unsigned char bits[1024];
    struct canvas screen = {0, 128, 64, 2, bits};
    memset(panel, DARK, sizeof panel);
    draw(23, 0, &screen);
    draw(23, TICKS, NULL);
    draw(TICKS, TICKS, &screen);
    screen.stride = 1;
    draw(23, TICKS, &screen);
    screen.stride = 2;
    screen.pixels = NULL;
    draw(23, TICKS, &screen);
    assert(!calls);
    screen.pixels = bits;
    for (unsigned tick = 0; tick < TICKS; ++tick) {
        mw_intro[0].render(tick, TICKS, &screen);
        if (tick >= 102)
            for (unsigned k = 0; k < sizeof panel; ++k) assert(panel[k] == DARK);
        assert(fwrite(panel, 1, sizeof panel, stdout) == sizeof panel);
    }
    assert(calls == 230);
    return 0;
}
"""


class SpiralLights(unittest.TestCase):
    def test_panel_and_handoff(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / 'lights'
            subprocess.run([cc, '-include', Path(__file__).with_name('dt2_host_output.h'),
                            '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-I', BASE,
                            '-x', 'c', '-', '-o', binary], input=DRIVER.encode(), check=True)
            data = subprocess.check_output([binary])
        self.assertEqual(len(data), 116 * 49)
        self.assertEqual(hashlib.sha256(data).hexdigest(), CUES)
