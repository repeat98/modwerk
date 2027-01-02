/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests of SY KEYS (src/sk_dsp.c), the same C as the unit runs, with
 * dsp.h's host model of the EMAC:
 *
 *   tools/run_host_test.sh
 *
 * Prints each measurement and exits 1 on a failure. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sk_dsp.h"
#include "sk_gate.h"

static int failed;
#define CHECK(cond, ...) do { printf("%s  ", (cond) ? "ok  " : "FAIL"); printf(__VA_ARGS__); printf("\n"); if (!(cond)) failed = 1; } while (0)

static const double FS = SK_RATE, Q31v = 2147483648.0;

static double hz(uint32_t inc) { return inc * FS / 4294967296.0; }
static double cents(double a, double b) { return 1200.0 * log2(a / b); }

static struct sk_knobs knobs(int mode, int oct, int det, int port, int rate, int pint, int sub, int type, int midi)
{
    struct sk_knobs k;
    memset(&k, 0, sizeof k);
    k.mode = (uint8_t)mode;
    k.oct = (uint8_t)oct;
    k.det = (uint8_t)det;
    k.port = (uint8_t)port;
    k.rate = (uint8_t)rate;
    k.pint = (uint8_t)pint;
    k.sub = (uint8_t)sub;
    k.type = (uint8_t)type;
    k.track = 0;
    k.ratio = 1 << 28;
    k.midi = midi;
    return k;
}

static void settle(struct sk_voice *v, const struct sk_knobs *k, int blocks)
{
    int32_t blk[SK_FRAMES];
    int i;
    for (i = 0; i < blocks; i++)
        sk_render(v, k, blk);
}

static double peak_of(const int32_t *blk)
{
    double p = 0;
    int i;
    for (i = 0; i < SK_FRAMES; i++) {
        double x = fabs(blk[i] / Q31v);
        if (x > p)
            p = x;
    }
    return p;
}

static double max_step(const int32_t *a, const int32_t *b)
{
    double p = 0;
    int i;
    for (i = 0; i < SK_FRAMES; i++) {
        double d = fabs(a[i] / Q31v - (i ? a[i - 1] / Q31v : b[SK_FRAMES - 1] / Q31v));
        if (d > p)
            p = d;
    }
    return p;
}

