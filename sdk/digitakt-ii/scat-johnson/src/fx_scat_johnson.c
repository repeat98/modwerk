/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* Scat Johnson for the Digitakt II's sound chip (ADSP-21569, float, 48 kHz, 32-sample blocks), ported from the
 * Octatrack module sdk/octatrack/modules/scat-johnson (reference.py is its bit-exact model).
 *
 * The state machine is reference.py's, line for line, as integer code: the hash, the 16-step cycle, MODE, the cards,
 * the gate's length, the marks for SWAP. So a SEED plays the same events and cards as on the Octatrack (with SWAP
 * above 0, whether an older slice is in reach can differ: README.md). What changes:
 * - the grid comes from the timing record in the row (fx_time.h): samples a 1/16 at the track's speed (slot 13), the
 *   track's hits as a NOTE count, the transport as a playing bit and a PLAY count (slot 12). No record: dry.
 * - the block is split at tick boundaries, so a step starts on its sample, not at the next call;
 * - the ring is float (mono, (L+R)/2 as on the Octatrack), reached through fx_scat_buffers.h, and read only where
 *   this instance wrote since its start (the watermark);
 * - the audio path (read, one-pole, envelopes, mix) is float; the envelopes stay the Octatrack's Q23 ramps.
 * Code is placed in L2 (seg_l2_swco), as the other ports: the base runs effects' code from L2 through the cache. */
#include "fx_scat_johnson.h"
#include "fx_scat_buffers.h"
#include "fx_scat_tables.h"
#include "fx_time.h"

#define FR FX_SCAT_JOHNSON_FRAMES
#define R FX_SCAT_RING_LEN
#define LMAX FX_SCAT_LMAX
#define HEAD_WRAP (R - 128) /* the head moves by R once past this: a block at twice the speed stays in reach */
#define CYCLE 16
#define SWAP_WARM 8         /* SWAP waits for 8 marks after a start or PLAY, as on the Octatrack */
#define HOLD_BLOCKS 8       /* a hit under the stopped flag counts as PLAY's for 8 blocks */
#define PLAY_DEDUP 4        /* a PLAY count within 4 blocks of a PLAY's step 0 is that PLAY */
#define ATTACK 0x40000      /* the envelopes rise in 32 samples */
#define RELEASE 0x20000     /* and fall in 64 */
#define FULL 0x7fffff
#define SILENT 48000        /* 1 s of silence in: no new events */
#define SILENT_STOP 192000  /* 4 s: the cycle starts again at the next hit */
#define SILENT_MAX 0x100000
#define STEP_MIN 256        /* samples a 1/16, clamped (2X at 300 BPM is 1,200; 1/8X at 30 BPM 192,000) */
#define STEP_MAX 0x100000
#define UAT_MAX 0x40000000  /* the unit's age stops here: no signed overflow when nothing ends it (12 h at 48 kHz) */
#define K1 0x6b2a4d
#define K2 0x3f1c7b
#define PEAK_ON 7.62939453125e-06f   /* 2^-17: the Octatrack's 64 in 24 bits */
#define TINY 5.9604644775390625e-08f /* 2^-24: smaller ring words and filter states are 0 */
#define Q23 1.1920928955078125e-07f  /* 2^-23 */

_Static_assert(R >= 256 && R - HEAD_WRAP == 128 && LMAX > 0, "the ring is too short");
_Static_assert((FX_SCAT_MARKS & (FX_SCAT_MARKS - 1)) == 0 && FX_SCAT_MARKS >= SWAP_WARM, "marks");

#ifdef FX_SCAT_TRACE
/* Host test builds only: the decisions, for the comparison with model/sj48.py and reference.py. */
void fx_scat_trace(const struct fx_scat_johnson *s, int at, int kind, int a, int b, int c, int d, int e, int f, int g);
static int trace_at;
#define TRACE(kind, a, b, c, d, e, f, g) fx_scat_trace(s, trace_at, kind, a, b, c, d, e, f, g)
#define TRACE_AT(o) (trace_at = (o))
#else
#define TRACE(kind, a, b, c, d, e, f, g) ((void)0)
#define TRACE_AT(o) ((void)0)
#endif

