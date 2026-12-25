// SPDX-License-Identifier: GPL-3.0-or-later
// Turing's arithmetic on a computer: cc -I../src host_test.c -o /tmp/turing_test && /tmp/turing_test
#include <stdio.h>
#include <stdlib.h>
#include "turing_core.h"

static int fails;
#define CHECK(cond, ...) do { if (!(cond)) { fails++; printf("FAIL %s:%d ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } while (0)

static int popcount12(unsigned m) { int n = 0; while (m) { n += m & 1; m >>= 1; } return n; }

int main(void)
{
    int i, len;
    uint32_t rng = 12345;

    // LOCK's chances: random every step at 0, never at 64, an inversion every step at 127.
    CHECK(turing_chance(0) == 65536 && turing_chance(64) == 0 && turing_chance(127) == 65536, "chance ends");
    CHECK(turing_chance(32) == 32768, "LCK 32 is half (%u)", turing_chance(32));

    // Frozen: the low LEN bits come round again after LEN steps, for every length.
    for (len = TURING_LEN_MIN; len <= TURING_LEN_MAX; len++) {
        uint16_t start = 0xb5a3, reg = start;
        unsigned mask = (1u << len) - 1u;
        for (i = 0; i < len; i++) reg = turing_step(reg, len, TURING_LCK_FROZEN, &rng);
        CHECK((reg & mask) == (start & mask), "frozen LEN %d loops (%04x vs %04x)", len, reg & mask, start & mask);
    }

    // LCK 127: each pass comes back inverted, so the loop is twice as long.
    for (len = TURING_LEN_MIN; len <= TURING_LEN_MAX; len++) {
        uint16_t start = 0x3c5a, reg = start;
        unsigned mask = (1u << len) - 1u;
        for (i = 0; i < len; i++) reg = turing_step(reg, len, 127, &rng);
        CHECK((reg & mask) == (~start & mask), "LCK 127 LEN %d inverts after one pass", len);
        for (i = 0; i < len; i++) reg = turing_step(reg, len, 127, &rng);
        CHECK((reg & mask) == (start & mask), "LCK 127 LEN %d back after two passes", len);
    }

    // LCK 0: the register changes; over many steps the new bits are about half ones.
    {
        uint16_t reg = 0;
        int ones = 0, n = 20000;
        for (i = 0; i < n; i++) { reg = turing_step(reg, 16, 0, &rng); ones += reg & 1; }
        CHECK(ones > n * 45 / 100 && ones < n * 55 / 100, "LCK 0 ones %d of %d", ones, n);
    }

    // Values and offsets: the low byte around 128; full depth reaches half the range each way.
    CHECK(turing_value(0x0000) == -128 && turing_value(0x00ff) == 127 && turing_value(0xff80) == 0, "value");
    CHECK(turing_offset(0x00ff, 63) == 62 && turing_offset(0x0000, 63) == -63 && turing_offset(0x0000, -64) == 64,
          "offset ends %d %d %d", turing_offset(0x00ff, 63), turing_offset(0x0000, 63), turing_offset(0x0000, -64));
    CHECK(turing_offset(0x0080, 63) == 0 && turing_offset(0x00ff, 0) == 0, "offset zero");
    CHECK(turing_semitones(0x0000, -64) == 24 && turing_semitones(0x0000, 64) == -24, "two octaves at full depth");

    // Flip: one key, one bit; keys outside 0..15 change nothing.
    CHECK(turing_flip(0x0000, 3) == 0x0008 && turing_flip(0x0008, 3) == 0 && turing_flip(0x1234, 16) == 0x1234, "flip");

    // Bake's preview: a frozen loop repeats every LEN steps.
    {
        uint16_t out[64];
        turing_preview(0xa5c3, 5, 10, 64, out);   // LCK 10 is random, but bake writes the loop as frozen
        for (i = 5; i < 64; i++) CHECK((out[i] & 0x1f) == (out[i - 5] & 0x1f), "preview loops at step %d", i);
    }

    // Scales: seven notes for the modes, the right counts for the others, the root always in.
    for (i = 0; i < TURING_SCALES; i++) CHECK(turing_scale_masks[i] & 1u, "scale %d holds its root", i);
    for (i = 0; i < 7; i++) CHECK(popcount12(turing_scale_masks[i]) == 7, "mode %d has seven notes", i);
    CHECK(popcount12(turing_scale_masks[7]) == 5 && popcount12(turing_scale_masks[11]) == 6 && popcount12(turing_scale_masks[13]) == 9,
          "pentatonic 5, whole tone 6, combo minor 9");
    // C Ionian: a C# moves up to D, an F# up to G; D minor pentatonic keeps D, F, G, A, C.
    CHECK(turing_snap(1, 0, 0, 0) == 2 && turing_snap(6, 0, 0, 0) == 7 && turing_snap(4, 0, 0, 0) == 4, "C Ionian");
    CHECK(turing_snap(-1, 0, 0, 0) == -1, "B is in C Ionian");
    // From D: D# falls back to D (up to E is not in), E moves up to F.
    CHECK(turing_snap(0, 2, 7, 2) == 0 && turing_snap(1, 2, 7, 2) == 0 && turing_snap(2, 2, 7, 2) == 3, "D minor pentatonic");
    CHECK(turing_snap(5, 0, 0xff, 0) == 5, "CHROMATIC keeps every semitone");

    printf(fails ? "%d failures\n" : "all passed\n", fails);
    return fails != 0;
}
