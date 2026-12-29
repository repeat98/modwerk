"""Exercise the actual Digitakt II development profile, including its palette."""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/elekloader'
DRIVER = r"""
#include <assert.h>
#include <stdio.h>
#include <string.h>
static unsigned char keys[49];
static void panel_write(unsigned key, unsigned value) {
    assert(key > 0 && key <= 41 && key != 3);
    assert(keys[key-1] != value);
    keys[key-1] = value;
}
#define INTRO_LED_AT panel_write
#include "spiral.c"
int main(void) {
    unsigned char pixels[1024];
    struct canvas screen = {0, 128, 64, 2, pixels};
    memset(keys, DARK, sizeof keys);
    for (unsigned tick = 0; tick < TICKS; ++tick) {
        mw_intro[0].render(tick, TICKS, &screen);
        assert(fwrite(keys, 1, sizeof keys, stdout) == sizeof keys);
    }
}
"""


class SpiralPanel(unittest.TestCase):
    def test_device_lights(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        flags = json.loads((BASE / 'base.json').read_text())['dev']['cflags']
        self.assertTrue(any(f.startswith('-DINTRO_LED_AT=') for f in flags))
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'panel'
            subprocess.run([cc, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-I', BASE / 'base',
                            *(f for f in flags if f.startswith('-DINTRO_WAVE_')),
                            '-x', 'c', '-', '-o', exe], input=DRIVER.encode(), check=True)
            data = subprocess.check_output([exe])
        self.assertEqual(len(data), 116 * 49)
        frames = [data[i:i+49] for i in range(0, len(data), 49)]
        for t, frame in enumerate(frames):
            if 42 <= t < 71:
                self.assertLessEqual(frame.count(0x11), 3)
                self.assertTrue(set(frame) <= {1, 0x11})
            elif 23 <= t < 39 or 87 <= t < 102:
                self.assertLessEqual(frame.count(0x6a), 13)
                self.assertTrue(set(frame) <= {1, 0x6a})
            else:
                self.assertEqual(frame, bytes([1]) * 49)
        for key in range(41):
            if key != 2:
                for start, end in [(23, 39), (87, 102)]:
                    self.assertEqual(sum(f[key] == 0x6a for f in frames[start:end]), 2)
        self.assertEqual({i+1 for f in frames for i, value in enumerate(f) if value == 0x11},
                         {6, 10, *range(26, 42)})
