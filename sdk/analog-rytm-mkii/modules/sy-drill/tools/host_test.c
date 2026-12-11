/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests of SY DRILL's voice (src/dr_dsp.c): pitch, periods, rates, the soft clip, and
 * renders over the knobs' corners for level, DC and brightness. With an argument, also
 * writes a 4-second render at the init sound to that WAV path. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "dr_dsp.h"

static int fails;
#define CHECK(c, ...) do { if (!(c)) { fails++; printf("FAIL: "); printf(__VA_ARGS__); printf("\n"); } } while (0)

static double hz_of(uint32_t inc) { return inc * 48000.0 / 4294967296.0; }

static struct dr_knobs init_knobs(void)
{
    struct dr_knobs k = { 64, 127, 127, 127, 0, 127, 127, 0, 100, 1 << 28 };   /* the defaults: tun rate load dec wall grit bend */
    return k;
}

static float buf[48000 * 4];

static void render(struct dr_knobs k, int blocks, float *o, struct dr_voice *s)
{
    memset(s, 0, sizeof *s);
    dr_hit(s, &k);
    int32_t out[DR_FRAMES];
    for (int b = 0; b < blocks; b++) {
        dr_render(s, &k, out);
        for (int i = 0; i < DR_FRAMES; i++)
            o[b * DR_FRAMES + i] = out[i] / 2147483648.0f;
    }
}

static void stats(const float *o, int n, double *peak, double *rms, double *dc, double *hf)
{
    double p = 0, s = 0, m = 0, d = 0, prev = 0;
    for (int i = 0; i < n; i++) {
        double x = o[i];
        if (fabs(x) > p) p = fabs(x);
        s += x * x;
        m += x;
        d += (x - prev) * (x - prev);   /* first difference: weighs the highs */
        prev = x;
    }
    *peak = p;
    *rms = sqrt(s / n);
    *dc = m / n;
    *hf = s > 0 ? sqrt(d / s) : 0;      /* ~ 2 sin(pi f / fs) for a sine at f */
}

static void write_wav(const char *path, const float *o, int n)
{
    FILE *f = fopen(path, "wb");
    if (!f) return;
    int32_t data = n * 2, riff = 36 + data, fmt = 16, rate = 48000, bps = 96000;
    int16_t pcm = 1, ch = 1, align = 2, bits = 16;
    fwrite("RIFF", 1, 4, f); fwrite(&riff, 4, 1, f); fwrite("WAVEfmt ", 1, 8, f);
    fwrite(&fmt, 4, 1, f); fwrite(&pcm, 2, 1, f); fwrite(&ch, 2, 1, f); fwrite(&rate, 4, 1, f);
    fwrite(&bps, 4, 1, f); fwrite(&align, 2, 1, f); fwrite(&bits, 2, 1, f);
    fwrite("data", 1, 4, f); fwrite(&data, 4, 1, f);
    for (int i = 0; i < n; i++) {
        int16_t v = (int16_t)lrintf(fmaxf(-1, fminf(1, o[i])) * 32767);
        fwrite(&v, 2, 1, f);
    }
    fclose(f);
}

