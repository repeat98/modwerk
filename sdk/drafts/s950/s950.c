/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Aßfalg
 *
 * S950: a track machine that plays the track's Flex sample the way an early
 * 12-bit sampler stores it. Stock's FLEX reader fetches the sample (PTCH, STRT,
 * LEN, RATE, slices, loops as stock); before the DSP repitches it, this reworks
 * the source PCM in the frame packet: averaged and held at a lower storage rate
 * (SRR), in a word of 4 to 16 bits (BITS), through a 36 dB/octave lowpass (FILT).
 * Because it acts on the stored sample, not the output, the aliasing and the
 * filter move with PTCH.
 *
 * SRR and FILT sit on SRC slots 4 and 5, where FLEX has RTRG and RTIM, so
 * stock must never read them as retrigs: START and render show stock RTRG 0
 * for the call and put the bytes back. BITS and STRH are SRC SETUP's fifth and
 * sixth bytes (TSTR, TSNS), shown to stock as timestretch off the same way (the base's NATIVE_FLEX contract,
 * sdk/machines/octatrack/HOOKS.md ot_machines / ot_machine_starts).
 *
 * No stock code is patched and no stock bytes are stored: the page is cloned
 * from stock's FLEX page at run time, as the other source machines do.
 * generate.py compiles this into s950_core.s; verify.py runs s950_crunch on
 * the host. */
#include <stdint.h>

typedef struct {
    int32_t l, r;        /* the stored sample being held */
    uint32_t phase;      /* Q16 position within a stored sample */
    int32_t al, ar;      /* the input since the last stored sample, summed (>> 4) */
    uint32_t count;
    int32_t ic[2][3][2]; /* the output filter: channel, section, two integrators (Q8) */
} S950Voice;
#define ONE 0x10000u /* Q16: one stored sample */
#define FILT_OPEN 127u

/* tan(pi fc / 44100) in Q13 for FILT 0-126: 150 Hz to 11 kHz, exponential. */
static const uint16_t cutoff[127] = {
    88, 91, 94, 97, 100, 104, 107, 111, 115, 119, 123, 127, 132, 136, 141, 146, 151, 156, 162, 167, 173, 179, 185, 192,
    198, 205, 212, 220, 227, 235, 243, 252, 261, 270, 279, 289, 299, 309, 320, 331, 342, 354, 367, 379, 393, 406, 420,
    435, 450, 466, 482, 499, 516, 534, 552, 572, 592, 612, 633, 655, 678, 702, 726, 752, 778, 805, 833, 862, 892, 924,
    956, 989, 1024, 1060, 1097, 1136, 1176, 1217, 1260, 1304, 1350, 1398, 1447, 1499, 1552, 1607, 1664, 1724, 1785,
    1849, 1916, 1984, 2056, 2130, 2208, 2288, 2372, 2459, 2549, 2644, 2742, 2844, 2951, 3063, 3179, 3301, 3428, 3561,
    3700, 3846, 4000, 4161, 4330, 4508, 4696, 4895, 5105, 5327, 5563, 5815, 6082, 6369, 6675, 7005, 7360, 7745, 8163};
/* 1/Q of a sixth-order Butterworth's three sections, Q13, the damped one first (headroom). */
static const int32_t damping[3] = {15826, 11585, 4240};

/* x * c for a Q31 c. The ColdFire has no 64-bit product in C, and two 32-bit ones a multiply made the
 * filter cost 39 CPU points a track (MKII, 10 November 2026), so the target uses its multiply-accumulate
 * unit: fractional mode, as stock leaves it, the product's top bits read and cleared in one move. */
#ifdef S950_HOST
static inline int32_t scale(int32_t x, int32_t c) { return (int32_t)(((int64_t)x * c) >> 31); }
#define MAC_ENTER() 0
#define MAC_LEAVE(saved) ((void)(saved))
#else
static inline int32_t scale(int32_t x, int32_t c)
{
    __asm__("mac.l %1,%0,%%acc0\n\tmovclr.l %%acc0,%0" : "+d"(x) : "d"(c));
    return x;
}
/* Fractional, unsaturated, truncating; accumulator 0 empty. Stock's own render leaves it empty too. */
static inline uint32_t mac_enter(void)
{
    uint32_t saved, mode = 0x20, drop;
    __asm__("move.l %%macsr,%0\n\tmove.l %2,%%macsr\n\tmovclr.l %%acc0,%1" : "=&d"(saved), "=&d"(drop) : "d"(mode));
    (void)drop;
    return saved;
}
#define MAC_ENTER() mac_enter()
#define MAC_LEAVE(saved) __asm__("move.l %0,%%macsr" : : "d"(saved))
#endif
/* One two-pole lowpass section (a trapezoidal state-variable filter: stable at every cutoff).
 * The signal is 15 bits and 8 more below the point, or a low cutoff would gate quiet sound. */
