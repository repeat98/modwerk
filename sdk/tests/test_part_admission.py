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

#include "engine.h"
typedef unsigned char u8;
typedef unsigned int u32;
/* PICKERS */

static int busy;
static uint32_t judged_add, judged_gone, sample;
uint32_t modwerk_status_track_stock(void) { return sample; }
int mw_part_frame_busy(const Part *was, const Part *part, uint32_t add, uint32_t gone, unsigned further)
{
    CHECK(was == part0() && part != part0());
    judged_add = add, judged_gone = gone; (void)further;
    return busy;
}

static struct mw_candidate_voice had4;
const char *mw_part_dsp(const volatile uint8_t *was, const struct mw_candidate_voice *held,
                        const volatile uint8_t *ids, const struct mw_candidate_voice *v)
{
    CHECK(was == part0() && ids != part0());
    (void)v, had4 = held[4];
    return ids[2] == 26 ? "MISSING FX" : 0;
}

int main(void)
{
    put_u32(BANK, 0x46000000u);
    struct modwerk_machine wave = A, ug = A, fm = F;
    wave.sig[0] = 'W'; wave.sig[1] = 'V'; wave.sig_hi = WAVE_MODELS;
    wave.admit_track = wave_admit_track;
    ug.sig[0] = 'U'; ug.sig[1] = 'G'; ug.admit_track = ungemach_admit_track;
    fm.admit_track = fm_admit_track;
    const void *units[] = {&wave, &ug, &fm};
    rows(units, 2, 0, 0);
    uint8_t clip[PART_STRIDE] = {0}, saved[PART_STRIDE], original[PART_STRIDE];
    memset((void *)part0(), 0, PART_STRIDE);
    hot_line = 10000;
    mw_cpu_allowance = 100;
    for (unsigned i = 0; i < 2; ++i) {
        const Machine *m = units[i];
        unsigned max = track_limit(m);
        CHECK(max < 8);
        memset(clip, 0, sizeof clip);
        for (unsigned t = 0; t <= max; ++t) {
            CHECK(m->admit_track(clip, t) == (t < max)); /* picker, before assignment */
            clip[0x22 + t] = 1;
            memcpy(clip + SIG + 30*t, m->sig, 2);
            clip[SIG + 30*t + 2] = t % m->sig_hi + 1;
            CHECK(m->admit_track(clip, t)); /* reselection always succeeds */
            if (t < max) CHECK(!mw_paste(clip, 0, 8, 0));
        }
        CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MACHINE LIMIT"));
        clip[0x22 + max] = 2; /* inactive signature on a THRU track */
        CHECK(!mw_paste(clip, 0, 8, 0));
        memcpy((void *)part0(), clip, PART_STRIDE);
        memcpy(original, clip, PART_STRIDE);
        memset(clip, 0, sizeof clip);
        clip[19] = clip[2334] = 1;
        memcpy(clip + 2353, original + SIG, 3);
        memcpy(saved, clip, sizeof clip);
        CHECK(!strcmp(mw_paste(clip, 0, max, 1), "MACHINE LIMIT")); /* SRC */
        CHECK(!strcmp(mw_paste(clip, 0, max, 0), "MACHINE LIMIT")); /* track */
        CHECK(!mw_paste(clip, 0, 0, 0)); /* same owner */
        CHECK(!memcmp(original, (void *)part0(), PART_STRIDE) && !memcmp(saved, clip, sizeof clip));
        memset((void *)part0(), 0, PART_STRIDE);
    }
    memset(clip, 0, sizeof clip);
    clip[0x22] = 1;
    memcpy(clip + SIG, "FM\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MISSING MACHINE"));
    rows(units, 3, 0, 0);
    clip[2] = 26;
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MISSING FX"));
    clip[2] = 0;
    busy = 1;
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "PART IS BUSY"));
    busy = 0;
    CHECK(!mw_paste(clip, 0, 8, 0));
    /* Judged as a pick is: the first FM Synth takes a sample's place, a further one does not, and one that leaves gives it back. */
    { const uint32_t cost = 10u * meter_cost(&fm);
      sample = 48;
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_add == cost - 48u && !judged_gone);
      clip[0x22 + 1] = 1, memcpy(clip + SIG + 30, "FM\1", 3);
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_add == 2u * cost - 48u);
      clip[0x22 + 1] = 0, memset(clip + SIG + 30, 0, 3);
      memcpy((void *)part0(), clip, PART_STRIDE), memset(saved, 0, sizeof saved);
      CHECK(!mw_paste(saved, 0, 8, 0) && !judged_add && judged_gone == cost - 48u);
      memset((void *)part0(), 0, PART_STRIDE), sample = 0; }
    mw_cpu_allowance = 0;
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "CPU FULL"));

    /* A Part that already lacks a machine: T5's is not installed. */
    rows(units, 2, 0, 0);
    mw_cpu_allowance = 100;
    memset((void *)part0(), 0, PART_STRIDE);
    part0()[0x22 + 4] = 1;
    memcpy((void *)(part0() + SIG + 30*4), "FM\1", 3);
    memset(clip, 0, sizeof clip);
    clip[19] = clip[2334] = 1;                          /* a plain FLEX track */
    CHECK(!mw_paste(clip, 0, 0, 0) && !mw_paste(clip, 0, 0, 1));
    CHECK(!mw_paste(clip, 0, 4, 0));                    /* and in its place */
    memcpy(clip, (void *)part0(), PART_STRIDE);
    CHECK(!mw_paste(clip, 0, 8, 0));                    /* the same Part */
    memcpy(clip + SIG + 30*3, "FM\1", 3), clip[0x22 + 3] = 1;
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "MISSING MACHINE")); /* one more */
    memset(clip, 0, sizeof clip);
    clip[19] = clip[2334] = 1;
    memcpy(clip + 2353, "FM\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 0, 0), "MISSING MACHINE")); /* the paste brings it */
    memcpy((void *)(part0() + SIG), "FM\1", 3), part0()[0x22] = 2;
    CHECK(!strcmp(mw_paste(clip, 0, 0, 1), "MISSING MACHINE")); /* the SRC page turns a THRU track back into one */
    memcpy((void *)(part0() + SIG), "WV\1", 3), part0()[0x22] = 1;
    CHECK(!strcmp(mw_paste(clip, 0, 0, 0), "MISSING MACHINE")); /* over one that runs */

    /* Four voices saved, room for two: lighter or the same is let through, a fifth is not. */
    rows(units, 3, 0, 0);
    memset((void *)part0(), 0, PART_STRIDE);
    for (unsigned t = 1; t < 5; ++t) part0()[0x22 + t] = 1, memcpy((void *)(part0() + SIG + 30*t), "FM\1", 3);
    mw_cpu_allowance = 2 * cpu_price(&fm);
    CHECK(!strcmp(mw_paste(clip, 0, 0, 0), "CPU FULL") && !strcmp(mw_paste(clip, 0, 7, 0), "CPU FULL"));
    CHECK(!mw_paste(clip, 0, 1, 0));                    /* FM Synth where one was */
    memset(clip + 2353, 0, 3);
    CHECK(!mw_paste(clip, 0, 0, 0) && !mw_paste(clip, 0, 7, 0) && !mw_paste(clip, 0, 2, 0));
    memcpy(clip, (void *)part0(), PART_STRIDE);
    CHECK(!mw_paste(clip, 0, 8, 0));

    /* What T5's voice takes today reaches the DSP check. */
    fm.source_kind = RUNTIME_HARDWARE, fm.source_voice = 700, fm.source_engine = 9;
    rows(units, 3, 0, 0);
    CHECK(!mw_paste(clip, 0, 8, 0));
    CHECK(had4.module && had4.voice == 700 && had4.engine == 9 && had4.kind == RUNTIME_HARDWARE);

    /* T1 and T3 play, T2 finds no room. FM Synth on T2 lowers the total, but takes T3's room. */
    wave.reserved[0] = 42, fm.reserved[0] = 17, owner_epoch += 2; /* prices are kept per epoch */
    rows(units, 3, 0, 0);
    mw_cpu_allowance = 45;
    memset((void *)part0(), 0, PART_STRIDE);
    for (unsigned t = 0; t < 3; ++t) part0()[0x22 + t] = 1, memcpy((void *)(part0() + SIG + 30*t), t == 1 ? "WV\1" : "FM\1", 3);
    memcpy(clip, (void *)part0(), PART_STRIDE);
    CHECK(!mw_paste(clip, 0, 8, 0));
    memcpy(clip + SIG + 30, "FM\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 8, 0), "CPU FULL"));
    memset(clip, 0, sizeof clip);
    clip[19] = clip[2334] = 1;
    CHECK(!mw_paste(clip, 0, 1, 0) && !mw_paste(clip, 0, 2, 0));
    memcpy(clip + 2353, "FM\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 1, 0), "CPU FULL"));
    part0()[0x22 + 3] = 1, memcpy((void *)(part0() + SIG + 30*3), "FM\1", 3); /* T4 has no room either */
    CHECK(!mw_paste(clip, 0, 3, 0));
    memcpy(clip + 2353, "WV\1", 3);
    CHECK(!strcmp(mw_paste(clip, 0, 3, 0), "CPU FULL")); /* a dearer one there would stay silent */
    /* A resting machine brings what its module costs on no track too, once, as its pick does. */
    { struct modwerk_machine light = F;
      const void *one[] = {&light};
      light.sig[0] = 'L', costs_listed = 1, sample = 10, mw_cpu_allowance = 100;
      rows(one, 1, 0, 0);
      memset((void *)part0(), 0, PART_STRIDE), memset(clip, 0, sizeof clip);
      for (unsigned t = 0; t < 2; ++t) clip[0x22 + t] = 1, memcpy(clip + SIG + 30*t, "LM\1", 3);
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_add == 30u - 10u + 20u);
      asleep_who[0] = &light, asleep_n = 1;
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_add == 30u - 10u + 20u + 15u);
      /* Awake, its last track goes: the paste gives that back too, as a pick does, but not while a saved Part names it. */
      asleep_n = 0;
      memcpy((void *)part0(), clip, PART_STRIDE), memset(clip, 0, sizeof clip);
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_gone == 30u - 10u + 20u + 15u);
      volatile uint8_t *other = part0() + SAVED_OFF - PART_OFF + PART_STRIDE;
      other[0x22] = 1, memcpy((void *)(other + SIG), "LM\1", 3);
      CHECK(!mw_paste(clip, 0, 8, 0) && judged_gone == 30u - 10u + 20u);
      other[0x22] = 0, memset((void *)(other + SIG), 0, 3);
      costs_listed = 0, sample = 0; }
    (void)fm_amp;
    CHECK(!fm_picked && !fm_seed && !fm_seed_part && !voices && !releases && !hot_boxes);
    return failures != 0;
}
"""

DSP = r"""
#define main dsp_suite
#include "test_dsp.c"
#undef main
#include "part_dsp.h"
static const struct mw_candidate_voice none[8];
static const uint8_t empty[16];
#undef PART
#define PART(ids, v) mw_part_dsp(empty, none, ids, v)

