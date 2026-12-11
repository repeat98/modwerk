/* Vectors of the independent review (11 December 2026) for fx_resonator, run by sel_review.py: built for the host
 * (plain, and with AddressSanitizer and UBSan) and with the repository's selcc for selsim; every line must match,
 * and sel_review.py checks what each line claims. Integer-made inputs only (exact on both). Output through putchar
 * (the host's, or sdk/effects/tests/selsim_putchar.c under selsim). */
#include <stdint.h>
#include "fx_resonator.h"

int putchar(int c);

#define BLOCK 32
#define NB 19

static struct fx_resonator st[NB];
static struct fx_resonator solo;
static float bus[2 * BLOCK];
static int32_t prm[NB][16];


static void put_text(const char *s) { while (*s) putchar(*s++); }
static void put_hex(uint32_t v) { for (int sh = 28; sh >= 0; sh -= 4) putchar("0123456789abcdef"[(v >> sh) & 15u]); }
static void put_kv(const char *k, uint32_t v) { putchar(' '); put_text(k); putchar('='); put_hex(v); }
static uint32_t bits(float f) { union { float f; uint32_t u; } x; x.f = f; return x.u; }
static float fbits(uint32_t u) { union { float f; uint32_t u; } x; x.u = u; return x.f; }
static uint32_t lcg(uint32_t *s) { *s = *s * 1664525u + 1013904223u; return *s; }
static float noise_s(uint32_t *s, float level) { return (float)((int32_t)lcg(s) >> 8) * 1.1920928955078125e-7f * level; }

struct tally { uint32_t hash, nonfinite, subnormal, maxabs, nonzero; };
static void tinit(struct tally *t) { t->hash = 2166136261u; t->nonfinite = t->subnormal = t->maxabs = t->nonzero = 0; }

static void tword(struct tally *t, uint32_t u)
{
    if ((u & 0x7f800000u) == 0x7f800000u && (u & 0x7fffffu)) u = 0x7fc00000u;   /* one NaN on both */
    for (int k = 0; k < 4; ++k) t->hash = (t->hash ^ ((u >> (8 * k)) & 0xffu)) * 16777619u;
    if ((u & 0x7f800000u) == 0x7f800000u) t->nonfinite++;
    else if (!(u & 0x7f800000u) && (u & 0x7fffffu)) t->subnormal++;
    else if ((u & 0x7fffffffu) > t->maxabs) t->maxabs = u & 0x7fffffffu;
}

static void tbus(struct tally *t)
{
    t->nonzero = 0;
    for (int i = 0; i < 2 * BLOCK; ++i) { tword(t, bits(bus[i])); if (bits(bus[i]) & 0x7fffffffu) t->nonzero++; }
}

/* State health: no NaN/Inf/subnormal float in the state (key excluded). */
static uint32_t bad_state(const struct fx_resonator *s)
{
    uint32_t bad = 0;
    const float *f = &s->m[0].c;
    for (int i = 0; i < 5 * FX_RESONATOR_MODES; ++i) {
        uint32_t u = bits(f[i]);
        if ((u & 0x7f800000u) == 0x7f800000u || (!(u & 0x7f800000u) && (u & 0x7fffffu))) bad++;
    }
    uint32_t u = bits(s->lp);
    if ((u & 0x7f800000u) == 0x7f800000u || (!(u & 0x7f800000u) && (u & 0x7fffffu))) bad++;
    return bad;
}

static void garbage(void *p, uint32_t word)
{
    uint32_t *w = (uint32_t *)p;
    for (unsigned i = 0; i < sizeof(struct fx_resonator) / 4; ++i) w[i] = word;
}

static void report(const char *name, const struct tally *t, uint32_t extra)
{
    put_text(name);
    put_kv("hash", t->hash); put_kv("nonfinite", t->nonfinite); put_kv("subn", t->subnormal);
    put_kv("max", t->maxabs); put_kv("tail", t->nonzero); put_kv("x", extra);
    putchar('\n');
}

static const int initials[12] = { 57, 37, 64, 64, 32, 64, 0, 19, 64, 0, 0, 0 };
static void set_initials(int32_t *p) { for (int i = 0; i < 16; ++i) p[i] = i < 12 ? initials[i] << 8 : 0; }
/* dearest: COLUN, BELL, MAJ7 (zone 6: value 55), DCAY/GAIN/TONE/MIX 127, 4 voices, GAIN fraction */
static void set_dearest(int32_t *p)
{
    set_initials(p);
    p[0] = 100 << 8; p[1] = 55 << 8; p[2] = 127 << 8; p[3] = 127 << 8; p[4] = (127 << 8) | 255; p[5] = 127 << 8;
    p[6] = 127 << 8; p[7] = 127 << 8; p[8] = 127 << 8; p[9] = 0;
}

