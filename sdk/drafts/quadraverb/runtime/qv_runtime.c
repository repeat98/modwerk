/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Quadraverb's ColdFire half: its ot_dsp_effects record (runtime.json). program() reads PROG, code() gives a
 * program's area words for the base to write into P, and the stream (ENGINE.md, "The SDRAM stream") keeps each
 * streamed delay line in a ring here: take() files the head words the DSP wrote in a frame, fill() sends back the runs
 * its reads take, MODWERK_DSP_STREAM_LAG_DEFERRED (4) frames later. This is qvs.ColdFire in C; engine/test_qv_runtime.py holds
 * it to that model. fill and take run after the frame interrupt (the base's deferred stream, IPL 4: the frame interrupt
 * and its transfers may come between), program and code in the UI task; they share no state.
 *
 * Out-block (DSP to here): the tag 0x5100 | index, K (the DSP's frame since the program started, modulo 0x8000;
 * 0xffff while it waits), then each streamed line's 16 head words newest first, then each moving window's published U.
 * In-block (here to DSP): each window's run, as qvs.ColdFire.compose, then the knob words (qvs.knob_values: the
 * marker 0x4b00 | index, LEN's coefficients << 4, the sweep's rate, depth and centre), zeros past the program's words.
 * Knobs B-E (LEN, TIME, SPD, DEP) are read from the frame record; 64 is the factory program (engine/qvk.py).
 *
 * Cost: the channel hands its blocks uncached, about 20 core cycles an access, so they are read
 * and written in longwords, as its probes A and B did on the unit. A ring keeps sample t at (~t) & mask, so a head block
 * and every run rise: each copies as longwords, a run split at most once at the ring's end. The words past the
 * program's are zeroed only when they may not be zero (the lane's block moved, a fill was missed, a longer program
 * ran); the knob words are worked out again only when a knob or the program changes.
 *
 * qv_page and qv_name serve runtime/qv_entry.s, which names the program in stock's message box when PROG turns. */
#include "qv_runtime.h"
#ifndef QV_TABLES
#define QV_TABLES "../gen/qv_tables.h"
#endif
#include QV_TABLES
#ifndef QV_NAMES
#define QV_NAMES "../gen/qv_names.h"
#endif
#include QV_NAMES
_Static_assert(QV_NAMES_COUNT == QV_PROGRAMS, "gen/qv_names.h names another program list than gen/qv_tables.h");

#ifndef QV_POOL_HALFWORDS
#define QV_POOL_HALFWORDS QV_RING_MAX /* the dearest program alone; two chambers fit side by side */
#endif
#define LAT ((uint32_t)QV_LAT)        /* the plans' (engine/qvcf.py), the deferred record's lag */
_Static_assert(QV_LAT == MODWERK_DSP_STREAM_LAG_DEFERRED, "gen/qv_tables.h is planned for another lag than the record's");
#define STALE 8                       /* frames with no fill: the slot has left the effect */
#define NOFIT 0xffffffffu

#ifdef QV_HOST
/* The host test's frame records: the bytes from 0x80000000 on. */
uint8_t qv_host_mem[0x800] __attribute__((aligned(4)));
#define AT(a) (qv_host_mem + ((a) - 0x80000000u))
#else
#define AT(a) ((volatile uint8_t *)(a))
#endif

#ifdef __m68k__
#define SEEN __attribute__((section(".data"))) /* in the image, as Midiverb's state, so MEM reaches it */
#else
#define SEEN
#endif

