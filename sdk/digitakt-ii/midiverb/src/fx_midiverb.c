/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* Midiverb I/II for the Digitakt II sound chip: see fx_midiverb.h. The Octatrack module's verify.py is the definition of
 * every number here; the names in comments are its names (run, half, mixed, lfo_update, model).
 *
 * The engine works in the original's units: a ring word is the original's 16-bit memory word (verify.py keeps it
 * left-aligned in 24 bits, value * 256; here the value itself), the accumulator a sum of such words, wrapped to 16
 * bits where the original stores it. The audio around it is the Octatrack DSP's 24-bit words:
 *   - in: each bus sample as K = trunc(x * 2^23), clamped to 24 bits (NaN as 0);
 *   - the half rate: a program sample every second sample, its input the average of the two samples' L and R, through
 *     LEVL and the 12-bit converter; the output between program samples interpolated as the module does;
 *   - out: verify.py mixed(K, wet, MIX, wet's mix) = K + q, q = floor((wet * wetmix - K * MIX) / 2^23), written as
 *     x + q / 2^23 - r * MIX / 2^23, r = x - K / 2^23 the part of x the 24-bit word does not hold (0 for a 24-bit
 *     sample, which then comes out exactly as the module's word; over full scale it keeps the dry's share of what the
 *     Octatrack would have clipped). Nothing is written where q and r are 0, so MIX 0 leaves the bus untouched.
 * The input level uses split 32-bit arithmetic. Only fractional MIX and the
 * fade use 64-bit products. No SIMD or runtime helpers are needed.
 *
 * Speed. A program is a list of units, each some reads of the ring into an accumulator and then an operation; run()
 * dispatches on each. Here a program is compiled when it loads (mv_compile) into a stream of like elements, two reads
 * and a store each, so a program sample is one counted loop with no branch in it:
 *   - RUN only reads: its reads join the next store. SH moves the ring's base inside an LFO's pair: its offsets are
 *     made relative to the sample's base instead (fx_midiverb.h), so SH does nothing more and its reads join too.
 *   - OUT reads a word into an output: the two outputs are read after the stores (no program stores to an output's
 *     word after reading it; tests/gen_tables.py and the vectors check), their reads join the next store, or are
 *     dropped where OUTc clears the accumulator (the store before then keeps nothing).
 *   - ST, STC, STN, STNC: x = wrap(acc), v = half(x ^ neg), the word stored, acc = (x & kx) + v * cv.
 *   - Reads past two: each two more go first, in an element that stores its first read's word back as it read it
 *     (keep) and keeps x (wrapping acc changes nothing: only wrap(acc) is ever used). Fewer than two: the element
 *     reads the word the store before wrote (or the input's) to make up two, and that store's cv is one less for each
 *     such read, so they cancel.
 * Every read and store is then in program order, as run() does them, so the program's words in the ring are the
 * module's word for word. */
#include "fx_midiverb.h"
#include "fx_midiverb_tables.h"

_Static_assert(MV_RING == FX_MIDIVERB_RING_WORDS, "the ring is the programs' ring");
_Static_assert(MV_UNITS_MAX <= FX_MIDIVERB_UNITS, "the state holds the longest program");
_Static_assert(MV_ELEMENTS_MAX <= FX_MIDIVERB_ELEMENTS && MV_STATIC_MAX <= FX_MIDIVERB_STATIC &&
               MV_INSIDE_MAX < FX_MIDIVERB_INSIDE, "the state holds the longest compiled program");
#ifndef FX_MIDIVERB_WIDE_RING
_Static_assert(sizeof(struct fx_midiverb) == 35520, "state must match the USB engine contract");
#endif

#define N FX_MIDIVERB_FRAMES
#define RING MV_RING
#define NONE (-1)
#define QUIET_CALLS 31      /* verify.py model(): counter 31 */
#define FADE_CALLS 16       /* fade 16 */
#define CLEAR_WORDS 512     /* engine.asm: 512 ring words a quiet call; 31 x 512 covers 15,608 */
#define LFO_EVERY 8         /* verify.py LFO_EVERY */
#define DUMMY (FX_MIDIVERB_INSIDE - 1) /* an inside offset no stream word uses */

typedef fx_midiverb_cell cell;

/* fx_midiverb_tables.h's kinds (verify.py HANDLERS order) */
enum { K_RUN, K_ST, K_STC, K_STN, K_STNC, K_OUTR, K_OUTRC, K_OUTL, K_OUTLC, K_END, K_TICK, K_SH };

static inline int32_t mv_clamp24(int32_t v) { return v > 8388607 ? 8388607 : v < -8388608 ? -8388608 : v; }
/* verify.py clamp() of an output word: clamp(word * 16) in 24 bits, word * 4096 here. */
static inline int32_t mv_out(int32_t w) { return mv_clamp24(w * 4096); }
/* x modulo the ring, x within a few rings of it */
static inline int32_t mv_mod(int32_t x)
{
    while (x >= RING)
        x -= RING;
    while (x < 0)
        x += RING;
    return x;
}

/* verify.py m8: the 8031's signed multiply, as the Midiverb II firmware's sine uses it. */
static inline int32_t mv_m8(int32_t t, int32_t r) { return t >= 0 ? (t * r) >> 8 : ~((~t * r) >> 8); }
static inline int32_t mv_clamp16(int32_t v, int32_t lim) { return v >= lim ? lim - 1 : v < -lim ? -lim : v; }

/* verify.py lfo_update: each LFO's step from its block (word j is verify.py's w(at + j)), then its pair's shift
 * (RING - ww) % RING (the pair's second SH, ww, undoes it: the base comes back) and its two reads' offsets, the row's. */
#pragma section("seg_l2_swco")
static void mv_lfo_update(struct fx_midiverb *s)
{
    const uint16_t *b = mv_lfo[s->lfo_id];
    for (int l = 0; l < 2; ++l, b += 41) {
        const int32_t mode = b[0], rate = b[1], lim = b[2], y0 = b[3], base = b[4];
        int32_t value;
        if (mode == 0) { /* a triangle: position and rising */
            int32_t u = s->lfo[2 * l], up = s->lfo[2 * l + 1];
            if (up) {
                u += rate;
                if (u > lim)
                    u = lim, up = 0;
            } else {
                u -= rate;
                if (u < 0)
                    u = 0, up = 1;
            }
            s->lfo[2 * l] = u, s->lfo[2 * l + 1] = up, value = u;
        } else { /* a sine (mode 2: read 2 bits over) */
            const int32_t sh = mode == 2 ? 4 : 1; /* << 2 or << 0, as a multiply: x may be negative */
            int32_t x = s->lfo[2 * l], y = s->lfo[2 * l + 1] + y0;
            y = mv_clamp16(y + mv_m8((x * sh) >> 8, rate), lim);
            x = mv_clamp16(x + ~mv_m8((y * sh) >> 8, rate), lim);
            s->lfo[2 * l] = x, s->lfo[2 * l + 1] = y - y0;
            value = mode == 2 ? x >> 2 : x;
        }
        const int32_t ww = base + (value >> 8), row = (value >> 4) & 15;
        s->shift[l] = mv_mod(RING - ww);
        s->ins[l][s->lfo_at[l][0]] = b[9 + 2 * row];
        s->ins[l][s->lfo_at[l][1]] = b[10 + 2 * row];
    }
}

/* The offsets outside the pairs back to plain ones (base 0: a restart, or the ring's end). */
static inline void mv_unwrap(struct fx_midiverb *s)
{
    for (int32_t i = s->wrapped; i < s->ns; ++i)
        s->e[s->ord[i]] += RING;
    s->wrapped = s->ns;
}

/* verify.py run(): one program sample, from the stream (fx_midiverb.h). */
#pragma section("seg_l2_swco")
static void mv_run(struct fx_midiverb *s, cell *ring, int32_t in)
{
    const int32_t p = s->p, lim = RING - p;
    int32_t *const e = s->e;
    { /* the offsets outside the pairs that pass the ring's end from this base on: the cursor moves down ord[] */
        int32_t w = s->wrapped;
        while (w > 0 && e[s->ord[w - 1]] >= lim)
            e[s->ord[--w]] -= RING;
        s->wrapped = w;
    }
    if (s->lfo_id != MV_NO_LFO) {
        int all = p == 0; /* a start, or the ring's end: none wrapped */
        if (--s->lfo_count <= 0) { /* the tick, the program's first unit: before any read */
            mv_lfo_update(s);
            s->lfo_count = LFO_EVERY;
            all = 1;
        }
        if (all) { /* the offsets inside the pairs, from the pair's base p + shift; those within LFO_EVERY - 1 of
                    * the ring's end are watched until the next update */
            int32_t *w = s->watch;
            const int32_t from = lim - (LFO_EVERY - 1);
            for (int l = 0; l < 2; ++l) {
                const int32_t c = s->shift[l];
                const int32_t *o = s->ins[l], *at = s->at[l];
                for (int32_t i = s->ni[l]; i; --i) {
                    int32_t a = *o++ + c;
                    a = a >= RING ? a - RING : a;
                    const int32_t x = *at++;
                    e[x] = a >= lim ? a - RING : a;
                    *w = x; /* kept where from <= a < lim */
                    w += (uint32_t)(a - from) < (uint32_t)(LFO_EVERY - 1);
                }
            }
            s->nwatch = (int32_t)(w - s->watch);
        } else {
            const int32_t *w = s->watch;
            for (int32_t i = s->nwatch; i; --i) {
                const int32_t x = *w++, a = e[x];
                e[x] = a >= lim ? a - RING : a; /* once wrapped (a < 0), it stays */
            }
        }
    }
    {
        const int32_t a = s->in >= lim ? s->in - RING : s->in;
        ring[p + a] = (cell)in;
    }
    cell *const rb = ring + p;
    const int32_t *q = e;
    int32_t acc = -s->pad_in * in;
    for (int32_t j = s->ne; j; --j) {
        const int32_t a0 = q[0], a1 = q[1], o = q[2], neg = q[3], kx = q[4], cv = q[5], keep = q[6];
        q += 7;
        const int32_t w0 = rb[a0];
        acc += w0 + rb[a1];
        const int32_t x = (int32_t)((uint32_t)acc << 16) >> 16; /* wrap() */
        const int32_t t = x ^ neg, v = (t >> 1) - (t >> 31);   /* half(x), or half(-x - 1) */
        rb[o] = (cell)(v ^ ((v ^ w0) & keep));                  /* v, or (keep) the word read back */
        acc = (x & kx) + v * cv;
    }
    s->y_cur[0] = mv_out(rb[q[0]]); /* OUT L, OUT R */
    s->y_cur[1] = mv_out(rb[q[1]]);
    if (p + 1 == RING) { /* base 0: the offsets as they are */
        s->p = 0;
        mv_unwrap(s);
    } else {
        s->p = p + 1;
    }
}

/* During the first four quiet blocks, a private scratch map occupies the bottom
 * of this instance's delay. Clearing proceeds from the top, reaching these cells
 * only after the compiler has used them. Each cell holds (unit + 1) and the pair.
 * This lets an instance yield after decoding and resume indexing one block later. */
_Static_assert(FX_MIDIVERB_STREAM <= (QUIET_CALLS - 4) * CLEAR_WORDS, "map must survive preparation");

/* Shared within one call only. The dispatcher renders one track at a time. */
static int32_t mv_wait[MV_WAITING_MAX];      /* the reads waiting for a store: offset, pair, unit word */
static uint8_t mv_wait_cls[MV_WAITING_MAX];
static int16_t mv_wait_src[MV_WAITING_MAX];
static uint16_t mv_tmp[FX_MIDIVERB_STATIC];
static int32_t mv_count[129];

/* An element into the stream at e[n]: its reads (wait[] index, or -1 for the made-up read: last), its store. */
static inline void mv_element(struct fx_midiverb *s, int32_t n, const int32_t r[2], const int32_t last[3], int32_t o, int32_t cls,
                              int32_t neg, int32_t kx, int32_t cv, int32_t keep)
{
    int32_t *const e = s->e;
    for (int i = 0; i < 2; ++i) {
        if (r[i] >= 0) {
            e[n + i] = mv_wait[r[i]];
            s->ring[n + i] = (cell)((mv_wait_src[r[i]] + 1) * 4 + mv_wait_cls[r[i]]);
        } else {
            e[n + i] = last[0];
            s->ring[n + i] = (cell)last[1];
        }
    }
    e[n + 2] = o;
    s->ring[n + 2] = (cell)cls;
    e[n + 3] = neg, e[n + 4] = kx, e[n + 5] = cv, e[n + 6] = keep;
}

/* Stream word i, an offset: listed outside the pairs (ord[], returns the new count) or inside one. */
static inline int32_t mv_offset(struct fx_midiverb *s, int32_t i, int32_t ns, const uint16_t *b)
{
    const int32_t code = s->ring[i], c = code & 3;
    if (!c) {
        s->ord[ns] = (uint16_t)i;
        return ns + 1;
    }
    const int32_t l = c - 1, x = s->ni[l]++;
    s->at[l][x] = i, s->ins[l][x] = s->e[i];
    if (b && code >= 4) /* the LFO's reads: its block names the module's word (u[] index + 1) */
        for (int r = 0; r < 2; ++r)
            if ((code >> 2) == b[41 * l + 7 + r])
                s->lfo_at[l][r] = x;
    return ns;
}

/* The program's units (u[]) into the stream, at base 0 (fx_midiverb.h; tests/gen_tables.py compiled mirrors it). */
#pragma section("seg_l2_swco")
static void mv_compile(struct fx_midiverb *s)
{
    int32_t *const e = s->e;
    const int32_t *const u = s->u;
    int32_t n = 0, nw = 0, cls = 0, nsh = 0, op = -1, out_l = 0, out_r = 0;
    int32_t last[3] = { s->in, 0, 0 }; /* the word the store before wrote: offset, pair (at first the input's) */
    s->pad_in = 0;
    for (int32_t i = 0; i < s->nu;) {
        const int32_t h = u[i++], kind = h >> 3;
        if (kind == K_END)
            break;
        if (kind == K_TICK) {
            ++i;
            continue;
        }
        for (int32_t j = h & 7; j; --j, ++nw, ++i)
            mv_wait[nw] = u[i], mv_wait_cls[nw] = (uint8_t)cls, mv_wait_src[nw] = (int16_t)i;
        if (kind == K_RUN)
            continue;
        const int32_t arg = u[i++];
        if (kind == K_SH) {
            ++nsh;
            cls = nsh & 1 ? (nsh + 1) >> 1 : 0;
            continue;
        }
        if (kind >= K_OUTR) { /* an output; OUTc drops the reads so far and what the store before kept */
            if (kind <= K_OUTRC)
                out_r = arg;
            else
                out_l = arg;
            if (kind == K_OUTRC || kind == K_OUTLC) {
                nw = 0;
                if (op >= 0)
                    e[op + 4] = e[op + 5] = 0;
            }
            continue;
        }
        int32_t w = 0, r[2];
        for (; nw - w > 2; w += 2, n += 7) { /* two reads ahead, the first one's word written back */
            r[0] = w, r[1] = w + 1;
            mv_element(s, n, r, last, mv_wait[w], mv_wait_cls[w], 0, -1, 0, -1);
        }
        r[0] = w < nw ? w : -1, r[1] = w + 1 < nw ? w + 1 : -1;
        const int32_t made_up = (r[0] < 0) + (r[1] < 0);
        if (op >= 0)
            e[op + 5] -= made_up;
        else
            s->pad_in += made_up;
        mv_element(s, n, r, last, arg, cls, kind == K_STN || kind == K_STNC ? -1 : 0, /* neg */
                   kind == K_ST ? -1 : 0,                                           /* kx: ST keeps x */
                   kind == K_ST || kind == K_STN ? 1 : 0, 0);                       /* cv: ST, STN keep v */
        op = n, last[0] = arg, last[1] = cls, n += 7, nw = 0;
    }
    s->ne = n / 7;
    s->ring[n] = 0, e[n++] = out_l;
    s->ring[n] = 0, e[n++] = out_r;
}

/* Build the offset lists from this instance's map. */
#pragma section("seg_l2_swco")
static void mv_index(struct fx_midiverb *s)
{
    const int32_t n = s->ne * 7 + 2;
    /* the offsets: outside the pairs into ord[], inside into at[] and ins[] */
    int32_t ns = 0;
    s->ni[0] = s->ni[1] = 0;
    s->lfo_at[0][0] = s->lfo_at[0][1] = s->lfo_at[1][0] = s->lfo_at[1][1] = DUMMY;
    const uint16_t *b = s->lfo_id != MV_NO_LFO ? mv_lfo[s->lfo_id] : 0;
    for (int32_t i = 0; i < n - 2; i += 7)
        for (int32_t j = 0; j < 3; ++j)
            ns = mv_offset(s, i + j, ns, b);
    ns = mv_offset(s, n - 2, ns, b);
    ns = mv_offset(s, n - 1, ns, b);
    s->ns = ns, s->wrapped = ns;
    s->ins[0][DUMMY] = s->ins[1][DUMMY] = 0;
}

/* Both passes share the same scratch, so always run them in one block. */
#pragma section("seg_l2_swco")
static void mv_sort(struct fx_midiverb *s)
{
    int32_t *const e = s->e;
    const int32_t ns = s->ns;
    /* ord[] by offset, rising: two passes of 7 bits (offsets are below 2^14) */
    for (int pass = 0; pass < 2; ++pass) {
        uint16_t *from = pass ? mv_tmp : s->ord, *to = pass ? s->ord : mv_tmp;
        const int32_t shift = 7 * pass;
        for (int i = 0; i < 129; ++i)
            mv_count[i] = 0;
        for (int32_t i = 0; i < ns; ++i)
            ++mv_count[((e[from[i]] >> shift) & 127) + 1];
        for (int i = 1; i < 129; ++i)
            mv_count[i] += mv_count[i - 1];
        for (int32_t i = 0; i < ns; ++i)
            to[mv_count[(e[from[i]] >> shift) & 127]++] = from[i];
    }
}

/* A program into the state: its slices of the pool, joined (fx_midiverb_tables.h), then compiled. */
#pragma section("seg_l2_swco")
static void mv_load(struct fx_midiverb *s, int32_t g)
{
    int32_t n = -1; /* the stream's first word is the input's offset */
    for (int32_t t = mv_first[g]; t < mv_first[g + 1]; ++t) {
        const uint16_t *from = mv_pool + mv_tok_at[t];
        for (int32_t k = mv_tok_len[t]; k; --k, ++n) {
            if (n < 0)
                s->in = *from++;
            else
                s->u[n] = *from++;
        }
    }
    s->nu = n;
    s->lfo_id = mv_lfo_of[g];
    s->shift[0] = s->shift[1] = 0;
}

/* verify.py model(): the program's start (and the tail kill's): the ring's base and the outputs from zero; the ring
 * clears during the quiet calls. */
static inline void mv_restart(struct fx_midiverb *s)
{
    s->p = 0;
    if (s->playing != NONE)
        mv_unwrap(s);
    s->y_prev[0] = s->y_prev[1] = s->y_cur[0] = s->y_cur[1] = 0;
    s->counter = QUIET_CALLS;
}

/* A row word as the Octatrack's 24-bit parameter word: value << 16, the fraction below; out of range clamps and drops
 * the fraction. */
static inline int32_t mv_word(int32_t w)
{
    const int32_t v = w >> 8;
    return v < 0 ? 0 : v > 127 ? 127 << 16 : (v << 16) | ((w & 0xff) << 8);
}
static inline int32_t mv_zone(int32_t w, int32_t count)
{
    const int32_t v = w >> 8, c = v < 0 ? 0 : v > 127 ? 127 : v;
    const int32_t z = (c * count) >> 7;
    return z < count ? z : count - 1;
}

/* A bus sample as the Octatrack DSP's 24-bit word: trunc(x * 2^23), clamped; NaN 0. */
static inline int32_t mv_k(float x)
{
    const float v = x * 8388608.0f;
    return (int32_t)(v >= 8388607.0f ? 8388607.0f : v > -8388608.0f ? v : v < 0.0f ? -8388608.0f : 0.0f);
}

/* x's bits (the out loop's tests are on them: no branch) */
static inline uint32_t mv_bits(float x)
{
    union {
        float f;
        uint32_t u;
    } b;
    b.f = x;
    return b.u;
}

#pragma section("seg_l2_swco")
void fx_midiverb_init(struct fx_midiverb *s, const int32_t *params)
{
    (void)params;
    /* Clear the control fields that survive from one block to the next.
     * Each new program overwrites the compiled stream before use. The private
     * delay is cleared incrementally in the first 31 quiet blocks. */
    s->playing = s->loading = NONE;
    s->loaded = s->counter = s->fade = s->kill = s->wet_mix = s->step = 0;
    s->p = s->y_prev[0] = s->y_prev[1] = s->y_cur[0] = s->y_cur[1] = 0;
    s->lfo_id = MV_NO_LFO;
}

#pragma section("seg_l2_swco")
void fx_midiverb(float *bus, struct fx_midiverb *s, const int32_t *params)
{
    cell *ring = s->ring;
    const int32_t g = mv_value[mv_zone(params[3], 3)][mv_zone(params[0], MV_VALUES)];
    const int32_t lev = mv_word(params[1]);
    int32_t mix = mv_word(params[5]);
    if (mix == 0x7f0000)
        mix = 0x7fffff;
    const int kill = FX_MIDIVERB_KILL(params) ? 1 : 0;

    /* verify.py model(), one call: the kill, a fade, a new program; then the quiet calls. */
    if (kill) {
        if (!s->kill) {
            s->kill = 1, s->fade = 0;
            mv_restart(s);
        }
    } else if (s->fade) {
        s->kill = 0;
        if (!--s->fade)
            s->playing = NONE;
    } else if (s->playing != g) {
        if (s->loading != g && s->playing != NONE) {
            s->fade = FADE_CALLS, s->step = mix >> 8, s->wet_mix = mix;
        } else if (s->loading != g) {
            s->loading = g, s->loaded = 5, s->playing = NONE;
            s->p = 0;
            mv_load(s, g);
            s->lfo_count = 0;
            s->lfo[0] = s->lfo[1] = s->lfo[2] = s->lfo[3] = 0;
            mv_restart(s);
        }
    }
    if (!kill)
        s->kill = 0;
    int quiet;
    if (s->counter) {
        /* Prepare across four quiet blocks. All shared scratch is consumed
         * within a single phase, before the next instance gets its turn. */
        if (s->loaded > 1) {
            --s->loaded;
            if (s->loaded == 3) {
                mv_compile(s);
            } else if (s->loaded == 2) {
                mv_index(s);
            } else if (s->loaded == 1) {
                mv_sort(s);
            }
        }
        --s->counter; /* the ring clears meanwhile, the engine's way: 512 words a call, from the top */
        cell *c = ring + s->counter * CLEAR_WORDS;
        int32_t n = RING - s->counter * CLEAR_WORDS;
        for (n = n < CLEAR_WORDS ? n : CLEAR_WORDS; n; --n)
            *c++ = 0;
        quiet = 1;
    } else {
        if (s->loaded)
            s->playing = s->loading, s->loading = NONE, s->loaded = 0;
        quiet = s->kill || s->playing == NONE;
    }
    const int write = mix != 0; /* MIX 0: the bus stays as it came; the program runs on */
    if (quiet && !write)
        return;
    if (!quiet && !s->fade)
        s->wet_mix = mix;

    /* The bus as 24-bit words, L then R; then the wet, a sample at a time: a block is an even count of samples, so a
     * program sample is every second one. */
    int32_t k[2 * N], w[2 * N];
    for (int i = 0; i < 2 * N; ++i)
        k[i] = mv_k(bus[i]);
    if (quiet) {
        for (int i = 0; i < 2 * N; ++i)
            w[i] = 0;
    } else {
        const int32_t lv = lev >> 8; /* LEVL's word has 8 zero bits: x0 * lev >> 21 is x0 * lv >> 13, split exactly */
        for (int n = 0; n < N; n += 2) {
            const int32_t held = (k[n] + k[N + n]) >> 1;
            w[n] = (s->y_prev[0] + s->y_cur[0]) >> 1;
            w[N + n] = (s->y_prev[1] + s->y_cur[1]) >> 1;
            const int32_t x0 = (k[n + 1] + k[N + n + 1] + 2 * held) >> 2;
            const int32_t x1 = mv_clamp24((x0 >> 13) * lv + (((x0 & 8191) * lv) >> 13));
            const int32_t m = x1 >> 12; /* the 12-bit converter */
            s->y_prev[0] = s->y_cur[0], s->y_prev[1] = s->y_cur[1];
            mv_run(s, ring, m + (m < 0));
            w[n + 1] = s->y_prev[0];
            w[N + n + 1] = s->y_prev[1];
        }
    }
    const int fading = !quiet && s->fade;
    const int32_t wm0 = s->wet_mix, step = s->step;
    if (fading) /* the fade falls on, a step a sample, to 0 */
        s->wet_mix = wm0 > N * step ? wm0 - N * step : 0;
    if (!write)
        return;

    /* q = floor((wet * wm - K * mix) / 2^23), into w[]. With no fade and a whole MIX it is ((wet - K) * MIX) >> 7, at
     * MIX 127 (0x7fffff) (wet - K) + ((K - wet) >> 23); otherwise the 64-bit products. */
    /* Walk from the end so the SHARC compiler leaves MODE1 (SIMD) alone. */
    if (fading) {
        for (int i = 2 * N; i-- > 0;) {
            const int32_t f = wm0 - ((i & (N - 1)) + 1) * step;
            const int64_t wm = f > 0 ? f : 0;
            w[i] = (int32_t)(((int64_t)w[i] * wm - (int64_t)k[i] * mix) >> 23);
        }
    } else if (mix == 0x7fffff) {
        for (int i = 2 * N; i-- > 0;)
            w[i] = (w[i] - k[i]) + ((k[i] - w[i]) >> 23);
    } else if ((mix & 0xffff) == 0) {
        const int32_t v7 = mix >> 16;
        for (int i = 2 * N; i-- > 0;)
            w[i] = ((w[i] - k[i]) * v7) >> 7;
    } else {
        const int64_t wm = quiet ? 0 : mix;
        for (int i = 2 * N; i-- > 0;)
            w[i] = (int32_t)(((int64_t)w[i] * wm - (int64_t)k[i] * mix) >> 23);
    }
    /* out: x + q / 2^23 - r * mix / 2^23, r = x - K / 2^23, what the 24-bit word does not hold, kept at the dry's share;
     * none for NaN, inf, or below 1e-18. Nothing written where q and r are 0. */
    const float mixf = (float)mix * (1.0f / 8388608.0f);
    for (int i = 0; i < 2 * N; ++i) {
        const float x = bus[i];
        const float r = x - (float)k[i] * (1.0f / 8388608.0f);
        const uint32_t m = mv_bits(r) & 0x7fffffffu; /* |r|: 1e-18 is 0x219392ef, 256 0x43800000, NaN above inf */
        const int keep = m - 0x219392efu < 0x43800000u - 0x219392efu;
        const float y = x + ((float)w[i] * (1.0f / 8388608.0f) - (keep ? r : 0.0f) * mixf);
        bus[i] = w[i] || keep ? y : x; /* x as it was: its bits (-0, a NaN's) unchanged */
    }
}
