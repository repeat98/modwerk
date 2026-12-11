/* The same test vectors through fx_vca160 in selsim and on the host: every output float's bits in hex, a case at a
 * time, then the detector state's bits. Signals and rows are generated here with integer and float arithmetic only
 * (no libm), so both builds feed the effect the same bits.
 * Host: gcc -DHOST_MAIN sim_vectors.c fx_vca160.c. SHARC: test_main under Selache's xtest main. */
#include <stdio.h>
#include <stdint.h>
#include "fx_vca160.h"

#define F FX_VCA160_FRAMES

static struct fx_vca160 st;
static float bus[2 * F];
static int32_t row[FX_VCA160_WORDS];
static uint32_t seed, rseed;
static uint32_t hash, bh;

union b32 { float f; uint32_t u; };

static uint32_t bits(float f) { union b32 x; x.f = f; return x.u; }
static float from_bits(uint32_t u) { union b32 x; x.u = u; return x.f; }

static float rnd(void)                       /* uniform in [-1, 1) */
{
    seed = seed * 1664525u + 1013904223u;
    return (float)(int32_t)seed * (1.0f / 2147483648.0f);
}

static uint32_t rrnd(void)
{
    rseed = rseed * 22695477u + 1u;
    return rseed >> 8;
}

/* A sine-like wave from a phase in [-1, 1): 4 p (1 - |p|) (a parabola a half cycle; harmonics -30 dB and lower). */
static float para(float p)
{
    float a = p < 0.0f ? -p : p;
    return 4.0f * p * (1.0f - a);
}

static void put_row(int thrs, int rati, int out, int mix, int knee, int frac)
{
    for (int i = 0; i < FX_VCA160_WORDS; ++i) row[i] = 0;
    row[0] = (thrs << 8) | frac; row[1] = (rati << 8) | frac; row[2] = (out << 8) | frac;
    row[4] = (mix << 8) | frac; row[6] = (knee << 8) | frac;
    row[3] = 0x7f00; row[5] = 0x1234; row[7] = 99 << 8;        /* unused slots: must be ignored */
}

enum sig { SILENCE, IMPULSE, SWEEP, NOISE, DRUMS, SQUARE, STEPS, EXTREME, BADNUM, LOUD_THEN_SILENT };
enum rows { DEF, DEAR, R_AUTO, R_LFO, R_GARBAGE, R_FIXED };

struct cfg { const char *name; enum sig sig; enum rows rows; int blocks; int k[5]; int print; };

/* k: THRS, RATI, OUT, MIX, KNEE for R_FIXED. print 0: a hash and the state each block, not every word. */
static const struct cfg cases[] = {
    { "silence, defaults", SILENCE, DEF, 40, { 0 }, 1 },
    { "impulse, defaults", IMPULSE, DEF, 40, { 0 }, 1 },
    { "impulse, dearest (THRS 0 RATI 127 OUT 127 KNEE OVER)", IMPULSE, DEAR, 40, { 0 }, 1 },
    { "sine sweep 20 Hz-20 kHz -40..0 dB, defaults (HARD)", SWEEP, DEF, 150, { 0 }, 1 },
    { "sine sweep, OVER (KNEE 127) RATI 75 THRS 70", SWEEP, R_FIXED, 150, { 70, 75, 64, 127, 127 }, 1 },
    { "noise, defaults", NOISE, DEF, 60, { 0 }, 1 },
    { "noise, dearest", NOISE, DEAR, 60, { 0 }, 1 },
    { "noise, KNEE 64 (first OVER value) MIX 64 RATI 110", NOISE, R_FIXED, 60, { 50, 110, 80, 64, 64 }, 1 },
    { "noise, KNEE 63 (last HARD value) RATI 100 OUT 0", NOISE, R_FIXED, 40, { 50, 100, 0, 127, 63 }, 1 },
    { "drums, values random every 3 blocks with fractions, KNEE both", DRUMS, R_AUTO, 150, { 0 }, 1 },
    { "tone steps, LFOs on THRS RATI OUT MIX, KNEE flips every 20 blocks", STEPS, R_LFO, 150, { 0 }, 1 },
    { "full-scale square, RATI 127 OUT 127 THRS 0 MIX 127 OVER", SQUARE, DEAR, 40, { 0 }, 1 },
    { "x1e4 then 1e-30 noise, dearest", EXTREME, DEAR, 60, { 0 }, 1 },
    { "garbage words (negative, past 127, huge)", NOISE, R_GARBAGE, 30, { 0 }, 1 },
    { "NaN and inf samples in noise, defaults", BADNUM, DEF, 40, { 0 }, 1 },
    { "loud noise 20 blocks then 2,180 blocks of silence (hash and state a block)", LOUD_THEN_SILENT, DEAR, 2200, { 0 }, 0 },
};

