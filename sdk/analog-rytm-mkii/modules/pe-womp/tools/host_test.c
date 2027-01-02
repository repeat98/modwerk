/* SPDX-License-Identifier: GPL-3.0-or-later */
/* PE WOMP's host tests (tools/run_host_test.sh): the fixed-point pieces against their formulas, then, with a
 * directory argument, the voice's renders of tools/proto.py's files there, each hit on a fresh voice as the model
 * sums them, plus r01-retrigger.wav, fast hits on one voice at every knob's dearest. Fails on a clip. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "pw_dsp.h"

#define FS 48000
static int fails;

#define CHECK(c, ...) do { if (!(c)) { fails++; printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } while (0)

static void test_pieces(void)
{
    double worst = 0;
    for (int i = 1; i < 6 * 1000; i++) {
        double x = i / 1000.0;
        double got = pw_exp2_neg((int32_t)(x * 16777216.0)) / 2147483648.0, want = pow(2, -x);
        double e = fabs(got - want) / want;
        if (e > worst)
            worst = e;
    }
    CHECK(worst < 2e-6, "exp2_neg relative error %g", worst);
    worst = 0;
    for (int i = -3000; i < 6000; i++) {
        double oct = i / 1000.0;
        int32_t got = pw_pow2mul(3000000, (int32_t)lround(oct * 16777216.0));
        double e = fabs(got - 3000000 * pow(2, oct)) / (3000000 * pow(2, oct));
        if (e > worst)
            worst = e;
    }
    CHECK(worst < 1e-5, "pow2mul relative error %g", worst);
    CHECK(pw_pow2mul(1500000000, 1 << 24) == -1, "pow2mul should refuse 3e9");
    worst = 0;
    for (int i = 0; i < 4096; i++) {
        uint32_t ph = (uint32_t)i * 1048576u + 12345u;
        double e = fabs(pw_sin(ph) / 2147483648.0 - sin(ph / 4294967296.0 * 2 * M_PI));
        if (e > worst)
            worst = e;
    }
    CHECK(worst < 1e-5, "sin error %g", worst);
}

/* proto.py's DEF: tun dep atk dec dly glt snp, velocity, note 60 */
static const struct pw_knobs DEF = { 64, 64, 64, 70, 0, 70, 64, 110, 1 << 28 };
enum { TUN, DEP, ATK, DEC, DLY, GLT, SNP, VEL };

static uint8_t *field(struct pw_knobs *k, int which)
{
    uint8_t *f[] = { &k->tun, &k->dep, &k->atk, &k->dec, &k->dly, &k->glt, &k->snp, &k->velocity };
    return f[which];
}

struct ev { double at; struct pw_knobs k; };

static float *render(const struct ev *e, int ne, double total, int fresh, double *peak)
{
    int n = (int)(total * FS);
    float *x = calloc((size_t)n + 64, sizeof *x);
    static struct pw_voice v[64];
    memset(v, 0, sizeof v);
    int32_t blk[PW_FRAMES];
    *peak = 0;
    for (int i = 0; i < ne; i++) {
        int start = (int)lround(e[i].at * FS) / PW_FRAMES * PW_FRAMES;    /* the unit starts a hit on a block */
        int end = fresh || i + 1 == ne ? n : (int)lround(e[i + 1].at * FS) / PW_FRAMES * PW_FRAMES;
        struct pw_voice *s = fresh ? &v[i] : &v[0];
        pw_hit(s, &e[i].k);
        if (fresh && end > start + 4 * FS)
            end = start + 4 * FS;
        for (int p = start; p < end; p += PW_FRAMES) {
            pw_render(s, blk);
            for (int j = 0; j < PW_FRAMES && p + j < n; j++) {
                double y = blk[j] / 2147483648.0;
                if (fabs(y) > 0.999)
                    fails++, printf("FAIL clip at %.3f s\n", (p + j) / (double)FS);
                x[p + j] += (float)y;
                if (fabs(x[p + j]) > *peak)
                    *peak = fabs(x[p + j]);
            }
        }
    }
    return x;
}

static void wav(const char *dir, const char *name, const float *x, int n, double peak, int normalise)
{
    char path[512];
    snprintf(path, sizeof path, "%s/%s.wav", dir, name);
    FILE *f = fopen(path, "wb");
    if (!f) {
        perror(path);
        exit(1);
    }
    unsigned bytes = (unsigned)n * 2, hdr[11] = { 0x46464952, 36 + bytes, 0x45564157, 0x20746d66, 16, 0x00010001,
        FS, FS * 2, 0x00100002, 0x61746164, bytes };
    fwrite(hdr, 4, 11, f);
    double g = normalise ? 0.7 / (peak + 1e-12) : 1.0;
    for (int i = 0; i < n; i++) {
        double y = x[i] * g * 32767;
        short s = (short)(y > 32767 ? 32767 : y < -32768 ? -32768 : lround(y));
        fwrite(&s, 2, 1, f);
    }
    fclose(f);
    printf("%s  peak %.3f\n", name, peak);
}

static void sweep(const char *dir, const char *name, struct pw_knobs base, int which, const int *vals, double gap)
{
    struct ev e[5];
    for (int i = 0; i < 5; i++) {
        e[i].at = i * gap;
        e[i].k = base;
        *field(&e[i].k, which) = (uint8_t)vals[i];
    }
    double peak;
    float *x = render(e, 5, 5 * gap, 1, &peak);
    wav(dir, name, x, (int)(5 * gap * FS), peak, 1);
    free(x);
}

int main(int argc, char **argv)
{
    test_pieces();
    if (argc > 1) {
        const char *d = argv[1];
        static const int five[5] = { 0, 32, 64, 96, 127 }, vels[5] = { 30, 60, 90, 110, 127 };
        struct pw_knobs long_dec = DEF, loud = DEF, glide = DEF, snap = DEF;
        long_dec.dec = 90;
        loud.atk = 100;
        glide.dep = 127;
        glide.dec = 100;
        snap.atk = 110;
        sweep(d, "t01-attack-0-127", DEF, ATK, five, 1.0);
        sweep(d, "t02-depth-0-127", long_dec, DEP, five, 1.6);
        sweep(d, "t03-delay-0-127", loud, DLY, five, 1.2);
        sweep(d, "t04-glide-0-127", glide, GLT, five, 2.0);
        sweep(d, "t05-snap-0-127", snap, SNP, five, 0.8);
        sweep(d, "t06-decay-0-127", DEF, DEC, five, 1.6);
        sweep(d, "t07-tune-0-127", DEF, TUN, five, 1.0);
        sweep(d, "t08-velocity", DEF, VEL, vels, 0.8);
        /* one voice, sixteenth notes at 120 BPM, every knob at its dearest, velocity 127: the unit's worst case */
        struct ev e[16];
        for (int i = 0; i < 16; i++) {
            e[i].at = i * 0.125;
            e[i].k = (struct pw_knobs){ 64, 127, 127, 127, (uint8_t)(i % 2 ? 127 : 0), 127, 127, 127, 1 << 28 };
        }
        double peak;
        float *x = render(e, 16, 3.0, 0, &peak);
        wav(d, "r01-retrigger", x, 3 * FS, peak, 0);
        free(x);
    }
    printf(fails ? "%d FAILED\n" : "host tests passed\n", fails);
    return fails != 0;
}