static inline int32_t section(int32_t *ic, int32_t in, int32_t g, int32_t a1)
{
    int32_t v1 = scale(ic[0] + scale(in - ic[1], g), a1);
    int32_t v2 = ic[1] + scale(v1, g);
    ic[0] = 2 * v1 - ic[0]; ic[1] = 2 * v2 - ic[1];
    return v2;
}
#define RS(x, n) (((x) + (1 << ((n) - 1))) >> (n))

/* n stereo frames, L then R longs, the sample in the high bits, in the order of the machine it models:
 * the input is averaged over each stored sample (the input filter), stored at a lower rate (srr 0-127:
 * 16/(16+srr) of the source's) in a 4- to 16-bit word (bits 0-12; 12 keeps the source's word), then
 * played through a 36 dB/octave lowpass (filt 0-126; 127 open). All three off leaves the PCM untouched. */
void s950_crunch(S950Voice *v, int32_t *a, unsigned n, unsigned srr, unsigned bits, unsigned filt)
{
    if (srr > 127) srr = 127;
    if (!srr && bits >= 12 && filt >= FILT_OPEN) return;
    uint32_t inc = (16u * ONE) / (16u + srr);
    uint32_t mask = bits >= 12 ? 0xffffffffu : 0xffffffffu << (28u - bits);
    int32_t half = (int32_t)(~mask >> 1); /* round to nearest, not down */
    int32_t g = 0, a1[3] = {0, 0, 0};
    if (filt < FILT_OPEN) {
        g = cutoff[filt];
        for (unsigned s = 0; s < 3; ++s) a1[s] = ((1 << 26) / (8192 + ((g * (g + damping[s])) >> 13))) << 18; /* Q31 */
        g <<= 18;
    }
    uint32_t mac = filt < FILT_OPEN ? MAC_ENTER() : 0;
    if (v->phase > 2u * ONE || v->count > 16u) v->phase = ONE, v->count = 0, v->al = v->ar = 0; /* a state nobody set */
    int same = v->l == v->r; /* a mono sample pays for one channel of filter */
    for (unsigned i = 0; same && i < n; ++i) same = a[2 * i] == a[2 * i + 1];
    for (; n; --n, a += 2) {
        if (srr) v->al += a[0] >> 4, v->ar += a[1] >> 4, ++v->count;
        if (v->phase >= ONE) {
            v->phase -= ONE;
            int32_t l = a[0], r = a[1];
            if (v->count > 1) l = (v->al / (int32_t)v->count) << 4, r = (v->ar / (int32_t)v->count) << 4;
            v->al = v->ar = 0; v->count = 0;
            v->l = (int32_t)((uint32_t)(l > INT32_MAX - half ? l : l + half) & mask);
            v->r = (int32_t)((uint32_t)(r > INT32_MAX - half ? r : r + half) & mask);
        }
        v->phase += inc;
        int32_t l = v->l, r = v->r;
        if (filt < FILT_OPEN) {
            l = (l >> 17) * 256;
            for (unsigned s = 0; s < 3; ++s) l = section(v->ic[0][s], l, g, a1[s]);
            if (same) {
                for (unsigned s = 0; s < 3; ++s) v->ic[1][s][0] = v->ic[0][s][0], v->ic[1][s][1] = v->ic[0][s][1];
                r = l;
            } else {
                r = (r >> 17) * 256;
                for (unsigned s = 0; s < 3; ++s) r = section(v->ic[1][s], r, g, a1[s]);
            }
            l = RS(l, 8); r = RS(r, 8);
            l = (l > 16383 ? 16383 : l < -16384 ? -16384 : l) * 131072;
            r = (r > 16383 ? 16383 : r < -16384 ? -16384 : r) * 131072;
        }
        a[0] = l; a[1] = r;
    }
    if (filt < FILT_OPEN) MAC_LEAVE(mac);
}

