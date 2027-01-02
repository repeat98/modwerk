/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests of SY SUB's voice (src/ss_dsp.c), the same C as the unit runs, with dsp.h's
 * host model of the EMAC. tools/run_host_test.sh builds and runs it. Prints each
 * measurement and exits 1 on a failure. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ss_dsp.h"
#include "ss_gate.h"

static int failed;
#define CHECK(cond, ...) do { printf("%s  ", (cond) ? "ok  " : "FAIL"); printf(__VA_ARGS__); printf("\n"); if (!(cond)) failed = 1; } while (0)

static const double FS = SS_RATE, Q31 = 2147483648.0;
#define N 16384
#define LEN (N + 48000 / 2)         /* a quarter second to settle, then N analysed */

/* note ratio for a frequency in Hz (note 60 is C2 at TUN 64) */
static double ratio_for(double hz) { return hz / 65.40639; }
/* a frequency that falls on an FFT bin */
static double bin_hz(int b) { return b * FS / N; }

static struct ss_knobs kn(int tun, int core, int pnch, int swp, int grit, int type, int mod, int drp, double ratio)
{
    struct ss_knobs k = { (uint8_t)tun, (uint8_t)core, (uint8_t)pnch, (uint8_t)swp, (uint8_t)grit, (uint8_t)mod,
                          (uint8_t)drp, (uint8_t)type, (int32_t)(ratio * (1 << 28)) };
    return k;
}

static void render(const struct ss_knobs *k, int frames, double *out)
{
    struct ss_voice v;
    memset(&v, 0, sizeof v);
    int32_t blk[SS_FRAMES];
    ss_hit(&v, k);
    for (int i = 0; i < frames; i += SS_FRAMES) {
        ss_render(&v, k, blk);
        for (int j = 0; j < SS_FRAMES && i + j < frames; j++)
            out[i + j] = blk[j] / Q31;
    }
}

static void fft(double *re, double *im, int n)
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
                double ur = re[i + j], ui = im[i + j];
                double vr = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi;
                double vi = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
                re[i + j] = ur + vr; im[i + j] = ui + vi;
                re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
            }
    }
}

/* power spectrum of the last N samples, rectangular window (tones on bins) */
static void spectrum(const double *x, double *p)
{
    static double re[N], im[N];
    for (int i = 0; i < N; i++) {
        re[i] = x[i];
        im[i] = 0;
    }
    fft(re, im, N);
    for (int i = 0; i <= N / 2; i++)
        p[i] = (re[i] * re[i] + im[i] * im[i]) / ((double)N * N);
}

/* power at harmonics of bin b0 against everything else, dB (lower is cleaner) */
static double inharmonic_db(const double *p, int b0, double *fund_db)
{
    double h = 0, o = 0;
    for (int i = 1; i <= N / 2; i++)
        if (i % b0 == 0)
            h += p[i];
        else
            o += p[i];
    if (fund_db)
        *fund_db = 10 * log10(p[b0] * 2 + 1e-30);
    return 10 * log10((o + 1e-30) / (h + 1e-30));
}

static double rms(const double *x, int n)
{
    double s = 0;
    for (int i = 0; i < n; i++)
        s += x[i] * x[i];
    return sqrt(s / n);
}

static double mean(const double *x, int n)
{
    double s = 0;
    for (int i = 0; i < n; i++)
        s += x[i];
    return s / n;
}

/* the frequency from rising zero crossings in [a, b) */
static double zc_hz(const double *x, int a, int b)
{
    int first = -1, last = -1, count = 0;
    for (int i = a + 1; i < b; i++)
        if (x[i - 1] < 0 && x[i] >= 0) {
            if (first < 0)
                first = i;
            else
                count++;
            last = i;
        }
    return count ? count * FS / (last - first) : 0;
}

static double buf[LEN], spec[N / 2 + 1];

static void test_pitch(void)
{
    struct ss_knobs k = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0);
    render(&k, LEN, buf);
    double f = zc_hz(buf, 12000, LEN);
    CHECK(fabs(1200 * log2(f / 65.40639)) < 2, "note 60 at TUN 64: %.3f Hz (C2 65.406)", f);
    k = kn(52, 0, 0, 0, 0, 0, 64, 0, 1.0);
    struct ss_voice v1;                         /* the oscillator's step: at C1 the subs at 8 Hz
                                                 * move the zero crossings */
    memset(&v1, 0, sizeof v1);
    ss_hit(&v1, &k);
    f = v1.inc * FS / 4294967296.0;
    CHECK(fabs(1200 * log2(f / 32.7032)) < 2, "TUN 52 (-12): %.3f Hz (C1 32.703)", f);
    k = kn(0, 0, 0, 0, 0, 0, 64, 0, 1.0);
    struct ss_voice v0;
    memset(&v0, 0, sizeof v0);
    ss_hit(&v0, &k);
    f = v0.inc * FS / 4294967296.0;
    CHECK(fabs(1200 * log2(f / 16.3516)) < 1, "TUN 0 holds at -24: %.3f Hz (C0 16.352)", f);
    /* every layer starts at 0: the square sub's step comes through its 120 Hz low-pass */
    CHECK(fabs(buf[0]) < 2e-3 && buf[3] > buf[0], "phase lock: a hit starts in phase, at the zero crossing, rising (%.5f, %.5f)", buf[0], buf[3]);
}