struct __attribute__((aligned(4))) slot { /* on longwords: m68k's ABI aligns a uint32_t on 2 */
    uint8_t prog;         /* the index + 1; 0 none */
    uint8_t room, known, unsynced;
    uint32_t at;          /* its rings' offset in the pool, while room */
    uint32_t base;        /* the frame the DSP's K counts from, while known */
    uint32_t kn, have;    /* the newest frame filed and how many samples since the stream started */
    uint32_t seen;        /* the last fill's frame */
    uint32_t pubk[8];     /* the frame of each published entry */
    uint16_t pub[8][QV_MOVING_MAX];
    struct { volatile uint16_t *in; uint32_t f, used; } blk[2]; /* the last two blocks filled (the channel alternates
                                                                 * two), their frames and how many words may not be 0 */
    uint32_t kkey;        /* knobs B-E as kw and ms were worked out for, and the program (kprog: the index + 1) */
    uint8_t kprog;
    int32_t dt[2];        /* TIME's shift of B, each group */
    uint16_t kw[8];       /* the knob words: the marker, then K->kw - 1 values */
    uint8_t kwn;          /* K->kw, with them */
};

static struct slot slots[16] SEEN;
/* never assumed zero: a slot reads only what it filed since it started. Rings start at multiples of 16 halfwords. */
static uint16_t pool[QV_POOL_HALFWORDS] __attribute__((aligned(16)));
volatile uint32_t qv_resyncs SEEN, qv_no_room SEEN, qv_missing SEEN, qv_gaps SEEN, qv_bad_tags SEEN, qv_slow SEEN;

/* ---- the live knobs (engine/qvk.py: the same arithmetic) ---- */

/* The parameter knob position k (0-127) asks for: f at 64, lo at 0, hi at 127, linear on each side. */
static int knob_value(int k, int f, int lo, int hi)
{
    int m, x;
    if (k > 127) k = 127;
    m = k < 64 ? 2 * (f - lo) : ((hi - f) * 128 + 62) / 63;
    x = (k - 64) * m;
    return f + (x >= 0 ? x >> 7 : -((-x + 127) >> 7));
}

struct qv_now { int len[2], ms[2], s, d, rate, depth, centre; };

static __attribute__((cold)) void knobs_now(const struct qv_knob *K, const volatile uint8_t *kb, struct qv_now *n)
{
    for (unsigned g = 0; g < K->len_n; ++g) n->len[g] = knob_value(kb[0], K->lf[g], 0, K->lhi[g]);
    if (K->time_n) {
        int L = knob_value(kb[1], K->tf[0], 1, K->thi[0]);
        n->ms[0] = L;
        if (K->time_n > 1) {
            int R = (L * K->tf[1] + K->tf[0] / 2) / K->tf[0];
            n->ms[1] = R < 1 ? 1 : R > K->thi[1] ? K->thi[1] : R;
        }
    }
    if (K->sweep) {
        n->s = knob_value(kb[2], K->s, 0, 98), n->d = knob_value(kb[3], K->d, 0, K->dhi);
        n->rate = qv_rate[n->s];
        n->depth = (qv_depth_h[n->d / (K->sweep & 0x7f)] * qv_depth_k[n->s]) >> 8;
        n->centre = K->c0 + ((K->sweep & 0x80) ? n->depth : 0);
    }
}

static unsigned knob_coef(const struct qv_knob *K, int v) { return K->len_kind == 1 ? qv_decay[v] : 16u * (unsigned)v; }

/* PROG's value to its program's index: past the list, the last. */
static unsigned qv_index(unsigned v) { return v < QV_PROGRAMS ? v : QV_PROGRAMS - 1u; }

int32_t qv_program(unsigned slot)
{
    if (slot < 8u || slot >= 16u) return -1; /* FX1: never ours */
    uint32_t bank = *(volatile uint32_t *)AT(0x800000e0u) & 1u;
    unsigned v = *(volatile uint8_t *)AT(0x80000110u + bank * 512u + (slot - 8u) * 64u + 24u); /* FX2 knob A */
    return (int32_t)qv_index(v);
}

/* What stock's message box shows when PROG stores `value`: the number and name of the program qv_program then picks. */
const char *qv_name(unsigned value) { return qv_names[qv_index(value)]; }

static char *put(char *o, const char *s) { while (*s) *o++ = *s++; return o; }
static char *num(char *o, int v)
{
    char d[6];
    int n = 0;
    do d[n++] = (char)('0' + v % 10), v /= 10; while (v && n < 6);
    while (n) *o++ = d[--n];
    return o;
}