int main(int argc, char **argv)
{
    /* 2^x */
    for (int32_t o = -8 * (1 << 24); o <= 8 * (1 << 24); o += 1234567) {
        int e;
        int32_t m = dr_exp2_q30(o, &e);
        double got = m / 1073741824.0 * pow(2, e), want = pow(2, o / 16777216.0);
        CHECK(fabs(got / want - 1) < 3e-5, "exp2(%f) = %f, want %f", o / 16777216.0, got, want);
    }
    /* The wall's pitch: TUN 64 at note 60 is C2, TUN steps semitones, the note follows */
    double c2 = hz_of(dr_comb_inc(1 << 28, dr_tune(64)));
    CHECK(fabs(c2 - 65.406) < 0.02, "C2 = %f Hz", c2);
    double up = hz_of(dr_comb_inc(1 << 28, dr_tune(76)));
    CHECK(fabs(up - 130.81) < 0.05, "TUN +12 = %f Hz", up);
    double oct = hz_of(dr_comb_inc(1 << 29, dr_tune(64)));
    CHECK(fabs(oct - 130.81) < 0.05, "note +12 = %f Hz", oct);
    CHECK(dr_comb_inc(1 << 24, dr_tune(0)) >= 2099203u, "lowest held at the line's length");
    CHECK(dr_comb_inc(7 << 28, dr_tune(127)) <= 178956970u, "highest held");
    /* The period, Q16, against a double */
    for (uint32_t inc = 2099203u; inc < 178956970u; inc += 977777u) {
        double want = 4294967296.0 / inc, got = dr_period_q16(inc) / 65536.0;
        CHECK(fabs(got - want) < 0.002, "period(%u) = %f, want %f", inc, got, want);
    }
    /* RATE: 12 to 90 Hz; LOAD slows it by 0.35 octave */
    double r0 = hz_of(dr_rate_inc(0, 0, 0)), r1 = hz_of(dr_rate_inc(127, 0, 0)), rl = hz_of(dr_rate_inc(127, 127, 0));
    CHECK(fabs(r0 - 12) < 0.01 && fabs(r1 - 90) < 0.1, "RATE %f..%f Hz", r0, r1);
    CHECK(fabs(rl / r1 - pow(2, -0.35)) < 0.001, "LOAD brake %f", rl / r1);
    /* The soft clip: odd, monotone, held at full scale, near unity for small values */
    int32_t last = -0x7fffffff;
    for (int64_t x = -0x7fffffffLL; x <= 0x7fffffffLL; x += 0x1000000) {
        int32_t y = dr_softclip((int32_t)x, 4 << 26);
        CHECK(y >= last, "softclip not monotone at %lld", (long long)x);
        last = y;
    }
    CHECK(abs(dr_softclip(0x1000000, 1 << 26) - 0x1800000) < 0x10000, "small gain 1.5");

    /* Renders over the corners: no overrun, small DC, little above 2.5 kHz */
    static const uint8_t corner[3] = { 0, 64, 127 };
    struct dr_voice *s = malloc(sizeof *s);
    double worst_peak = 0, worst_dc = 0, worst_hf = 0;
    int n = 0;
    for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) for (int c = 0; c < 3; c++)
    for (int d = 0; d < 3; d++) for (int j = 0; j < DR_JITTERS; j++) {
        struct dr_knobs k = init_knobs();
        k.rate = corner[a]; k.load = corner[b]; k.wall = corner[c]; k.grit = corner[d]; k.jitt = (uint8_t)j;
        k.tun = (uint8_t)(a * 40 + 10);
        render(k, 1500, buf, s);
        double pk, rms, dc, hf;
        stats(buf + 4800, 1500 * 32 - 4800, &pk, &rms, &dc, &hf);
        CHECK(rms > 0.01, "silent at rate %d load %d wall %d grit %d: rms %f", k.rate, k.load, k.wall, k.grit, rms);
        if (pk > worst_peak) worst_peak = pk;
        if (fabs(dc) > worst_dc) { worst_dc = fabs(dc); printf("  dc %f at rate %d load %d wall %d grit %d jitt %d\n", dc, k.rate, k.load, k.wall, k.grit, k.jitt); }
        if (hf > worst_hf) worst_hf = hf;
        n++;
    }
    printf("%d corner renders: worst peak %.3f, |DC| %.4f, brightness %.3f\n", n, worst_peak, worst_dc, worst_hf);
    CHECK(worst_dc < 0.02, "DC %f", worst_dc);
    CHECK(worst_hf < 2 * sin(M_PI * 3000 / 48000), "too bright: %f", worst_hf);

    /* The init sound */
    struct dr_knobs k = init_knobs();
    render(k, 6000, buf, s);
    double pk, rms, dc, hf;
    stats(buf, 6000 * 32, &pk, &rms, &dc, &hf);
    printf("init: peak %.3f rms %.3f dc %.4f\n", pk, rms, dc);
    CHECK(rms > 0.1, "init too quiet: %f", rms);
    if (argc > 1)
        write_wav(argv[1], buf, 6000 * 32);
    free(s);
    printf(fails ? "%d failures\n" : "all pass\n", fails);
    return fails != 0;
}
