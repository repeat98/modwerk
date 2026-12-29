# SPDX-License-Identifier: GPL-3.0-or-later
"""LOOP's panel choices and conditional AMP default."""
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
import unittest


@unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
class Playback(unittest.TestCase):
    def test_three_choices_and_amp_default(self):
        module = Path(__file__).resolve().parent
        include = module.parents[2] / 'machines/digitakt-ii/include'
        if not (include / 'mk2/machines.h').is_file():
            self.skipTest('Needs the shared Digitakt II headers')
        program = r"""
#include <assert.h>
#include <string.h>
#include "main.c"
#include "page.c"

int main(void) {
    const char *const *labels = elastic_machine.knobs[1].values;
    for (unsigned c = 0; c < 128; ++c)
        assert(!strcmp(labels[c], c < 43 ? "BEAT" : c < 85 ? "FLOW" : "GRAIN"));
    assert(labels[128] == 0);
    for (unsigned play = 0; play < 4; ++play) {
        unsigned b = play << 8;
        assert(sustain(b, 0, 0x7f00, 0x4000) == (play == 1 || play == 2));
        assert(!sustain(b, 0x100, 0x7f00, 0x4000));
        assert(!sustain(b, 0, 0x7e00, 0x4000));
        assert(!sustain(b, 0, 0x7f00, 0x3f00));
        assert(!sustain(b, 0, 0x7f00, 0x4100));
    }
}
"""
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'playback'
            link = '-Wl,-dead_strip' if sys.platform == 'darwin' else '-Wl,--gc-sections'
            subprocess.run(['cc', '-std=c11', '-O2', '-ffunction-sections', '-fdata-sections', link,
                            '-I', str(include), '-I', str(module / 'src'), '-x', 'c', '-', '-o', str(exe)],
                           input=program, text=True, check=True)
            subprocess.run([exe], check=True, cwd=work)


if __name__ == '__main__':
    unittest.main()