/* What the message box shows when knob slot (0 PROG, 1-4 LEN, TIME, SPD, DEP) stores value; part: that knob's Part
 * byte, the page's six values together, so PROG's is part[-slot] (Midiverb's entry.s). As qvk.Program.text. */
const char *qv_label(unsigned slot, unsigned value, const volatile uint8_t *part)
{
    static char line[20];
    if (!slot || slot > 4u) return qv_name(value);
    const struct qv_knob *K = &qv_knobs[qv_index(part[-(int)slot])];
    uint8_t kb[4] = {64, 64, 64, 64};
    kb[slot - 1u] = (uint8_t)value;
    struct qv_now n;
    knobs_now(K, kb, &n);
    char *o = line;
    if (slot == 1u)
        o = K->len_kind == 1 ? num(put(o, "DECAY "), n.len[0]) : K->len_kind == 2 ? put(num(put(o, "FBK "), n.len[0]), " %")
          : put(o, K->len_kind == 3 ? "NO DECAY ON REVERSE" : "NO DECAY HERE");
    else if (slot == 2u) {
        if (K->time_kind == 1) o = put(num(put(o, "PRE "), n.ms[0]), " MS");
        else if (K->time_kind == 2) {
            o = num(put(o, "DELAY "), n.ms[0]);
            if (K->time_n > 1) o = num(put(o, "/"), n.ms[1]);
            o = put(o, " MS");
        } else o = put(o, K->time_kind == 3 ? "NO PRE ON REVERSE" : K->time_kind == 4 ? "NO PRE-DELAY HERE" : "NO DELAY HERE");
    } else if (!K->sweep) o = put(o, "NO SWEEP HERE");
    else o = slot == 3u ? num(put(o, "SPEED "), n.s) : num(put(o, "DEPTH "), n.d);
    *o = 0;
    return line;
}

/* The FX2 page the base installed for this module (its descriptor), or 0: qv_entry.s takes only turns on that page, so
 * another module's page with a PROG of its own never shows these names.
 * shortcut: as Midiverb's mv_installed, through the page recipe the builder puts before this code ('MWPG' at the
 * module's start; the base keeps the page's address at recipe + 48, fxpage.c); upgrade when the loader hands a module
 * its handle. */
#ifdef QV_HOST
uint8_t qv_host_image[0x4000]; /* the host test's module: the image starts at its end */
#define IMAGE_START (qv_host_image + sizeof qv_host_image)
#else
extern const uint8_t __image_start[];
#define IMAGE_START __image_start
#endif
static const volatile uint8_t *recipe SEEN;

uint32_t qv_page(void)
{
    if (!recipe) {
        const volatile uint8_t *p = IMAGE_START - 4;
        for (unsigned n = 0; n < 16384u && !recipe; n += 4u, p -= 4)
            if (p[0] == 'M' && p[1] == 'W' && p[2] == 'P' && p[3] == 'G') recipe = p;
        if (!recipe) return 0;
    }
    uint32_t d = (uint32_t)recipe[48] << 24 | (uint32_t)recipe[49] << 16 | (uint32_t)recipe[50] << 8 | recipe[51];
    return d < 0x40000000u || d >= 0x48000000u ? 0 : d; /* 0: no page installed yet */
}

/* The halfwords a frame program i's blocks take: its in-block, and its out-block with the tag and K; all of both for
 * no program of ours. */
static uint32_t need(unsigned i)
{
    if (i >= QV_PROGRAMS) return QV_STREAM_IN | (uint32_t)QV_STREAM_OUT << 16;
    const struct qv_prog *p = &qv_progs[i];
    return p->in_words | (2u + 16u * p->lines + p->moving) << 16;
}

/* The base's stream_use, every UI tick: what slot's blocks must carry, the most of the program its DSP code runs (as
 * its last out-block named it: all of both before one did) and the one PROG asks for. So the channel moves no more
 * through the host port than the program streams, grows before the base writes or switches to a bigger one, and
 * shrinks only once the DSP's out-blocks say it runs the smaller one. */
