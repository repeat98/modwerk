/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests of HH ALLOY's voice (src/ha_dsp.c), the same C as the unit runs, with
 * dsp.h's host model of the EMAC. tools/run_host_test.sh builds and runs it. Prints each
 * measurement and exits 1 on a failure. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ha_dsp.h"

static int failed;
#define CHECK(cond, ...) do { printf("%s  ", (cond) ? "ok  " : "FAIL"); printf(__VA_ARGS__); printf("\n"); if (!(cond)) failed = 1; } while (0)

static const double FS = HA_RATE, Q31 = 2147483648.0;
#define LEN (HA_RATE * 2)
static double buf[LEN], buf2[LEN];

static struct ha_knobs defaults(void)
{
    struct ha_knobs k = { 64, 30, 64, 64, 0, 0, 0, 0, 100, 1 << 28 };
    return k;
}

/* one hit from a fresh voice, n samples */
static void render(const struct ha_knobs *k, int n, double *out)
{
    struct ha_voice v;
    int32_t blk[HA_FRAMES];
    memset(&v, 0, sizeof v);
    ha_hit(&v, k);
    for (int i = 0; i < n; i += HA_FRAMES) {
        ha_render(&v, k, blk);
        for (int j = 0; j < HA_FRAMES && i + j < n; j++)
            out[i + j] = blk[j] / Q31;
    }
}

static double peak(const double *x, int a, int b)
{
    double p = 0;
    for (int i = a; i < b; i++)
        p = fmax(p, fabs(x[i]));
    return p;
}

static double rms(const double *x, int a, int b)
{
    double s = 0;
    for (int i = a; i < b; i++)
        s += x[i] * x[i];
    return sqrt(s / (b - a));
}

static double db(double x) { return 20 * log10(x + 1e-30); }

/* the time the 5 ms rms falls 60 dB below its first window's */
static double t60(const double *x, int n)
{
    int w = (int)(FS * 0.005);
    double r0 = rms(x, 0, w);
    for (int i = w; i + w <= n; i += w / 4)
        if (rms(x, i, i + w) < r0 * 1e-3)
            return (i + w / 2) / FS;
    return n / FS;
}

/* ---- a small FFT for the spectra ---- */
#define N 16384
static double re[N], im[N];
static void fft(int n)
{
    for (int i = 1, j = 0; i < n; i++) {
        int bit = n >> 1;
        for (; j & bit; bit >>= 1)
            j ^= bit;
        j ^= bit;
        if (i < j) {
            double t = re[i]; re[i] = re[j]; re[j] = t;
            t = im[i]; im[i] = im[j]; im[j] = t;
        }
    }
    for (int len = 2; len <= n; len <<= 1) {
        double a = -2 * M_PI / len;
        for (int i = 0; i < n; i += len)
            for (int j = 0; j < len / 2; j++) {
                double wr = cos(a * j), wi = sin(a * j);
                double xr = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi;
                double xi = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
                re[i + j + len / 2] = re[i + j] - xr; im[i + j + len / 2] = im[i + j] - xi;
                re[i + j] += xr; im[i + j] += xi;
            }
    }
}

/* the energy of x[0..N) between f1 and f2 Hz, and its spectral centroid */
static double band(const double *x, double f1, double f2, double *centroid)
{
    for (int i = 0; i < N; i++) {
        re[i] = x[i] * (0.5 - 0.5 * cos(2 * M_PI * i / N));
        im[i] = 0;
    }
    fft(N);
    double e = 0, sw = 0, swf = 0;
    for (int i = 1; i < N / 2; i++) {
        double f = i * FS / N, p = re[i] * re[i] + im[i] * im[i];
        if (f >= f1 && f < f2)
            e += p;
        sw += p;
        swf += p * f;
    }
    if (centroid)
        *centroid = swf / sw;
    return e;
}

