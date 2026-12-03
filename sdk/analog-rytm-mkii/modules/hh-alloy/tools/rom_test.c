/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests of HH ALLOY's voice (src/ha_rom.c), the same C as the unit runs, with dsp.h's
 * host model of the EMAC. tools/run_host_test.sh builds and runs it. Prints each
 * measurement and exits 1 on a failure. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ha_rom.h"
#include "ha_rom_table.h"

static int failed;
#define CHECK(cond, ...) do { printf("%s  ", (cond) ? "ok  " : "FAIL"); printf(__VA_ARGS__); printf("\n"); if (!(cond)) failed = 1; } while (0)

static const double FS = 48000, Q31 = 2147483648.0;
#define LEN 48000
static double buf[LEN], buf2[LEN];

static struct ha_rom_knobs defaults(void)
{
    struct ha_rom_knobs k = { 64, 127, 64, 64, 100 };
    return k;
}

/* one hit from a fresh voice, n samples */
static void render(const struct ha_rom_knobs *k, int n, double *out)
{
    struct ha_rom_voice v;
    int32_t blk[HA_ROM_FRAMES];
    memset(&v, 0, sizeof v);
    ha_rom_hit(&v, k);
    for (int i = 0; i < n; i += HA_ROM_FRAMES) {
        ha_rom_render(&v, k, blk);
        for (int j = 0; j < HA_ROM_FRAMES && i + j < n; j++)
            out[i + j] = blk[j] / Q31;
    }
}

static double rms(const double *x, int a, int b)
{
    double s = 0;
    for (int i = a; i < b; i++)
        s += x[i] * x[i];
    return sqrt(s / (b - a));
}

static double peak(const double *x, int a, int b)
{
    double p = 0;
    for (int i = a; i < b; i++)
        p = fmax(p, fabs(x[i]));
    return p;
}

static double db(double x) { return 20 * log10(x + 1e-30); }

/* the table's own rms over the output's samples a..b at TUN 64 (two output samples a
 * table sample less a third) */
static double table_rms(int a, int b)
{
    double s = 0;
    int ta = a * 2 / 3, tb = b * 2 / 3;
    for (int i = ta; i < tb; i++)
        s += (double)ha_rom[i] * ha_rom[i];
    return sqrt(s / (tb - ta)) / 128.0;
}

/* the last sample that is not 0 */
static int last_sound(const double *x, int n)
{
    for (int i = n - 1; i >= 0; i--)
        if (x[i] != 0)
            return i;
    return -1;
}