uint32_t qv_use(unsigned slot)
{
    uint32_t a = need(slot < 16u && slots[slot].prog ? slots[slot].prog - 1u : QV_PROGRAMS);
    uint32_t b = need((unsigned)qv_program(slot));
    return ((a & 0xffffu) > (b & 0xffffu) ? a & 0xffffu : b & 0xffffu) | ((a >> 16) > (b >> 16) ? a : b) >> 16 << 16;
}

uint32_t qv_code(unsigned slot, int32_t program, uint32_t at, uint32_t *out)
{
    (void)slot;
    if (program < 0 || program >= QV_PROGRAMS) return 0;
    const struct qv_prog *p = &qv_progs[program];
    const uint16_t *ix = qv_area + p->area0;    /* each word by its index in the dictionary of distinct words */
    for (uint32_t i = 0; i < p->area_n; ++i) {
        const uint8_t *b = qv_dict + 3u * ix[i];
        out[i] = (uint32_t)b[0] << 16 | (uint32_t)b[1] << 8 | b[2];
    }
    for (uint32_t i = 0; i < p->reloc_n; ++i) {
        uint32_t *w = &out[qv_relocs[p->reloc0 + i]];
        *w = (*w + at - p->origin) & 0xffffffu;
    }
    return p->area_n;
}

/* The first fit of n halfwords past every other slot's rings; a slot not filled for STALE frames gives its rings up. */
static __attribute__((cold)) uint32_t fit(unsigned self, uint32_t n, uint32_t now)
{
    for (uint32_t at = 0;;) {
        unsigned moved = 0;
        if (at + n > QV_POOL_HALFWORDS) return NOFIT;
        for (unsigned j = 0; j < 16u; ++j) {
            struct slot *o = &slots[j];
            uint32_t len = o->prog ? qv_progs[o->prog - 1].ring : 0;
            if (j == self || !o->room || !len || at >= o->at + len || at + n <= o->at) continue;
            if ((int32_t)(now - o->seen) > STALE) { o->prog = o->room = o->known = 0; continue; }
            at = o->at + len, moved = 1;
        }
        if (!moved) return at;
    }
}

/* The stream starts (or starts again) at frame k: nothing filed yet, nothing published. */
static void start(struct slot *s, uint32_t k)
{
    s->kn = k - 1u, s->have = 0;
    for (unsigned i = 0; i < 8u; ++i) s->pubk[i] = k - 1u;
}

/* Two halfwords as one longword (the first at the lower address), and back. */
typedef uint32_t qv_long __attribute__((may_alias));
#if __BYTE_ORDER__ == __ORDER_BIG_ENDIAN__
#define PAIR(a, b) ((uint32_t)(a) << 16 | (b))
#define FIRST(v) ((v) >> 16)
#define SECOND(v) ((v) & 0xffffu)
#else
#define PAIR(a, b) ((uint32_t)(b) << 16 | (a))
#define FIRST(v) ((v) & 0xffffu)
#define SECOND(v) ((v) >> 16)
#endif

