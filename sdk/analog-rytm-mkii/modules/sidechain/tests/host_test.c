// SPDX-License-Identifier: GPL-2.0-or-later
// SIDECHAIN's arithmetic on a computer: cc -I../src host_test.c -o /tmp/sc_test && /tmp/sc_test
#include <stdio.h>
#include <stdlib.h>
#include "dsp.h"

static int fails;
#define CHECK(cond, ...) do { if (!(cond)) { fails++; printf("FAIL %s:%d ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } while (0)

int main(void)
{
    int s, i;

    // Every curve starts at silence on the beat; the ducking ones are back at unity by the beat's end.
    for (s = 0; s < CURVES; s++) {
        CHECK(sc_curve(s, 0) == 0, "%s starts at silence", curve_name[s]);
        if (s == 6) continue;           // SWEL is the reverse
        CHECK(sc_curve(s, 65535 * 2 / 128) < 4000, "%s is still down 2/128 into the beat", curve_name[s]);
        CHECK(sc_curve(s, 65535) == SC_UNITY, "%s ends at unity", curve_name[s]);
    }
    CHECK(sc_curve(6, 0) == 0 && sc_curve(6, 65535 * 7 / 8) > 30000, "SWEL rises over the beat");
    // No jump between neighbouring places bigger than the attack's own (a click), except at a curve's restart.
    for (s = 0; s < CURVES; s++) {
        int last = sc_curve(s, 512), worst = 0;
        for (i = 1024; i < 65536; i += 512) {
            int v = sc_curve(s, (unsigned)i), d = abs(v - last);
            if (s == 7 && i == 32768) d = 0;   // 8TH restarts half way, as on the beat
            if (d > worst) worst = d;
            last = v;
        }
        CHECK(worst < 12000, "%s steps at most %d a 1/128 beat", curve_name[s], worst);
    }
    // DEP: 0 is unity, 127 the curve itself, half way about half way.
    CHECK(sc_gain(0, 0) == SC_UNITY, "DEP 0 leaves unity");
    CHECK(sc_gain(1234, 127) == 1234, "DEP 127 is the curve");
    CHECK(abs(sc_gain(0, 64) - 16384) < 300, "DEP 64 is about half (%d)", sc_gain(0, 64));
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
