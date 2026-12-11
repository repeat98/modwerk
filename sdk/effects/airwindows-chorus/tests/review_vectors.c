/* Reviewer's vectors for airwindows-chorus, included by the per-effect unit (FX_ENTRY, FX_INIT, FX_STATE_BYTES).
 * Built for host and selsim; both must print the same lines. */
#include <stdint.h>
int putchar(int c);
#define BLOCK 32
#define WORDS 16
#define VALUES 12
typedef void (*fx_process)(float *bus, void *state, const int32_t *params);
typedef void (*fx_start)(void *state, const int32_t *params);
#define SW ((FX_STATE_BYTES + 3) / 4 + 1)
static uint32_t stA[SW], stB[SW];
static float bus[2 * BLOCK];
static int32_t params[WORDS], paramsB[WORDS];
static uint32_t seed = 1u, seedB = 7u;
static void put_text(const char *s) { while (*s) putchar(*s++); }
static void put_hex(uint32_t v) { for (int s = 28; s >= 0; s -= 4) putchar("0123456789abcdef"[(v >> s) & 15u]); }
static uint32_t bits(float f) { union { float f; uint32_t u; } x; x.f = f; return x.u; }
static uint32_t lcg(uint32_t *s) { *s = *s * 1664525u + 1013904223u; return *s; }
static float noise(uint32_t *s, float level) { return (float)((int32_t)lcg(s) >> 8) * 1.1920928955078125e-7f * level; }
struct tally { uint32_t hash, nonfinite, subnormal, maxabs, blocks; };
static void tally_init(struct tally *t) { t->hash = 2166136261u; t->nonfinite = t->subnormal = t->maxabs = t->blocks = 0; }
static void account(struct tally *t)
{
    for (int i = 0; i < 2 * BLOCK; ++i) {
        const uint32_t u = bits(bus[i]);
        for (int k = 0; k < 4; ++k) t->hash = (t->hash ^ ((u >> (8 * k)) & 0xffu)) * 16777619u;
        if ((u & 0x7f800000u) == 0x7f800000u) t->nonfinite++;
        else if ((u & 0x7f800000u) == 0 && (u & 0x7fffffu)) t->subnormal++;
        else if ((u & 0x7fffffffu) > t->maxabs) t->maxabs = u & 0x7fffffffu;
    }
    t->blocks++;
}
static void report(const char *name, const struct tally *t)
{
    put_text(name); put_text(" hash="); put_hex(t->hash); put_text(" nonfinite="); put_hex(t->nonfinite);
    put_text(" subnormal="); put_hex(t->subnormal); put_text(" maxabs="); put_hex(t->maxabs); putchar('\n');
}
static void fill(uint32_t *st, uint32_t word) { for (unsigned i = 0; i < SW; ++i) st[i] = word; }
static void run(void *st, const int32_t *p) { ((fx_process)FX_ENTRY)(bus, st, p); }
static void start(void *st, const int32_t *p) { ((fx_start)FX_INIT)(st, p); }
static void set_word(int32_t *p, int slot, int value, int frac) { p[slot] = (int32_t)((value << 8) | frac); }