static void make_row(const struct cfg *c, int b)
{
    switch (c->rows) {
    case DEF: put_row(96, 50, 64, 127, 0, 0); break;
    case DEAR: put_row(0, 127, 127, 127, 127, 0); break;
    case R_FIXED: put_row(c->k[0], c->k[1], c->k[2], c->k[3], c->k[4], 0); break;
    case R_AUTO:
        if (b % 3 == 0) {
            /* one draw a statement: C leaves the order of a call's arguments open (gcc and selcc differ) */
            int v0 = rrnd() & 127, v1, v2, v3, v4, fr;
            v1 = rrnd() & 127; v2 = rrnd() & 127; v3 = rrnd() & 127; v4 = rrnd() & 127; fr = rrnd() & 255;
            put_row(v0, v1, v2, v3, v4, fr);
            if ((b / 3) % 4 == 0) row[2] = row[2] | 0x40;            /* odd fractions */
        }
        break;
    case R_LFO: {
        /* triangles of different periods, a new fractional value every block */
        int t0 = (b * 911) % 32768, t1 = (b * 523 + 9000) % 32768, t2 = (b * 1291 + 3000) % 32768,
            t3 = (b * 377 + 20000) % 32768;
        for (int i = 0; i < FX_VCA160_WORDS; ++i) row[i] = 0;
        row[0] = t0 < 16384 ? 2 * t0 : 2 * (32767 - t0);
        row[1] = t1 < 16384 ? 2 * t1 : 2 * (32767 - t1);
        row[2] = t2 < 16384 ? 2 * t2 : 2 * (32767 - t2);
        row[4] = t3 < 16384 ? 2 * t3 : 2 * (32767 - t3);
        row[6] = ((b / 20) & 1) ? (127 << 8) : 0;
        break;
    }
    case R_GARBAGE: {
        static const int32_t g[6][7] = {
            { -5, 1 << 30, -2147483647 - 1, 0, 70000, 0, -1 },
            { 2147483647, -1, 99999, 0, -300, 0, 32767 },
            { 32767, 32767, 32767, 0, 32767, 0, 1 << 20 },
            { 0, 0, 0, 0, 0, 0, 0 },
            { -1, 25600, -65536, 0, 16384, 0, 16384 },
            { 32768, 32768, 32768, 0, 32768, 0, 32768 },
        };
        for (int i = 0; i < FX_VCA160_WORDS; ++i) row[i] = i < 7 ? g[b % 6][i] : -1;
        break;
    }
    }
}

static float sweep_ph, sweep_inc, env;

