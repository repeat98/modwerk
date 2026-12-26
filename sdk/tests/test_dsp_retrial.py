# SPDX-License-Identifier: GPL-3.0-or-later
"""A second trial on a Part that still names the effect (#2550)."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
# Use the DSP and effect map host fixture in a separate process with a clean catalogue.
CASE = r"""
#define main dsp_suite
#include "test_dsp.c"
#undef main

int main(void)
{
    static const uint32_t words[3] = {1, 2, 3};
    static uint8_t bank[0x9504a + 4 * 6322];
    struct runtime_dsp none = {0};
    struct runtime_dsp fx = {.words=words, .count=3, .init=1, .proc=2, .cycles=244, .id=26,
        .slots=3, .kind=RUNTIME_MODELED, .state=70, .module=70, .layout=1, .name="Test FX"};
    modwerk_test_bank = bank;
    uint8_t *part = bank + 0x8ed80;
    CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK && fx.id == 26);
    modwerk_machine_dsp_switch(&none, &fx);
    part[3] = part[8] = part[9] = part[10] = fx.id;
    memcpy(modwerk_test_live_fx, part, 16);
    for (unsigned trial = 0; trial < 3; ++trial) {
        restoring = 1;
        CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_OK);
        modwerk_machine_dsp_switch(&fx, &none);
        restoring = 0;
        CHECK(!modwerk_test_live_fx[3] && !modwerk_test_live_fx[8]);
        CHECK(part[3] == fx.id && part[8] == fx.id);
        modwerk_test_live_fx[9] = 4; /* a different effect has already taken this slot */
        part[10] = 0;                 /* NONE chosen while the trial was gone */
        bank[0x9504a + 1] = fx.id;    /* saved copy only */
        part[6322 + 2] = fx.id;       /* inactive Part */
        fx.id = 27;                   /* the project's mapping beats the package preference */
        CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK && fx.id == 26);
        modwerk_machine_dsp_switch(&none, &fx);
        nudge = 0;
        for (unsigned tick = 0; tick < 10; ++tick) return_tick();
        CHECK(modwerk_test_live_fx[3] == fx.id && modwerk_test_live_fx[8] == fx.id);
        CHECK(!modwerk_test_live_fx[1] && !modwerk_test_live_fx[2] && !modwerk_test_live_fx[10]);
        CHECK(modwerk_test_live_fx[9] == 4 && !owed && !returning);
    }
    return failures != 0;
}
"""


class SecondTrial(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_undo_and_reinstall(self):
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'trial'
            subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', '-pedantic', '-DMODWERK_HOST',
                            '-DMODWERK_DSP_ALLOWANCE0=3120', '-DMODWERK_DSP_ALLOWANCE1=3565', '-DMODWERK_DSP_RESERVE=342',
                            '-I', SDK / 'machines/octatrack/elekloader', '-I', SDK / 'octabam/platform/dsp-dynload-transport',
                            '-I', SDK / 'runtime/upload', '-I', SDK / 'runtime/loader', '-x', 'c', '-', '-o', exe],
                           input=CASE.encode(), check=True)
            result = subprocess.run([exe], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
