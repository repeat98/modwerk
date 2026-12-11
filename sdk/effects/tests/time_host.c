/* SPDX-License-Identifier: MIT */
/* The timing record's readers (sdk/effects/include/fx_time.h) and the tempo glue (FX_INSERT_TEMPO in fx_insert.h) on
 * the host, with the Flanger and the Phaser: built and run by sdk/tests/test_effects.py. Prints "ok" when every check
 * holds; a failed check prints its line.
 *
 * The record as the base writes it: slot 12 CLOCK (tempo120, playing, PLAY count), slot 13 STEP (the 1/16 at the
 * track's speed as machine-frame.c computes it, the NOTE count above it). */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "fx_flanger.h"
#include "fx_phaser.h"
#include "fx_insert.h"

FX_INSERT_TEMPO(flanger)
FX_INSERT_TEMPO(phaser)

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

/* machine-frame.c: the 1X step from the tempo, then a speed's pulses a step (2X .. 1/8X) against 1X's six. */
static const uint32_t PULSES[7] = { 3, 4, 6, 8, 12, 24, 48 };
static const float SPEED[7] = { 2.0f, 1.5f, 1.0f, 0.75f, 0.5f, 0.25f, 0.125f };
static uint32_t step_of(uint32_t tempo120, int speed) { return 86400000u / tempo120 * PULSES[speed] / 6u; }

static int32_t row[16];
static void record(uint32_t tempo120, uint32_t step, uint32_t playing, uint32_t plays, uint32_t notes)
{
    memset(row, 0, sizeof row);
    row[6] = 127 << 8;                               /* the Flanger's SYNC: 1/16 */
    row[8] = 127 << 8;                               /* the Phaser's SYNC: BEAT */
    row[12] = (int32_t)fx_time_clock(tempo120, playing, plays);
    row[13] = (int32_t)fx_time_step(step, notes);
}

static double phaser_hz(const struct fx_phaser *s) { return s->inc * (double)FX_PHASER_FS / 4294967296.0; }
static double flanger_hz(const struct fx_flanger *s) { return s->inc * (double)FX_FLANGER_FS / 4294967296.0; }
/* The phase step a rate in Hz takes: the effects round it to a whole 2^-32 of a cycle a sample, and compute it in
 * floats (24 bits), so a step within one part in 2^22 and one unit of the exact one is right. */
static int phaser_rate_is(const struct fx_phaser *s, double hz)
{
    const double want = hz / FX_PHASER_FS * 4294967296.0;
    return fabs(s->inc - want) <= 1.0 + want / 4194304.0;
}

