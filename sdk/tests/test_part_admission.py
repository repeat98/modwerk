# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the actual paste preflight with the registry and DSP host fixtures."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
OT = SDK / 'machines/octatrack'
REGISTRY = r"""
#define main registry_suite
#include "test_machine_registry.c"
#undef main
#include "part_admission.h"

static unsigned asked;
static unsigned limit(const Part *part, unsigned t)
{
    CHECK(part != part0() && t < 8);
    ++asked;
    unsigned n = 0;
    for (unsigned i = 0; i < 8; ++i) if (part[SIG + 30*i] == 'A') ++n;
    return n <= 1;
}

const char *mw_part_dsp(const volatile uint8_t *ids, const struct mw_candidate_voice *v)
{
    (void)v;
    return ids[2] == 26 ? "MISSING FX" : 0;
}

int main(void)
{
    put_u32(BANK, 0x46000000u);
    struct modwerk_machine a = A;
    a.admit_track = limit;
    const void *units[] = {&a};
    rows(units, 1, 0, 0);
    uint8_t clip[PART_STRIDE] = {0}, saved[PART_STRIDE], original[PART_STRIDE];
    memset((void *)part0(), 0, PART_STRIDE);
    hot_line = 10000;
    part0()[0x22] = 1;
    memcpy((void *)(part0() + SIG), "AB\1", 3);
    memcpy(original, (void *)part0(), PART_STRIDE);
    clip[2334] = 1;
    memcpy(clip + 2353, "AB\1", 3);
    memcpy(saved, clip, sizeof clip);
    CHECK(!strcmp(mw_paste(clip, 0, 2, 0), "MACHINE LIMIT"));
    CHECK(asked && !memcmp(original, (void *)part0(), PART_STRIDE) && !memcmp(saved, clip, sizeof clip));
    CHECK(!mw_paste(clip, 0, 0, 0)); /* same owner */
    memset(clip + 2353, 0, 3);
    clip[2330] = 26;
    CHECK(!strcmp(mw_paste(clip, 0, 2, 0), "MISSING FX"));
    memset(clip, 0, sizeof clip);
    memcpy(clip + SIG, "FM\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MISSING MACHINE"));
    memcpy(clip + SIG, "AB\1", 3);
    memcpy(clip + SIG + 30, "AB\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MACHINE LIMIT"));
    memset(clip + SIG, 0, 3);
    CHECK(!mw_paste(clip, 0, 8, 0));
    mw_cpu_allowance = 0;
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "CPU FULL"));
    CHECK(!memcmp(original, (void *)part0(), PART_STRIDE));
    part0()[0x23] = 2;
    memcpy((void *)(part0() + SIG + 30), "AB\1", 3);
    clip[19] = 1;
    CHECK(!strcmp(mw_paste(clip, 0, 1, 1), "MACHINE LIMIT"));
    CHECK(part0()[0x23] == 2 && !voices && !releases);
    return failures != 0;
}
"""

DSP = r"""
#define main dsp_suite
#include "test_dsp.c"
#undef main
#include "part_dsp.h"

int main(void)
{
    struct mw_candidate_voice v[8] = {{0}};
    uint8_t ids[16] = {0};
    memset(dl_catalog, 0, sizeof dl_catalog);
    CHECK(!mw_part_dsp(ids, v));
    ids[3] = 26;
    CHECK(!strcmp(mw_part_dsp(ids, v), "MISSING FX"));
    ids[3] = 0;
    v[4] = v[5] = (struct mw_candidate_voice){42, 1000, 900, RUNTIME_HARDWARE};
    CHECK(!mw_part_dsp(ids, v)); /* engine once, 2900 */
    v[5].module = 43;
    CHECK(!strcmp(mw_part_dsp(ids, v), "DSP 0 FULL"));
    v[5].module = 42;
    slot_cycles[4] = 221; /* queued */
    CHECK(!strcmp(mw_part_dsp(ids, v), "DSP 0 FULL"));
    slot_cycles[4] = 0;
    v[1] = (struct mw_candidate_voice){42, 3565, 0, RUNTIME_HARDWARE};
    CHECK(!mw_part_dsp(ids, v));
    ids[9] = 7; dl_catalog[7].cycles = 1;
    CHECK(!strcmp(mw_part_dsp(ids, v), "DSP 1 FULL"));
    dl_catalog[7].words = 2301;
    CHECK(!strcmp(mw_part_dsp(ids, v), "DSP MEMORY FULL"));
    CHECK(!modwerk_dsp_source_charge(0) && !modwerk_dsp_source_charge(1));
    return failures != 0;
}
"""


@unittest.skipUnless(shutil.which('cc'), 'host compiler unavailable')
class PartAdmission(unittest.TestCase):
    def run_case(self, case, *flags):
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'admission'
            subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', *flags,
                            '-I', OT / 'elekloader', '-I', OT / 'include', '-I', OT / 'module-adapters',
                            '-I', SDK / 'octabam/platform/dsp-dynload-transport', '-I', SDK / 'runtime/upload',
                            '-I', SDK / 'runtime/loader', '-x', 'c', '-', '-o', exe], input=case.encode(), check=True)
            subprocess.run([exe], check=True)

    def test_paste(self):
        self.run_case(REGISTRY, '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u')

    def test_dsp(self):
        self.run_case(DSP, '-DMODWERK_HOST', '-DMODWERK_DSP_ALLOWANCE0=3120', '-DMODWERK_DSP_ALLOWANCE1=3565',
                      '-DMODWERK_DSP_RESERVE=342')
