/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests for Shift Loop's engine:
 *   cc -std=c99 -Wall -Wextra -I src tests/test_engine.c src/engine.c -o /tmp/sl && /tmp/sl */
#include <stdio.h>
#include "engine.h"

static int failures;
#define CHECK(c) do { if (!(c)) { printf("FAIL %s:%d %s\n", __FILE__, __LINE__, #c); failures++; } } while (0)

int main(void)
{
    sl_track t;
    unsigned int rng = 1, i, len, period;
    unsigned short start;
    sl_step s;

    /* MUT 0: the loop repeats after LEN shifts, for every length. */
    for (len = SL_LEN_MIN; len <= SL_LEN_MAX; len++) {
        sl_defaults(&t);
        t.len = (unsigned char)len;
        t.mut = 0;
        t.reg &= sl_mask(len);
        start = t.reg;
        for (i = 0; i < len; i++)
            sl_shift(&t, &rng);
        CHECK(t.reg == start);
    }

    /* MUT 100: every bit flips, so the loop is twice as long and the
     * register is inverted after LEN shifts. */
    sl_defaults(&t);
    t.len = 8;
    t.mut = SL_MUT_MAX;
    t.reg = 0x35;
    start = t.reg;
    for (i = 0; i < 8; i++)
        sl_shift(&t, &rng);
    CHECK(t.reg == (unsigned short)(~start & 0xff));
    for (i = 0; i < 8; i++)
        sl_shift(&t, &rng);
    CHECK(t.reg == start);

    /* An unshift undoes a shift at MUT 0. */
    sl_defaults(&t);
    t.mut = 0;
    t.len = 11;
    t.reg = 0x5a3 & sl_mask(11);
    start = t.reg;
    sl_shift(&t, &rng);
    sl_unshift(&t);
    CHECK(t.reg == start);

    /* The register never leaves its length. */
    sl_defaults(&t);
    t.len = 5;
    t.mut = 50;
    for (i = 0; i < 1000; i++) {
        sl_shift(&t, &rng);
        CHECK((t.reg & ~sl_mask(5)) == 0);
    }

    /* MUT 50 changes the loop: some pass differs from the one before. */
    sl_defaults(&t);
    t.len = 16;
    t.mut = 50;
    start = t.reg;
    period = 0;
    for (i = 0; i < 16 * 8; i++) {
        sl_shift(&t, &rng);
        if (i % 16 == 15 && t.reg != start)
            period = 1;
    }
    CHECK(period);

    /* The division shifts every 1, 2 or 4 steps. */
    sl_defaults(&t);
    t.div = 2;
    t.mut = 0;
    for (i = 0, period = 0; i < 16; i++)
        period += (unsigned int)sl_advance(&t, &rng);
    CHECK(period == 4);

    /* Notes stay in the scale, within RANGE scale notes of the base. */
    sl_defaults(&t);
    t.scale = 1;            /* MAJOR */
    t.range = 7;            /* one octave: 8 degrees */
    for (i = 0; i <= 0xffff; i += 97) {
        int n, pc;
        t.reg = (unsigned short)i;
        sl_step_of(&t, 60, 100, &s);
        n = s.note - 60;
        pc = n % 12;
        CHECK(n >= 0 && n <= 12);
        CHECK(pc == 0 || pc == 2 || pc == 4 || pc == 5 || pc == 7 || pc == 9 || pc == 11);
        CHECK(s.on == 1);   /* GATE OFF keeps every step */
        CHECK(s.vel == 100);
    }

    /* Range 0 always plays the base note; the lowest and highest values reach both ends. */
    t.range = 0;
    t.reg = 0xffff;
    sl_step_of(&t, 48, 100, &s);
    CHECK(s.note == 48);
    t.range = 7;
    t.reg = 0;
    sl_step_of(&t, 48, 100, &s);
    CHECK(s.note == 48);
    t.reg = 0xffff;
    sl_step_of(&t, 48, 100, &s);
    CHECK(s.note == 60);

    /* GATE 127 plays every step, GATE 1 only the lowest values. */
    t.gate = 127;
    t.reg = 0xffff;
    sl_step_of(&t, 60, 100, &s);
    CHECK(s.on == 1);
    t.gate = 1;
    sl_step_of(&t, 60, 100, &s);
    CHECK(s.on == 0);
    t.reg = 0;
    sl_step_of(&t, 60, 100, &s);
    CHECK(s.on == 1);

    /* Velocity stays in 1..127 at any spread. */
    t.vel = SL_VEL_MAX;
    for (i = 0; i <= 0xffff; i += 251) {
        t.reg = (unsigned short)i;
        sl_step_of(&t, 60, 127, &s);
        CHECK(s.vel >= 1 && s.vel <= 127);
        sl_step_of(&t, 60, 1, &s);
        CHECK(s.vel >= 1 && s.vel <= 127);
    }

    /* Notes are clamped at the top. */
    t.vel = 0;
    t.range = SL_RANGE_MAX;
    t.scale = 0;
    t.reg = 0xffff;
    sl_step_of(&t, 120, 100, &s);
    CHECK(s.note == 127);

    if (failures)
        printf("%d failures\n", failures);
    else
        printf("engine: all checks passed\n");
    return failures != 0;
}