static void test_punch(void)
{
    struct ss_knobs k = kn(64, 0, 127, 0, 0, 0, 64, 0, 1.0);
    render(&k, LEN, buf);
    struct ss_voice v;
    memset(&v, 0, sizeof v);
    ss_hit(&v, &k);
    double early = v.inc * FS / 4294967296.0, late = zc_hz(buf, 9600, 24000);
    CHECK(fabs(early - 4 * 261.626) < 2 && fabs(1200 * log2(late / 65.40639)) < 5,       /* the square sub shifts zero crossings */
          "PNCH 127, SWP 0: %.0f Hz at the hit (4 octaves up), %.2f Hz after 200 ms", early, late);
    k = kn(64, 0, 127, 127, 0, 0, 64, 0, 1.0);
    render(&k, LEN, buf);
    double mid = zc_hz(buf, 9600, 14400);
    CHECK(mid > 75, "PNCH 127, SWP 127: still %.1f Hz at 200-300 ms (a slow dive)", mid);
}

static void test_bounds(void)
{
    int worst_core = -1;
    double peak = 0, dc = 0;
    char dcat[64] = "";
    for (int core = 0; core <= 127; core += 9)
        for (int mod = 0; mod <= 127; mod += 21)
            for (int grit = 0; grit <= 127; grit += 42)
                for (int type = 0; type < SS_TYPES; type++) {
                    struct ss_knobs k = kn(76, core, 40, 20, grit, type, mod, 0, 1.0);
                    render(&k, LEN, buf);
                    for (int i = 0; i < LEN; i++) {
                        if (!isfinite(buf[i]))
                            peak = 99;
                        if (fabs(buf[i]) > peak) {
                            peak = fabs(buf[i]);
                            worst_core = core;
                        }
                    }
                    double m = fabs(mean(buf + LEN - N, N));
                    if (m > dc) {
                        dc = m;
                        snprintf(dcat, sizeof dcat, "CORE %d MOD %d GRIT %d type %d", core, mod, grit, type);
                    }
                }
    CHECK(peak < 0.999, "every CORE, MOD, GRIT and type at C3: peak %.3f of full scale (CORE %d), never clipped", peak, worst_core);
    CHECK(dc < 5e-3, "DC after the 20 Hz high-pass: worst mean %.5f of a window (%s)", dc, dcat);
}

static void test_fm_pitch(void)
{
    int b0 = 11;                                /* two octaves below at 32.2 Hz, the note at 128.9 */
    for (int core = 0; core <= 42; core += 42) {
        struct ss_knobs k = kn(64, core, 0, 0, 0, 0, 0, 0, ratio_for(bin_hz(4 * b0)));
        render(&k, LEN, buf);
        spectrum(buf + LEN - N, spec);
        double fund;
        double inh = inharmonic_db(spec, b0, &fund);
        CHECK(inh < -60, "MOD 0 (FM 2:1 deepest), CORE %d: inharmonic energy %.1f dB, fundamental %.1f dB: the pitch holds",
              core, inh, fund);
    }
}

static double band_rms_env(const double *x, int n, double hz, double *lo, double *hi)
{
    /* a two-pole low-pass at hz, then the RMS of 50 ms windows */
    double a = 1 - exp(-2 * M_PI * hz / FS), s1 = 0, s2 = 0;
    *lo = 1e9;
    *hi = 0;
    int w = 2400;
    double acc = 0;
    for (int i = 0; i < n; i++) {
        s1 += a * (x[i] - s1);
        s2 += a * (s1 - s2);
        if (i < 9600)
            continue;
        acc += s2 * s2;
        if ((i - 9600) % w == w - 1) {
            double r = sqrt(acc / w);
            if (r < *lo) *lo = r;
            if (r > *hi) *hi = r;
            acc = 0;
        }
    }
    return 20 * log10(*hi / *lo);
}

/* the octave below's amplitude in each half second, by correlation at its frequency */
static void sub_amps(const double *x, double hz, double *amp, int windows)
{
    for (int w = 0; w < windows; w++) {
        double re = 0, im = 0;
        for (int i = (w + 1) * 24000; i < (w + 2) * 24000; i++) {
            re += x[i] * cos(2 * M_PI * hz * i / FS);
            im += x[i] * sin(2 * M_PI * hz * i / FS);
        }
        amp[w] = 2 * sqrt(re * re + im * im) / 24000;
    }
}