/* 1. Fast sweeps over every slot: a ramp, then the extremes toggling every block, with fractions. */
static void sweeps(void)
{
    for (int slot = 0; slot < 12; ++slot) {
        struct tally t; tinit(&t);
        int32_t p[16]; set_initials(p);
        uint32_t s = 77u + slot, badst = 0;
        garbage(&solo, 0xa5a5a5a5u);
        fx_resonator_init(&solo, p);
        for (int b = 0; b < 384; ++b) {
            int v = b < 128 ? b : b < 256 ? ((b & 1) ? 127 : 0) : 127 - (b & 127);
            p[slot] = (v << 8) | ((b * 29) & 255);
            for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise_s(&s, 0.5f);
            fx_resonator(bus, &solo, p);
            tbus(&t);
            badst += bad_state(&solo);
        }
        put_text("sweep slot "); put_hex(slot); report("", &t, badst);
    }
}

/* 2. Full scale and DC at dearest and at initials; then silence until exact zero. */
static void fullscale(int dear)
{
    int32_t p[16];
    if (dear) set_dearest(p); else set_initials(p);
    struct tally t; tinit(&t);
    garbage(&solo, 0xffffffffu);
    fx_resonator_init(&solo, p);
    uint32_t badst = 0;
    for (int b = 0; b < 1200; ++b) {
        for (int i = 0; i < BLOCK; ++i) {
            float l, r;
            int n = b * BLOCK + i;
            if (b < 200) l = r = 1.0f;                                   /* DC +1 */
            else if (b < 400) l = r = -1.0f;                             /* DC -1 */
            else if (b < 700) l = r = ((n >> 5) & 1) ? 1.0f : -1.0f;    /* full-scale square, 750 Hz */
            else if (b < 900) { l = ((n / 109) & 1) ? 4.0f : -4.0f; r = -l; }  /* over-range, anti-phase */
            else { l = ((n / 109) & 1) ? 4.0f : -4.0f; r = l; }         /* over-range, in phase */
            bus[i] = l; bus[BLOCK + i] = r;
        }
        fx_resonator(bus, &solo, p);
        tbus(&t);
        badst += bad_state(&solo);
    }
    report(dear ? "full dearest" : "full initials", &t, badst);
    /* silence to exact zero */
    struct tally z; tinit(&z);
    uint32_t until = 0;
    for (uint32_t b = 0; b < 40000; ++b) {
        for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = 0.0f;
        fx_resonator(bus, &solo, p);
        tbus(&z);
        if (z.nonzero) until = b + 1;
        else if (b > until + 4) break;
    }
    report(dear ? "tail dearest" : "tail initials", &z, until);
}

/* 3. Re-init mid-run gives exactly a fresh start; a state full of NaN before init changes nothing. */
static void reinit(void)
{
    int32_t p1[16], p2[16];
    set_dearest(p1); set_initials(p2); p2[0] = 40 << 8; p2[7] = 60 << 8;
    float outa[40][64];
    uint32_t s = 5u;
    garbage(&solo, 0u);
    fx_resonator_init(&solo, p1);
    for (int b = 0; b < 60; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s, 1.0f);
        fx_resonator(bus, &solo, p1);
    }
    fx_resonator_init(&solo, p2);
    uint32_t s2 = 99u;
    for (int b = 0; b < 40; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s2, 0.25f);
        fx_resonator(bus, &solo, p2);
        for (int i = 0; i < 64; ++i) outa[b][i] = bus[i];
    }
    garbage(&solo, 0x7fc00001u);           /* NaN everywhere, key too */
    fx_resonator_init(&solo, p2);
    s2 = 99u;
    uint32_t diff = 0;
    for (int b = 0; b < 40; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s2, 0.25f);
        fx_resonator(bus, &solo, p2);
        for (int i = 0; i < 64; ++i) diff += bits(outa[b][i]) != bits(bus[i]);
    }
    struct tally t; tinit(&t);
    for (int b = 0; b < 40; ++b) for (int i = 0; i < 64; ++i) tword(&t, bits(outa[b][i]));
    report("reinit", &t, diff);
}

/* 4. 19 instances interleaved as the dispatcher walks them, each against its own solo run. */
static void row_for(int inst, int b, int32_t *p)
{
    uint32_t s = 0x1234u + 977u * (uint32_t)inst + 31u * (uint32_t)(b >> 3);
    for (int i = 0; i < 16; ++i) p[i] = i < 12 ? (int32_t)(lcg(&s) >> 17) : 0;   /* 0..32767: value << 8 | fraction */
    if (inst == 18) p[5] = 127 << 8;                                             /* a send, MIX pinned */
}