/* The cyclic time-stretch. Stock reads the sample at `speed` times the pitch (s950_increment), so a note
 * lasts 1/speed as long; this turns the m frames stock fetched into the n frames the DSP needs at the pitch
 * alone, by repeating (speed below 1) or skipping (above 1) one cycle of CYCLE frames at a time with a short
 * crossfade, as early samplers' time-stretch does. It works on what stock fetched, so STRT, LEN, slices,
 * loops and the note's end stay stock's, on FLEX and STATIC alike. */
#define STRETCH_FRAMES 2048u /* a power of two; the cycle and its crossfade must fit well inside */
#define CYCLE 512u           /* 11.6 ms at 44.1 kHz */
#define FADE 32u
typedef struct {
    uint32_t write, read, other, total; /* frame counters; `other` is where the crossfade lands */
    uint32_t fade;                      /* frames of crossfade left, 0 none */
    int16_t last[2], buf[STRETCH_FRAMES][2];
} S950Stretch;
#define AT_FRAME(x, i) ((x)->buf[(i) & (STRETCH_FRAMES - 1u)])

void s950_stretch_reset(S950Stretch *x) { x->write = x->read = x->other = x->total = x->fade = 0; x->last[0] = x->last[1] = 0; }
/* in: m frames (L, R longs). out: n frames. They may be the same memory when n <= m is not required:
 * the input is copied into the ring first. */
void s950_stretch(S950Stretch *x, const int32_t *in, unsigned m, int32_t *out, unsigned n)
{
    for (unsigned i = 0; i < m; ++i, ++x->write) {
        AT_FRAME(x, x->write)[0] = (int16_t)(in[2 * i] >> 16); AT_FRAME(x, x->write)[1] = (int16_t)(in[2 * i + 1] >> 16);
    }
    x->total += m;
    if (x->total > STRETCH_FRAMES - 64u) x->total = STRETCH_FRAMES - 64u; /* what the ring still holds */
    for (; n; --n, out += 2) {
        uint32_t ahead = x->write - x->read, behind = x->total > ahead ? x->total - ahead : 0;
        if (!x->fade) {
            if (ahead >= CYCLE + FADE + 34u) x->other = x->read + CYCLE, x->fade = FADE;          /* too far behind: skip a cycle */
            else if (ahead == FADE && behind > FADE) x->other = x->read - (behind < CYCLE ? behind : CYCLE), x->fade = FADE; /* running out: repeat one */
            else if (!ahead && behind) x->read -= behind < CYCLE ? behind : CYCLE;              /* a note's first frames: no room to fade */
        }
        if (x->write != x->read) {
            const int16_t *a = AT_FRAME(x, x->read);
            int32_t l = a[0], r = a[1];
            if (x->fade) {
                const int16_t *b = AT_FRAME(x, x->other);
                l = (l * (int32_t)x->fade + b[0] * (int32_t)(FADE - x->fade)) >> 5;
                r = (r * (int32_t)x->fade + b[1] * (int32_t)(FADE - x->fade)) >> 5;
                ++x->other;
                if (!--x->fade) x->read = x->other - 1u;
            }
            ++x->read;
            x->last[0] = (int16_t)l; x->last[1] = (int16_t)r;
        }
        out[0] = (int32_t)x->last[0] * 65536; out[1] = (int32_t)x->last[1] * 65536; /* nothing fetched yet: hold */
    }
}
/* STRH 0-127 as the speed stock reads at, Q12: 64 off, 0 half speed (twice as long), 127 double. */
unsigned s950_speed(unsigned strh)
{
    if (strh > 127) strh = 127;
    return strh < 64 ? 2048u + strh * 32u : 4096u + (strh - 64u) * 65u;
}

#ifndef S950_HOST
#include "modwerk_events.h"

#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define FLEX_RENDER ((int (*)(unsigned, unsigned, unsigned, unsigned))(uintptr_t)0x40004008u)
#define FLEX_START ((int (*)(unsigned, unsigned, unsigned))(uintptr_t)0x4000f450u)
#define FP_PTR 0x800062a8u     /* the track's live parameter lane this frame */
#define CURSOR 0x80001c80u     /* the frame packer's write position */
#define STOCK_RTRG 0x00004000u /* SRC words 4 and 5 as stock sees them: RTRG 0, RTIM centre */
#define SETUP_E 28u            /* SRC SETUP's fifth and sixth bytes in the lane: ours are BITS and STRH, */
#define STOCK_SETUP 0x0040u    /* stock reads TSTR and TSNS there: off, and its default sensitivity */

