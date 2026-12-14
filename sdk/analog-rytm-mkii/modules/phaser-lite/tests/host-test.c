// SPDX-License-Identifier: GPL-3.0-or-later
// PHASER LITE host checks: the source built for the host with the base's tables, run by tests/run.sh under
// -fsanitize=undefined (a stage product past 32 bits, a bad shift or an index out of range stops it).
//   1. the sine LFO against sin() over the whole cycle;
//   2. 300,000 blocks of random settings over full-scale and quiet signals, 4POLE flipped often: output in range;
//   3. silence after the send stops, both pole settings, RES at both ends;
//   4. WIDTH 0: both sides the same; WIDTH 127: left + right is the send (no phasing in mono);
//   5. the 4POLE fade: no step on a steady sine larger than the sine's own.
// Exit status 0 when every check passes.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include "modwerk/fx.h"
#include "fx-tables.h"
#include "../src/phaser_lite.c"

int mw_fx_tempo(void) { return 120 * 120; }
const struct mw_fx_clock *mw_fx_clock(void) { return 0; }

static unsigned rs = 12345;
static unsigned rnd(void) { rs = rs * 1664525u + 1013904223u; return rs >> 8; }
static int failed;
static void check(int ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); failed |= !ok; }

// 0 full-scale noise, 1 +-65535 squares, 2 silence, 3 clicks, 4 quiet noise
static void input(int *x, int kind, int b)
{
    int f;
    for (f = 0; f < 16; f++) {
        int n = b * 16 + f;
        x[f] = kind == 0 ? (int)(rnd() % 131071) - 65535 : kind == 1 ? (((n / 30) & 1) ? 65535 : -65535)
             : kind == 2 ? 0 : kind == 3 ? ((n % 400 < 20) ? (int)(rnd() % 131071) - 65535 : 0)
             : (int)(rnd() % 8001) - 4000;
    }
}

int main(void)
{
    const struct mw_fx *fx = &phaser_lite_fx;
    int x[16], L[16], R[16], b, f, k;
    char line[160];

    {   // 1
        double emax = 0;
        unsigned long p;
        for (p = 0; p < (1ul << 32); p += 4099) {
            double d = fabs(lfo((unsigned)p) - 32767 * sin(2 * M_PI * p / 4294967296.0));
            if (d > emax) emax = d;
        }
        snprintf(line, sizeof line, "sine LFO: largest error %.1f of 32767 (limit 8)", emax);
        check(emax <= 8, line);
    }
    {   // 2
        unsigned char p[8] = { 0 };
        int maxabs = 0, kind = 0;
        fx->reset(0);
        for (b = 0; b < 300000; b++) {
            if (b % 97 == 0) {
                for (k = 0; k < 4; k++) p[k] = rnd() % 128;
                p[4] = rnd() & 1;
                p[5] = rnd() % 128;
                if (b % 997 == 0) { for (k = 0; k < 4; k++) p[k] = (rnd() & 1) ? 127 : 0; p[5] = (rnd() & 1) ? 127 : 0; }
                kind = rnd() % 5;
            }
            if (b % 13 == 0 && rnd() % 4 == 0) p[4] ^= 1;
            input(x, kind, b);
            fx->render(x, L, R, p, 0);
            for (f = 0; f < 16; f++) {
                if (abs(L[f]) > maxabs) maxabs = abs(L[f]);
                if (abs(R[f]) > maxabs) maxabs = abs(R[f]);
            }
        }
        snprintf(line, sizeof line, "300000 blocks of random settings: largest output %d (limit 65535)", maxabs);
        check(maxabs <= 65535, line);
    }
    {   // 3
        int pole, res;
        for (pole = 0; pole < 2; pole++)
            for (res = 0; res <= 127; res += 127) {
                unsigned char q[8] = { 80, (unsigned char)res, 50, 127, (unsigned char)pole, 127, 0, 0 };
                int tail = 0;
                fx->reset(0);
                for (b = 0; b < 24000; b++) { input(x, 1, b); fx->render(x, L, R, q, 0); }
                for (b = 0; b < 1500; b++) { input(x, 0, b); fx->render(x, L, R, q, 0); }
                for (b = 0; b < 1500; b++) {
                    input(x, 2, b); fx->render(x, L, R, q, 0);
                    if (b >= 750) for (f = 0; f < 16; f++) { if (abs(L[f]) > tail) tail = abs(L[f]); if (abs(R[f]) > tail) tail = abs(R[f]); }
                }
                snprintf(line, sizeof line, "%dP RES %3d: after 0.5 s of silence largest sample %d (limit 16, -72 dBFS)", pole ? 4 : 2, res, tail);
                check(tail <= 16, line);
            }
    }
    {   // 4
        unsigned char q[8] = { 80, 64, 50, 80, 1, 0, 0, 0 };
        int same = 0, mono = 0;
        fx->reset(0);
        for (b = 0; b < 20000; b++) {
            q[5] = 0;
            input(x, 0, b); fx->render(x, L, R, q, 0);
            for (f = 0; f < 16; f++) same += L[f] != R[f];
        }
        check(same == 0, "WIDTH 0: left and right the same");
        q[5] = 127;
        for (b = 0; b < 20000; b++) {
            input(x, 0, b); fx->render(x, L, R, q, 0);
            for (f = 0; f < 16; f++) mono += L[f] + R[f] != 2 * (x[f] >> 1);
        }
        check(mono == 0, "WIDTH 127: left + right is the send");
    }
    {   // 5
        unsigned char q[8] = { 80, 64, 20, 80, 1, 0, 0, 0 };
        int prev = 0, jflip = 0, jrest = 0;
        fx->reset(0);
        for (b = 0; b < 12000; b++) {
            if (b >= 1000 && b % 250 == 0) q[4] ^= 1;
            for (f = 0; f < 16; f++) x[f] = (int)(32767 * sin(2 * M_PI * 200 * (b * 16 + f) / 24000.0));
            fx->render(x, L, R, q, 0);
            for (f = 0; f < 16; f++) {
                int j = abs(L[f] - prev);
                prev = L[f];
                if (b < 1000) continue;
                if (b % 250 < 4) { if (j > jflip) jflip = j; } else if (j > jrest) jrest = j;
            }
        }
        snprintf(line, sizeof line, "4POLE fade on a 200 Hz sine: largest step %d after a flip, %d elsewhere (limit 1.25x)", jflip, jrest);
        check(jflip * 4 <= jrest * 5, line);
    }
    printf(failed ? "FAILED\n" : "all passed\n");
    return failed;
}