int main(void)
{
    /* pitch: 2^x */
    {
        int sh;
        double worst = 0;
        for (int32_t o = -6 * HA_Q24; o <= 6 * HA_Q24; o += HA_Q24 / 97) {
            int32_t m = ha_exp2_q30(o, &sh);
            worst = fmax(worst, fabs(1200 * log2(m / 1073741824.0 * pow(2, sh)) - 1200.0 * o / HA_Q24));
        }
        CHECK(worst < 0.02, "2^x within %.4f cents over +-6 octaves", worst);
    }

    /* DEC: 132.5 ms to 1.5 s */
    {
        struct ha_knobs k = defaults();
        k.stk = 0;
        k.dec = 0;
        render(&k, LEN, buf);
        double a = t60(buf, LEN);
        k.dec = 127;
        render(&k, LEN, buf);
        double b = t60(buf, LEN);
        CHECK(a > 0.11 && a < 0.17, "DEC 0 falls 60 dB in %.1f ms (want about 132)", a * 1e3);
        CHECK(b > 1.1 && b < 1.8, "DEC 127 falls 60 dB in %.0f ms (want about 1500)", b * 1e3);
        k.dec = 0;
        render(&k, LEN, buf);
        CHECK(db(peak(buf, (int)(0.6 * FS), LEN)) < -102, "DEC 0 is below -102 dB after 600 ms (%.0f dB)", db(peak(buf, (int)(0.6 * FS), LEN)));
    }

    /* DEC is taken at the hit: a lock that ends mid-note does not cut it */
    {
        struct ha_knobs k = defaults();
        k.dec = 100;
        render(&k, LEN / 4, buf);
        struct ha_voice v;
        int32_t blk[HA_FRAMES];
        memset(&v, 0, sizeof v);
        ha_hit(&v, &k);
        for (int i = 0; i < LEN / 4; i += HA_FRAMES) {
            if (i == HA_FRAMES * 4)
                k.dec = 0;
            ha_render(&v, &k, blk);
            for (int j = 0; j < HA_FRAMES; j++)
                buf2[i + j] = blk[j] / Q31;
        }
        CHECK(fabs(rms(buf, LEN / 8, LEN / 4) - rms(buf2, LEN / 8, LEN / 4)) < 1e-9, "a DEC change after the hit leaves its tail as it was");
    }

    /* every hit from silence plays the same */
    {
        struct ha_knobs k = defaults();
        struct ha_voice v;
        int32_t blk[HA_FRAMES];
        memset(&v, 0, sizeof v);
        for (int h = 0; h < 2; h++) {
            ha_hit(&v, &k);
            for (int i = 0; i < LEN / 2; i += HA_FRAMES) {
                ha_render(&v, &k, blk);
                for (int j = 0; j < HA_FRAMES; j++)
                    (h ? buf2 : buf)[i + j] = blk[j] / Q31;
            }
        }
        double e = 0;
        for (int i = 0; i < 4800; i++)
            e = fmax(e, fabs(buf[i] - buf2[i]));
        CHECK(e < 1e-3, "a second hit from silence repeats the first (largest difference %.5f)", e);
    }

    /* the strike: a bright burst over the first milliseconds, gone after 60 ms. The body
     * plays the same with and without it, so the difference is the strike alone. */
    {
        static double st[4][8192];
        struct ha_knobs k = defaults();
        k.stk = 0;
        render(&k, 8192, buf);
        k.stk = 127;
        render(&k, 8192, buf2);
        double e0 = rms(buf, 0, 240), e1 = rms(buf2, 0, 240);
        CHECK(e1 > e0 * 2, "STK 127's first 5 ms are %.1f dB over STK 0's", db(e1 / e0));
        CHECK(fabs(rms(buf, 2880, 8192) - rms(buf2, 2880, 8192)) < 0.02 * rms(buf, 2880, 8192) + 1e-6,
              "after 60 ms the strike is gone (%.4f vs %.4f)", rms(buf, 2880, 8192), rms(buf2, 2880, 8192));
        k.stk = 64;
        for (int c = 0; c < 2; c++) {                   /* STN 0 and 127 */
            k.stn = (uint8_t)(c * 127);
            render(&k, 8192, buf2);
            k.stk = 0;
            render(&k, 8192, buf);
            k.stk = 64;
            for (int i = 0; i < 8192; i++)
                st[c][i] = buf2[i] - buf[i];
        }
        double c0, c1;
        for (int i = 0; i < N; i++)
            buf[i] = i < 2048 ? st[0][i] : 0, buf2[i] = i < 2048 ? st[1][i] : 0;
        band(buf, 0, 24000, &c0);
        band(buf2, 0, 24000, &c1);
        CHECK(c0 > 8000 && c0 < 10500 && c1 > 12500 && c1 < 16500, "STN 0 and 127 centre the strike's two bites at %.0f and %.0f Hz (10 and 8.5 kHz, 16 and 13.6 kHz)", c0, c1);
        /* the second bite: after the first has gone quiet (2 to 3 ms), the strike rises again at 3.5 to 5 ms */
        CHECK(rms(st[0], 168, 240) > rms(st[0], 96, 144) * 1.5, "a second bite 3.5 ms in (%.1f dB over the gap between)",
              db(rms(st[0], 168, 240) / rms(st[0], 96, 144)));
    }

    /* MTL and COL shape the spectrum */
    {
        struct ha_knobs k = defaults();
        k.dec = 127; k.stk = 0;
        double c0, c1;
        k.mtl = 0;
        render(&k, N, buf);
        double lo0 = band(buf, 0, 2500, NULL) / band(buf, 0, 24000, NULL);
        k.mtl = 127;
        render(&k, N, buf);
        double lo1 = band(buf, 0, 2500, NULL) / band(buf, 0, 24000, NULL);
        CHECK(lo1 > lo0 * 2, "MTL 127 lifts the metal below 2.5 kHz %.1f dB against MTL 0", db(sqrt(lo1 / lo0)));
        k.mtl = 0;
        k.col = 0;
        render(&k, N, buf);
        band(buf, 0, 24000, &c0);
        k.col = 127;
        render(&k, N, buf);
        band(buf, 0, 24000, &c1);
        CHECK(c1 > c0 * 1.2, "COL 0 to 127 moves the centroid from %.0f to %.0f Hz", c0, c1);
    }

    /* the movements differ */
    {
        struct ha_knobs k = defaults();
        k.dec = 127; k.stk = 0;
        double c[HA_TYPES];
        for (int t = 0; t < HA_TYPES; t++) {
            k.type = (uint8_t)t;
            render(&k, N, buf);
            band(buf, 0, 24000, &c[t]);
        }
        printf("      centroids: MOV1 %.0f MOV3 %.0f STAT %.0f Hz\n", c[0], c[1], c[2]);
        
        static double r[HA_TYPES][4096];
        k.dec = 110;
        for (int t = 0; t < HA_TYPES; t++) {
            k.type = (uint8_t)t;
            render(&k, LEN, buf);
            for (int i = 0; i < 4096; i++)
                r[t][i] = buf[9600 + i];                /* 200 ms in: where the fades part */
        }
        int distinct = 1;
        for (int a = 0; a < HA_TYPES; a++)
            for (int b = a + 1; b < HA_TYPES; b++) {
                double d = 0;
                for (int i = 0; i < 4096; i++)
                    d += fabs(r[a][i] - r[b][i]);
                if (d < 1e-3)
                    distinct = 0;
            }
        CHECK(distinct, "every recipe sounds different from every other");
    }

    /* DST: it cracks the metal (the lines below 2.5 kHz move), chops the sizzle at 130 Hz */
    {
        struct ha_knobs k = defaults();
        k.dec = 127; k.stk = 0;
        render(&k, N, buf);
        k.dst = 127;
        render(&k, N, buf2);
        /* the metal's strongest line: where it is with DST 0, how much is left there with 127 */
        double e = 0;
        for (int i = 0; i < N; i++)
            e += (buf[i] - buf2[i]) * (buf[i] - buf2[i]);
        CHECK(e > 0.1 * N * rms(buf, 0, N) * rms(buf, 0, N), "DST 127 changes the sound (difference %.1f dB under the sound)",
              db(sqrt(e / N) / rms(buf, 0, N)));
        double l0 = band(buf, 1530, 1540, NULL) / band(buf, 0, 24000, NULL);
        double l1 = band(buf2, 1530, 1540, NULL) / band(buf2, 0, 24000, NULL);
        CHECK(l1 < l0 * 0.5, "DST 127 moves the 1535 Hz line away (%.1f dB less there)", db(sqrt(l1 / l0)));
    }

    /* velocity */
    {
        struct ha_knobs k = defaults();
        k.velocity = 127;
        render(&k, 4096, buf);
        double a = rms(buf, 0, 4096);
        k.velocity = 30;
        render(&k, 4096, buf);
        double b = rms(buf, 0, 4096);
        CHECK(a > b * 1.8, "velocity 127 is %.1f dB over velocity 30", db(a / b));
        CHECK(ha_gain(127) > 2140000000 && ha_gain(1) > 0, "the gain is 1 at 127 and above 0 at 1");
    }

    /* levels: defaults stay under full scale, the worst case clips but never wraps, no DC */
    {
        struct ha_knobs k = defaults();
        k.velocity = 127;
        double worst = 0;
        for (int t = 0; t < HA_TYPES; t++) {
            k.type = (uint8_t)t;
            render(&k, 8192, buf);
            worst = fmax(worst, peak(buf, 0, 8192));
        }
        CHECK(worst < 0.99, "at the defaults and velocity 127 every movement peaks below full scale, the soft limit's top (%.3f)", worst);
        for (int t = 0; t < HA_TYPES; t++) {
            k.type = (uint8_t)t;
            k.stk = 127; k.col = 127; k.mtl = 127; k.stn = 127; k.dst = 127; k.dec = 127; k.tun = 127;
            render(&k, LEN, buf);
            int wraps = 0;
            /* past the strike (60 ms): its noise near 16 kHz may swing rail to rail when it
             * clips, which no step count tells from a wrap; its sum saturates (sadd) */
            for (int i = 2880; i < LEN; i++)
                wraps += fabs(buf[i] - buf[i - 1]) > 1.9;
            CHECK(wraps == 0, "%d: every knob up, no wrap from one rail to the other (%d), peak %.3f", t, wraps, peak(buf, 0, LEN));
        }
        k = defaults();
        k.dec = 127;
        render(&k, LEN, buf);
        double mean = 0;
        for (int i = 0; i < LEN; i++)
            mean += buf[i];
        mean /= LEN;
        CHECK(fabs(mean) < 1e-3, "mean %.6f: no DC", mean);
    }

    /* a retrigger (a closed hat choking an open one) starts from where the envelope is */
    {
        struct ha_knobs k = defaults();
        k.dec = 110; k.stk = 0;
        struct ha_voice v;
        int32_t blk[HA_FRAMES];
        memset(&v, 0, sizeof v);
        ha_hit(&v, &k);
        double was = 0;
        for (int i = 0; i < 100; i++) {
            ha_render(&v, &k, blk);
            was = 0;
            for (int j = 0; j < HA_FRAMES; j++)
                was = fmax(was, fabs(blk[j] / Q31));
        }
        k.dec = 10;
        ha_hit(&v, &k);
        ha_render(&v, &k, blk);
        double first = fabs(blk[0] / Q31);
        CHECK(first <= was * 1.2 + 0.01, "the new hit's first sample %.3f is no louder than the ringing hit's level %.3f", first, was);
    }

    /* a smoothed knob: an MTL jump from 0 to 127 settles over blocks, not at once */
    {
        struct ha_knobs k = defaults();
        struct ha_voice v;
        int32_t blk[HA_FRAMES];
        memset(&v, 0, sizeof v);
        k.mtl = 0;
        ha_hit(&v, &k);
        ha_render(&v, &k, blk);
        int32_t g0 = v.mtl;
        k.mtl = 127;
        ha_render(&v, &k, blk);
        int32_t g1 = v.mtl;
        for (int i = 0; i < 80; i++)
            ha_render(&v, &k, blk);
        CHECK(g1 - g0 < (v.mtl - g0) / 6 && 0x7fffffff - v.mtl < 1 << 24, "a jump of MTL moves 1/8 a block and settles");
    }

    printf(failed ? "FAILED\n" : "all passed\n");
    return failed;
}
