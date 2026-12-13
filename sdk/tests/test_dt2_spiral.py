"""The original Spiral art rendered through the Digitakt II intro callback. No OS file."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

BASE = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/elekloader/base'
# Concatenated 128 x 64 column bitmaps from the original GIF sampled at t = n/30.
SPIRAL = '1bce522d17a8cfb45ba152f5abca2f1461f8ed591e896c10fc6846fa45e9b079'
DRIVER = r"""
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "spiral.c"

int main(void) {
    unsigned char output[1026];
    struct canvas screen = {0, 128, 64, 2, output + 1};
    assert(mw_intro[0].count == 116 && !mw_intro[1].render && !mw_intro[1].count);
    for (unsigned tick = 0; tick < TICKS; ++tick) {
        memset(output, 0x55, sizeof output);
        mw_intro[0].render(tick, TICKS, &screen);
        assert(output[0] == 0x55 && output[1025] == 0x55);
        assert(fwrite(screen.pixels, 1, SIZE, stdout) == SIZE);
    }
    memset(output, 0xa5, sizeof output);
    draw(TICKS, TICKS, &screen);
    draw(0, 0, &screen);
    draw(0, TICKS, NULL);
    screen.stride = 1;
    draw(0, TICKS, &screen);
    for (unsigned i = 0; i < sizeof output; i++) assert(output[i] == 0xa5);
    return 0;
}
"""


class DigitaktIntro(unittest.TestCase):
    def test_spiral_and_handoff(self):
        cc = shutil.which('cc')
        if not cc:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / 'spiral'
            subprocess.run([cc, '-include', Path(__file__).with_name('dt2_host_output.h'),
                            '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-I', BASE,
                            '-x', 'c', '-', '-o', binary], input=DRIVER.encode(), check=True)
            data = subprocess.check_output([binary])
        self.assertEqual(len(data), 116 * 1024)
        self.assertEqual(hashlib.sha256(data).hexdigest(), SPIRAL)


if __name__ == '__main__':
    unittest.main()