static const uint8_t word_bits[4] = {12, 8, 6, 4}; /* BITS 16, 12, 10, 8 as s950_crunch counts them */
static S950Voice voices[8] = {{.phase = ONE}, {.phase = ONE}, {.phase = ONE}, {.phase = ONE},
                              {.phase = ONE}, {.phase = ONE}, {.phase = ONE}, {.phase = ONE}};
static S950Stretch stretches[8];
/* What s950_increment last gave stock for the track, and what the DSP plays at instead. */
static struct { uint32_t pitch, fetch, speed, ring, phase; uint8_t strh, strh_ours, seeded; } rates[8];

/* The lane of this track in either ping, or 0: never write through anything else. */
static uintptr_t lane(unsigned track)
{
    uintptr_t at = 0x80000510u + track * 48u, fp = U32(FP_PTR);
    return track < 8 && (fp == at || fp == at + 384u) ? fp : 0;
}
/* Our bytes as stock must see them for one call: RTRG 0, TSTR off and its cached copy with it. */
typedef struct { uint32_t src; uint16_t setup; } View;
static View stock_view(uintptr_t fp, unsigned track)
{
    View ours = {U32(fp + 8u), *(volatile uint16_t *)(fp + SETUP_E)};
    U32(fp + 8u) = STOCK_RTRG; *(volatile uint16_t *)(fp + SETUP_E) = STOCK_SETUP;
    U8(0x800049d8u + track * 168u + 24u) = 0;
    return ours;
}
static void our_view(uintptr_t fp, unsigned track, View ours)
{
    U32(fp + 8u) = ours.src; *(volatile uint16_t *)(fp + SETUP_E) = ours.setup;
    U8(0x800049d8u + track * 168u + 24u) = 0; /* stock's START fills it again */
}

int s950_start(unsigned track, unsigned sample, unsigned flags)
{
    uintptr_t fp = lane(track);
    if (!fp) return 0;
    View ours = stock_view(fp, track);
    rates[track].strh = (uint8_t)ours.setup;
    int result = FLEX_START(track, sample, flags);
    our_view(fp, track, ours);
    S950Voice *v = &voices[track];
    v->phase = ONE; v->count = 0; v->al = v->ar = 0; /* a new note takes its first sample at once */
    rates[track].seeded = 0;
    return result;
}

/* ev_play_increment, after the tempo modules: an S950 track with STRH off 64 is read at pitch x speed. The
 * render gives the DSP the pitch alone. Only when stock recomputes the increment, so STRH waits for that. */
int s950_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8) return 0;
    uint32_t pitch = *increment, speed = s950_speed(rates[track].strh);
    uint32_t fetch = (pitch >> 12) * speed + (((pitch & 0xfffu) * speed) >> 12);
    rates[track].speed = 4096;
    if (speed == 4096 || !pitch || fetch > 0x08000000u || !rates[track].strh_ours) return 0; /* stock reads at 2x at most */
    rates[track].pitch = pitch; rates[track].fetch = fetch; rates[track].speed = speed;
    *increment = fetch;
    return 0;
}