static const int8_t SIZE_D[6] = { 4, 4, 3, 1, 1, 1 }; /* ticks a step: 1/64 1/32 1/24 1/16 1/8 1/4 */
static const int8_t SIZE_M[6] = { 1, 2, 2, 1, 2, 4 }; /* ticks a unit */
static const int8_t LEN_STEPS[8] = { 1, 2, 3, 4, 6, 8, 12, 16 };

/* ---- integer helpers ------------------------------------------------------------------------------------------ */

static inline int32_t s24(int32_t v)
{
    return (int32_t)((uint32_t)v << 8) >> 8;
}

/* hi(mpy(v, k)) of the DSP56300 for v signed 24-bit and 0 < k < 2^23: bits 23..46 of v k as a signed 24-bit word.
 * In 32-bit pieces (no 64-bit multiply): v = vh 2^12 + vl, k = kh 2^12 + kl. */
static inline int32_t mulhi(int32_t v, int32_t k)
{
    const int32_t vh = v >> 12, vl = v & 0xfff, kh = k >> 12, kl = k & 0xfff;
    const int32_t a = vl * kl, b = vh * kl + vl * kh, c = vh * kh;
    return s24(2 * c + ((b + (a >> 12)) >> 11));
}

/* reference.py's hash: every decision is a function of (SEED, position) only. */
#pragma section("seg_l2_swco")
static int32_t hash24(int32_t v)
{
    v = s24(v);
    const int32_t h1 = s24(mulhi(v, K1) ^ v);
    const int32_t h2 = s24(mulhi(h1, K2) ^ ((h1 & 0xffffff) >> 9));
    return h2 & 0xffffff;
}

static inline int32_t c7(int32_t h)
{
    return h & 0x7f;
}

/* n / d for d > 0 by shifts, no library call: 32 steps. Runs on a tempo change (the 1X step from tempo120 when STEP
 * is 0, cached by tempo), on a step or SIZE change at 1/24 (the tick, step / 3), and once at every unit's start (how
 * long the source lasts at its rate). */
#pragma section("seg_l2_swco")
static uint32_t udiv(uint32_t n, uint32_t d)
{
    uint32_t q = 0, r = 0;
    for (int i = 31; i >= 0; --i) {
        r = (r << 1) | ((n >> i) & 1u);
        if (r >= d) {
            r -= d;
            q |= 1u << i;
        }
    }
    return q;
}

/* A word as the 0..127 value (the knob's whole number). */
static inline int32_t v7(int32_t w)
{
    const int32_t v = w >> 8;
    return v < 0 ? 0 : v > 127 ? 127 : v;
}

/* A stepped knob: zone value x count / 128, as the base's FX Setup gives it. */
static inline int32_t stepped(int32_t w, int32_t count)
{
    const int32_t k = (v7(w) * count) >> 7;
    return k < count - 1 ? k : count - 1;
}

/* The bus word when 2^-24 <= |x| < 2^64 (exponent 103..190), else 0: an integer test, so a NaN, an infinity, a huge,
 * a subnormal or a word under -144 dBFS never reaches the ring or the wet path (no subnormal can come of it). */
static inline float clean(float x)
{
    union { float f; uint32_t u; } v;
    v.f = x;
    return ((v.u >> 23) & 0xffu) - 103u < 88u ? x : 0.0f;
}

static inline int32_t uhash(const struct fx_scat_johnson *s, int32_t j, int32_t salt)
{
    return hash24(s->h0 ^ ((j << 16) | (salt << 8)));
}


/* ---- the state machine (reference.py's Model) ----------------------------------------------------------------- */

#pragma section("seg_l2_swco")
static void end_event(struct fx_scat_johnson *s)
{
    TRACE('E', 0, 0, 0, 0, 0, 0, 0);
    s->ev = 0;
    s->live_unit = 0;
    s->pending = 0;
    s->envs = -RELEASE;
    s->menvs = -RELEASE;
    s->rec = 1;
}