/* take() for every case the fast path below leaves: a program's first blocks, a change, a resync, a gap, a bad tag. */
static __attribute__((cold, noinline)) void take_slow(unsigned slot, uint32_t f, const volatile uint16_t *out)
{
    qv_slow = qv_slow + 1u;
    if (slot >= 16u) return;
    struct slot *s = &slots[slot];
    /* whole: the block and the pool start on longwords (rings at multiples of 16 halfwords), so copy in longwords */
    unsigned whole = !(((uintptr_t)out | (uintptr_t)pool) & 2u), tag, K;
    if (whole) {
        uint32_t v = *(const volatile qv_long *)out;
        tag = FIRST(v), K = SECOND(v);
    } else tag = out[0], K = out[1];
    if ((tag >> 8) != 0x51u || (tag & 0xffu) >= QV_PROGRAMS) { s->unsynced = 1, qv_bad_tags = qv_bad_tags + 1u; return; }
    s->unsynced = 0;
    if (s->prog != (tag & 0xffu) + 1u) s->prog = (uint8_t)((tag & 0xffu) + 1u), s->room = s->known = 0;
    if (K == 0xffffu) return;
    const struct qv_prog *p = &qv_progs[s->prog - 1];
    if (!s->room) {
        uint32_t at = fit(slot, p->ring, f);
        if (at == NOFIT) { qv_no_room = qv_no_room + 1u; return; }
        s->at = at, s->room = 1;
    }
    if (!s->known) s->base = f - K, s->known = 1, start(s, K);
    else if (((f - s->base) & 0x7fffu) != K) s->base = f - K, start(s, K), qv_resyncs = qv_resyncs + 1u;
    uint32_t k = f - s->base;
    if (k != s->kn + 1u) qv_gaps = qv_gaps + 1u;
    const volatile uint16_t *o = out + 2;
    for (unsigned l = 0; l < p->lines; ++l, o += 16) {
        const struct qv_line *L = &qv_lines[p->line0 + l];
        uint16_t *r = pool + s->at + L->at + (~(16u * k + 15u) & L->mask); /* 16 rising, never cut: rings 2^n >= 128 */
        if (whole) {
            const volatile qv_long *q = (const volatile qv_long *)o;
            qv_long *w = (qv_long *)r;
            w[0] = q[0], w[1] = q[1], w[2] = q[2], w[3] = q[3], w[4] = q[4], w[5] = q[5], w[6] = q[6], w[7] = q[7];
        } else
            for (unsigned i = 0; i < 16u; ++i) r[i] = o[i];
    }
    for (unsigned j = 0; j < p->moving; ++j) s->pub[k & 7u][j] = o[j];
    s->pubk[k & 7u] = k, s->kn = k;
    if (s->have < 0x40000000u) s->have += 16u;
}

/* The in-block as it is written, in pieces: n rising halfwords from s each. o: the next longword of the block; np: a
 * halfword (pend) waits for its second half; lead: the block starts mid-longword, its first halfword not yet written. */
struct piece { const uint16_t *s; uint32_t n; };
/* Not volatile: the eDMA reads the block only after the fill returns, and volatile stores cannot post-increment. */
struct wr { qv_long *o; uint16_t *lead; uint32_t pend, np; };
#define PIECES 8u     /* on the stack: the old fill's whole frame was 120 bytes */
typedef uint32_t qv_long2 __attribute__((may_alias, aligned(2))); /* the ColdFire reads longs at 2-aligned addresses */
static const uint16_t zero[QV_STREAM_IN];

/* n (> 0) rising halfwords from s into the block, with the writer's state in locals o, lead, pend, np: every store a
 * longword (the block is uncached), the loads longwords too (cached). */
#define COPY(s, n)                                                                                              \
    do {                                                                                                        \
        if (np) *o++ = PAIR(pend, *s), ++s, --n, np = 0;                                                        \
        else if (lead) *lead = *s++, --n, lead = 0;                                                             \
        const qv_long2 *q = (const qv_long2 *)s;                                                                \
        for (uint32_t l_ = n >> 1; l_; --l_) *o++ = *q++;    /* runs are short: no unrolling pays its setup */  \
        if (n & 1u) pend = *(const uint16_t *)q, np = 1;                                                        \
    } while (0)

static __attribute__((cold)) void emit(struct wr *w, const struct piece *p, unsigned count)
{
    qv_long *o = w->o;
    uint16_t *lead = w->lead;
    uint32_t pend = w->pend, np = w->np;
    for (const struct piece *end = p + count; p < end; ++p) {
        const uint16_t *s = p->s;
        uint32_t n = p->n;
        if (n) COPY(s, n);
    }
    w->o = o, w->lead = lead, w->pend = pend, w->np = np;
}

/* The windows straight into the block when the stream is steady: every out-block filed, every ring full. A window
 * starts at least 16 * LAT back (qvs.Plan; the test checks every program's) and ends inside its ring, so it is wholly
 * received: no age to check. Each is at least 1 halfword (16 and more: qvs.static_windows). c: ~(the frame's newest
 * sample). Its halfwords added to *d. */
