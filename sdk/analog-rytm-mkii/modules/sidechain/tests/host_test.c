// SPDX-License-Identifier: GPL-2.0-or-later
// Sidechain Shaper's arithmetic on a computer: cc -I../src host_test.c -o /tmp/sc_test && /tmp/sc_test
#include <stdio.h>
#include <stdlib.h>
#include "dsp.h"

static int fails;
#define CHECK(cond, ...) do { if (!(cond)) { fails++; printf("FAIL %s:%d ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } while (0)

int main(void)
{
    int i;

    unsigned short t[SC_POINTS + 1];
    // The default shape: silence on the beat, a straight ramp to unity half way, unity to the end.
    sc_build(t, 0, 0, 0, 0, 0);
    CHECK(t[0] == 0 && abs(t[32] - 16384) < 300 && t[64] == SC_UNITY && t[127] == SC_UNITY && t[128] == SC_UNITY,
          "default: %d %d %d %d", t[0], t[32], t[64], t[128]);
    CHECK(sc_curve(t, 0) == 0 && sc_curve(t, 65535) == SC_UNITY, "default read: silence on the beat, unity at the end");
    // SHAPE: + stays low then rises steeply, - rises fast then flattens; both still start at silence.
    sc_build(t, 63, 0, 0, 0, 0);
    CHECK(t[0] == 0 && t[32] < 4000 && t[64] == SC_UNITY, "SHAPE +: low half way up the ramp (%d)", t[32]);
    sc_build(t, -64, 0, 0, 0, 0);
    CHECK(t[0] == 0 && t[32] > 28000, "SHAPE -: high half way up the ramp (%d)", t[32]);
    // SYMMETRY: the ramp gets to unity early (-) or late (+).
    sc_build(t, 0, -64, 0, 0, 0);
    CHECK(t[0] == 0 && t[8] == SC_UNITY, "SYMMETRY -: unity by an eighth of the beat");
    sc_build(t, 0, 63, 0, 0, 0);
    CHECK(t[0] == 0 && t[100] < SC_UNITY && t[124] == SC_UNITY, "SYMMETRY +: unity only near the end (%d)", t[100]);
    // SMOOTH: the loop rounded; the beat's jump is gone, and no step is large.
    sc_build(t, 0, 0, 127, 0, 0);
    CHECK(t[0] > 8000 && t[0] < 24000 && t[128] == t[0], "SMOOTH full: the beat half way (%d)", t[0]);
    {
        int worst = 0;
        for (i = 1; i <= SC_POINTS; i++) if (abs(t[i] - t[i - 1]) > worst) worst = abs(t[i] - t[i - 1]);
        CHECK(worst < 2500, "SMOOTH full: largest step %d", worst);
    }
    // OFFSET: the same loop, later; the whole way round is back where it started.
    {
        unsigned short d[SC_POINTS + 1];
        sc_build(d, 0, 0, 0, 0, 0);
        sc_build(t, 0, 0, 0, 30, 0);
        CHECK(t[30] == 0 && t[0] == d[98] && t[128] == t[0], "OFFSET 30: silence 30 points late");
        sc_build(t, 0, 0, 0, 128, 0);
        CHECK(t[0] == 0 && t[128] == SC_UNITY, "OFFSET 128 (PHASE 127) is OFFSET 0");
    }
    // FLIP: H puts the end first (unity on the beat, silence just before the next); V turns it upside down.
    {
        unsigned short d[SC_POINTS + 1];
        sc_build(d, 0, 0, 0, 0, 0);
        sc_build(t, 0, 0, 0, 0, SC_FLIP_H);
        CHECK(t[0] == SC_UNITY && t[96] == d[32] && t[128] == 0, "FLIP H: %d %d %d", t[0], t[96], t[128]);
        sc_build(t, 0, 0, 0, 0, SC_FLIP_V);
        CHECK(t[0] == SC_UNITY && t[64] == 0 && t[128] == 0, "FLIP V: %d %d %d", t[0], t[64], t[128]);
        sc_build(t, 0, 0, 0, 0, SC_FLIP_H | SC_FLIP_V);
        CHECK(t[0] == 0 && t[127] > 28000 && t[128] == SC_UNITY, "FLIP HV: %d %d", t[0], t[128]);
    }
    // RATE: 1/32 is 3 pulses, 1/16 6; four bars 384; the default a quarter.
    CHECK(sc_rate_pulses[0] == 3 && sc_rate_pulses[SC_RATE_QUARTER] == 24 && sc_rate_pulses[SC_RATES - 1] == 384, "rates");
    CHECK(sc_cycle_phase(6, 0, 6) == 0 && abs((int)sc_cycle_phase(3, 0, 6) - 32768) < 4, "1/16 halfway at pulse 3");
    CHECK(abs((int)sc_cycle_phase(192, 0, 384) - 32768) < 4, "four bars halfway at pulse 192");
    // The knobs together never leave 0..unity.
    {
        int sh, sy, sm, of, bad = 0;
        for (sh = -64; sh < 64; sh += 21) for (sy = -64; sy < 64; sy += 21)
            for (sm = 0; sm < 128; sm += 42) for (of = 0; of < 128; of += 37) {
                sc_build(t, sh, sy, sm, of, of & 3);
                for (i = 0; i <= SC_POINTS; i++) bad += t[i] > SC_UNITY;
            }
        CHECK(!bad, "every mix stays in range");
    }
    // MIX: 0 is unity, 127 the shape itself, half way about half way.
    CHECK(sc_gain(0, 0) == SC_UNITY, "MIX 0 leaves unity");
    CHECK(sc_gain(1234, 127) == 1234, "MIX 127 is the shape");
    CHECK(abs(sc_gain(0, 64) - 16384) < 300, "MIX 64 is about half (%d)", sc_gain(0, 64));
    // The tempo: a quarter note of 750 blocks at 120 BPM, 500 at 180.
    CHECK(abs((int)((1u << 24) / sc_phase_step(14400)) - 750) <= 1, "120 BPM: %u", (1u << 24) / sc_phase_step(14400));
    CHECK(abs((int)((1u << 24) / sc_phase_step(21600)) - 500) <= 1, "180 BPM: %u", (1u << 24) / sc_phase_step(21600));
    CHECK(abs((int)((1u << 24) / sc_phase_step(36000)) - 300) <= 1, "300 BPM: %u", (1u << 24) / sc_phase_step(36000));
    // The sequencer: at pulse 24 a beat starts; at 12, half way; whole beats wrap; 0 still to come is the end.
    CHECK(sc_quarter_phase(24, 0) == 0, "pulse 24 reached: %u", sc_quarter_phase(24, 0));
    CHECK(abs((int)sc_quarter_phase(12, 0) - 32768) < 4, "pulse 12: %u", sc_quarter_phase(12, 0));
    CHECK(sc_quarter_phase(25, 0) == sc_quarter_phase(1, 0), "a beat later, the same place");
    CHECK(sc_quarter_phase(0, 450000) > 60000, "before PLAY's first pulse: the beat's end, unity");
    CHECK(sc_quarter_phase(2, 900000) == sc_quarter_phase(1, 0), "a whole pulse to go is the pulse before");
    CHECK(sc_quarter_phase(2, 450000) > sc_quarter_phase(1, 0), "between pulses, further on");
    // The detector: a hit over silence, none for a steady tone, none inside the gap, one after it.
    {
        struct sc_detect d = { 0, 1000 };
        int hits = 0;
        for (i = 0; i < 10; i++) hits += sc_detect_block(&d, 0);
        CHECK(hits == 0, "silence: no hit");
        CHECK(sc_detect_block(&d, 20000) == 1, "a kick over silence is a hit");
        for (i = 0; i < 30; i++) hits += sc_detect_block(&d, 20000);
        CHECK(hits == 0, "a held level is no new hit");
        for (i = 0; i < 200; i++) sc_detect_block(&d, 0);
        CHECK(sc_detect_block(&d, 20000) == 1, "the next kick is");
        CHECK(sc_detect_block(&d, 0) == 0 && sc_detect_block(&d, 30000) == 0, "a second hit inside 30 ms is not");
        for (i = 0; i < 200; i++) sc_detect_block(&d, 0);
        CHECK(sc_detect_block(&d, 400) == 0, "a hit below the floor is not");
    }
    printf("%s (%d failed)\n", fails ? "FAILED" : "ok", fails);
    return fails != 0;
}
