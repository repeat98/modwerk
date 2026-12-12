/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests for Mutate Return's engine: bounds, ORDER, KEEP, scales. Run by test_engine.py. */
#include <stdio.h>
#include <stdlib.h>
#include "../src/engine.h"

static long checks, failures;
#define CHECK(c, ...) do { checks++; if (!(c)) { failures++; if (failures < 20) { printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } } while (0)

static int in_scale(int n, int root, int scale)
{
    return (mutret_scale_mask[scale] >> (((n - root) % 12 + 12) % 12)) & 1;
}

static void test_scale_move(void)
{
    int scale, root, n, k;
    CHECK(mutret_scale_move(60, 1, 0, 1) == 62, "C major up one from C");
    CHECK(mutret_scale_move(60, -1, 0, 1) == 59, "C major down one from C");
    CHECK(mutret_scale_move(61, 0, 0, 1) == 60, "C# moves down onto C");
    CHECK(mutret_scale_move(127, 5, 0, 0) == 127, "clamped at 127");
    CHECK(mutret_scale_move(0, -5, 0, 0) == 0, "clamped at 0");
    for (scale = 0; scale < MR_SCALES; scale++)
        for (root = 0; root < 12; root++)
            for (n = 12; n < 116; n += 7)
                for (k = -6; k <= 6; k++) {
                    int m = mutret_scale_move(n, k, root, scale);
                    CHECK(m >= 0 && m <= 127, "range");
                    CHECK(in_scale(m, root, scale), "in scale: scale %d root %d n %d k %d -> %d", scale, root, n, k, m);
                }
}

static mutret_step random_step(mutret_u32 *r)
{
    mutret_step s;
    s.on = (int)(mutret_rand(r) & 1);
    if (s.on) {
        s.note = (signed char)(mutret_rand(r) % 2 ? -1 : (int)(mutret_rand(r) % 128));
        s.vel = (signed char)(mutret_rand(r) % 2 ? -1 : 1 + (int)(mutret_rand(r) % 127));
        s.len = (signed char)(mutret_rand(r) % 2 ? -1 : (int)(mutret_rand(r) % 64));
        s.micro = (signed char)((int)(mutret_rand(r) % 47) - 23);
    } else
        s.note = s.vel = s.len = -1, s.micro = 0;
    return s;
}

static void random_settings(mutret_settings *s, mutret_u32 *r)
{
    s->amount = (unsigned char)(mutret_rand(r) % 128);
    s->trig = (unsigned char)(mutret_rand(r) % 128);
    s->note = (unsigned char)(mutret_rand(r) % (MR_NOTE_MAX + 1));
    s->vel = (unsigned char)(mutret_rand(r) % 128);
    s->len = (unsigned char)(mutret_rand(r) % 128);
    s->time = (unsigned char)(mutret_rand(r) % 128);
    s->every = (unsigned char)(mutret_rand(r) % MR_EVERIES);
    s->order = (unsigned char)(mutret_rand(r) % 128);
    s->root = (unsigned char)(mutret_rand(r) % 12);
    s->scale = (unsigned char)(mutret_rand(r) % MR_SCALES);
    s->mode = (unsigned char)(mutret_rand(r) % MR_MODES);
    s->keep = (unsigned char)(mutret_rand(r) % MR_KEEPS);
}

/* Every value stays inside the stock ranges, a long run of passes included. */
static void test_ranges(void)
{
    mutret_u32 r, rng;
    int run, pass;
    mutret_seed(&r, 12345);
    mutret_seed(&rng, 777);
    for (run = 0; run < 3000; run++) {
        mutret_settings s;
        mutret_defaults def = { 60, 100, 6 };
        mutret_step snap = random_step(&r), cur = snap, out;
        int step = (int)(mutret_rand(&r) % 64);
        random_settings(&s, &r);
        for (pass = 0; pass < 200; pass++) {
            int changed = mutret_mutate(&s, &rng, step, 1, &snap, &cur, &def, &out);
            CHECK(changed == !mutret_same(&out, &cur), "return value");
            if (out.on) {
                CHECK(out.note >= -1, "note %d", out.note);
                CHECK(out.vel == -1 || (out.vel >= 1 && out.vel <= 127), "vel %d", out.vel);
                CHECK(out.len >= -1 && out.len <= MR_LEN_MAX, "len %d", out.len);
                CHECK(out.micro >= -MR_MICRO_MAX && out.micro <= MR_MICRO_MAX, "micro %d", out.micro);
                if (s.note && out.note >= 0 && (!snap.on || out.note != snap.note))
                    CHECK(in_scale(out.note, s.root, s.scale), "note %d off scale", out.note);
            } else
                CHECK(out.note == -1 && out.vel == -1 && out.len == -1 && out.micro == 0, "empty step holds no fields");
            if ((s.keep == MR_KEEP_BEAT || s.keep == MR_KEEP_BOTH) && (step & 3) == 0 && s.order == 0)
                CHECK(mutret_same(&out, &cur), "a protected beat never changes");
            if ((s.keep == MR_KEEP_TRIGS || s.keep == MR_KEEP_BOTH) && !snap.on)
                CHECK(!out.on, "KEEP TRIGS adds no trig to an empty step");
            cur = out;
        }
    }
}