/* A: every slot (and the four unused words 12-15) random each block, with fractions; noise in. */
static void sweep(void)
{
    struct tally t; tally_init(&t);
    uint32_t r = 99u;
    fill(stA, 0xa5a5a5a5u);
    for (int i = 0; i < WORDS; ++i) params[i] = 0;
    start(stA, params);
    for (int b = 0; b < 600; ++b) {
        for (int i = 0; i < WORDS; ++i) params[i] = (int32_t)(lcg(&r) >> 16) - 1024;   /* incl. negative and > 127<<8 */
        for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise(&seed, 1.0f);
        run(stA, params); account(&t);
    }
    report("sweep-all-slots", &t);
}
/* B: the dearest/extreme knobs, full-scale DC +1, DC -1, a Nyquist square, then silence. */
static void fullscale(int value)
{
    struct tally t; tally_init(&t);
    for (int i = 0; i < WORDS; ++i) params[i] = i < VALUES ? value << 8 : 0;
    fill(stA, 0xffffffffu);
    start(stA, params);
    for (int b = 0; b < 1200; ++b) {
        for (int i = 0; i < 2 * BLOCK; ++i)
            bus[i] = b < 300 ? 1.0f : b < 600 ? -1.0f : b < 900 ? ((i & 1) ? -1.0f : 1.0f) : 0.0f;
        run(stA, params); account(&t);
    }
    report(value ? "fullscale-127" : "fullscale-0", &t);
    /* how long until exact silence */
    int b = 0; uint32_t nz = 1;
    for (; b < 20000 && nz; ++b) {
        for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = 0.0f;
        run(stA, params); nz = 0;
        for (int i = 0; i < 2 * BLOCK; ++i) nz |= bits(bus[i]) & 0x7fffffffu;
    }
    put_text("  silent-after-blocks="); put_hex((uint32_t)b); putchar('\n');
}
/* C: a send: MIX pinned 127, knobs moving with fractions, re-init mid-run. */
static void send_style(void)
{
    struct tally t; tally_init(&t);
    for (int i = 0; i < WORDS; ++i) params[i] = 0;
    set_word(params, 0, 64, 0); set_word(params, 1, 64, 0); set_word(params, 5, 127, 0);
    fill(stA, 0x7fc00000u);
    start(stA, params);
    for (int b = 0; b < 400; ++b) {
        set_word(params, 0, (b * 3) & 127, (b * 37) & 255);
        set_word(params, 1, 127 - ((b * 5) & 127), (b * 11) & 255);
        if (b == 200) { set_word(params, 1, 127, 0); start(stA, params); }
        for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise(&seed, 0.5f);
        run(stA, params); account(&t);
    }
    report("send-mix127-reinit", &t);
}
/* D: two instances interleaved give the same bits as each alone (no shared mutable state between calls). */
static uint32_t instance(int which, int interleave)
{
    struct tally ta, tb; tally_init(&ta); tally_init(&tb);
    uint32_t sa = 5u, sb = 9u;
    for (int i = 0; i < WORDS; ++i) { params[i] = 0; paramsB[i] = 0; }
    set_word(params, 0, 100, 0); set_word(params, 1, 30, 0); set_word(params, 5, 90, 0);
    set_word(paramsB, 0, 20, 0); set_word(paramsB, 1, 127, 0); set_word(paramsB, 5, 127, 0);
    fill(stA, 0); fill(stB, 0);
    if (interleave || which == 0) start(stA, params);
    if (interleave || which == 1) start(stB, paramsB);
    for (int b = 0; b < 300; ++b) {
        if (interleave || which == 0) { for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise(&sa, 0.7f); run(stA, params); account(&ta); }
        if (interleave || which == 1) { for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise(&sb, 0.7f); run(stB, paramsB); account(&tb); }
    }
    return interleave ? (ta.hash ^ (tb.hash * 3u)) : (which == 0 ? ta.hash : tb.hash);
}
/* E: the port's own init (no glue) must not read the rings: NaN-filled vs zero-filled state, same bits. */
static uint32_t raw_ring(uint32_t word, uint32_t *nonfinite)
{
    struct fx_airwindows_chorus *s = (struct fx_airwindows_chorus *)stA;
    struct tally t; tally_init(&t);
    fill(stA, word);
    fx_airwindows_chorus_init(s);
    fx_airwindows_chorus_set(s, 0, 127); fx_airwindows_chorus_set(s, 1, 127); fx_airwindows_chorus_set(s, 5, 127);
    uint32_t r = 3u;
    for (int b = 0; b < 700; ++b) {
        if (b > 20 && (b % 7) == 0) { fx_airwindows_chorus_set(s, 1, (int)(lcg(&r) >> 25)); fx_airwindows_chorus_set(s, 0, (int)(lcg(&r) >> 25)); }
        for (int i = 0; i < 2 * BLOCK; ++i) bus[i] = noise(&seed, 0.5f);
        fx_airwindows_chorus(bus, s); account(&t);
    }
    *nonfinite = t.nonfinite;
    return t.hash;
}
int main(void)
{
    sweep();
    fullscale(127);
    fullscale(0);
    send_style();
    uint32_t a = instance(0, 0), b = instance(1, 0), ab = instance(0, 1);
    put_text("instances alone-combined="); put_hex(a ^ (b * 3u)); put_text(" interleaved="); put_hex(ab);
    put_text((a ^ (b * 3u)) == ab ? " SAME\n" : " DIFFERENT\n");
    uint32_t n1, n2; uint32_t s0 = seed;
    uint32_t hz = raw_ring(0u, &n1); seed = s0;
    uint32_t hn = raw_ring(0x7fc00000u, &n2);
    put_text("raw-init zero-ring="); put_hex(hz); put_text(" nan-ring="); put_hex(hn); put_text(" nonfinite="); put_hex(n2);
    put_text(hz == hn && !n2 ? " SAME\n" : " DIFFERENT\n");
    put_text("done\n");
    return 0;
}