/* Frame interrupt, twice a frame for each owned track: at most 16 output frames a call. */
int s950_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    uintptr_t fp = lane(track);
    if (!fp || start > end || end > 16) return 0;
    View ours = stock_view(fp, track);
    unsigned srr = ours.src >> 24, filt = ours.src >> 8 & 255u; /* locks, LFOs and scenes applied */
    unsigned bits = word_bits[ours.setup >> 8 & 3u];
    rates[track].strh = (uint8_t)ours.setup; rates[track].strh_ours = 1;
    uintptr_t before = U32(CURSOR);
    int result = FLEX_RENDER(track, ping, start, end);
    rates[track].strh_ours = 0;
    our_view(fp, track, ours);
    if (!U8(0x800049d8u + track * 168u)) { rates[track].seeded = 0; return result; } /* no voice sounding: nothing to rework */
    int stretching = rates[track].speed != 4096;
    if (!stretching && !srr && bits >= 12 && filt >= FILT_OPEN) return result;

    /* Stock's packet: a header long (low byte the source frames, then up to three output
     * segment counts), ring, rate and phase longs, the source PCM, and one phase long per
     * further segment. Touch it only when the whole record is exactly that shape and
     * inside this track's 336-byte frame record. */
    uintptr_t after = U32(CURSOR), record = 0x80001c90u + (fp - (0x80000510u + track * 48u)) / 384u * 0xa80u + track * 336u;
    if (before < record || before - record > 320u || after < before + 16u || after > record + 336u) return result;
    uint32_t header = U32(before);
    unsigned sources = header & 255u, segments = 0;
    for (uint32_t h = header >> 8; h; h >>= 8, ++segments)
        if (!(h & 255u)) return result;
    if (!segments || after - before != 16u + 4u * (segments - 1u) + 8u * sources) return result;
    int32_t *pcm = (int32_t *)(before + 16u);
    if (stretching && U32(before + 8u) == rates[track].fetch && end > start) {
        /* The DSP reads its 64-frame ring at the pitch from `phase` (Q26 frames): it needs every frame up to
         * the one after its last read (measured on stock's own packets, MKII, 10 November 2026). */
        if (!rates[track].seeded) {
            rates[track].ring = U32(before + 4u) & 63u; rates[track].phase = U32(before + 12u); rates[track].seeded = 1;
            s950_stretch_reset(&stretches[track]);
        }
        unsigned outs = end - start;
        uint32_t pitch = rates[track].pitch, last = rates[track].phase + pitch * (outs - 1u);
        unsigned n = ((last >> 26) + 2u - rates[track].ring) & 63u;
        if (before + 16u + 8u * n > record + 336u) { rates[track].seeded = 0; return result; } /* no room: stock's packet stays */
        s950_stretch(&stretches[track], pcm, sources, pcm, n);
        U32(before) = n | outs << 8; U32(before + 4u) = rates[track].ring; U32(before + 8u) = pitch; U32(before + 12u) = rates[track].phase;
        U32(CURSOR) = before + 16u + 8u * n;
        rates[track].ring = (rates[track].ring + n) & 63u; rates[track].phase += pitch * outs;
        sources = n;
    } else rates[track].seeded = 0;
    s950_crunch(&voices[track], pcm, sources, srr, bits, filt);
    return result;
}

/* SRC E and F, SRC SETUP E and F. Each sits in a stock byte of the same range (RTRG, RTIM, TSTR, TSNS), so
 * stock's Part validator, which runs at boot before any module is back, never has to fix one. */
#define KNOBS 4u
static const struct { uint8_t slot, start, count; char name[6]; } knobs[KNOBS] = {
    {4, 0, 128, "SRR"}, {5, 110, 128, "FILT"}, {10, 1, 4, "BITS"}, {11, 64, 128, "STRH"}};
static uint8_t defaults[12];
static uint8_t page[0x1ca] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x53393530u /* a garbage word is not a built page */

static void put32(unsigned at, uint32_t v)
{
    for (unsigned i = 0; i < 4; ++i) page[at + i] = (uint8_t)(v >> (24 - 8 * i));
}
static void number(char *out, unsigned n)
{
    if (n >= 100) *out++ = (char)('0' + n / 100u);
    if (n >= 10) *out++ = (char)('0' + n / 10u % 10u);
    *out++ = (char)('0' + n % 10u); *out = 0;
}
static void bits_text(char *out, int value) { number(out, 4u + word_bits[value & 3]); }
/* The note's length in percent: 200 at STRH 0, 100 at 64, 50 at 127. */
static void strh_text(char *out, int value) { number(out, 409600u / s950_speed((unsigned)(value < 0 ? 0 : value))); }
static uint32_t s950_page(const volatile uint8_t *slot)
{
    (void)slot;
    if (page_built != BUILT) {
        static const char title[5] = "S950", kind[13] = "12 BIT";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i); /* stock's FLEX page */
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < KNOBS; ++k) {
            unsigned s = knobs[k].slot;
            for (unsigned i = 0; i < 6; ++i) page[0x4e + 6 * s + i] = (uint8_t)knobs[k].name[i];
            page[0x96 + s] = knobs[k].start;
            put32(0xa2 + 4 * s, 0);
            put32(0xd2 + 4 * s, knobs[k].count);
            put32(0x102 + 4 * s, s == 10 ? (uint32_t)(uintptr_t)bits_text : s == 11 ? (uint32_t)(uintptr_t)strh_text : 0);
            put32(0x132 + 4 * s, 0); /* stock's ordinary knob */
            put32(0x162 + 4 * s, 0); /* and bounded editor */
        }
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
/* SRC SETUP on an S950 track shows our page, so its sixth knob reads BITS; stock edits the bytes. */
static uint32_t s950_setup_page(uint32_t stock) { (void)stock; return s950_page(0); }
/* Called before the base copies defaults: stock's FLEX defaults, then ours. */
static unsigned s950_admit(const volatile uint8_t *part, unsigned track)
{
    (void)part; (void)track;
    for (unsigned k = 0; k < 12; ++k) defaults[k] = U8(0x400d320cu + k);
    for (unsigned k = 0; k < KNOBS; ++k) defaults[knobs[k].slot] = knobs[k].start;
    return 1;
}