#pragma section("seg_l2_swco")
static void start_unit(struct fx_scat_johnson *s, const float *ring)
{
    const int32_t j = s->unit;
    s->uat = 0;
    const int32_t hs = uhash(s, j, 1); /* SWAP's card and its reach */
    int32_t swap = 0;
    if (c7(hs) < s->swap && s->nmarks >= SWAP_WARM) {
        const int32_t k = (1 + ((hs >> 7) & 3)) * s->m;
        if (k < s->nmarks) {
            const int32_t mark = s->marks[(s->mi - 1 - k) & (FX_SCAT_MARKS - 1)];
            int32_t back = s->w - mark;
            if (back < 0)
                back += R;
            if (s->ulen <= back && back + s->ulen <= LMAX) { /* ends before the writer, and fits the ring */
                swap = 1;
                s->src = mark;
            }
        }
    }
    if (j == 0 && !swap) { /* the live unit: the dry plays while the ring captures it */
        s->live_unit = 1;
        s->envs = -RELEASE;
        s->rec = 1;
        TRACE('U', j, 1, 0, 0, 0, 0, 0);
        return;
    }
    s->live_unit = 0;
    if (j >= 1) {
        if (s->rec) { /* the capture is what the writer recorded since the start */
            int32_t got = s->w - s->cap;
            if (got < 0)
                got += R;
            s->srclen = got < s->ulen ? got : s->ulen;
        }
        s->rec = 0; /* frozen until the event ends */
    } else {
        s->srclen = s->ulen;
    }
    if (!swap)
        s->src = s->cap;
    /* the cards */
    const int32_t hp = uhash(s, j, 2);
    const int32_t amount = (s->ptch > 64 ? s->ptch - 64 : 64 - s->ptch) << 1;
    int32_t rate = 0x200000;
    if (j >= 1 && c7(hp) < amount) {
        const int32_t pick = (hp >> 7) & 1;
        rate = s->ptch > 64 ? (pick ? 0x400000 : 0x300000) : (pick ? 0x100000 : 0x180000);
    }
    const int32_t hr = uhash(s, j, 3);
    int32_t head = 0;
    if (j >= 1 && c7(hr) < s->rev) {
        rate = -rate;
        head = s->srclen - 1;
    }
    s->pos4 = head << 2;
    s->rate = rate;
    const int32_t famount = s->filt > 64 ? s->filt - 64 : 64 - s->filt;
    int32_t rung = j * (famount >> 3);
    if (rung > 15)
        rung = 15;
    int32_t kind;
    if (s->filt < 64) { /* low-pass, closing a few rungs a repeat */
        s->g = FX_SCAT_GTAB[15 - rung];
        s->fb = 0.0f;
        s->fc = 1.0f;
        kind = 1;
    } else if (s->filt > 64) { /* high-pass, rising a few rungs a repeat */
        s->g = FX_SCAT_GTAB[rung];
        s->fb = 1.0f;
        s->fc = -1.0f;
        kind = 2;
    } else {
        s->g = 1.0f;
        s->fb = 1.0f;
        s->fc = 0.0f;
        kind = 0;
    }
    int32_t at = s->src + head; /* the filter starts at the first sample: no thump */
    if (at < 0)
        at += R;
    else if (at >= R)
        at -= R;
    s->z = at < s->filled ? ring[at] : 0.0f; /* only words written since the start */
    /* the gate: GATE's share of the unit, or the source at its rate, less the release; at least 32 */
    const int32_t hg = uhash(s, j, 4);
    int32_t gate = s->gate;
    if (c7(hg) < (s->vary >> 1))
        gate >>= 1;
    const int32_t g = gate >= 127 ? s->ulen - (s->ulen > 0) : (s->ulen * (gate + 1)) >> 7;
    const int32_t avail = (int32_t)udiv((uint32_t)s->srclen << 2, (uint32_t)((rate < 0 ? -rate : rate) >> 19));
    int32_t rel = (g < avail ? g : avail) - 64;
    if (rel < 32)
        rel = 32;
    s->rel = rel;
    s->envs = ATTACK;
    s->menvs = ATTACK;
    (void)kind;
    TRACE('U', j, 0, s->src, s->srclen, rate, kind * 16 + rung, rel);
}

