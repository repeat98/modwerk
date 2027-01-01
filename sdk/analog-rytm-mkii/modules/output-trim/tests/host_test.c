// SPDX-License-Identifier: GPL-3.0-or-later
// Output Trim's audio block on a computer, against a model of the board: the converter words a block reads carry the
// level words sent four blocks before. From the module's folder:
//   cc -O1 -Wall -Wextra -fsanitize=undefined -DMW_DSP_HOST -I../../../machines/analog-rytm-mkii/include -Isrc \
//      tests/host_test.c -lm -o /tmp/ot_test && /tmp/ot_test
// It shows the arithmetic is right if that model is; only a unit shows the model is.
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "trim.h"

static int fails;
#define CHECK(c, ...) do { if (!(c)) { fails++; printf("FAIL %d: ", __LINE__); printf(__VA_ARGS__); puts(""); } } while (0)

// A slot's share of MAIN: two read hot, by 0.85 and 0.53 dB.
#define MAIN_SHARE(slot) (11190 / 32768.0 * pow(10, ((slot) == 5 ? -0.85 : (slot) == 6 ? -0.53 : 0) / 20))
static const int32_t slots[8] = { 0, 3, 1, 4, 6, 5, 7, 2 };
static const uint8_t off_bit[8] = { 3, 2, 1, 0, 4, 5, 6, 7 };
static int32_t rx[32 * 12], pre[32 * 16], gain[32], clean[8][32];
static uint16_t left[8], right[8], sent[4][8];
static uint8_t off, want[8];
static int32_t held;                    // OS 1.74's audio hold: the hook runs, the levels and the mask stay as they were
static int dsend[64], rsend[64], dbase[64], rbase[64];
static struct ot_state st;
static unsigned blk;
static const struct ot_io io = { rx, pre, left, right, &off, slots, gain, &held };
#define LEVEL_L 20000
#define LEVEL_R 10000

static int returns;
static int32_t ret(int at, int p) { return (int32_t)((unsigned)(at * 7919 + p * 104729) & 0xffffff); }

// One block; amp is each voice's peak at its untrimmed level.
static void block(double amp, uint8_t stock_off)
{
    int p, n, s;
    memset(rx, 0, sizeof rx);
    for (n = 0; n < 512; n++) pre[n] = returns && (n & 15) < 4 ? ret(blk * 32 + n / 16, n & 15) : 0;
    memset(dsend, 0, sizeof dsend);
    memset(rsend, 0, sizeof rsend);
    for (p = 0; p < 8; p++) {
        double g = blk < 4 ? 1 : pow(sent[blk & 3][p] / (double)LEVEL_L, 1.0705);     // as measured on a unit
        if (!held) {
            left[p] = LEVEL_L;
            right[p] = LEVEL_R;
        }
        for (n = 0; n < 32; n++) {
            double x = amp * sin((blk * 32 + n) * (0.02 + 0.013 * p)) * 2147483647.0;
            clean[p][n] = (int32_t)x;
            rx[n * 12 + 2 + slots[p]] = (int32_t)(x * g) & ~0xff;   // a 24-bit converter
        }
    }
    if (!held) off = stock_off;
    for (n = 0; n < 32; n++)            // stock's send mixer, from the voices as they came back
        for (s = 0; s < 8; s++) {
            int32_t y = rx[n * 12 + 2 + s];
            dsend[n * 2] += qmul(y, gain[s * 2]);
            dsend[n * 2 + 1] += qmul(y, gain[s * 2 + 1]);
            rsend[n * 2] += qmul(y, gain[16 + s * 2]);
            rsend[n * 2 + 1] += qmul(y, gain[16 + s * 2 + 1]);
        }
    memcpy(dbase, dsend, sizeof dsend);
    memcpy(rbase, rsend, sizeof rsend);
    ot_block(&st, &io, want, dsend, rsend);
    memcpy(sent[blk & 3], left, sizeof left);
    blk++;
}