/* The sample pool, as VECTOR's (MIT, repeat98 / Sam Banks' seams): RIGHT or a double tap on an S950 track
 * opens a two-row choice, STATIC or FLEX, in stock's list window, and YES or RIGHT there opens stock's own slot
 * list of that pool. Only that browser sees the track as STATIC or FLEX (chooser_type), and its YES commits
 * the pool and the sample while the track stays ours (assign); the machine list still shows S950. */
#define BANK 0x46c82456u
#define POOL_WINDOW 0x460e70e0u   /* stock's machine and slot list */
#define CHOICE_WINDOW 0x460e5e30u /* stock's modal list, ours while its labels are choice_rows */
#define CHOICE_ROWS 0x460e5e2cu
static uint32_t pool_bank, publish_bank;
static uint8_t pool_part, pool_track, pool_direct, pool_browse, pool_from, publish_part, publish_tracks;
static const char *const choice_rows[2] = {"001 STATIC", "002 FLEX"};

/* Stock's pool open past the base's site at 0x400791e4, and stock's list drawer past the base's at 0x4006d784
 * unless the window is our choice: both entered as VECTOR's st_stock_pool_open and st_list_draw are. */
unsigned s950_choice_draw(void);
__asm__(".text\n\t.even\ns950_stock_pool:\n\tmove.l %a2,-(%sp)\n\ttst.l 0x460e70e0\n\tjmp 0x400791ec\n"
        "\t.even\n\t.type s950_list_draw,@function\ns950_list_draw:\n\tlea -16(%sp),%sp\n\tmovem.l %d0-%d1/%a0-%a1,(%sp)\n"
        "\tjsr s950_choice_draw\n\ttst.l %d0\n\tbeq.s 1f\n\tmovem.l (%sp),%d0-%d1/%a0-%a1\n\tlea 16(%sp),%sp\n\trts\n"
        "1:\tmovem.l (%sp),%d0-%d1/%a0-%a1\n\tlea 16(%sp),%sp\n\tlea -24(%sp),%sp\n\tmovem.l %d2-%d3/%a2-%a5,(%sp)\n"
        "\tjmp 0x4006d78c\n\t.size s950_list_draw,.-s950_list_draw\n");
extern void s950_stock_pool(void), s950_list_draw(void);