#pragma section("seg_l2_swco")
static void decide(struct fx_scat_johnson *s, const float *ring)
{
    const int32_t p = s->pos;
    const int32_t h0 = hash24((s->seed << 16) | (p << 8));
    int32_t on;
    if (s->mode == 0) { /* EVEN: DENS of 16 steps, spread, rotated by the seed */
        const int32_t k = (s->dens + 4) >> 3;
        const int32_t rot = hash24((s->seed << 16) | 0xff00) & 15;
        on = ((((p + rot) & 15) * k) & 15) < k;
    } else if (s->mode == 1) { /* RAND: each step its own chance */
        on = c7(h0) < s->dens;
    } else { /* FILL: the chance grows toward the end of the cycle */
        const int32_t t = (s->dens * (p + 1)) >> 3;
        on = c7(h0) < (t < 127 ? t : 127);
    }
    if (!on) {
        TRACE('D', p, 0, 0, 0, 0, 0, 0);
        return;
    }
    s->h0 = h0;
    int32_t units = LEN_STEPS[s->len] * s->d;
    if (s->m == 2)
        units >>= 1;
    else if (s->m == 4)
        units >>= 2;
    if (c7(uhash(s, 0xff, 0)) < s->vary && units <= 64) /* VARY: twice as many, shorter units' worth of repeats */
        units <<= 1;
    s->units = units > 2 ? units : 2;
    s->ev = 1;
    s->unit = 0;
    s->utk = 0;
    s->cap = s->w; /* the capture starts at the writer, now */
    const int32_t u = s->tlen * s->m;
    s->ulen = u < LMAX ? u : LMAX;
    s->rec = 1;
    TRACE('D', p, 1, s->units, s->ulen, h0, s->cap, 0);
    start_unit(s, ring);
}

/* A tick boundary (every 1/d step), or a step boundary. */
#pragma section("seg_l2_swco")
static void tick(struct fx_scat_johnson *s, const float *ring, int32_t step)
{
    if (step)
        TRACE('B', s->pos, 0, 0, 0, 0, 0, 0);
    if (s->rec) { /* a mark: where this tick starts in the ring */
        s->marks[s->mi] = s->w;
        s->mi = (s->mi + 1) & (FX_SCAT_MARKS - 1);
        if (s->nmarks < FX_SCAT_MARKS)
            s->nmarks++;
    }
    if (s->ev) {
        if (++s->utk >= s->m) {
            s->utk = 0;
            if (++s->unit >= s->units) {
                end_event(s);
            } else if (s->env) { /* the gate still open: close it, the unit waits for it */
                s->envs = -RELEASE;
                s->pending = 1;
            } else {
                start_unit(s, ring);
            }
        }
    }
    if (step && !s->ev && s->quiet < SILENT)
        decide(s, ring);
}

/* Everything init sets: the grid and the event, the writer at 0 and the watermark empty. The ring is not cleared. */
#pragma section("seg_l2_swco")
static void start(struct fx_scat_johnson *s, const int32_t *params, float *ring)
{
    int32_t *word = (int32_t *)s;
    for (unsigned int i = 0; i < sizeof *s / sizeof(int32_t); ++i)
        word[i] = 0;
    s->ring = ring;
    s->live = params != 0; /* init without a row: the first block with one starts again and takes its counts */
    s->rec = 1;
    s->d = 1;
    s->m = 1;
    s->fb = 1.0f;
    s->g = 0.0f;
    s->fc = 0.0f;
    s->z = 0.0f;
    s->mix = 0.0f;
    s->peak = 0.0f;
    s->wet = 0.0f;
    s->since = 255;
    if (params) {
        s->notes = (int32_t)fx_note_count(params);
        s->plays = (int32_t)fx_play_count(params);
    }
}