static __attribute__((cold, noinline)) void steady(struct wr *w, const struct qv_window *x, const struct qv_window *end,
                                             const uint16_t *rings, uint32_t c, const int32_t *dt, uint32_t *d)
{
    qv_long *o = w->o;
    uint16_t *lead = w->lead;
    uint32_t pend = w->pend, np = w->np, words = 0;
    for (; x < end; ++x) {
        const struct qv_line *L = &qv_lines[x->line];
        const uint16_t *r = rings + L->at, *s;
        uint32_t m = x->w, mask = L->mask, n;
        int32_t B = x->b;
        if (x->kg >= 0) {
            B += dt[x->kg];
            if (B < (int32_t)(16u * LAT)) B = (int32_t)(16u * LAT);
        }
        uint32_t at = ((uint32_t)B + c) & mask;                  /* ~(newest - B) & mask */
        words += m;
        s = r + at, n = mask + 1u - at;
        if (n >= m) n = m, m = 0;                                /* m: what the ring's end cuts off */
        else m -= n;
        COPY(s, n);
        if (m) {
            s = r, n = m;
            COPY(s, n);
        }
    }
    w->o = o, w->lead = lead, w->pend = pend, w->np = np;
    *d += words;
}

/* The knob words and TIME's shift (42 a ms from the factory's) for knobs B-E (key: B in its low byte), kept until a
 * knob or the program changes. */
static __attribute__((cold)) void knob_words(struct slot *s, const struct qv_knob *K, uint32_t key)
{
    const uint8_t b[4] = {(uint8_t)key, (uint8_t)(key >> 8), (uint8_t)(key >> 16), (uint8_t)(key >> 24)};
    struct qv_now kn = {{0, 0}, {0, 0}, 0, 0, 0, 0, 0};
    knobs_now(K, b, &kn);
    for (unsigned g = 0; g < 2u; ++g) s->dt[g] = 42 * (kn.ms[g] - (int32_t)K->tf[g]);
    s->kw[0] = (uint16_t)(0x4b00u | (s->prog - 1u));
    for (unsigned j = 0; j + 1u < K->kw; ++j) {
        unsigned kd = K->kind[j];
        s->kw[j + 1u] = (uint16_t)(kd <= 2u ? knob_coef(K, kn.len[kd - 1u]) << 4
                                   : kd == 3u ? (unsigned)kn.rate : kd == 4u ? (unsigned)kn.depth : (unsigned)kn.centre);
    }
    s->kprog = s->prog, s->kkey = key, s->kwn = K->kw;
}

#define PUT(src, len) \
    do { pc[npc].s = (src), pc[npc].n = (len); if (++npc == PIECES) emit(&w, pc, npc), npc = 0; } while (0)

/* fill() for every case the fast path below leaves: the stream's start, a gap, a knob or program change, a block
 * that moved or starts mid-longword, words to zero. */