int main(void)
{
    /* the table and its rate */
    {
        CHECK(HA_ROM_RATE == 32000 && HA_ROM_LEN == 16000, "the table: %d samples at %d Hz (500 ms)", HA_ROM_LEN, HA_ROM_RATE);
        int bad = 0;
        for (int i = 0; i <= HA_ROM_LEN; i++)
            bad += ha_rom[i] % 4 != 0;
        CHECK(bad == 0, "every table sample is a 6-bit value (a multiple of 4 in a byte): %d are not", bad);
        double s0 = ha_rom_step(ha_rom_tune(64)) / 65536.0;
        double s1 = ha_rom_step(ha_rom_tune(127)) / 65536.0;
        double sl = ha_rom_step(ha_rom_tune(0)) / 65536.0;
        CHECK(fabs(s0 - 2.0 / 3) < 1e-4, "TUN 64 reads the table at 32 kHz: %.5f of a table sample an output sample", s0);
        CHECK(fabs(1200 * log2(s1 / s0) - 750) < 15 && fabs(1200 * log2(s0 / sl) - 750) < 15,
              "TUN 0 and 127 move it %.0f and %.0f cents (+-0.625 octave)", 1200 * log2(sl / s0), 1200 * log2(s1 / s0));
    }

    /* DEC 127: the VCA stays open, the hit plays as recorded */
    {
        struct ha_rom_knobs k = defaults();
        k.velocity = 127;
        k.stk = 64;
        render(&k, LEN, buf);
        double g0 = rms(buf, 4800, 9600) / table_rms(4800, 9600);
        double g1 = rms(buf, 19200, 22080) / table_rms(19200, 22080);
        CHECK(fabs(db(g1 / g0)) < 1.5, "DEC 127 follows the table's own fall: gain %.2f dB from 100 ms to 400 ms", db(g1 / g0));
        int end = last_sound(buf, LEN);
        CHECK(end >= 23500 && end < 24000, "the hit ends with the table, at %.1f ms (500)", end / 48.0);
    }

    /* the end fades: no click when the table runs out */
    {
        struct ha_rom_knobs k = defaults();
        k.velocity = 127;
        render(&k, LEN, buf);
        double step = 0;
        for (int i = 24000 - 1536; i < 24001; i++)
            step = fmax(step, fabs(buf[i] - buf[i - 1]));
        CHECK(step < 0.03, "the last 32 ms step at most %.4f a sample (the hit peaks %.3f)", step, peak(buf, 0, LEN));
        CHECK(rms(buf, 24000 - 96, 24000) < rms(buf, 24000 - 1536, 24000 - 1440) * 0.2,
              "the last 2 ms are 14 dB or more under the fade's start (%.1f dB)",
              db(rms(buf, 24000 - 96, 24000) / rms(buf, 24000 - 1536, 24000 - 1440)));
    }

    /* DEC closes it: DEC 0 falls 60 dB in about 132 ms */
    {
        struct ha_rom_knobs k = defaults();
        k.dec = 0;
        render(&k, LEN, buf);
        CHECK(db(peak(buf, (int)(0.3 * FS), LEN)) < -90, "DEC 0 is under -90 dB after 300 ms (%.0f dB)", db(peak(buf, (int)(0.3 * FS), LEN)));
        k.dec = 64;
        render(&k, LEN, buf2);
        CHECK(rms(buf2, 9600, 14400) > rms(buf, 9600, 14400) * 10, "DEC 64 rings longer than DEC 0 (200 to 300 ms: %.0f dB more)",
              db(rms(buf2, 9600, 14400) / rms(buf, 9600, 14400)));
    }

    /* DEC is taken at the hit: a change after it leaves the tail as it was */
    {
        struct ha_rom_knobs k = defaults();
        k.dec = 90;
        render(&k, LEN / 2, buf);
        struct ha_rom_voice v;
        int32_t blk[HA_ROM_FRAMES];
        memset(&v, 0, sizeof v);
        ha_rom_hit(&v, &k);
        for (int i = 0; i < LEN / 2; i += HA_ROM_FRAMES) {
            if (i == HA_ROM_FRAMES * 4)
                k.dec = 0;
            ha_rom_render(&v, &k, blk);
            for (int j = 0; j < HA_ROM_FRAMES; j++)
                buf2[i + j] = blk[j] / Q31;
        }
        CHECK(fabs(rms(buf, 4800, 24000) - rms(buf2, 4800, 24000)) < 1e-9, "a DEC change after the hit leaves its tail as it was");
    }

    /* STK: the first 6 ms */
    {
        struct ha_rom_knobs k = defaults();
        render(&k, 4800, buf);
        k.stk = 127;
        render(&k, 4800, buf2);
        double up = rms(buf2, 0, 192) / rms(buf, 0, 192);
        CHECK(db(up) > 3, "STK 127's first 4 ms are %.1f dB over STK 64's", db(up));
        CHECK(fabs(rms(buf, 480, 4800) - rms(buf2, 480, 4800)) < 1e-6, "after 10 ms STK changes nothing");
        k.stk = 0;
        render(&k, 4800, buf2);
        CHECK(rms(buf2, 0, 96) < rms(buf, 0, 96) * 0.4, "STK 0 takes the first 2 ms down %.1f dB", db(rms(buf2, 0, 96) / rms(buf, 0, 96)));
    }

    /* COL tilts the spectrum: 0 darker, 127 brighter, 64 as recorded */
    {
        struct ha_rom_knobs k = defaults();
        double c[3];
        int cols[3] = { 0, 64, 127 };
        for (int t = 0; t < 3; t++) {
            k.col = (uint8_t)cols[t];
            render(&k, 9600, buf);
            /* the share of the energy in the sample-to-sample difference: a brightness */
            double d = 0, e = 0;
            for (int i = 1; i < 9600; i++) {
                d += (buf[i] - buf[i - 1]) * (buf[i] - buf[i - 1]);
                e += buf[i] * buf[i];
            }
            c[t] = d / e;
        }
        CHECK(c[0] < c[1] && c[1] < c[2], "COL 0, 64, 127 brighten it (%.3f, %.3f, %.3f)", c[0], c[1], c[2]);
    }

    /* velocity */
    {
        struct ha_rom_knobs k = defaults();
        k.velocity = 127;
        render(&k, 9600, buf);
        k.velocity = 30;
        render(&k, 9600, buf2);
        CHECK(rms(buf, 480, 9600) > rms(buf2, 480, 9600) * 2, "velocity 127 is %.1f dB over velocity 30", db(rms(buf, 480, 9600) / rms(buf2, 480, 9600)));
    }

    /* levels: under full scale at the defaults, no wrap anywhere */
    {
        struct ha_rom_knobs k = defaults();
        k.velocity = 127;
        render(&k, LEN, buf);
        CHECK(peak(buf, 0, LEN) < 0.9, "the defaults at velocity 127 peak at %.3f", peak(buf, 0, LEN));
        int tuns[3] = { 0, 64, 127 }, wraps = 0;
        double worst = 0;
        for (int t = 0; t < 3; t++)
            for (int c = 0; c <= 127; c += 127) {
                k.tun = (uint8_t)tuns[t];
                k.col = (uint8_t)c;
                k.stk = 127;
                render(&k, LEN, buf);
                worst = fmax(worst, peak(buf, 0, LEN));
                for (int i = 1; i < LEN; i++)
                    wraps += fabs(buf[i] - buf[i - 1]) > 1.5;
            }
        CHECK(wraps == 0 && worst <= 1.0, "every knob at its ends: no wrap (%d), peak %.3f", wraps, worst);
        k = defaults();
        render(&k, LEN, buf);
        double mean = 0;
        for (int i = 0; i < LEN; i++)
            mean += buf[i];
        /* the hit keeps its own DC (gen_rom.py): about 4 % of full scale, 2.7 % after OUT_GAIN */
        CHECK(fabs(mean / LEN) < 0.02, "mean %.5f: the hit's own DC, no more", mean / LEN);
    }

    /* TUN moves the length too: a faster read ends sooner */
    {
        struct ha_rom_knobs k = defaults();
        k.tun = 127;
        render(&k, LEN, buf);
        int e1 = last_sound(buf, LEN);
        k.tun = 0;
        render(&k, LEN, buf2);
        int e0 = last_sound(buf2, LEN);
        CHECK(e1 > 15000 && e1 < 16300 && e0 > 36000 && e0 < 37100, "TUN 127 ends at %.0f ms, TUN 0 at %.0f ms (324 and 771)", e1 / 48.0, e0 / 48.0);
    }

    /* a retrigger (a closed hat choking an open one) starts from where the envelope is */
    {
        struct ha_rom_knobs k = defaults();
        k.dec = 110;
        struct ha_rom_voice v;
        int32_t blk[HA_ROM_FRAMES];
        memset(&v, 0, sizeof v);
        ha_rom_hit(&v, &k);
        double was = 0;
        for (int i = 0; i < 100; i++) {
            ha_rom_render(&v, &k, blk);
            was = 0;
            for (int j = 0; j < HA_ROM_FRAMES; j++)
                was = fmax(was, fabs(blk[j] / Q31));
        }
        k.dec = 10;
        ha_rom_hit(&v, &k);
        ha_rom_render(&v, &k, blk);
        double first = fabs(blk[0] / Q31);
        CHECK(first <= was * 1.2 + 0.01, "the new hit's first sample %.3f is no louder than the ringing hit's level %.3f", first, was);
    }

    printf(failed ? "FAILED\n" : "all passed\n");
    return failed;
}
