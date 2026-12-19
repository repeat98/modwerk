# SPDX-License-Identifier: MIT
"""Stock's FLEX reader for machine modules (include/modwerk_flex.h). No firmware.

1. Host C, against a model of the voice, the slot record, paged Flex RAM, stock's page lookup and the packet a
   render appends: which samples are readable, a restart held inside the note, frames read across pages with one
   lookup a page, and the render wrap finding the packet, its frames and the reader's speed.
2. ColdFire, when m68k-elf-gcc is installed: every helper compiles for the MCF54455 with no library call.
"""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
INCLUDE = ROOT / 'sdk/machines/octatrack/include'

FIXTURE = r'''
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static uint8_t ram[0x8000], slots[0x100], flex[0x8000];
static uintptr_t watch;      /* an address whose accesses are counted */
static unsigned watched;
static uintptr_t map(uintptr_t a)
{
    if (watch && a == watch) ++watched;
    if (a >= 0x80000000u && a < 0x80008000u) return (uintptr_t)ram + (a - 0x80000000u);
    if (a >= 0x40100000u && a < 0x40100100u) return (uintptr_t)slots + (a - 0x40100000u);
    if (a >= 0x41000000u && a < 0x41008000u) return (uintptr_t)flex + (a - 0x41000000u);
    fprintf(stderr, "unmapped %lx\n", (unsigned long)a);
    abort();
}

/* Paged Flex RAM: 1536 frames a page, pages stored in reverse, so only the lookup finds a frame. */
#define PAGE 1536
#define PAGES 3
static unsigned lookups;
static int backwards_runs;
static uint64_t frame_at(uintptr_t voice, int32_t frame)
{
    (void)voice;
    ++lookups;
    int32_t page = frame / PAGE, at = frame % PAGE;
    uint32_t addr = 0x41000000u + (uint32_t)(PAGES - 1 - page) * PAGE * 4u + 4u * (uint32_t)at;
    int32_t run = backwards_runs ? -(at + 1) : PAGE - at;
    return (uint64_t)addr << 32 | (uint32_t)run;
}

#define MODWERK_FLEX_ADDR(a) map((uintptr_t)(a))
#define MODWERK_FLEX_FRAME_AT(voice, frame) frame_at(voice, frame)
#include "modwerk_flex.h"

static int failed;
#define CHECK(c) do { if (!(c)) { printf("FAIL line %d: %s\n", __LINE__, #c); ++failed; } } while (0)

#define SLOT 0x40100000u
#define LENGTH 4000

static uintptr_t setup(void)
{
    uintptr_t v = modwerk_flex_voice(2);
    MODWERK_FLEX_U8(v + MODWERK_FLEX_IS_FLEX) = 1;
    MODWERK_FLEX_U8(v + MODWERK_FLEX_PLAYING) = 1;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = SLOT;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_LOADS) = 7;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 0;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LENGTH) = LENGTH;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 7;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_FIRST) = 100;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_END) = 900;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_READ) = MODWERK_FLEX_U32(v + MODWERK_FLEX_READ2) = 300;
    MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) = 1;
    for (int32_t f = 0; f < PAGES * PAGE; ++f)
        for (unsigned ch = 0; ch < 2; ++ch) {
            uint32_t a = 0x41000000u + (uint32_t)(PAGES - 1 - f / PAGE) * PAGE * 4u + 4u * (uint32_t)(f % PAGE) + 2u * ch;
            MODWERK_FLEX_U16(a) = (uint16_t)(f * 2 + (int32_t)ch);
        }
    return v;
}

int main(void)
{
    CHECK(modwerk_flex_voice(0) == 0x800049d8u);
    CHECK(modwerk_flex_voice(7) == 0x800049d8u + 7u * 168u);
    CHECK(modwerk_flex_voice(8) == 0);
    CHECK(modwerk_flex_length(0) == 0);

    uintptr_t v = setup();
    /* readable only when it is FLEX, its slot is in range, loaded and the one the voice took */
    CHECK(modwerk_flex_length(v) == LENGTH);
    MODWERK_FLEX_U8(v + MODWERK_FLEX_IS_FLEX) = 0; CHECK(modwerk_flex_length(v) == 0); MODWERK_FLEX_U8(v + MODWERK_FLEX_IS_FLEX) = 1;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 1; CHECK(modwerk_flex_length(v) == 0); MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 0;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 8; CHECK(modwerk_flex_length(v) == 0); MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 7;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = 0x3fffff00u; CHECK(modwerk_flex_length(v) == 0);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = 0x48000000u; CHECK(modwerk_flex_length(v) == 0);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = SLOT;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LENGTH) = 0x80000000u; CHECK(modwerk_flex_length(v) == 0);
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LENGTH) = LENGTH;

    /* the note, the reader, the direction */
    CHECK(modwerk_flex_playing(v));
    CHECK(modwerk_flex_first(v) == 100 && modwerk_flex_end(v) == 900);
    CHECK(modwerk_flex_reader(v) == 300);
    CHECK(!modwerk_flex_backwards(v));

    /* a restart stays inside the note and writes both copies */
    CHECK(modwerk_flex_restart(v, 500) == 500);
    CHECK(MODWERK_FLEX_U32(v + MODWERK_FLEX_READ) == 500 && MODWERK_FLEX_U32(v + MODWERK_FLEX_READ2) == 500);
    CHECK(modwerk_flex_restart(v, 50) == 100 && modwerk_flex_reader(v) == 100);
    CHECK(modwerk_flex_restart(v, 2000) == 899 && modwerk_flex_reader(v) == 899);
    CHECK(modwerk_flex_restart(v, -5) == 100);
    MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) = 0xffffu;   /* backwards: the same frames, the direction untouched */
    CHECK(modwerk_flex_backwards(v) && modwerk_flex_restart(v, 600) == 600);
    CHECK(MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) == 0xffffu);
    MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) = 1;
    MODWERK_FLEX_U32(v + MODWERK_FLEX_FIRST) = 700, MODWERK_FLEX_U32(v + MODWERK_FLEX_END) = 700;  /* an empty note */
    CHECK(modwerk_flex_restart(v, 650) == -1 && modwerk_flex_reader(v) == 600);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_FIRST) = 100, MODWERK_FLEX_U32(v + MODWERK_FLEX_END) = 900;

    /* reading: every frame right, across pages, one lookup a page */
    struct modwerk_flex_source s;
    modwerk_flex_source_open(&s, v);
    CHECK(s.length == LENGTH);
    lookups = 0;
    int wrong = 0;
    for (int32_t f = 0; f < LENGTH; ++f)
        wrong += modwerk_flex_read(&s, f, 0) != (int16_t)(f * 2) || modwerk_flex_read(&s, f, 1) != (int16_t)(f * 2 + 1);
    CHECK(wrong == 0);
    CHECK(lookups == 3);                       /* 4000 frames over pages of 1536 */
    CHECK(modwerk_flex_read(&s, 1535, 0) == 3070 && modwerk_flex_read(&s, 1536, 0) == 3072);
    CHECK(modwerk_flex_read(&s, -1, 0) == 0 && modwerk_flex_read(&s, LENGTH, 0) == 0);
    backwards_runs = 1, lookups = 0;           /* a backwards run: only the frame asked for */
    modwerk_flex_source_open(&s, v);
    CHECK(modwerk_flex_read(&s, 900, 1) == 1801 && modwerk_flex_read(&s, 899, 0) == 1798 && lookups == 2);
    backwards_runs = 0;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 1;   /* a slot that loads: nothing is read */
    modwerk_flex_source_open(&s, v);
    lookups = 0;
    CHECK(modwerk_flex_read(&s, 10, 0) == 0 && lookups == 0);
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 0;

    /* the slot changes during a render: an open source stops reading, cached run or not, and the next render's open
     * reads the sample the voice has then */
    modwerk_flex_source_open(&s, v);
    CHECK(modwerk_flex_read(&s, 80, 0) == 160);
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 8;      /* another sample loaded into the slot */
    CHECK(modwerk_flex_length(v) == 0);
    lookups = 0;
    CHECK(modwerk_flex_read(&s, 80, 0) == 0);                  /* inside the cached run */
    CHECK(modwerk_flex_read(&s, 1700, 0) == 0 && lookups == 0); /* on another page */
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 7;      /* back to the count it opened with: it stays closed */
    CHECK(modwerk_flex_read(&s, 80, 0) == 0);
    modwerk_flex_source_open(&s, v);                           /* next render */
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 1;    /* the slot starts loading mid-render */
    CHECK(modwerk_flex_read(&s, 80, 0) == 0);
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADING) = 0;
    modwerk_flex_source_open(&s, v);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = SLOT + 0x20u;    /* the track took another slot */
    CHECK(modwerk_flex_read(&s, 80, 0) == 0);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_SLOT) = SLOT;
    MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 8, MODWERK_FLEX_U32(v + MODWERK_FLEX_LOADS) = 8;  /* the voice took the new load */
    modwerk_flex_source_open(&s, v);
    CHECK(s.length == LENGTH && modwerk_flex_read(&s, 80, 0) == 160 && modwerk_flex_read(&s, 1700, 1) == 3401);
    MODWERK_FLEX_U32(v + MODWERK_FLEX_LOADS) = 7, MODWERK_FLEX_U32(SLOT + MODWERK_FLEX_SLOT_LOADS) = 7;

    /* the render wrap */
    struct modwerk_flex_render r;
    MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) = 0x80001000u;
    modwerk_flex_restart(v, 400);
    modwerk_flex_render_begin(v, &r);
    CHECK(r.packet == 0x80001000u && r.was == 400);
    MODWERK_FLEX_U32(0x80001000u) = 16u << 8 | 18u;           /* 16 samples from 18 frames: two semitones up */
    MODWERK_FLEX_U32(0x80001008u) = 0x047d6a1fu;              /* about 1.1225 in Q26 */
    MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) = 0x80001000u + 16u + 8u * 18u;
    int32_t *pcm = modwerk_flex_render_end(v, &r, 16);
    CHECK(pcm == (int32_t *)map(0x80001010u));
    CHECK(r.frames == 18 && r.speed == (int32_t)(0x047d6a1fu >> 10));
    MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) = 0xffffu;
    CHECK(modwerk_flex_render_end(v, &r, 16) && r.speed == -(int32_t)(0x047d6a1fu >> 10));
    MODWERK_FLEX_U16(v + MODWERK_FLEX_DIR) = 1;
    CHECK(modwerk_flex_render_end(v, &r, 32) == 0);           /* another call's shape */
    MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) = 0x80001000u;      /* stock wrote nothing: the old header is not read */
    watch = 0x80001000u, watched = 0;
    CHECK(modwerk_flex_render_end(v, &r, 16) == 0 && watched == 0);
    watch = 0;
    MODWERK_FLEX_U32(0x80001000u) = 16u << 8 | 0u;            /* a header and no source frame */
    MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) = 0x80001000u + 16u;
    CHECK(modwerk_flex_render_end(v, &r, 16) == 0);
    MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) = 0x80001000u + 24u; /* ... with a stray frame's room after it */
    CHECK(modwerk_flex_render_end(v, &r, 16) == 0);

    modwerk_flex_stop(v);
    CHECK(!modwerk_flex_playing(v));

    if (failed) return 1;
    puts("all passed");
    return 0;
}
'''