static void reset(void)
{
    memset(&st, 0, sizeof st);
    memset(ot_returns, 0, sizeof ot_returns);
    memset(want, 0, sizeof want);
    blk = 0;
    held = 0;
}

static int s24(int32_t w) { return (int32_t)((uint32_t)w << 8) / 256; }

// The largest error of the voices, the sends and the main sum against the untrimmed ones, of full scale.
static double worst(uint8_t stock_off)
{
    double e = 0;
    int p, n;
    for (n = 0; n < 32; n++) {
        double dl = 0, rr = 0, ml = 0, mr = 0;
        for (p = 0; p < 8; p++) {
            double x = clean[p][n], c = MAIN_SHARE(slots[p]);
            e = fmax(e, fabs(rx[n * 12 + 2 + slots[p]] - x) / 2147483648.0);
            dl += x * gain[slots[p] * 2] / 2147483648.0;
            rr += x * gain[16 + slots[p] * 2 + 1] / 2147483648.0;
            if (!(stock_off >> off_bit[p] & 1)) {
                ml += x * c * 2 / 3;
                mr += x * c / 3;
            }
        }
        e = fmax(e, fabs(dsend[n * 2] - dl) / 2147483648.0);
        e = fmax(e, fabs(rsend[n * 2 + 1] - rr) / 2147483648.0);
        e = fmax(e, fabs(s24(pre[n * 16]) * 256.0 + ml) / 2147483648.0);
        e = fmax(e, fabs(s24(pre[n * 16 + 1]) * 256.0 + mr) / 2147483648.0);
    }
    return e;
}

