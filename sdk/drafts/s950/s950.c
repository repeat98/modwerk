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
 * for the call and put the bytes back. BITS is SRC SETUP's sixth byte (TSNS),
 * shown to stock as its default the same way (the base's NATIVE_FLEX contract,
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

#ifndef S950_HOST
#include "modwerk_events.h"

#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define FLEX_RENDER ((int (*)(unsigned, unsigned, unsigned, unsigned))(uintptr_t)0x40004008u)
#define FLEX_START ((int (*)(unsigned, unsigned, unsigned))(uintptr_t)0x4000f450u)
#define FP_PTR 0x800062a8u     /* the track's live parameter lane this frame */
#define CURSOR 0x80001c80u     /* the frame packer's write position */
#define STOCK_RTRG 0x00004000u /* SRC words 4 and 5 as stock sees them: RTRG 0, RTIM centre */
#define TSNS 29u               /* SRC SETUP's sixth byte in the lane: ours is BITS, stock reads its timestretch sensitivity */

static S950Voice voices[8] = {{.phase = ONE}, {.phase = ONE}, {.phase = ONE}, {.phase = ONE},
                              {.phase = ONE}, {.phase = ONE}, {.phase = ONE}, {.phase = ONE}};

/* The lane of this track in either ping, or 0: never write through anything else. */
static uintptr_t lane(unsigned track)
{
    uintptr_t at = 0x80000510u + track * 48u, fp = U32(FP_PTR);
    return track < 8 && (fp == at || fp == at + 384u) ? fp : 0;
}

int s950_start(unsigned track, unsigned sample, unsigned flags)
{
    uintptr_t fp = lane(track);
    if (!fp) return 0;
    uint32_t ours = U32(fp + 8u);
    uint8_t bits = U8(fp + TSNS);
    U32(fp + 8u) = STOCK_RTRG; U8(fp + TSNS) = U8(0x400d320cu + 11u);
    int result = FLEX_START(track, sample, flags);
    U32(fp + 8u) = ours; U8(fp + TSNS) = bits;
    S950Voice *v = &voices[track];
    v->phase = ONE; v->count = 0; v->al = v->ar = 0; /* a new note takes its first sample at once */
    return result;
}

/* Frame interrupt, twice a frame for each owned track: at most 16 output frames a call. */
int s950_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    uintptr_t fp = lane(track);
    if (!fp || start > end || end > 16) return 0;
    uint32_t ours = U32(fp + 8u);
    unsigned srr = ours >> 24, filt = ours >> 8 & 255u, bits = U8(fp + TSNS); /* locks, LFOs and scenes applied */
    uintptr_t before = U32(CURSOR);
    U32(fp + 8u) = STOCK_RTRG; U8(fp + TSNS) = U8(0x400d320cu + 11u);
    int result = FLEX_RENDER(track, ping, start, end);
    U32(fp + 8u) = ours; U8(fp + TSNS) = (uint8_t)bits;
    if (!U8(0x800049d8u + track * 168u)) return result; /* no voice sounding: nothing to rework */
    if (!srr && bits >= 12 && filt >= FILT_OPEN) return result;

    /* Stock's packet: a header long (low byte the source frames, then up to three output
     * segment counts), ring, rate and phase longs, the source PCM, and one phase long per
     * further segment. Touch the PCM only when the whole record is exactly that shape and
     * inside this track's 336-byte frame record. */
    uintptr_t after = U32(CURSOR), record = 0x80001c90u + (fp - (0x80000510u + track * 48u)) / 384u * 0xa80u + track * 336u;
    if (before < record || before - record > 320u || after < before + 16u || after > record + 336u) return result;
    uint32_t header = U32(before);
    unsigned sources = header & 255u, segments = 0;
    for (uint32_t h = header >> 8; h; h >>= 8, ++segments)
        if (!(h & 255u)) return result;
    if (!segments || after - before != 16u + 4u * (segments - 1u) + 8u * sources) return result;
    s950_crunch(&voices[track], (int32_t *)(before + 16u), sources, srr, bits, filt);
    return result;
}

static const struct { uint8_t slot, start, count; char name[6]; } knobs[3] = {
    {4, 0, 128, "SRR"}, {5, 110, 128, "FILT"}, {11, 8, 13, "BITS"}}; /* SRC E and F, SRC SETUP F */
static uint8_t defaults[12];
static uint8_t page[0x1ca] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x53393530u /* a garbage word is not a built page */

static void put32(unsigned at, uint32_t v)
{
    for (unsigned i = 0; i < 4; ++i) page[at + i] = (uint8_t)(v >> (24 - 8 * i));
}
static void bits_text(char *out, int value)
{
    unsigned n = 4u + (unsigned)(value < 0 ? 0 : value > 12 ? 12 : value);
    if (n >= 10) *out++ = '1';
    *out++ = (char)('0' + n % 10u); *out = 0;
}
static uint32_t s950_page(const volatile uint8_t *slot)
{
    (void)slot;
    if (page_built != BUILT) {
        static const char title[5] = "S950", kind[13] = "12 BIT";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i); /* stock's FLEX page */
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < 3; ++k) {
            unsigned s = knobs[k].slot;
            for (unsigned i = 0; i < 6; ++i) page[0x4e + 6 * s + i] = (uint8_t)knobs[k].name[i];
            page[0x96 + s] = knobs[k].start;
            put32(0xa2 + 4 * s, 0);
            put32(0xd2 + 4 * s, knobs[k].count);
            put32(0x102 + 4 * s, s == 11 ? (uint32_t)(uintptr_t)bits_text : 0);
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
    for (unsigned k = 0; k < 3; ++k) defaults[knobs[k].slot] = knobs[k].start;
    return 1;
}