static void instances(void)
{
    static float outs[NB][48][64];
    uint32_t seeds[NB];
    for (int k = 0; k < NB; ++k) { seeds[k] = 1000u + (uint32_t)k; row_for(k, 0, prm[k]); garbage(&st[k], 0x5a5a5a5au + k); fx_resonator_init(&st[k], prm[k]); }
    for (int b = 0; b < 48; ++b)
        for (int k = 0; k < NB; ++k) {
            row_for(k, b, prm[k]);
            for (int i = 0; i < 64; ++i) bus[i] = noise_s(&seeds[k], (k & 3) ? 0.7f : 0.0f) + (b < 2 ? 0.0f : 0.0f);
            if ((k & 3) == 0 && b == 3) bus[0] = bus[32] = 1.0f;        /* an impulse for the quiet ones */
            fx_resonator(bus, &st[k], prm[k]);
            for (int i = 0; i < 64; ++i) outs[k][b][i] = bus[i];
        }
    uint32_t mism = 0, silent = 0;
    struct tally t; tinit(&t);
    for (int k = 0; k < NB; ++k) {
        uint32_t s = 1000u + (uint32_t)k;
        int32_t p[16];
        row_for(k, 0, p);
        garbage(&solo, 0xdeadbeefu);
        fx_resonator_init(&solo, p);
        uint32_t nz = 0;
        for (int b = 0; b < 48; ++b) {
            row_for(k, b, p);
            for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s, (k & 3) ? 0.7f : 0.0f);
            if ((k & 3) == 0 && b == 3) bus[0] = bus[32] = 1.0f;
            fx_resonator(bus, &solo, p);
            for (int i = 0; i < 64; ++i) { mism += bits(outs[k][b][i]) != bits(bus[i]); tword(&t, bits(bus[i])); nz += bus[i] != 0.0f; }
        }
        silent += nz == 0;
    }
    report("instances19", &t, mism);
    put_text("instances19 silent-instances"); put_kv("n", silent); putchar('\n');
}

/* 5. Send: MIX 127; GAIN 0 must give exact zeros (no dry), the initials a pure ring. */
static void sendcase(void)
{
    int32_t p[16];
    set_initials(p); p[5] = 127 << 8; p[4] = 0;
    uint32_t s = 3u, nz = 0;
    garbage(&solo, 0x11111111u);
    fx_resonator_init(&solo, p);
    for (int b = 0; b < 64; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s, 1.0f);
        fx_resonator(bus, &solo, p);
        for (int i = 0; i < 64; ++i) nz += bus[i] != 0.0f;
    }
    put_text("send gain0"); put_kv("nonzero", nz); putchar('\n');
    p[4] = 32 << 8;
    struct tally t; tinit(&t);
    fx_resonator_init(&solo, p);
    for (int b = 0; b < 200; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = b < 100 ? noise_s(&s, 1.0f) : 0.0f;
        fx_resonator(bus, &solo, p);
        tbus(&t);
    }
    report("send initials", &t, bad_state(&solo));
}

/* 6. NaN and Inf in, then finite: finite out on finite samples, state stays healthy. Also wild param words. */
static void hostile(void)
{
    int32_t p[16];
    set_dearest(p);
    garbage(&solo, 0u);
    fx_resonator_init(&solo, p);
    uint32_t s = 8u, badout = 0, badst = 0;
    struct tally t; tinit(&t);
    for (int b = 0; b < 300; ++b) {
        for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s, 1.0f);
        if (b == 10) bus[5] = fbits(0x7fc00000u);
        if (b == 11) { bus[3] = fbits(0x7f800000u); bus[35] = fbits(0xff800000u); }   /* inf + -inf */
        if (b == 12) for (int i = 0; i < 64; ++i) bus[i] = fbits(0x7f800000u);
        if (b == 13) for (int i = 0; i < 64; ++i) bus[i] = fbits(0xffffffffu);
        if (b == 14) bus[7] = 3.0e38f, bus[39] = 3.0e38f;
        int finite_in[64];
        for (int i = 0; i < 64; ++i) finite_in[i] = (bits(bus[i]) & 0x7f800000u) != 0x7f800000u && bits(bus[i]) != bits(3.0e38f);
        fx_resonator(bus, &solo, p);
        for (int i = 0; i < 64; ++i) if (finite_in[i] && (bits(bus[i]) & 0x7f800000u) == 0x7f800000u) badout++;
        badst += bad_state(&solo);
        tbus(&t);
    }
    report("nan-inf", &t, badout * 65536u + badst);
    /* wild words */
    static const int32_t wild[] = { -1, (int32_t)0x80000000u, 0x7fffffff, 128 << 8, -(1 << 8), 0x00ffffff, 32767, 32768 };
    struct tally w; tinit(&w);
    uint32_t bad2 = 0;
    for (int k = 0; k < 8; ++k) {
        for (int i = 0; i < 16; ++i) p[i] = wild[(k + i) & 7];
        fx_resonator_init(&solo, p);
        for (int b = 0; b < 40; ++b) {
            for (int i = 0; i < 64; ++i) bus[i] = noise_s(&s, 1.0f);
            fx_resonator(bus, &solo, p);
            tbus(&w);
            bad2 += bad_state(&solo);
        }
    }
    report("wild-params", &w, bad2);
}

int main(void)
{
    sweeps();
    fullscale(0);
    fullscale(1);
    reinit();
    instances();
    sendcase();
    hostile();
    put_text("done\n");
    return 0;
}