static unsigned backing(const volatile uint8_t *part, unsigned t) { return part[0x22u + t] < 2 ? part[0x22u + t] : 1; }
static int bank_ok(void) { uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8 && p[0x22u + t] < 2 && s[0] == 'S' && s[1] == '9' && s[2] == 1;
}
/* The current track is the one the choice or the pool was opened on, and still ours. */
static int pool_context(void)
{
    return bank_ok() && U32(BANK) == pool_bank && (U8(0x100b14cfu) & 3u) == pool_part &&
        U8(0x100b14ccu) == pool_track && !U8(0x80000015u) && ours(part_at(pool_part), pool_track);
}
static int pool_ours(void) { return pool_direct && pool_context(); }
static int choice_open(void) { return U32(CHOICE_WINDOW) && U32(CHOICE_ROWS) == (uint32_t)(uintptr_t)choice_rows; }
static void redraw(void) { ((void (*)(int))(uintptr_t)0x4004d948u)(-1); U32(0x46c7c72cu) = 1; }
static unsigned s950_chooser(unsigned type, const volatile uint8_t *slot)
{
    (void)type;
    return pool_ours() && slot == part_at(pool_part) + 0x22u + pool_track ? pool_browse : 5;
}
unsigned s950_choice_draw(void)
{
    if (!choice_open()) return 0;
    uint32_t window = U32(CHOICE_WINDOW);
    void *surface = (void *)(uintptr_t)(window + 0x24);
    ((void (*)(void *))(uintptr_t)0x4003567cu)(surface);
    int height = (int)U32(window + 0x28);
    for (unsigned row = 0; row < 2; ++row) {
        int y = height - 23 - 7 * (int)row;
        ((void (*)(uint32_t, void *, int, int, int, const char *))(uintptr_t)0x40012bd8u)(0x400ba876u, surface, 5, y, -1, choice_rows[row]);
        if (row == U32(0x460e5e40u))
            ((void (*)(void *, int, int, int, int, int))(uintptr_t)0x40012254u)(surface, 3, y - 1, (int)U32(window + 0x24) - 5, y + 5, -1);
    }
    U32(0x46c7c72cu) = 1;
    return 1;
}
/* Browsing changes nothing in the Part: the slot list's YES commits the pool and the sample together. */
static void browse(unsigned pool)
{
    if (pool > 1 || !pool_context()) return;
    pool_browse = (uint8_t)pool; pool_from = (uint8_t)backing(part_at(pool_part), pool_track); pool_direct = 1;
    s950_stock_pool();
    if (!U32(POOL_WINDOW)) pool_direct = 0;
    redraw();
}
static void browse_static(void) { browse(0); }
static void browse_flex(void) { browse(1); }
static void s950_pool_open(void)
{
    static void (*const handlers[2])(void) = {browse_static, browse_flex};
    if (!bank_ok() || U8(0x80000015u) || U32(CHOICE_WINDOW) || U32(POOL_WINDOW)) return;
    unsigned part = U8(0x100b14cfu) & 3u, t = U8(0x100b14ccu);
    if (!ours(part_at(part), t)) return;
    pool_bank = U32(BANK); pool_part = (uint8_t)part; pool_track = (uint8_t)t; pool_direct = 0;
    ((void (*)(uint32_t, unsigned, unsigned))(uintptr_t)0x4007ec60u)(0x460e5e38u, 6, 2);
    ((void (*)(uint32_t, unsigned))(uintptr_t)0x4007edb0u)(0x460e5e38u, part_at(part)[0x22u + t]);
    U32(0x460e5e28u) = (uint32_t)(uintptr_t)handlers;
    U32(CHOICE_ROWS) = (uint32_t)(uintptr_t)choice_rows;
    U32(0x460e5e34u) = 0;
    uint32_t window = ((uint32_t (*)(int, int, int, int, int, uint32_t))(uintptr_t)0x4005829cu)(110, 64, -1, 0, 1, 0x4006d754u);
    U32(CHOICE_WINDOW) = window;
    if (!window) return;
    ((void (*)(uint32_t, const char *, unsigned))(uintptr_t)0x400570b8u)(window, "\xab MACHINE:S950 \xbb", 0);
    ((void (*)(uint32_t))(uintptr_t)0x40031494u)(0x400ce0c4u);
    s950_choice_draw();
}
/* LEFT in the choice: back to the machine list. */
static void s950_choice_left(unsigned key, unsigned edge)
{
    (void)key; (void)edge;
    if (!choice_open()) return;
    ((void (*)(void))(uintptr_t)0x4006d754u)();
    pool_direct = 0;
    s950_stock_pool();
    ((void (*)(void))(uintptr_t)0x4007893cu)();
}
/* LEFT in a slot list we opened: back to the choice, on the pool it showed. */
static void s950_pool_left(unsigned key, unsigned edge)
{
    if (!U32(POOL_WINDOW)) return; /* a held LEFT may repeat after the list closed */
    if (pool_ours()) {
        unsigned pool = pool_browse;
        ((void (*)(void))(uintptr_t)0x400789e4u)();
        pool_direct = 0;
        s950_pool_open();
        if (choice_open()) {
            ((void (*)(uint32_t, unsigned))(uintptr_t)0x4007edb0u)(0x460e5e38u, pool);
            s950_choice_draw();
        }
        return;
    }
    ((void (*)(unsigned, unsigned))(uintptr_t)0x4007893cu)(key, edge);
}
/* A track keeps six SRC and six SETUP bytes for each stock machine: STATIC's first, FLEX's after them. Ours
 * live in the ones of the pool the track plays from, so both get them. */