int main(void)
{
    /* The readers: each field where fx_time.h says it is. */
    record(17400, 12345, 1, 0x7f, 0xab);
    row[12] |= (int32_t)(0x5au << 24);
    CHECK(fx_tempo120(row) == 17400 && fx_playing(row) == 1 && fx_play_count(row) == 0x7f && fx_step_count(row) == 0x5a);
    CHECK(fx_step_samples(row) == 12345 && fx_note_count(row) == 0xab);
    record(17400, 0xffffff, 0, 0x80, 0x100);
    CHECK(fx_playing(row) == 0 && fx_play_count(row) == 0 && fx_step_samples(row) == 0xffffff && fx_note_count(row) == 0);

    /* The speed and the BPM, for every tempo the base sends (30-300 BPM in 1/120 steps) and every speed, from the
     * rounded-down step: always the exact speed. A send's step (1X) gives the project's tempo. */
    int wrong = 0;
    for (uint32_t tempo = 30u * 120u; tempo <= 300u * 120u; ++tempo) {
        for (int speed = 0; speed < 7; ++speed) {
            record(tempo, step_of(tempo, speed), 1, 0, 0);
            const float bpm = fx_time_bpm(row);
            wrong += fx_time_speed(row) != SPEED[speed] || fabs(bpm - tempo / 120.0 * SPEED[speed]) > 1e-6 * bpm;
        }
    }
    CHECK(wrong == 0);
    record(14400, 0, 1, 0, 0);                       /* no step (no machine wire): 1X */
    CHECK(fx_time_speed(row) == 1.0f && fabs(fx_time_bpm(row) - 120.0) < 1e-4);
    record(0, 6000, 0, 0, 0);                        /* no record */
    CHECK(fx_time_bpm(row) == 0.0f && fx_insert_bpm(row) == FX_TIME_FALLBACK_BPM);

    /* The Phaser's BEAT through the glue: one sweep in 2^(5 - SPD/16) quarter notes of the track's tempo. */
    static struct fx_phaser_insert ph;
    const uint32_t tempos[2] = { 90u * 120u, 174u * 120u };
    const int speeds[3] = { 2, 0, 4 };               /* 1X, 2X, 1/2X */
    for (int t = 0; t < 2; ++t) {
        for (int k = 0; k < 3; ++k) {
            const double bpm = tempos[t] / 120.0 * SPEED[speeds[k]];
            for (int d = 0; d < 8; ++d) {
                record(tempos[t], step_of(tempos[t], speeds[k]), 1, 0, 0);
                row[0] = (16 * d + 5) << 8;
                fx_phaser_insert_init(&ph, row);
                const double want = bpm / 60.0 / (32.0 / (1 << d));
                CHECK(phaser_rate_is(&ph.fx, want));
            }
        }
    }
    /* A tempo or speed change reaches a running Phaser in the next block; the NOTE count, PLAY and playing do not. */
    float bus[64] = { 0 };
    record(tempos[0], step_of(tempos[0], 2), 1, 0, 0);
    row[0] = 5 << 8;
    fx_phaser_insert_init(&ph, row);
    const double hz90 = phaser_hz(&ph.fx);
    record(tempos[0], step_of(tempos[0], 0), 1, 0, 0); /* 2X */
    row[0] = 5 << 8;
    fx_phaser_insert(bus, &ph, row);
    CHECK(phaser_rate_is(&ph.fx, 2 * hz90));
    ph.fx.bpm = -1.0f;                               /* a marker: the glue calls fx_phaser_tempo only on a change */
    record(tempos[0], step_of(tempos[0], 0), 0, 9, 77);
    row[0] = 5 << 8;
    fx_phaser_insert(bus, &ph, row);
    CHECK(ph.fx.bpm == -1.0f);
    record(0, 0, 0, 0, 0);                           /* the record vanishes: 120 BPM */
    row[0] = 5 << 8;
    fx_phaser_insert(bus, &ph, row);
    CHECK(ph.fx.bpm == 120.0f && phaser_rate_is(&ph.fx, 120.0 / 60.0 / 32.0));

    /* The Flanger's SYNC 1/16 through the glue: 8 Hz at 120 BPM, in proportion to the track's tempo, which may now
     * be under 30 BPM (1/8X) or over 300 (2X), where the Octatrack module's clamp would have read 120 or 300. */
    static struct fx_flanger_insert fl;
    record(120u * 120u, 6000, 1, 0, 0);
    fx_flanger_insert_init(&fl, row);
    const double hz120 = flanger_hz(&fl.fx);
    CHECK(fabs(hz120 / 8.0 - 1.0) < 1e-3);
    const uint32_t ftempos[3] = { 30u * 120u, 174u * 120u, 300u * 120u };
    for (int t = 0; t < 3; ++t) {
        for (int speed = 0; speed < 7; ++speed) {
            record(ftempos[t], step_of(ftempos[t], speed), 1, 0, 0);
            fx_flanger_insert_init(&fl, row);
            const double bpm = ftempos[t] / 120.0 * SPEED[speed];
            CHECK(fabs(flanger_hz(&fl.fx) / (hz120 * bpm / 120.0) - 1.0) < 1e-4);
        }
    }
    record(0, 0, 0, 0, 0);
    fx_flanger_insert_init(&fl, row);
    CHECK(fl.fx.bpm == 120.0f && fabs(flanger_hz(&fl.fx) / hz120 - 1.0) < 1e-6);
    fx_flanger_tempo(&fl.fx, -5.0f);                 /* not above 0 reads as 120; over 600 as 600 */
    CHECK(fabs(flanger_hz(&fl.fx) / hz120 - 1.0) < 1e-6);
    fx_flanger_tempo(&fl.fx, 900.0f);
    const double hz900 = flanger_hz(&fl.fx);
    fx_flanger_tempo(&fl.fx, 600.0f);
    CHECK(hz900 == flanger_hz(&fl.fx) && fabs(hz900 / (hz120 * 5.0) - 1.0) < 1e-4);

    if (!failed)
        printf("ok\n");
    return failed;
}