int main(void)
{
    struct sk_voice v;
    struct sk_knobs k;
    int32_t blk[SK_FRAMES], prev[SK_FRAMES];
    int i, e;
    double f60;

    printf("SY KEYS host tests\n");

    CHECK(fabs(sk_exp2_q30(0, &e) / 1073741824.0 - 1.0) < 1e-9 && e == 0, "2^0 is 1");
    {
        int ok = 1;
        for (i = -6; i <= 6; i++) {
            int32_t m = sk_exp2_q30(i * (1 << 24), &e);
            double g = ldexp(m / 1073741824.0, e);
            if (fabs(1200.0 * log2(g / ldexp(1.0, i))) > 0.02)
                ok = 0;
        }
        CHECK(ok, "2^x within 0.02 cents over ±6 octaves");
    }

    f60 = hz(sk_osc_inc(1 << 28, 0));
    CHECK(fabs(cents(f60, 261.626)) < 0.05, "note 60 at 8' is %.2f Hz", f60);
    CHECK(fabs(cents(hz(sk_osc_inc(1 << 28, sk_footage(0))), f60 / 4.0)) < 0.1, "32' is two octaves down");
    CHECK(fabs(cents(hz(sk_osc_inc(1 << 28, sk_footage(5))), f60 * 8.0)) < 0.1, "1' is three octaves up");
    CHECK(sk_type_of(2) == 0 && sk_type_of(7) == 0, "TYPE 2-7 read as FREE");
    CHECK(sk_zone(0, 6) == 0 && sk_zone(22, 6) == 1 && sk_zone(86, 6) == 4 && sk_zone(107, 6) == 5,
          "MODE zones POLY UNI URNG PRNG");
    CHECK(sk_zone(48, 6) == 2, "OCT 48 is 8'");
    CHECK(sk_depth(0) == 0 && sk_sub_amt(0) == 0, "PINT 0 and SUB 0 are off");
    CHECK(sk_mode_poly(SK_POLY) && sk_mode_poly(SK_POLY_RING) && !sk_mode_poly(SK_UNI),
          "POLY and PRNG are allocated modes");
    CHECK(sk_mode_ring(SK_UNI_RING) && sk_mode_ring(SK_POLY_RING) && !sk_mode_ring(SK_POLY),
          "URNG and PRNG are ring modes");

    /* UNISON: three oscs at the note */
    sk_held_clear();
    sk_init(&v);
    k = knobs(22, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 0)), f60)) < 0.2, "UNISON osc 0 at the note");
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 1)), hz(sk_osc_inc_now(&v, 0)))) < 0.05, "UNISON osc 1 matches");
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 2)), hz(sk_osc_inc_now(&v, 0)))) < 0.05, "UNISON osc 2 matches");
    CHECK(sk_osc_gain(&v, 0) && sk_osc_gain(&v, 1) && sk_osc_gain(&v, 2), "UNISON three oscs open");

    /* OCTAVE: osc 2 +12 */
    sk_init(&v);
    k = knobs(43, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 2)), 2.0 * hz(sk_osc_inc_now(&v, 0)))) < 0.2, "OCTAVE osc 2 is +12");

    /* FIFTH: osc 2 +7 */
    sk_init(&v);
    k = knobs(65, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 2)), hz(sk_osc_inc_now(&v, 0)) * pow(2.0, 7.0 / 12.0))) < 0.3,
          "FIFTH osc 2 is +7");

    /* POLY one note (replaces MONO): one osc */
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(sk_osc_gain(&v, 0) && !sk_osc_gain(&v, 1) && !sk_osc_gain(&v, 2), "POLY one note is one osc");

    /* POLY 48/52/55, at most 3 HELD reads, counts >8 trusted */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 0, 0, 48);
    sk_held_set(0, 48, 9);
    sk_hit(&v, &k);
    k.midi = 52;
    sk_held_set(0, 52, 1);
    sk_hit(&v, &k);
    k.midi = 55;
    sk_held_set(0, 55, 1);
    sk_hit(&v, &k);
    sk_held_reads = 0;
    settle(&v, &k, 8);
    CHECK(sk_held_reads <= 3 * 8, "POLY render reads at most 3 HELD cells a block (%d / 8 blocks)", sk_held_reads);
    {
        int got48 = 0, got52 = 0, got55 = 0;
        for (i = 0; i < SK_OSC; i++) {
            if (sk_osc_midi(&v, i) == 48)
                got48 = 1;
            if (sk_osc_midi(&v, i) == 52)
                got52 = 1;
            if (sk_osc_midi(&v, i) == 55)
                got55 = 1;
        }
        CHECK(got48 && got52 && got55, "POLY holds 48/52/55 (HELD 9 on 48 still sounding)");
    }

    /* fourth note steals; Off of a live note recovers 48 if still held */
    k.midi = 59;
    sk_held_set(0, 59, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 4);
    {
        int got48 = 0, got59 = 0;
        for (i = 0; i < SK_OSC; i++) {
            if (sk_osc_midi(&v, i) == 48)
                got48 = 1;
            if (sk_osc_midi(&v, i) == 59)
                got59 = 1;
        }
        CHECK(got59 && !got48, "a fourth note steals the oldest (48)");
    }
    sk_held_set(0, 52, 0);
    settle(&v, &k, 8);
    {
        int got48 = 0, got59 = 0;
        for (i = 0; i < SK_OSC; i++) {
            if (sk_osc_midi(&v, i) == 48)
                got48 = 1;
            if (sk_osc_midi(&v, i) == 59)
                got59 = 1;
        }
        CHECK(got48 && got59, "stolen 48 recovers when a slot frees, without a new hit");
    }

    /* click-free fade: Off of one pitch, sample step stays small */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 0, 0, 48);
    sk_held_set(0, 48, 1);
    sk_hit(&v, &k);
    k.midi = 52;
    sk_held_set(0, 52, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 32);
    sk_render(&v, &k, prev);
    sk_held_set(0, 52, 0);
    sk_render(&v, &k, blk);
    CHECK(max_step(blk, prev) < 0.5, "fade on Off: largest step %.3f", max_step(blk, prev));

    /* freeze last chord through AMP decay (HELD all 0) */
    sk_held_set(0, 48, 0);
    settle(&v, &k, 2);
    {
        uint32_t a = sk_osc_inc_now(&v, 0), b = sk_osc_inc_now(&v, 1);
        sk_render(&v, &k, blk);
        CHECK(sk_osc_inc_now(&v, 0) == a && sk_osc_inc_now(&v, 1) == b,
              "freeze keeps last pitches through AMP decay");
        CHECK(peak_of(blk) > 0.01, "freeze still renders into the analogue path");
    }

    /* PORT 0 snaps in POLY; PORT > 0 slews that osc */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 0, 0, 48);
    sk_held_set(0, 48, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 8);
    {
        int slot;
        uint32_t before, after;
        k.midi = 72;
        k.port = 0;
        sk_held_set(0, 72, 1);
        sk_hit(&v, &k);
        sk_render(&v, &k, blk);
        slot = 0;
        for (i = 0; i < SK_OSC; i++)
            if (sk_osc_midi(&v, i) == 72)
                slot = i;
        CHECK(fabs(cents(hz(sk_osc_inc_now(&v, slot)), 2.0 * f60)) < 2.0, "PORT 0 snaps the new osc this block");

        sk_held_clear();
        sk_init(&v);
        k = knobs(0, 48, 0, 100, 0, 0, 0, 0, 48);
        sk_held_set(0, 48, 1);
        sk_hit(&v, &k);
        settle(&v, &k, 8);
        before = 0;
        for (i = 0; i < SK_OSC; i++)
            if (sk_osc_midi(&v, i) == 48)
                before = sk_osc_inc_now(&v, i);
        k.midi = 72;
        sk_held_set(0, 72, 1);
        sk_hit(&v, &k);
        sk_render(&v, &k, blk);
        after = 0;
        for (i = 0; i < SK_OSC; i++)
            if (sk_osc_midi(&v, i) == 72)
                after = sk_osc_inc_now(&v, i);
        CHECK(after != before && fabs(cents(hz(after), 2.0 * f60)) > 20.0,
              "PORT 100 slews: after one block still off the target (%.1f cents)",
              cents(hz(after), 2.0 * f60));
    }

    /* PINT 0: LFO does not move pitch. SUB 0: mix matches no-sub. */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 127, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 8);
    {
        uint32_t a = sk_osc_inc_now(&v, 0);
        settle(&v, &k, 32);
        CHECK(sk_osc_inc_now(&v, 0) == a, "PINT 0: internal LFO does not change pitch");
    }

    /* SYNC resets on hit, not on recover */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 64, 0, 0, 1, 48);     /* triangle SYNC */
    sk_held_set(0, 48, 1);
    sk_hit(&v, &k);
    CHECK(v.lfo == 0x40000000u, "SYNC hit resets triangle LFO to centre");
    k.midi = 52;
    sk_held_set(0, 52, 1);
    sk_hit(&v, &k);
    k.midi = 55;
    sk_held_set(0, 55, 1);
    sk_hit(&v, &k);
    k.midi = 59;
    sk_held_set(0, 59, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 20);
    {
        uint32_t ph = v.lfo;
        sk_held_set(0, 52, 0);
        settle(&v, &k, 8);
        CHECK(v.lfo != 0x40000000u || ph != 0x40000000u, "recover does not force a SYNC reset to centre");
        CHECK(v.lfo != 0, "LFO kept running across stolen recover");
    }

    /* no wrap at full mix */
    sk_held_clear();
    sk_init(&v);
    k = knobs(22, 48, 127, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    {
        double p = 0;
        int wrap = 0;
        for (i = 0; i < 200; i++) {
            sk_render(&v, &k, blk);
            p = fmax(p, peak_of(blk));
            if (peak_of(blk) >= 0.999)
                wrap = 1;
        }
        CHECK(!wrap && p < 0.95, "UNISON DET 127 peaks at %.3f, never wraps", p);
    }

    /* AMP gate: silence after a finished decay estimate */
    {
        struct sk_gate g;
        sk_gate_hit(&g);
        CHECK(sk_gate_block(&g, 1, 0x30000000u, 0x0000007fu), "gate plays while held");
        sk_gate_hit(&g);
        for (i = 0; i < 4; i++)
            sk_gate_block(&g, 0, 0xb0000123u, 0x4000007fu);
        i = 0;
        while (sk_gate_block(&g, 3, 0xb01a7b2du, 0x80u) && i < 10000000)
            i++;
        CHECK(i == (int)sk_gate_blocks(0xb01a7b2du), "decay plays its estimate (%d blocks)", i);
        /* A hold that goes straight to idle (state -1, record 0/0) sends no fall, as SY RAVE's
         * author met on the unit: without the idle check the voice renders on for good. */
        sk_gate_hit(&g);
        i = 0;
        while (i < 1000 && sk_gate_block(&g, i < 40 ? 2 : -1, i < 3 ? 0x30000000u : 0, i < 3 ? 0x7fu : 0))
            i++;
        CHECK(i == 40, "an idle amp after a hold goes quiet at once (%d blocks)", i);
        sk_gate_hit(&g);
        CHECK(sk_gate_block(&g, -1, 0, 0), "the grace after a hit ignores an idle amp");
    }

    /* sequencer POLY with HELD 0 plays one note */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 8);
    CHECK(fabs(cents(hz(sk_osc_inc_now(&v, 0)), f60)) < 0.5, "POLY with HELD 0 plays the sequencer note");
    CHECK(sk_osc_gain(&v, 0) && !sk_osc_gain(&v, 1), "POLY with HELD 0 is one oscillator");

    /* SUB 0: no sub gain. SUB 127 on UNI 60: an octave down. */
    sk_held_clear();
    sk_init(&v);
    k = knobs(22, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(sk_sub_gain(&v) == 0, "SUB 0 leaves the sub silent");
    k.sub = 127;
    settle(&v, &k, 16);
    CHECK(sk_sub_gain(&v) != 0, "SUB 127 opens the sub");
    CHECK(fabs(cents(hz(sk_sub_inc_now(&v)), f60 / 2.0)) < 2.0, "UNI SUB is −12 from the root");
    k.sub = 0;
    settle(&v, &k, 16);
    CHECK(sk_sub_gain(&v) == 0, "SUB 0 after 127 fades the sub out");

    /* POLY SUB follows the lowest allocated note */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 127, 0, 52);
    sk_held_set(0, 52, 1);
    sk_hit(&v, &k);
    k.midi = 48;
    sk_held_set(0, 48, 1);
    sk_hit(&v, &k);
    k.midi = 55;
    sk_held_set(0, 55, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(sk_sub_midi(&v) == 48, "POLY SUB tracks the lowest note (48)");
    CHECK(fabs(cents(hz(sk_sub_inc_now(&v)), hz(sk_osc_inc(1 << 28, sk_midi_oct(48) - (1 << 24))))) < 5.0,
          "POLY SUB is −12 from 48");

    /* SUB glides with the oscillator it doubles: an octave below it in every block */
    {
        static const int modes[4] = { 22, 43, 64, 86 };     /* UNI, OCT, 5TH, URNG */
        double worst = 0;
        int m, b;
        for (m = 0; m < 4; m++) {
            sk_held_clear();
            sk_init(&v);
            k = knobs(modes[m], 48, 0, 100, 0, 0, 127, 0, 48);
            sk_hit(&v, &k);
            settle(&v, &k, 4000);
            k.midi = 72;
            sk_hit(&v, &k);
            for (b = 0; b < 200; b++) {
                double c;
                sk_render(&v, &k, blk);
                c = fabs(cents(hz(sk_sub_inc_now(&v)), hz(sk_osc_inc_now(&v, 0)) / 2.0));
                worst = c > worst ? c : worst;
            }
        }
        CHECK(worst < 2.0, "SUB glides an octave below in UNI, OCT, 5TH and URNG (worst %.1f cents)", worst);

        /* POLY, held notes: the sub stays under the lowest note's own glide */
        worst = 0;
        sk_held_clear();
        sk_init(&v);
        k = knobs(0, 48, 0, 100, 0, 0, 127, 0, 60);
        sk_held_set(0, 60, 1);
        sk_hit(&v, &k);
        settle(&v, &k, 400);
        k.midi = 48;
        sk_held_set(0, 48, 1);
        sk_hit(&v, &k);
        for (b = 0; b < 200; b++) {
            double c;
            int low = 0;
            sk_render(&v, &k, blk);
            for (i = 0; i < SK_OSC; i++)
                if (sk_osc_midi(&v, i) == 48)
                    low = i;
            c = fabs(cents(hz(sk_sub_inc_now(&v)), hz(sk_osc_inc_now(&v, low)) / 2.0));
            worst = c > worst ? c : worst;
        }
        CHECK(worst < 2.0, "POLY SUB glides an octave below its note (worst %.1f cents)", worst);
    }

    /* POLY from the sequencer (HELD 0): the sub follows each new note, not the first */
    sk_held_clear();
    sk_init(&v);
    k = knobs(0, 48, 0, 0, 0, 0, 127, 0, 48);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    k.midi = 60;
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(fabs(cents(hz(sk_sub_inc_now(&v)), f60 / 2.0)) < 2.0,
          "POLY SUB follows a sequencer's second note (%.1f cents off)",
          cents(hz(sk_sub_inc_now(&v)), f60 / 2.0));

    /* URNG: three oscs. PRNG one note: one osc. SK01 86 is zone 4. */
    sk_held_clear();
    sk_init(&v);
    k = knobs(86, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(sk_zone(86, 6) == SK_UNI_RING, "SK01 MODE 86 is UNI RING on V2 (not converted)");
    CHECK(sk_osc_gain(&v, 0) && sk_osc_gain(&v, 1) && sk_osc_gain(&v, 2), "URNG three oscs open");

    sk_held_clear();
    sk_init(&v);
    k = knobs(107, 48, 0, 0, 0, 0, 0, 0, 60);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    CHECK(sk_osc_gain(&v, 0) && !sk_osc_gain(&v, 1), "PRNG one note is one osc");
    k.midi = 64;
    sk_held_set(0, 60, 1);
    sk_held_set(0, 64, 1);
    sk_hit(&v, &k);
    settle(&v, &k, 16);
    {
        int n = 0;
        for (i = 0; i < SK_OSC; i++)
            if (sk_osc_gain(&v, i))
                n++;
        CHECK(n == 2, "PRNG two notes open two oscs");
    }

    printf(failed ? "\nFAILED\n" : "\nall passed\n");
    return failed;
}
