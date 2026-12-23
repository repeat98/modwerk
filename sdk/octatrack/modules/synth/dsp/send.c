/* SPDX-License-Identifier: GPL-3.0-or-later
 * FM Synth's oscillators on the DSP: the ColdFire's end (engine.asm is the other). poly.s keeps every note, pitch,
 * glide and envelope and calls fm_dsp_frame where it would render; 0 leaves the call to its own renderer.
 *
 * The packer renders a track twice a frame: up to a trig ([0,s), s often 0), then from it. The DSP reads the track's
 * record once, so the first half is held here and both go out together, under one write lease. A half is only held
 * while the engine took the frame before; the ColdFire renders it otherwise. */
#include "stock_hook_write_lease.h"

#define FEATURE 32u
#define SIGN 0x464d0000u
#define RECORDS 0x80001c90u  /* the packer's records: 336 bytes a track, two sets */
#define PING (*(volatile uint32_t *)0x800000e0u)
#define IN_DSP 0x40000000u   /* + slot, in LASTM: the last modulator sample is in the DSP's slot */
#define MONO 4u              /* the mono voice's slot, after the four voices' */

typedef uint32_t __attribute__((may_alias)) Word;
typedef struct {             /* the first 36 bytes of poly.s's track record (S_*) and voice record (V_*) */
    uint32_t phc, phm, env, inc, incm;
    int32_t ieff, gain;
    uint32_t fb, lastm;
} Osc;
#define AT(type, base, offset) (*(type *)((uint8_t *)(base) + (offset)))
#define S_GPREV(s) AT(uint16_t, s, 38)
#define T_POLY(s) AT(uint8_t, s, 80)
#define S_ISTEP(s) AT(int16_t, s, 126)
#define V_STATE(v) AT(uint8_t, v, 36)
#define V_ISTEP(v) AT(int16_t, v, 38)
#define V_GPREV(v) AT(uint16_t, v, 60)

extern uint8_t po_voices[8][4][64];
extern uint32_t po_clock[];
#define FRAME po_clock[3]    /* CK_FRAMES */

static struct { uint32_t frame, track, start; Word *end; Word seg[41]; } held;
static uint32_t took[8];     /* the frame after the last one the engine took */

static Word *osc(Word *to, const Osc *o, unsigned slot, int istep, int from, int step)
{
    to[0] = o->phm; to[1] = o->phc; to[2] = o->incm; to[3] = o->inc;
    to[4] = (uint32_t)o->ieff << 8 | slot;
    to[5] = (uint32_t)istep << 16 | (uint32_t)from;
    to[6] = (uint32_t)step << 8;
    to[7] = o->fb << 16 | (o->lastm >> 30 == 1 ? 0x6000u + (o->lastm & 7) : o->lastm & 0xffffu);
    return to + 8;
}

/* One segment of n samples from the state as it stands. The gain steps are fm_block's, in Q7. */
static Word *segment(Word *to, unsigned track, const uint8_t *s, int n)
{
    Word *head = to++;
    unsigned voices = 0, mono = !T_POLY(s);
    if (mono) {
        const Osc *o = (const Osc *)s;
        to = osc(to, o, MONO, S_ISTEP(s), S_GPREV(s), (o->gain - S_GPREV(s)) * 8);
        voices++;
    }
    for (unsigned i = 0; i < 4; i++) {
        const uint8_t *v = po_voices[track][i];
        if (!V_STATE(v)) continue;
        int by = ((const Osc *)v)->gain - V_GPREV(v);
        to = osc(to, (const Osc *)v, i, V_ISTEP(v), V_GPREV(v), n == 16 ? by * 8 : by * 128 / n);
        voices++;
    }
    *head = (uint32_t)n << 16 | mono << 8 | voices;
    return to;
}

static void step(Osc *o, unsigned slot, int istep, int n)
{
    o->phc += (uint32_t)n * o->inc; o->phm += (uint32_t)n * o->incm; o->ieff += n * istep;
    o->lastm = IN_DSP | slot;
}