#pragma section("seg_l2_swco")
void fx_scat_johnson_init(struct fx_scat_johnson *s, const int32_t *params)
{
    start(s, params, FX_SCAT_BEGIN(s));
}

/* The samples of one segment: the writer, the peak, and (unless listening) the repeat and the mix. Written for selcc:
 * every choice inside the loops a conditional move, few live values (the head in quarter samples). */
#pragma section("seg_l2_swco")
static void run(struct fx_scat_johnson *s, float *ring, float *bus, int32_t o, int32_t n, int32_t listen)
{
    float *left = bus + o, *right = bus + FR + o;
    int32_t w = s->w, filled = s->filled;
    const int32_t step = s->rec; /* a frozen writer rewrites its own next word */
    float peak = s->peak;
    if (listen) {
        for (int32_t i = 0; i < n; ++i) {
            float m = 0.5f * (clean(left[i]) + clean(right[i]));
            m = m > 1.0f ? 1.0f : m;
            m = m < -1.0f ? -1.0f : m;
            const float a = m < 0.0f ? -m : m;
            m = a < TINY ? 0.0f : m;
            ring[w] = m;
            filled = w < filled ? filled : w + 1;
            w += step;
            w = w < R ? w : 0;
            peak = a > peak ? a : peak;
        }
    } else {
        const int32_t src = s->src, rate4 = s->rate >> 19; /* quarter samples a sample: 2, 3, 4, 6 or 8, signed */
        int32_t pos4 = s->pos4, env = s->env, menv = s->menv;
        const int32_t envs = s->envs, menvs = s->menvs;
        float z = s->z, wet = s->wet;
        const float g = s->g, fb = s->fb, fc = s->fc, mixq = s->mix * Q23; /* exact: a power of two */
        for (int32_t i = 0; i < n; ++i) {
            const float lo = left[i], ro = right[i];
            const float l = clean(lo), r = clean(ro);
            float m = 0.5f * (l + r);
            m = m > 1.0f ? 1.0f : m;
            m = m < -1.0f ? -1.0f : m;
            const float a = m < 0.0f ? -m : m;
            m = a < TINY ? 0.0f : m;
            ring[w] = m;
            filled = w < filled ? filled : w + 1;
            w += step;
            w = w < R ? w : 0;
            peak = a > peak ? a : peak;
            /* the read head */
            pos4 += rate4;
            int32_t i0 = src + (pos4 >> 2);
            i0 = i0 < R ? i0 : i0 - R;
            i0 = i0 < 0 ? i0 + R : i0;
            int32_t i1 = i0 + 1;
            i1 = i1 < R ? i1 : 0;
            float s0 = ring[i0], s1 = ring[i1];
            s0 = i0 < filled ? s0 : 0.0f;
            s1 = i1 < filled ? s1 : 0.0f;
            const float x = s0 + (s1 - s0) * ((float)(pos4 & 3) * 0.25f);
            /* the one-pole, and its blend */
            z = z + (x - z) * g;
            const float y = x * fb + z * fc;
            /* the envelopes */
            env += envs;
            env = env < FULL ? env : FULL;
            env = env > 0 ? env : 0;
            menv += menvs;
            menv = menv < FULL ? menv : FULL;
            menv = menv > 0 ? menv : 0;
            const float yg = y * ((float)env * Q23);
            wet = yg;
            const float mm = (float)menv * mixq;
            const float ol = l + (yg - l) * mm, orr = r + (yg - r) * mm;
            left[i] = mm != 0.0f ? ol : lo;
            right[i] = mm != 0.0f ? orr : ro;
        }
        z = z < TINY && z > -TINY ? 0.0f : z;
        s->pos4 = pos4;
        s->env = env;
        s->menv = menv;
        s->z = z;
        s->wet = wet;
    }
    s->w = w;
    s->filled = filled;
    s->peak = peak;
}