static __attribute__((cold, noinline)) void fill_slow(unsigned slot, uint32_t f, volatile uint16_t *in)
{
    qv_slow = qv_slow + 1u;
    struct wr w = {(qv_long *)((uintptr_t)in & ~(uintptr_t)3), 0, 0, 0};
    struct piece pc[PIECES];
    unsigned npc = 0;
    uint32_t d = 0, used = QV_STREAM_IN;  /* the words written, and how many from the start may not be zero */
    unsigned b = 0;
    if ((uintptr_t)in & 2u) w.o += 1, w.lead = (uint16_t *)in;
    if (slot < 16u) {
        struct slot *s = &slots[slot];
        /* the block as this slot left it one or two frames ago (a missed fill, or the channel's other block between) */
        b = s->blk[0].in == in ? 0u : s->blk[1].in == in ? 1u : (int32_t)(s->blk[0].f - s->blk[1].f) > 0 ? 1u : 0u;
        if (s->blk[b].in == in && f - s->blk[b].f - 1u < 2u) used = s->blk[b].used;
        s->blk[b].in = in, s->blk[b].f = f, s->seen = f;
        if (s->known && !s->unsynced) {
            const struct qv_prog *p = &qv_progs[s->prog - 1];
            const struct qv_knob *K = &qv_knobs[s->prog - 1];
            uint32_t bank = *(volatile uint32_t *)AT(0x800000e0u) & 1u;
            const volatile uint8_t *kb = AT(0x80000110u + bank * 512u + (slot - 8u) * 64u + 25u); /* FX2 knobs B-E */
            uint32_t key = (uint32_t)kb[0] | (uint32_t)kb[1] << 8 | (uint32_t)kb[2] << 16 | (uint32_t)kb[3] << 24;
            if (s->kprog != s->prog || s->kkey != key) knob_words(s, K, key);
            uint32_t k = f - s->base, u = (k - LAT) & 7u, have = s->have, head = 16u * k + 15u;
            int32_t behind = (int32_t)(16u * (s->kn - k));      /* the newest filed sample less head */
            const uint16_t *rings = pool + s->at;
            const struct qv_window *x = &qv_windows[p->win0], *end = x + p->windows;
            if (behind == -(int32_t)(16u * LAT) && have >= p->ring && !p->moving)
                steady(&w, x, end, rings, ~head, s->dt, &d), x = end;
            for (; x < end; ++x) {
                const struct qv_line *L = &qv_lines[x->line];
                const uint16_t *r = rings + L->at;
                uint32_t m = x->w, mask = L->mask;
                int32_t B = x->b;
                if (x->mv >= 0) B += s->pubk[u] == k - LAT ? s->pub[u][x->mv] : x->u0;
                if (x->kg >= 0) {      /* TIME: under the latency the DSP takes the run from the line's head */
                    B += s->dt[x->kg];
                    if (B < (int32_t)(16u * LAT)) B = (int32_t)(16u * LAT);
                }
                uint32_t n = head - (uint32_t)B;                     /* the run's newest sample */
                int32_t age = behind + B;                            /* how far it is behind the newest filed */
                uint32_t z = 0, e = m;                               /* zeros, then samples to e, then zeros */
                d += m;
                if (age < 0 || (uint32_t)age + m > have) {
                    /* the stream has not wholly reached it (its start, a resync, a gap): as qvs.ColdFire, a sample not
                     * yet received is counted and 0 (age < 0), one from before the stream started 0 (age >= have) */
                    uint32_t a;
                    z = age < 0 ? (0u - (uint32_t)age < m ? 0u - (uint32_t)age : m) : 0u, a = (uint32_t)age + z, e = z;
                    if (z < m && a < have) e = z + (have - a < m - z ? have - a : m - z);
                    qv_missing = qv_missing + z;
                    if (z) PUT(zero, z);
                    n -= z;
                }
                if (e > z) {           /* rising from ~n & mask, cut at most once by the ring's end */
                    uint32_t at = ~n & mask, m1 = mask + 1u - at;
                    if (m1 >= e - z) PUT(r + at, e - z);
                    else {
                        PUT(r + at, m1);
                        PUT(r, e - z - m1);
                    }
                }
                if (e < m) PUT(zero, m - e);
            }
            if (K->kw) {
                PUT(s->kw, K->kw);
                d += K->kw;
            }
        }
        s->blk[b].used = d;
    }
    if (used > d) PUT(zero, used - d);
    emit(&w, pc, npc);
    if (w.np) *(uint16_t *)w.o = (uint16_t)w.pend;
}


/* The frame's own work, kept small and together (the hot lines): every frame's take and fill, the ColdFire's
 * instruction cache cold for them each time (16 KB beside stock's frame), so each instruction they never run costs
 * its line. Each takes the fast path only where the slow one would do exactly the same, and leaves the rest to it. */