static void make_block(const struct cfg *c, int b)
{
    for (int i = 0; i < F; ++i) {
        float l = 0.0f, r = 0.0f;
        switch (c->sig) {
        case SILENCE: break;
        case IMPULSE:
            if (b == 0 && i == 5) l = 1.0f;
            if (b == 0 && i == 9) r = -0.5f;
            if (b == 20 && i == 0) { l = 0.25f; r = 0.25f; }
            break;
        case SWEEP:
            /* 20 Hz to 20 kHz over the case, exponential; level -40 to 0 dB */
            sweep_ph += sweep_inc;
            if (sweep_ph >= 1.0f) sweep_ph -= 2.0f;
            sweep_inc *= 1.0014394f;                     /* 1000^(1 / 4800) */
            env *= 1.00095993f;                           /* 100^(1 / 4800) */
            l = env * para(sweep_ph);
            r = 0.7f * l;
            break;
        case NOISE: l = 0.6f * rnd(); r = 0.6f * rnd(); break;
        case DRUMS:
            if (i == 0 && b % 12 == 0) env = (b / 12) % 2 ? 0.15f : 1.0f;
            env *= 0.9994f;
            sweep_ph += 0.0033333f;                       /* 80 Hz */
            if (sweep_ph >= 1.0f) sweep_ph -= 2.0f;
            l = env * (para(sweep_ph) + 0.3f * rnd());
            r = 0.8f * l;
            break;
        case SQUARE: l = ((b * F + i) / 96) % 2 ? 1.0f : -1.0f; r = -l; break;
        case STEPS: {
            static const float lv[6] = { 0.01f, 0.5f, 0.1f, 1.0f, 0.0316f, 0.7f };
            sweep_ph += 0.041666668f;                     /* 1 kHz */
            if (sweep_ph >= 1.0f) sweep_ph -= 2.0f;
            l = lv[(b / 25) % 6] * para(sweep_ph);
            r = -l;
            break;
        }
        case EXTREME: l = (b < 30 ? 1e4f : 1e-30f) * rnd(); r = (b < 30 ? 1e4f : 1e-30f) * rnd(); break;
        case BADNUM:
            l = 0.5f * rnd(); r = 0.5f * rnd();
            if (b == 10 && i == 3) l = from_bits(0x7fc00000u);   /* NaN */
            if (b == 20 && i == 7) r = from_bits(0x7f800000u);   /* +inf */
            if (b == 30 && i == 1) { l = from_bits(0xff800000u); r = from_bits(0x7fc00000u); }
            break;
        case LOUD_THEN_SILENT:
            if (b < 20) { l = rnd(); r = rnd(); }
            break;
        }
        bus[i] = l;
        bus[F + i] = r;
    }
}

static void hex(uint32_t w, char end)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4) putchar(D[(w >> s) & 15u]);
    putchar(end);
}

int test_main(void)
{
    for (int c = 0; c < (int)(sizeof cases / sizeof cases[0]); ++c) {
        const struct cfg *k = &cases[c];
        seed = 1u + (uint32_t)c;
        rseed = 7u + (uint32_t)c;
        sweep_ph = -1.0f;
        sweep_inc = 0.00083333335f;                       /* 20 Hz at 48 kHz: 2 x 20 / 48000 */
        env = 0.01f;
        make_row(k, 0);
        for (int i = 0; i < (int)(sizeof st / 4); ++i) ((uint32_t *)&st)[i] = 0xa5a5a5a5u;   /* garbage first */
        fx_vca160_init(&st, row);
        printf("case %d %s\n", c, k->name);
        for (int b = 0; b < k->blocks; ++b) {
            make_row(k, b);
            make_block(k, b);
            fx_vca160(bus, &st, row);
            /* selsim's console costs about 74,000 cycles a character: every word of a case's first four blocks,
             * then a block's FNV-1a hash of its 64 words and the detector state (every 20th block for the long
             * silence, whose hash then covers the 20 blocks). */
            uint32_t h = k->print || b % 20 == 0 ? 2166136261u : bh;
            const int full = b < 4 || (k->sig == BADNUM && b % 10 == 0 && b > 0);
            for (int i = 0; i < 2 * F; ++i) {
                uint32_t w = bits(bus[i]);
                /* a NaN's payload differs between the SHARC and the host, and the SHARC has no subnormals (it
                 * flushes them to 0, the host keeps them): hashed as one NaN and as 0, printed as they are */
                uint32_t hw = (w & 0x7f800000u) == 0x7f800000u && (w & 0x007fffffu) ? 0x7fc00000u
                            : (w & 0x7f800000u) == 0 ? 0u : w;
                h = (h ^ hw) * 16777619u;
                if (full) hex(w, (i & 7) == 7 ? '\n' : ' ');
            }
            bh = h;
            if (b >= 4 && (k->print || b % 20 == 19)) { putchar('h'); putchar(' '); hex(h, ' '); hex(bits(st.s), '\n'); }
            hash = (hash ^ h) * 16777619u;
        }
        printf("state "); hex(bits(st.s), ' '); hex(bits(st.tb), ' '); hex(bits(st.kh), ' '); hex(bits(st.oa), ' ');
        hex(bits(st.mx), ' '); hex(bits(st.dr), ' '); hex((uint32_t)st.soft, '\n');
    }
    printf("hash "); hex(hash, '\n');
    printf("sizeof %d\nend\n", (int)sizeof st);
    return 0;
}

#ifdef HOST_MAIN
int main(void)
{
    return test_main();
}
#endif