/* The sample pool: stock's own Flex slot list, opened on an S950 track. Only the browser sees the track
 * as FLEX (chooser_type) and its YES keeps the track ours (assign); the machine list still shows S950.
 * After FRACT's sample_pool.h and POLY8's browser convention (MIT, ex1010, Sam Banks / repeat98). */
#define BANK 0x46c82456u
#define POOL_WINDOW 0x460e70e0u
static uint32_t pool_bank, publish_bank;
static uint8_t pool_part, pool_track, pool_direct, publish_part, publish_tracks;

/* Stock's pool open past the base's site at 0x400791e4, entered as VECTOR's st_stock_pool_open does. */
__asm__(".text\n\t.even\ns950_stock_pool:\n\tmove.l %a2,-(%sp)\n\ttst.l 0x460e70e0\n\tjmp 0x400791ec\n");
extern void s950_stock_pool(void);

static int bank_ok(void) { uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8 && p[0x22u + t] == 1 && s[0] == 'S' && s[1] == '9' && s[2] == 1;
}
/* The pool is still the one we opened: same bank, Part and track, still ours. */
static int pool_ours(void)
{
    return pool_direct && bank_ok() && U32(BANK) == pool_bank && (U8(0x100b14cfu) & 3u) == pool_part &&
        U8(0x100b14ccu) == pool_track && !U8(0x80000015u) && ours(part_at(pool_part), pool_track);
}
static unsigned s950_chooser(unsigned type, const volatile uint8_t *slot)
{
    return pool_ours() && slot == part_at(pool_part) + 0x22u + pool_track ? type : 5;
}
static void put12(volatile uint8_t *part, volatile uint8_t *mirror, unsigned t, const volatile uint8_t *from)
{
    for (unsigned k = 0; k < 12; ++k) {
        unsigned at = (k < 6 ? 0x30u : 0x1e0u) + 30u * t + k % 6u;
        part[at] = mirror[at] = from[k];
    }
}
static unsigned s950_assign(volatile uint8_t *part, unsigned t, unsigned on)
{
    unsigned index = 0;
    if (!bank_ok() || t >= 8) return (unsigned)-1;
    while (index < 4 && part != part_at(index)) ++index;
    if (index == 4) return (unsigned)-1;
    volatile uint8_t *mirror = (volatile uint8_t *)(uintptr_t)(0x100a4eceu + index * 6322u), *sig = part + 60u + 30u * t;
    int was = ours(part, t), keep = pool_ours() && part == part_at(pool_part) && t == pool_track; /* the browser's YES */
    if (!on && !keep && !was) return 1;
    if ((on || keep) && !was) put12(part, mirror, t, defaults);
    if (!on && !keep) put12(part, mirror, t, (const volatile uint8_t *)(uintptr_t)0x400d320cu); /* a stock machine: FLEX's defaults */
    for (unsigned k = 0; k < 3; ++k) {
        uint8_t v = on || keep ? (uint8_t)"S9\1"[k] : 0;
        sig[k] = v; mirror[60u + 30u * t + k] = v;
    }
    if (!was || (!on && !keep)) { /* the 12 bytes changed: the live lanes follow at the next tick */
        if (publish_bank != U32(BANK) || publish_part != index) publish_tracks = 0;
        publish_bank = U32(BANK); publish_part = (uint8_t)index; publish_tracks |= (uint8_t)(1u << t);
    }
    return 1;
}
static void s950_pool_open(void)
{
    if (!bank_ok() || U8(0x80000015u) || U32(0x460e5e30u) || U32(POOL_WINDOW)) return;
    unsigned part = U8(0x100b14cfu) & 3u, t = U8(0x100b14ccu);
    if (!ours(part_at(part), t)) return;
    pool_bank = U32(BANK); pool_part = (uint8_t)part; pool_track = (uint8_t)t; pool_direct = 1;
    s950_stock_pool();
    if (!U32(POOL_WINDOW)) pool_direct = 0;
    ((void (*)(int))(uintptr_t)0x4004d948u)(-1); /* redraw */
}
static void s950_pool_left(unsigned key, unsigned edge)
{
    pool_direct = 0;
    ((void (*)(unsigned, unsigned))(uintptr_t)0x4007893cu)(key, edge);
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
            for (unsigned k = 0; k < 6; ++k) {
                ((int (*)(unsigned, unsigned, unsigned))(uintptr_t)0x40054cd8u)(t, k, part[0x30u + 30u * t + k]); /* stock's SRC writer */
                U8(0x80000830u + 72u * t + k) = part[0x1e0u + 30u * t + k]; /* SRC SETUP's live bytes */
            }
}

const struct modwerk_machine_setup s950_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'S', '9'}, .sig_lo = 1, .sig_hi = 1, .label = "S950",
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_POOL | MODWERK_MACHINE_START | MODWERK_MACHINE_NATIVE_FLEX |
        MODWERK_MACHINE_SETUP_ALL | MODWERK_MACHINE_SETUP_PAGE,
    .defaults = defaults, .admit_track = s950_admit, .assign = s950_assign, .chooser_type = s950_chooser,
    .track_page = s950_page, .ui_tick = s950_ui_tick, .pool_open = s950_pool_open, .pool_left = s950_pool_left,
    .render = s950_render,
}, .page = s950_setup_page};
const struct modwerk_machine_start s950_machine_start = {
    .abi = MODWERK_MACHINE_START_ABI, .bytes = sizeof(struct modwerk_machine_start),
    .machine = &s950_machine.machine, .start = s950_start,
};
#endif
