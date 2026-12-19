# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the native duration and SRC table code on generated loop metadata."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


@unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
class Loop(unittest.TestCase):
    def test_native_timing(self):
        module = Path(__file__).resolve().parent
        include = module.parents[2] / 'machines/digitakt-ii/include'
        if not (include / 'mk2/machines.h').is_file():
            self.skipTest('Needs the shared Digitakt II headers')
        program = r"""
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <mk2/machines.h>
#include "timing.h"

extern const struct dt2_machine elastic_machine;
static unsigned hint(const char *text) {
    uint8_t name[16] = {0};
    memcpy(name, text, strlen(text) < sizeof(name) ? strlen(text) : sizeof(name));
    return name_tempo(name);
}

int main(void) {
    const char *const *labels = elastic_machine.knobs[4].values;
    assert(!strcmp(elastic_machine.strings[0], "LOOP"));
    assert(!labels[121]);
    unsigned previous = 0;
    for (unsigned g = 0; g <= 120; ++g) {
        unsigned n = choose_span(g, 8 * BAR);
        unsigned packed = pack_span(n);
        unsigned decoded = (BAR + (packed & 2047)) * (1u << (packed >> 11)) / 16;
        assert(decoded == n && packed <= 120 * 256);
        if (g < 12) {
            assert(!strcmp(labels[g], g < 4 ? "AUTO" : g < 8 ? "/2" : "X2"));
            assert(n == (g < 4 ? 8 : g < 8 ? 4 : 16) * BAR);
        } else {
            char label[8];
            if (n < BAR) snprintf(label, sizeof(label), "%s", n == BAR/4 ? "1/4" : n == BAR/2 ? "1/2" : "3/4");
            else snprintf(label, sizeof(label), "%u", n/BAR);
            assert(!strcmp(labels[g], label));
            assert(n >= previous && (n > 64*BAR || n <= previous + BAR));
            previous = n;
        }
    }
    assert(previous == MAX_SPAN);
    assert(choose_span(4, MIN_SPAN) == MIN_SPAN && choose_span(8, MAX_SPAN) == MAX_SPAN);
    assert(hint("Break_174bpm") == 1740 && hint("vox 70BPM") == 700);
    assert(hint("12_94_Dm") == 940 && hint("2026_Take37") == 0);
    assert(hint("xxxxxxxxxxxxx135") == 1350);
    assert(hint("long123456789012") == 0 && hint("0000_880bpm") == 0);
    assert(detect(0, 0, 0) == BAR);
    assert(detect(48000, 0, 1020) == BAR/2);
    assert(detect(96000, 0, 1020) == BAR);
    assert(detect(1440000, 0, 900) == 16*BAR);
    assert(detect(264828, 0, 1200) == 2*BAR);
    assert(detect(264828, 1740, 1200) == 4*BAR);
    assert(detect(264828, 0, 1740) == 4*BAR);
    assert(detect(288000, 1200, 1200) == 3*BAR);
    assert(detect(288000, 1230, 1200) == 4*BAR);
    assert(detect(658286, 700, 1400) == 4*BAR);
    assert(detect(12288000, 0, 1200) == 128*BAR);
    for (unsigned n = 1; n <= 128; n *= 2) {
        for (unsigned bpm = 860; bpm <= 1690; bpm += 10) {
            unsigned frames = (unsigned)(((uint64_t)n*115200000 + bpm/2) / bpm);
            unsigned span = detect(frames, 0, 1200);
            assert(span == BAR*n && tempo_of(frames, span) == bpm);
        }
    }
    return 0;
}
"""
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'loop'
            subprocess.run(['cc', '-std=c11', '-I', str(include), '-I', str(module / 'src'),
                            str(module / 'src/main.c'), '-x', 'c', '-', '-o', str(exe)],
                           input=program, text=True, check=True)
            subprocess.run([exe], check=True, cwd=work)


if __name__ == '__main__':
    unittest.main()