/* The first block without the timing record, the row or the ring (or on a moved ring) while a repeat sounded: the
 * last sample's mix, dry + (wet - dry) mm, goes on with the repeat held at its last value and mm falling to 0 in exact
 * steps of mm / 32, so the block ends dry, bit for bit, with no step. Reads neither the ring nor the row. */
#pragma section("seg_l2_swco")
static void fade(float *bus, float wet, float mm)
{
    float *left = bus, *right = bus + FR;
    for (int32_t i = 0; i < FR; ++i) {
        const float f = mm * ((float)(FR - 1 - i) * (1.0f / FR)); /* 31/32 mm .. 0 */
        const float lo = left[i], ro = right[i];
        const float l = clean(lo), r = clean(ro);
        const float ol = l + (wet - l) * f, orr = r + (wet - r) * f;
        left[i] = f != 0.0f ? ol : lo;
        right[i] = f != 0.0f ? orr : ro;
    }
}

#pragma section("seg_l2_swco")
void fx_scat_johnson(float *bus, struct fx_scat_johnson *s, const int32_t *params)
{
    float *ring = FX_SCAT_RING(s);
    /* no timing record: dry, never a clock of its own. No row or no ring: dry. A moved ring: the old one is gone; this
     * block as if it had none, the next starts again on the new one. */
    if (!params || !ring || !fx_tempo120(params) || (s->live && s->ring != ring)) {
        if (s->live) { /* it just went: fade from the mix the last block ended on */
            const float was = (float)s->menv * (s->mix * Q23);
            if (was != 0.0f)
                fade(bus, s->wet, was);
            s->live = 0;
        }
        return;
    }
    if (!s->live)
        start(s, params, ring);
    /* the knobs, once a block */
    s->seed = v7(params[0]);
    s->dens = v7(params[1]);
    s->size = stepped(params[2], 6);
    s->len = stepped(params[3], 8);
    s->gate = v7(params[4]);
    {
        int32_t w = params[5];
        w = w < 0 ? 0 : w > 0x7fff ? 0x7fff : w;
        s->mix = w >= 0x7f00 ? 1.0f : (float)w * (1.0f / 32768.0f);
    }
    s->mode = stepped(params[6], 3);
    s->vary = v7(params[7]);
    s->ptch = v7(params[8]);
    s->rev = v7(params[9]);
    s->filt = v7(params[10]);
    s->swap = v7(params[11]);
    /* the grid: samples a 1/16 at the track's speed */
    int32_t step = (int32_t)fx_step_samples(params);
    if (step) {
        s->tkey = 0;
    } else { /* the 1/16 at 1X from the tempo: divided once a tempo; s->step holds it (clamped) since */
        const int32_t t = (int32_t)fx_tempo120(params);
        if (t == s->tkey) {
            step = s->step;
        } else {
            step = (int32_t)udiv(FX_TIME_STEP_DIVIDEND, (uint32_t)t);
            s->tkey = t;
        }
    }
    step = step < STEP_MIN ? STEP_MIN : step > STEP_MAX ? STEP_MAX : step;
    const int32_t d = SIZE_D[s->size];
    if (step != s->step || d != s->d) {
        s->step = step;
        s->d = d;
        s->tlen = d == 1 ? step : d == 4 ? step >> 2 : (int32_t)udiv((uint32_t)step, 3u);
        s->half = step >> 1;
    }
    s->m = SIZE_M[s->size];
    const int32_t st = !fx_playing(params);
    const int32_t notes = (int32_t)fx_note_count(params), plays = (int32_t)fx_play_count(params);
    const int32_t hit = notes != s->notes, played = plays != s->plays;
    s->notes = notes;
    s->plays = plays;
    if (s->since < 255)
        s->since++;

    for (int32_t o = 0; o < FR;) {
        TRACE_AT(o);
        /* a frozen writer: a capture that reached LMAX */
        if (s->ev && s->live_unit && s->rec) {
            int32_t got = s->w - s->cap;
            if (got < 0)
                got += R;
            if (got >= LMAX) {
                s->rec = 0;
                s->srclen = s->ulen; /* the whole limit: a repeat finds the writer frozen and keeps it */
            }
        }
        if (o == 0) {
            /* after four seconds of silence in: no event, the cycle starts again at the next hit */
            if (s->quiet >= SILENT_STOP) {
                if (s->ev)
                    end_event(s);
                s->pos = CYCLE - 1;
            }
            /* the transport: STOP ends the event; while stopped with no event the clock waits at the cycle's end,
             * armed, so the cycle starts at step 0 on the first hit or as the transport runs. A PLAY count while
             * running (a restart, or a PLAY whose playing bit came first) is PLAY's edge once more, unless that PLAY
             * already made its step 0 in the last few blocks. */
            if (played && !st && s->since >= PLAY_DEDUP)
                s->was_stopped = 1;
            if (st && !s->was_stopped && s->ev)
                end_event(s);
            if (st && s->hold)
                s->hold--;
            if (!st && s->was_stopped && !s->hold) {
                if (s->ev)
                    end_event(s);
                s->armed = 1;
                s->pos = CYCLE - 1;
            }
            s->was_stopped = st;
            if (!st)
                s->hold = 0;
            if (st && !s->ev && !s->hold) {
                s->ph = 0;
                s->tk = 0;
                s->pos = CYCLE - 1;
                s->armed = 1;
            }
        }
        /* the hit (a NOTE count change: at the block's start), PLAY's step 0, or the next tick */
        int32_t boundary = 0;
        if (o == 0 && hit) {
            const int32_t into = s->tk * s->tlen + s->ph;
            s->ph = 0;
            s->tk = 0;
            if (into >= s->half || s->quiet >= SILENT_STOP || s->armed) {
                boundary = 1;
                if (s->armed) { /* PLAY: the same start however long the stop, and no SWAP from before it */
                    s->quiet = 0;
                    s->nmarks = 0;
                    s->hold = st ? HOLD_BLOCKS : 0;
                    s->since = 0;
                }
                s->armed = 0;
            }
        } else if (s->armed && !st) { /* the transport runs again before any hit: step 0 now */
            s->armed = 0;
            s->quiet = 0;
            s->nmarks = 0;
            s->ph = 0;
            s->tk = 0;
            s->since = 0;
            boundary = 1;
        } else if (s->ph >= s->tlen) {
            s->ph -= s->tlen;
            if (s->ph >= s->tlen)
                s->ph = 0;
            if (++s->tk >= s->d) {
                s->tk = 0;
                boundary = 1;
            } else {
                tick(s, ring, 0);
            }
        }
        if (boundary) {
            s->pos = (s->pos + 1) & (CYCLE - 1);
            tick(s, ring, 1);
        }
        /* a unit held back until the gate closed starts now: the head never jumps while the gate is open */
        if (s->pending && s->env == 0) {
            s->pending = 0;
            start_unit(s, ring);
        }
        /* the gate: release once the unit has played its share */
        if (s->ev && !s->live_unit && s->uat >= s->rel)
            s->envs = -RELEASE;
        /* the read head within one ring length of its anchor */
        if ((s->pos4 >> 2) >= HEAD_WRAP)
            s->pos4 -= 4 * R;
        else if ((s->pos4 >> 2) < -HEAD_WRAP)
            s->pos4 += 4 * R;
        const int32_t listen = !s->ev && s->menv == 0 && s->env == 0;
        /* the segment runs to the next tick boundary or the block's end */
        int32_t n = FR - o;
        if (s->tlen - s->ph < n)
            n = s->tlen - s->ph;
        run(s, ring, bus, o, n, listen);
        s->ph += n;
        {
            const int32_t u = s->uat + n;
            s->uat = u < UAT_MAX ? u : UAT_MAX;
        }
        o += n;
    }
    s->quiet += FR;
    if (s->quiet > SILENT_MAX)
        s->quiet = SILENT_MAX;
    if (s->peak >= PEAK_ON)
        s->quiet = 0;
    s->peak = 0.0f;
}
