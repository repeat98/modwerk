/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Aßfalg
 *
 * S950: a track machine that plays the track's Flex sample the way an early
 * 12-bit sampler stores it. Stock's FLEX reader fetches the sample (PTCH, STRT,
 * LEN, RATE, slices, loops as stock); before the DSP repitches it, this crunches
 * the source PCM in the frame packet: a sample-and-hold at a lower storage rate
 * (SRR) and a word of 4 to 16 bits (BITS). Because it acts on the stored sample,
 * not the output, the aliasing moves with PTCH as it does on such a sampler.
 *
 * SRR and BITS sit on SRC slots 4 and 5, where FLEX has RTRG and RTIM, so
 * stock must never read them as retrigs: START and render show stock RTRG 0
 * for the call and put the bytes back (the base's NATIVE_FLEX contract,
 * sdk/machines/octatrack/HOOKS.md ot_machines / ot_machine_starts).
 *
 * No stock code is patched and no stock bytes are stored: the page is cloned
 * from stock's FLEX page at run time, as the other source machines do.
 * generate.py compiles this into s950_core.s; verify.py runs s950_crunch on
 * the host. */
#include <stdint.h>

typedef struct { int32_t l, r; uint32_t phase; } S950Voice;
#define ONE 0x10000u /* Q16: one stored sample */

/* n stereo frames, L then R longs, the sample in the high bits. srr 0-127:
 * storage rate 16/(16+srr) of the source's, 0 keeps every sample. bits 0-12:
 * a 4- to 16-bit word; 12 keeps the source's word untouched. */
void s950_crunch(S950Voice *v, int32_t *a, unsigned n, unsigned srr, unsigned bits)
{
    if (srr > 127) srr = 127;
    uint32_t inc = (16u * ONE) / (16u + srr);
    uint32_t mask = bits >= 12 ? 0xffffffffu : 0xffffffffu << (28u - bits);
    int32_t half = (int32_t)(~mask >> 1); /* round to nearest, not down */
    if (v->phase > 2u * ONE) v->phase = ONE; /* a state nobody set */
    for (; n; --n, a += 2) {
        if (v->phase >= ONE) {
            v->phase -= ONE;
            int32_t l = a[0], r = a[1];
            v->l = (int32_t)((uint32_t)(l > INT32_MAX - half ? l : l + half) & mask);
            v->r = (int32_t)((uint32_t)(r > INT32_MAX - half ? r : r + half) & mask);
        }
        v->phase += inc;
        a[0] = v->l; a[1] = v->r;
    }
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

static S950Voice voices[8] = {{0, 0, ONE}, {0, 0, ONE}, {0, 0, ONE}, {0, 0, ONE},
                              {0, 0, ONE}, {0, 0, ONE}, {0, 0, ONE}, {0, 0, ONE}};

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
    U32(fp + 8u) = STOCK_RTRG;
    int result = FLEX_START(track, sample, flags);
    U32(fp + 8u) = ours;
    voices[track].phase = ONE; /* a new note takes its first sample at once */
    return result;
}

/* Frame interrupt, twice a frame for each owned track: at most 16 output frames a call. */
int s950_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    uintptr_t fp = lane(track);
    if (!fp || start > end || end > 16) return 0;
    uint32_t ours = U32(fp + 8u);
    unsigned srr = ours >> 24, bits = ours >> 8 & 255u; /* locks, LFOs and scenes applied */
    uintptr_t before = U32(CURSOR);
    U32(fp + 8u) = STOCK_RTRG;
    int result = FLEX_RENDER(track, ping, start, end);
    U32(fp + 8u) = ours;
    if (!srr && bits >= 12) return result;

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
    s950_crunch(&voices[track], (int32_t *)(before + 16u), sources, srr, bits);
    return result;
}

static const uint8_t names[2][6] = {"SRR", "BITS"};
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
        for (unsigned k = 0; k < 2; ++k) {
            unsigned s = 4 + k;
            for (unsigned i = 0; i < 6; ++i) page[0x4e + 6 * s + i] = names[k][i];
            page[0x96 + s] = k ? 8 : 0;
            put32(0xa2 + 4 * s, 0);
            put32(0xd2 + 4 * s, k ? 13 : 128);
            put32(0x102 + 4 * s, k ? (uint32_t)(uintptr_t)bits_text : 0);
            put32(0x132 + 4 * s, 0); /* stock's ordinary knob */
            put32(0x162 + 4 * s, 0); /* and bounded editor */
        }
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
/* Called before the base copies defaults: stock's FLEX defaults, SRR off, BITS 12. */
static unsigned s950_admit(const volatile uint8_t *part, unsigned track)
{
    (void)part; (void)track;
    for (unsigned k = 0; k < 12; ++k) defaults[k] = U8(0x400d320cu + k);
    defaults[4] = 0; defaults[5] = 8;
    return 1;
}

const struct modwerk_machine s950_machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'S', '9'}, .sig_lo = 1, .sig_hi = 1, .label = "S950",
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_POOL | MODWERK_MACHINE_START | MODWERK_MACHINE_NATIVE_FLEX,
    .defaults = defaults, .admit_track = s950_admit, .track_page = s950_page, .render = s950_render,
};
const struct modwerk_machine_start s950_machine_start = {
    .abi = MODWERK_MACHINE_START_ABI, .bytes = sizeof(struct modwerk_machine_start),
    .machine = &s950_machine, .start = s950_start,
};
#endif