#define MAIN(type, t) (0x2au + 6u * (type) + 30u * (t))
#define SETUP(type, t) (0x1dau + 6u * (type) + 30u * (t))
#define STOCK_DEFAULTS(type) ((type) ? 0x400d320cu : 0x400d307au)
static void put12(volatile uint8_t *part, volatile uint8_t *mirror, unsigned t, int with_ours)
{
    for (unsigned type = 0; type < 2; ++type)
        for (unsigned k = 0; k < 12; ++k) {
            unsigned at = (k < 6 ? MAIN(type, t) : SETUP(type, t)) + k % 6u;
            uint8_t v = U8(STOCK_DEFAULTS(type) + k);
            for (unsigned o = 0; with_ours && o < KNOBS; ++o) if (knobs[o].slot == k) v = knobs[o].start;
            part[at] = mirror[at] = v;
        }
}
static void publish(unsigned index, unsigned t)
{
    if (publish_bank != U32(BANK) || publish_part != index) publish_tracks = 0;
    publish_bank = U32(BANK); publish_part = (uint8_t)index; publish_tracks |= (uint8_t)(1u << t);
}
static unsigned s950_assign(volatile uint8_t *part, unsigned t, unsigned on)
{
    unsigned index = 0;
    if (!bank_ok() || t >= 8) return (unsigned)-1;
    while (index < 4 && part != part_at(index)) ++index;
    if (index == 4) return (unsigned)-1;
    volatile uint8_t *mirror = (volatile uint8_t *)(uintptr_t)(0x100a4eceu + index * 6322u), *sig = part + 60u + 30u * t;
    int was = ours(part, t), keep = pool_ours() && part == part_at(pool_part) && t == pool_track; /* the browser's YES */
    if (!on && !keep && !was) return backing(part, t);
    if ((on || keep) && !was) put12(part, mirror, t, 1);
    if (!on && !keep) put12(part, mirror, t, 0); /* a stock machine: its own defaults */
    if (keep && pool_from != pool_browse) { /* the other pool: SRR, FILT and BITS come along */
        for (unsigned o = 0; o < KNOBS; ++o) {
            unsigned k = knobs[o].slot, from = (k < 6 ? MAIN(pool_from, t) : SETUP(pool_from, t)) + k % 6u,
                to = (k < 6 ? MAIN(pool_browse, t) : SETUP(pool_browse, t)) + k % 6u;
            part[to] = mirror[to] = part[from];
        }
        pool_from = pool_browse;
        publish(index, t);
    }
    for (unsigned k = 0; k < 3; ++k) {
        uint8_t v = on || keep ? (uint8_t)"S9\1"[k] : 0;
        sig[k] = v; mirror[60u + 30u * t + k] = v;
    }
    if (!was || (!on && !keep)) publish(index, t); /* the bytes changed: the live lanes follow at the next tick */
    return keep ? pool_browse : backing(part, t); /* the backing pool is the track's stock type */
}
static void s950_ui_tick(void)
{
    if (pool_direct && (!U32(POOL_WINDOW) || !pool_ours())) pool_direct = 0;
    unsigned tracks = publish_tracks;
    publish_tracks = 0;
    if (!tracks || !bank_ok() || U32(BANK) != publish_bank || (U8(0x100b14cfu) & 3u) != publish_part || U8(0x80000015u)) return;
    volatile uint8_t *part = part_at(publish_part);
    for (unsigned t = 0; t < 8; ++t)
        if (tracks >> t & 1u)
            for (unsigned k = 0, type = backing(part, t); k < 6; ++k) {
                ((int (*)(unsigned, unsigned, unsigned))(uintptr_t)0x40054cd8u)(t, k, part[MAIN(type, t) + k]); /* stock's SRC writer */
                U8(0x80000830u + 72u * t + k) = part[SETUP(type, t) + k]; /* SRC SETUP's live bytes */
            }
}

const struct modwerk_machine_setup s950_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'S', '9'}, .sig_lo = 1, .sig_hi = 1, .label = "S950",
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_POOL | MODWERK_MACHINE_START | MODWERK_MACHINE_NATIVE_FLEX |
        MODWERK_MACHINE_SETUP_ALL | MODWERK_MACHINE_SETUP_PAGE,
    .defaults = defaults, .admit_track = s950_admit, .assign = s950_assign, .chooser_type = s950_chooser,
    .track_page = s950_page, .ui_tick = s950_ui_tick, .pool_open = s950_pool_open, .pool_left = s950_pool_left,
    .choice_left = s950_choice_left, .list_draw = s950_list_draw,
    .render = s950_render,
}, .page = s950_setup_page};
const struct modwerk_machine_start s950_machine_start = {
    .abi = MODWERK_MACHINE_START_ABI, .bytes = sizeof(struct modwerk_machine_start),
    .machine = &s950_machine.machine, .start = s950_start,
};
#endif