COLDFIRE = r'''
#include "modwerk_flex.h"
int32_t probe(unsigned track, int32_t frame, unsigned samples)
{
    uintptr_t v = modwerk_flex_voice(track);
    struct modwerk_flex_source s;
    struct modwerk_flex_render r;
    modwerk_flex_render_begin(v, &r);
    int32_t *pcm = modwerk_flex_render_end(v, &r, samples);
    modwerk_flex_source_open(&s, v);
    int32_t sum = modwerk_flex_read(&s, frame, 0) + modwerk_flex_read(&s, frame + 1, 1);
    if (pcm) sum += pcm[0];
    if (!modwerk_flex_playing(v) || modwerk_flex_backwards(v)) modwerk_flex_stop(v);
    return sum + modwerk_flex_restart(v, frame) + modwerk_flex_length(v) + (int32_t)r.frames + r.speed;
}
'''


class FlexReader(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_host_model(self):
        with tempfile.TemporaryDirectory() as folder:
            source, executable = Path(folder) / 'fixture.c', Path(folder) / 'fixture'
            source.write_text(FIXTURE)
            built = subprocess.run([shutil.which('cc'), '-std=c99', '-Wall', '-Wextra', '-Werror', '-I', str(INCLUDE),
                                    str(source), '-o', str(executable)], capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            ran = subprocess.run([str(executable)], capture_output=True, text=True)
            self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
            self.assertIn('all passed', ran.stdout)

    @unittest.skipUnless(shutil.which('m68k-elf-gcc') and shutil.which('m68k-elf-nm'), '[toolchain] no m68k-elf-gcc')
    def test_coldfire_build_calls_no_library(self):
        with tempfile.TemporaryDirectory() as folder:
            source, obj = Path(folder) / 'probe.c', Path(folder) / 'probe.o'
            source.write_text(COLDFIRE)
            built = subprocess.run(['m68k-elf-gcc', '-mcpu=54455', '-Os', '-ffreestanding', '-std=c99', '-Wall', '-Wextra',
                                    '-Werror', '-I', str(INCLUDE), '-c', str(source), '-o', str(obj)],
                                   capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            undefined = subprocess.run(['m68k-elf-nm', '-u', str(obj)], capture_output=True, text=True).stdout.split()
            self.assertEqual(undefined, [], 'library calls: ' + ' '.join(undefined))


if __name__ == '__main__':
    unittest.main()