static void test_reese_mono(void)
{
    static double x[48000 * 3], y[48000 * 3];
    double lo, hi, a[4], b[4], worst = 0;
    struct ss_knobs k = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0);
    render(&k, 144000, x);
    k = kn(64, 0, 0, 0, 0, 0, 127, 0, 1.0);
    render(&k, 144000, y);
    sub_amps(x, 16.3516, a, 4);
    sub_amps(y, 16.3516, b, 4);
    for (int w = 0; w < 4; w++)
        if (fabs(20 * log10(b[w] / a[w])) > worst)
            worst = fabs(20 * log10(b[w] / a[w]));
    CHECK(worst < 0.1, "REESE at MOD 127 on C2: the subs (16.4 Hz) within %.3f dB of MOD 64 in every half second: it stays steady", worst);
    k = kn(64, 85, 0, 0, 0, 0, 127, 0, 1.0);
    render(&k, 96000, x);
    double whole = band_rms_env(x, 96000, 2000, &lo, &hi);
    CHECK(whole > 0.5, "REESE does beat above: the band below 2 kHz swings %.2f dB", whole);
}

static void test_grit(void)
{
    int b0 = 11;                                /* two octaves below; the note is on bin 44 */
    double r0, f0;
    struct ss_knobs k = kn(64, 0, 0, 0, 0, 0, 64, 0, ratio_for(bin_hz(4 * b0)));
    render(&k, LEN, buf);
    r0 = rms(buf + LEN - N, N);
    spectrum(buf + LEN - N, spec);
    inharmonic_db(spec, b0, &f0);
    static const char *names[] = { "TUBE", "FUZZ", "FOLD" };
    double rr[SS_TYPES];
    for (int t = 0; t < SS_TYPES; t++) {
        k = kn(64, 0, 0, 0, 127, t, 64, 0, ratio_for(bin_hz(4 * b0)));
        render(&k, LEN, buf);
        rr[t] = rms(buf + LEN - N, N);
        spectrum(buf + LEN - N, spec);
        double f;
        inharmonic_db(spec, b0, &f);
        double sub = 0, all = 0;
        for (int i = 1; i <= N / 2; i++) {
            all += spec[i];
            if (i < b0)
                sub += spec[i];
        }
        printf("info  %s level %.3f\n", names[t], rr[t]);
        CHECK(f - f0 > -4.5 && f - f0 < 3, "GRIT 127 %s at 129 Hz: two octaves below %+.2f dB against clean, level %+.2f dB",
              names[t], f - f0, 20 * log10(rr[t] / r0));
        CHECK(10 * log10(sub / all + 1e-30) < -50, "  %s puts %.1f dB of its energy below two octaves below", names[t],
              10 * log10(sub / all + 1e-30));
    }
    double mn = rr[0], mx = rr[0];
    for (int t = 1; t < SS_TYPES; t++) {
        if (rr[t] < mn) mn = rr[t];
        if (rr[t] > mx) mx = rr[t];
    }
    CHECK(20 * log10(mx / mn) < 1.5, "TUBE, FUZZ and FOLD at GRIT 127 within %.2f dB of each other", 20 * log10(mx / mn));
}

static void test_alias(void)
{
    /* informative: no oversampling; worst cases at C3, the top of the range */
    int b0 = 23;                                /* two octaves below at 67.4 Hz, the note at 269.5 */
    static const char *names[] = { "TUBE", "FUZZ", "FOLD" };
    for (int t = 0; t < SS_TYPES; t++)
        for (int core = 0; core <= 127; core += 127) {
            struct ss_knobs k = kn(64, core, 0, 0, 127, t, 64, 0, ratio_for(bin_hz(4 * b0)));
            render(&k, LEN, buf);
            spectrum(buf + LEN - N, spec);
            printf("info  aliasing at 269.5 Hz, CORE %3d, GRIT 127 %s: %.1f dB inharmonic\n", core, names[t],
                   inharmonic_db(spec, b0, NULL));
        }
    struct ss_knobs k = kn(64, 127, 0, 0, 0, 0, 64, 0, ratio_for(bin_hz(4 * b0)));
    render(&k, LEN, buf);
    spectrum(buf + LEN - N, spec);
    printf("info  aliasing at 269.5 Hz, CORE 127 (near triangle), GRIT 0: %.1f dB inharmonic\n", inharmonic_db(spec, b0, NULL));
}