/* The state after those n samples, as fm_block and its callers leave it. */
static void advance(unsigned track, uint8_t *s, int n, Word head)
{
    if (T_POLY(s)) S_GPREV(s) = 0;
    else {
        Osc *o = (Osc *)s;
        int gain = (S_GPREV(s) * 16 + n * (o->gain - S_GPREV(s))) >> 4;
        step(o, MONO, S_ISTEP(s), n);
        S_GPREV(s) = gain < 0 ? 0 : gain;
        /* segment counted every active voice, including tails from a previous chord.
         * With only the mono voice packed there is no second state to advance. */
        if ((head & 0xffffu) == 0x0101u) return;
    }
    for (unsigned i = 0; i < 4; i++) {
        uint8_t *v = po_voices[track][i];
        if (!V_STATE(v)) continue;
        step((Osc *)v, i, V_ISTEP(v), n);
        V_GPREV(v) = ((Osc *)v)->gain; V_ISTEP(v) = 0;
    }
}

/* Back to the ColdFire's renderer: the feedback starts from silence for a sample. */
static int by_coldfire(unsigned track, uint8_t *s)
{
    if (((Osc *)s)->lastm >> 30 == 1) ((Osc *)s)->lastm = 0;
    for (unsigned i = 0; i < 4; i++) {
        Osc *v = (Osc *)po_voices[track][i];
        if (v->lastm >> 30 == 1) v->lastm = 0;
    }
    return 0;
}

static __attribute__((noinline, noclone)) void fm_dsp_end(struct mw_controller_write_lease *lease)
{
    modwerk_controller_write_end(lease);
    __asm__ volatile("");  /* a real call: the base's trust row names its return address */
}

/* What of the record's front this track may fill: 0 none of it, 1 silence up to the trig, 2 all of it or the held half. */
static __attribute__((noinline, noclone)) unsigned front(unsigned track, const Word *header, unsigned start)
{
    if (!start) return 2;  /* no preceding samples at zero */
    const Word *base = (const Word *)(RECORDS + 336u * track + (PING ? 0xa80u : 0u));
    if (held.frame == FRAME && held.track == track && held.start == start) return 2;
    if (header != base + 4 + 2 * start || base[0] != start) return 0;
    for (unsigned i = 0; i < 2 * start; i++) if (base[4 + i]) return 0;
    return 1;               /* a note's first frame: stock's silence up to the trig */
}

int __attribute__((noinline, noclone, used)) fm_dsp_frame(unsigned track, Word *header, uint8_t *s)
{
    unsigned n = header[0], start = header[1];
    if (start + n != 16) {
        if (took[track] != FRAME) return by_coldfire(track, s);
        for (unsigned i = 0; i < 2 * n; i++) header[4 + i] = 0;  /* what plays if the engine goes before the second half */
        held.end = segment(held.seg, track, s, n);
        held.frame = FRAME; held.track = track; held.start = n;
        advance(track, s, n, held.seg[0]);
        return 1;
    }

    static Word second[41];  /* only the frame interrupt comes here: static, to spare its stack */
    Word *end = segment(second, track, s, n);
    unsigned whole = front(track, header, start);
    struct mw_controller_write_lease lease;
    if (modwerk_controller_write_begin((uintptr_t)fm_dsp_frame, FEATURE, &lease) != 1) return by_coldfire(track, s);
    took[track] = FRAME + 1;
    if (whole) {
        volatile Word *to = (Word *)(RECORDS + 336u * track + (PING ? 0xa80u : 0u));
        *to++ = SIGN; *to++ = SIGN;
        if (whole == 1) *to++ = start << 16;
        else if (start) for (Word *from = held.seg; from < held.end;) *to++ = *from++;
        /* One header and eight words per oscillator. Copy a complete voice at a time
         * under the same lease, keeping the writes in record order. */
        const Word *from = second;
        *to++ = *from++;
        while (from < end) {
            #pragma GCC unroll 8
            for (unsigned i = 0; i < 8; ++i) to[i] = from[i];
            from += 8;
            to += 8;
        }
    }
    fm_dsp_end(&lease);
    if (!whole) return by_coldfire(track, s);
    advance(track, s, n, second[0]);
    return 1;
}