int main(void)
{
    int i, p, n;
    double e, moving = 0;

    for (i = 0; i < 32; i++) gain[i] = 0x08000000 + i * 0x00100000;

    for (i = 0; i <= OT_STEPS; i++) {   // the tables, and every place between two steps
        CHECK(fabs(ot_part(i * 256) / 32768.0 - pow(10, -i / 40.0)) < 2e-5, "part %d", i);
        CHECK(fabs(pow(ot_cut(i * 256) / 32768.0, 1.0705) - pow(10, -i / 40.0)) < 4e-5, "cut %d", i);
        CHECK(fabs(ot_up(i * 256) / 536870912.0 / pow(10, i / 40.0) - 1) < 1e-6, "up %d", i);
    }
    for (i = 0; i < OT_STEPS * 256; i++)
        CHECK(fabs(20 * log10(pow(ot_cut(i) / 32768.0, 1.0705) * ot_up(i) / 536870912.0)) < 0.01, "cut and up at %d do not cancel", i);

    reset();                            // 0 dB: nothing written
    for (i = 0; i < 8; i++) block(0.1, 0x10);
    CHECK(off == 0x10 && left[0] == LEVEL_L && !memcmp(dsend, dbase, sizeof dsend) && !memcmp(rsend, rbase, sizeof rsend),
          "0 dB touches the routing, a level or a send");
    for (n = 0; n < 512; n++) CHECK(!pre[n], "0 dB writes PRE");

    reset();                            // BD at -12 dB, CH/OH at -3 dB: moving, then settled
    want[0] = 24;
    want[4] = 6;
    for (i = 0; i < 160; i++) {
        block(0.1, 0);
        e = worst(0);
        moving = fmax(moving, e);
        CHECK(off == 0xff, "a voice left on the analog bus at block %d", i);
    }
    printf("while the trims move: worst error %.1f dB of full scale; settled: %.1f\n", 20 * log10(moving), 20 * log10(e));
    CHECK(fabs(1.0705 * 20 * log10(left[0] / (double)LEVEL_L) + 12) < 0.02, "BD's output %.2f dB", 1.0705 * 20 * log10(left[0] / (double)LEVEL_L));
    CHECK(fabs(1.0705 * 20 * log10(right[4] / (double)LEVEL_R) + 3) < 0.02, "CH/OH's output");
    for (p = 0; p < 8; p++) if (p != 0 && p != 4) CHECK(left[p] == LEVEL_L && right[p] == LEVEL_R, "voice %d moved too", p);
    CHECK(e < 1e-4 && moving < 1e-4, "main, sends or voices off by %g, %g moving", e, moving);

    memset(want, 0, sizeof want);       // back to 0 dB: stock's routing again, no error on the way
    for (i = 0; i < 160 && (block(0.1, 0), st.routed); i++) CHECK(worst(0) < 1e-4, "on the way back, block %d", i);
    CHECK(!st.routed && off == 0 && left[0] == LEVEL_L, "not back on stock's routing after %d blocks", i);

    reset();                            // ROUTE TO MAIN off for BD: out of the sum, still trimmed
    want[0] = 24;
    for (i = 0; i < 160; i++) block(0.1, 1 << 3);
    CHECK(worst(1 << 3) < 1e-4, "ROUTE TO MAIN off is not kept");

    reset();                            // every trim down and every voice near full scale: clamps, never wraps
    memset(want, 24, sizeof want);
    for (i = 0; i < 160; i++) {
        block(0.98, 0);
        for (n = 0; n < 32; n++) {
            double m = 0;
            for (p = 0; p < 8; p++) m += clean[p][n] / 2147483648.0 * MAIN_SHARE(slots[p]) * 2 / 3;
            m = m > 1 ? 1 : m < -1 ? -1 : m;
            CHECK(fabs(s24(pre[n * 16]) / 8388608.0 + m) < 2e-3, "loud: %g for %g", -s24(pre[n * 16]) / 8388608.0, m);
        }
    }
    reset();                            // a hold: no level trimmed twice, no voice lost from MAIN
    want[0] = 24;
    for (i = 0; i < 160; i++) block(0.1, 1 << 2);
    held = 1;
    for (i = 0; i < 400; i++) {
        block(0.1, 1 << 2);
        CHECK(fabs(1.0705 * 20 * log10((left[0] + 1e-9) / (double)LEVEL_L) + 12) < 0.02, "held block %d: BD's output %d", i, left[0]);
        CHECK(worst(1 << 2) < 1e-4, "held block %d: off by %g", i, worst(1 << 2));
        if (fails) break;
    }
    want[0] = 0;                        // back to 0 dB inside the hold: stock's own words return
    for (i = 0; i < 160; i++) block(0.1, 1 << 2);
    CHECK(!st.routed && off == 1 << 2 && left[0] == LEVEL_L && right[0] == LEVEL_R, "a hold keeps the trimmed words");
    want[0] = 24;                       // and down again inside it, then out of it
    for (i = 0; i < 160; i++) { block(0.1, 1 << 2); CHECK(worst(1 << 2) < 1e-4, "trimmed inside a hold, block %d", i); }
    held = 0;
    for (i = 0; i < 160; i++) { block(0.1, 1 << 2); CHECK(worst(1 << 2) < 1e-4, "after the hold, block %d", i); }

    reset();                            // the effect returns: as they came at 0 dB, OT_LATE frames later with a trim on
    returns = 1;
    for (i = 0; i < 400; i++) {
        want[0] = i / 100 & 1 ? 24 : 0;
        block(0, 0);
        for (n = 0; n < 32; n++)
            for (p = 0; p < 4; p++) {
                int at = (blk - 1) * 32 + n - (st.routed ? 124 : 0), w = p < 2 ? s24(pre[n * 16 + p]) : pre[n * 16 + p];
                CHECK(w == (at < 0 ? 0 : (p < 2 ? s24(ret(at, p)) : ret(at, p))), "return %d of block %d, frame %d", p, i, n);
            }
        if (fails) break;
    }
    returns = 0;

    printf(fails ? "%d FAILED\n" : "all passed\n", fails);
    return fails != 0;
}