/* a knob jump mid-note: the largest sample-to-sample step stays near the steady one */
static double max_step(const double *x, int a, int b)
{
    double m = 0;
    for (int i = a + 1; i < b; i++)
        if (fabs(x[i] - x[i - 1]) > m)
            m = fabs(x[i] - x[i - 1]);
    return m;
}

static void test_locks(void)
{
    struct ss_voice v;
    memset(&v, 0, sizeof v);
    int32_t blk[SS_FRAMES];
    struct ss_knobs a = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0), b = kn(52, 40, 0, 0, 127, 2, 20, 0, 1.0);
    ss_hit(&v, &a);
    int n = 0;
    for (; n < 36000; n += SS_FRAMES) {
        ss_render(&v, n < 12000 ? &a : &b, blk);
        for (int j = 0; j < SS_FRAMES; j++)
            buf[n + j] = blk[j] / Q31;
    }
    double after = max_step(buf, 24000, 36000), at = max_step(buf, 12000, 12000 + 1200);
    CHECK(at < 1.5 * after + 0.002, "a lock of TUN, CORE, GRIT and MOD at once: largest step %.4f against %.4f once settled", at, after);
}

static void test_glide(void)
{
    struct ss_voice v;
    memset(&v, 0, sizeof v);
    int32_t blk[SS_FRAMES];
    struct ss_knobs a = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0), b = kn(64, 0, 0, 0, 0, 0, 64, 0, 2.0);
    ss_hit(&v, &a);
    for (int i = 0; i < 300; i++)
        ss_render(&v, &a, blk);
    ss_hit(&v, &b);
    double hz0 = v.inc * FS / 4294967296.0;
    for (int i = 0; i < 90; i++)                /* 60 ms */
        ss_render(&v, &b, blk);
    double hz1 = v.inc * FS / 4294967296.0;
    CHECK(hz0 < 70 && fabs(1200 * log2(hz1 / 130.81)) < 10,
          "the fixed glide from C2 to C3: %.1f Hz at the hit, %.2f after 60 ms (a touch, then there)", hz0, hz1);
}

/* DRP: every oscillator falls exactly one octave after the hit and stays */
static void test_drop(void)
{
    for (int d = 1; d <= 127; d += 63) {
        struct ss_voice v;
        memset(&v, 0, sizeof v);
        int32_t blk[SS_FRAMES];
        struct ss_knobs k = kn(64, 0, 60, 30, 0, 0, 64, d, 1.0);
        ss_hit(&v, &k);
        uint32_t lo = 0xffffffffu, mid = 0;
        for (int i = 0; i < 4500; i++) {        /* 3 s */
            ss_render(&v, &k, blk);
            if (i == 4500 / 2)
                mid = v.inc;
            if (v.inc < lo)
                lo = v.inc;
        }
        struct ss_voice n;
        memset(&n, 0, sizeof n);
        struct ss_knobs k0 = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0);
        ss_hit(&n, &k0);
        double ratio = (double)v.inc / n.inc;
        CHECK(fabs(ratio - 0.5) < 1e-6 && v.inc == mid && lo == v.inc,
              "DRP %d: an exact octave down (%.7f of the note), held from 1.5 s on, never below", d, ratio);
    }
    struct ss_voice v;
    memset(&v, 0, sizeof v);
    int32_t blk[SS_FRAMES];
    struct ss_knobs k = kn(64, 0, 0, 0, 0, 0, 64, 50, 1.0);
    ss_hit(&v, &k);
    int ms = 0;
    double hz;
    do {
        ss_render(&v, &k, blk);
        ms++;
        hz = v.inc * FS / 4294967296.0;
    } while (hz > 32.7033 && ms < 3000);
    CHECK(ms * 2 / 3 > 60 && ms * 2 / 3 < 200, "DRP 50 (the default): C2 reaches C1 after %d ms", ms * 2 / 3);
    k = kn(64, 0, 0, 0, 0, 0, 64, 0, 1.0);
    ss_hit(&v, &k);
    for (int i = 0; i < 1500; i++)
        ss_render(&v, &k, blk);
    CHECK(fabs(v.inc * FS / 4294967296.0 - 65.406) < 0.01, "DRP 0: no drop, the note holds");
}

static void test_gate(void)
{
    struct ss_gate g;
    ss_gate_hit(&g);
    int open = 0;
    for (int i = 0; i < 4; i++)
        open += ss_gate_block(&g, 4, 0, 0);
    CHECK(open == 4, "the AMP gate stays open through the hit's grace blocks");
}

int main(void)
{
    test_pitch();
    test_punch();
    test_bounds();
    test_fm_pitch();
    test_reese_mono();
    test_grit();
    test_locks();
    test_glide();
    test_drop();
    test_gate();
    test_alias();
    printf(failed ? "FAILED\n" : "all passed\n");
    return failed;
}