/* VEL, LEN and micro timing stay within their spread of the snapshot, in both modes. */
static void test_spread(void)
{
    mutret_u32 rng;
    int mode, pass;
    mutret_seed(&rng, 99);
    for (mode = 0; mode < MR_MODES; mode++) {
        mutret_settings s;
        mutret_defaults def = { 60, 100, 6 };
        mutret_step snap = { 1, 60, 100, 20, 0 }, cur = snap, out;
        mutret_defaults_init(&s);
        s.mode = (unsigned char)mode;
        s.amount = 127; s.order = 0; s.trig = 0;
        s.vel = 40; s.len = 64; s.time = 64; s.note = 3; s.scale = 1;
        for (pass = 0; pass < 5000; pass++) {
            mutret_mutate(&s, &rng, 1, 1, &snap, &cur, &def, &out);
            CHECK(out.vel >= 100 - 20 && out.vel <= 100 + 20, "vel %d", out.vel);
            CHECK(out.len >= 20 - 9 && out.len <= 20 + 9, "len %d", out.len);
            CHECK(out.micro >= -12 && out.micro <= 12, "micro %d", out.micro);
            CHECK(out.note >= 55 && out.note <= 65, "note %d (3 C major notes of 60)", out.note);
            cur = out;
        }
    }
}

/* ORDER at 127 returns every step to the snapshot in one pass, with or without chaos. AMOUNT 0 and ORDER 0
 * change nothing. */
static void test_order(void)
{
    mutret_u32 r, rng;
    int run;
    mutret_seed(&r, 4242);
    mutret_seed(&rng, 1);
    for (run = 0; run < 5000; run++) {
        mutret_settings s;
        mutret_defaults def = { 60, 100, 6 };
        mutret_step snap = random_step(&r), cur = random_step(&r), out;
        mutret_defaults_init(&s);
        s.amount = 0; s.order = 127;
        mutret_mutate(&s, &rng, run & 63, 1, &snap, &cur, &def, &out);
        CHECK(mutret_same(&out, &snap), "ORDER 127 returns");
        s.amount = 127; s.trig = 127; s.note = 24; s.vel = 127; s.len = 127; s.time = 127;
        mutret_mutate(&s, &rng, run & 63, 1, &snap, &cur, &def, &out);
        CHECK(mutret_same(&out, &snap), "ORDER 127 returns with every chaos control at its top");
        mutret_defaults_init(&s);
        s.amount = 0; s.order = 0;
        CHECK(!mutret_mutate(&s, &rng, run & 63, 1, &snap, &cur, &def, &out), "AMOUNT 0, ORDER 0 changes nothing");
        s.amount = 127;
        CHECK(!mutret_mutate(&s, &rng, run & 63, 0, &snap, &cur, &def, &out), "no chaos on a pass EVERY skips");
    }
}

/* With ORDER above 0 and AMOUNT 0, a drifted pattern comes back over a few passes. */
static void test_converges(void)
{
    mutret_u32 rng;
    int step, pass, back = 0;
    mutret_seed(&rng, 5);
    for (step = 0; step < 64; step++) {
        mutret_settings s;
        mutret_defaults def = { 60, 100, 6 };
        mutret_step snap = { 1, 60, 100, 10, 0 }, cur = { 1, 67, 70, 30, 9 }, out;
        mutret_defaults_init(&s);
        s.amount = 0; s.order = 40;
        for (pass = 0; pass < 100 && !mutret_same(&cur, &snap); pass++) {
            mutret_mutate(&s, &rng, step, 1, &snap, &cur, &def, &out);
            cur = out;
        }
        back += mutret_same(&cur, &snap);
    }
    CHECK(back == 64, "%d of 64 steps came back within 100 passes", back);
}

int main(void)
{
    test_scale_move();
    test_ranges();
    test_spread();
    test_order();
    test_converges();
    printf("%ld checks, %ld failures\n", checks, failures);
    return failures ? 1 : 0;
}