/* take(): the block the stream expects (its program's tag, the next K, the next frame), on longwords. */
void qv_take(unsigned slot, uint32_t f, const volatile uint16_t *out)
{
    struct slot *s = &slots[slot & 15u];
    if (slot < 16u && s->known && !s->unsynced && !(((uintptr_t)out | (uintptr_t)pool) & 2u)) {
        const struct qv_prog *p = &qv_progs[s->prog - 1];
        uint32_t k = f - s->base;
        if (*(const volatile qv_long *)out == PAIR(0x5100u | (s->prog - 1u), k & 0x7fffu) && k == s->kn + 1u &&
            !p->moving) {
            const volatile qv_long *q = (const volatile qv_long *)(out + 2);
            const struct qv_line *L = &qv_lines[p->line0], *end = L + p->lines;
            uint16_t *rings = pool + s->at;
            uint32_t at = ~(16u * k + 15u);
            for (; L < end; ++L, q += 8) {
                qv_long *w = (qv_long *)(rings + L->at + (at & L->mask));
                w[0] = q[0], w[1] = q[1], w[2] = q[2], w[3] = q[3], w[4] = q[4], w[5] = q[5], w[6] = q[6], w[7] = q[7];
            }
            s->pubk[k & 7u] = k, s->kn = k;
            if (s->have < 0x40000000u) s->have += 16u;
            return;
        }
    }
    take_slow(slot, f, out);
}

/* fill(): steady (every out-block filed, the rings full, no knob moved) into the block this slot left two frames ago,
 * on longwords: its program's words, as steady() and the knob words; no word past them to zero. */
void qv_fill(unsigned slot, uint32_t f, volatile uint16_t *in)
{
    if (slot < 16u && !((uintptr_t)in & 2u)) {
        struct slot *s = &slots[slot];
        unsigned b = s->blk[0].in == in ? 0u : 1u;
        if (s->blk[b].in == in && f - s->blk[b].f - 1u < 2u && s->known && !s->unsynced && s->kprog == s->prog) {
            const struct qv_prog *p = &qv_progs[s->prog - 1];
            uint32_t bank = *(volatile uint32_t *)AT(0x800000e0u) & 1u;
            const volatile uint8_t *kb = AT(0x80000110u + bank * 512u + (slot - 8u) * 64u + 25u); /* FX2 knobs B-E */
            uint32_t key = (uint32_t)kb[0] | (uint32_t)kb[1] << 8 | (uint32_t)kb[2] << 16 | (uint32_t)kb[3] << 24;
            uint32_t k = f - s->base;
            if (key == s->kkey && !p->moving && 16u * (s->kn - k) == 0u - 16u * LAT && s->have >= p->ring &&
                s->blk[b].used <= p->in_words) {
                qv_long *o = (qv_long *)(uintptr_t)in;
                uint16_t *lead = 0;
                uint32_t pend = 0, np = 0, c = ~(16u * k + 15u);
                const uint16_t *rings = pool + s->at, *src;
                uint32_t n;
                for (const struct qv_window *x = &qv_windows[p->win0], *end = x + p->windows; x < end; ++x) {
                    const struct qv_line *L = &qv_lines[x->line];
                    const uint16_t *r = rings + L->at;
                    uint32_t m = x->w, mask = L->mask;
                    int32_t B = x->b;
                    if (x->kg >= 0) {
                        B += s->dt[x->kg];
                        if (B < (int32_t)(16u * LAT)) B = (int32_t)(16u * LAT);
                    }
                    uint32_t at = ((uint32_t)B + c) & mask;
                    src = r + at, n = mask + 1u - at;
                    if (n >= m) n = m, m = 0;
                    else m -= n;
                    COPY(src, n);
                    if (m) {
                        src = r, n = m;
                        COPY(src, n);
                    }
                }
                if ((n = s->kwn)) {
                    src = s->kw;
                    COPY(src, n);
                }
                if (np) *(uint16_t *)o = (uint16_t)pend;
                (void)lead;
                s->blk[b].f = f, s->blk[b].used = p->in_words, s->seen = f;
                return;
            }
        }
    }
    fill_slow(slot, f, in);
}

const struct modwerk_dsp_effect qv_effect = {
    MODWERK_DSP_EFFECT_ABI_DEFERRED, QV_PROGRAM_WORDS, qv_program, qv_code, QV_STREAM_IN, QV_STREAM_OUT, qv_fill, qv_take, qv_use,
};