int main(void)
{
    struct mw_candidate_voice v[8] = {{0}};
    uint8_t ids[16] = {0};
    dl_catalog[0] = (struct dl_package)STOCK;
    CHECK(!PART(ids, v));
    ids[3] = 26;
    CHECK(!strcmp(PART(ids, v), "MISSING FX"));
    owner[26] = 0x70;
    dl_catalog[26] = (struct dl_package){3, 1, 100, 2, 0, 1, 0};
    CHECK(!strcmp(PART(ids, v), "INVALID FX")); /* FX2 in FX1 */
    ids[3] = 0; ids[11] = 26;
    CHECK(!PART(ids, v));
    dl_catalog[26].slots = 1;
    CHECK(!strcmp(PART(ids, v), "INVALID FX")); /* FX1 in FX2 */
    dl_catalog[26].slots = 3;
    dl_catalog[26].qualified = 0;
    CHECK(!strcmp(PART(ids, v), "INVALID FX"));
    dl_catalog[26].qualified = 1;
    dl_catalog[26].alignment = 3;
    CHECK(!strcmp(PART(ids, v), "INVALID FX"));
    dl_catalog[26].alignment = 1;
    dl_catalog[26].words = 0;
    CHECK(!strcmp(PART(ids, v), "INVALID FX"));
    ids[11] = 0;
    v[4] = v[5] = (struct mw_candidate_voice){42, 1000, 900, RUNTIME_HARDWARE};
    CHECK(!PART(ids, v)); /* engine once, 2900 */
    v[5].module = 43;
    CHECK(!strcmp(PART(ids, v), "DSP 0 FULL"));
    v[5].module = 42;
    slot_cycles[4] = 221; /* queued */
    CHECK(!strcmp(PART(ids, v), "DSP 0 FULL"));
    slot_cycles[4] = 0;
    v[1] = (struct mw_candidate_voice){42, 3565, 0, RUNTIME_HARDWARE};
    CHECK(!PART(ids, v));
    ids[9] = 7; dl_catalog[7].cycles = 1;
    CHECK(!strcmp(PART(ids, v), "DSP 1 FULL"));
    dl_catalog[7].resident = 0; dl_catalog[7].words = 2301;
    CHECK(!strcmp(PART(ids, v), "DSP MEMORY FULL"));

    /* The same overloads, already in the Part: only a worse one is refused. */
    uint8_t was[16];
    struct mw_candidate_voice held[8];
    memcpy(was, ids, sizeof was), memcpy(held, v, sizeof held);
    CHECK(!mw_part_dsp(was, held, ids, v));             /* memory and core 1 both full */
    ids[0] = 6; dl_catalog[6].resident = 0; dl_catalog[6].words = 5; dl_catalog[6].alignment = 1; dl_catalog[6].slots = 3;
    dl_catalog[6].cycles = 0;
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP MEMORY FULL"));
    ids[0] = 0;
    v[1].voice += 1;
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 1 FULL"));
    v[1].voice -= 2;
    CHECK(!mw_part_dsp(was, held, ids, v));
    v[1] = held[1], v[5].module = 43;
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 0 FULL")); /* the other core */

    /* A missing effect the Part has already counts as none, on this slot only, also past the tables. */
    const uint8_t missing[] = {27, 31, 32, 127, 200, 255};
    for (unsigned i = 0; i < sizeof missing; ++i) {
        memset(was, 0, sizeof was), was[3] = missing[i];
        if (missing[i] == 31) dl_catalog[31].qualified = 0;
        memcpy(ids, was, sizeof ids);
        CHECK(!mw_part_dsp(was, none, ids, none));
        ids[2] = 1;
        CHECK(!mw_part_dsp(was, none, ids, none));
        ids[2] = missing[i];
        CHECK(!strcmp(mw_part_dsp(was, none, ids, none), missing[i] == 31 ? "INVALID FX" : "MISSING FX"));
        ids[2] = 0, ids[3] = missing[i] == 27 ? 32 : 27;
        CHECK(!strcmp(mw_part_dsp(was, none, ids, none), "MISSING FX"));
    }

    /* A lower total must not take the room of a voice that plays. T5 to T7 play beside T5's effects, T8 finds no room. */
    dl_catalog[13] = dl_catalog[0], dl_catalog[13].cycles = 342;
    memset(was, 0, sizeof was), was[4] = was[12] = 13, memcpy(ids, was, sizeof ids);
    memset(held, 0, sizeof held);
    for (unsigned t = 4; t < 8; ++t) held[t] = (struct mw_candidate_voice){42, 720, 6, RUNTIME_HARDWARE};
    memcpy(v, held, sizeof v), v[7] = none[7];
    CHECK(!mw_part_dsp(was, held, ids, v));
    ids[7] = ids[15] = 13;                              /* 3534 instead of 3570: T7 would go */
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 0 FULL"));
    ids[7] = ids[15] = 0;
    held[4] = (struct mw_candidate_voice){43, 1700, 0, RUNTIME_HARDWARE};
    held[5] = (struct mw_candidate_voice){44, 1000, 0, RUNTIME_HARDWARE};
    held[6] = (struct mw_candidate_voice){45, 500, 90, RUNTIME_HARDWARE}, held[7] = none[7];
    memcpy(v, held, sizeof v), v[5].voice = 700;        /* no effect changes: T6 would play and T7 go */
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 0 FULL"));
    memcpy(v, held, sizeof v), v[6] = none[6];
    CHECK(!mw_part_dsp(was, held, ids, v));
    held[1] = (struct mw_candidate_voice){44, 2970, 0, RUNTIME_HARDWARE};
    held[2] = (struct mw_candidate_voice){46, 1000, 0, RUNTIME_HARDWARE}, held[3] = held[6];
    memcpy(v, held, sizeof v), v[2].voice = 560;        /* the same on core 1: T3 would play and T4 go */
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 1 FULL"));
    memset(held, 0, sizeof held), held[4] = (struct mw_candidate_voice){43, 1700, 0, RUNTIME_HARDWARE};
    held[5] = held[6] = (struct mw_candidate_voice){45, 150, 700, RUNTIME_HARDWARE}; /* neither voice has room for the engine */
    held[7] = (struct mw_candidate_voice){44, 700, 0, RUNTIME_HARDWARE};
    memcpy(v, held, sizeof v), v[6] = none[6];
    v[5] = (struct mw_candidate_voice){46, 80, 0, RUNTIME_HARDWARE}; /* T8 played and would not */
    CHECK(!strcmp(mw_part_dsp(was, held, ids, v), "DSP 0 FULL"));
    memset(held, 0, sizeof held), held[7] = (struct mw_candidate_voice){42, 1500, 0, RUNTIME_HARDWARE};
    for (unsigned t = 4; t < 7; ++t) was[t] = was[t + 8] = 13;
    memcpy(ids, was, sizeof ids), ids[7] = 27, owner[27] = 0x71;
    dl_catalog[27] = dl_catalog[13], dl_catalog[27].cycles = 1100;
    CHECK(!strcmp(mw_part_dsp(was, held, ids, none), "DSP 0 FULL")); /* 3152 instead of 3552: the effects alone do not fit */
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
        # Compile the actual picker functions. Their state and pre-selection
        # semantics are precisely what a successful preview must leave alone.
        modules = SDK / 'octatrack/modules'

        def section(name, begin, end):
            text = (modules / name).read_text()
            start = text.index(begin)
            return text[start:text.index(end, start)]

        wave = section('syntiz/machine.c', '#define WAVE_MAX_TRACKS', '/* ---- the render')
        ug = section('ungemach/machine.c', 'static unsigned is_ungemach', '/* ---- the row')
        fm = section('synth/registration.c', 'static unsigned signed_track', '__attribute__((noinline)) static void fm_seed_amp')
        fm = fm.replace('(u32)part', '(u32)(uintptr_t)part').replace('__attribute__((section(".data")))', '')
        self.run_case(REGISTRY.replace('/* PICKERS */', wave + ug + fm), '-I', modules / 'syntiz',
                      '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u')

    def test_dsp(self):
        # A missing effect's id may be past the tables: a read there traps.
        self.run_case(DSP, '-fsanitize=bounds', '-fsanitize-undefined-trap-on-error', '-DMODWERK_HOST',
                      '-DMODWERK_DSP_ALLOWANCE0=3120', '-DMODWERK_DSP_ALLOWANCE1=3565', '-DMODWERK_DSP_RESERVE=342')
