/* SPDX-License-Identifier: GPL-3.0-or-later
 * CX OSC's oscillators on the DSP: the ColdFire's end (engine.asm is the other). poly.s keeps every note, pitch, glide,
 * envelope and slew and calls cx_dsp_frame where it would render (cx_dsp_source.py); 0 leaves the call to sy_mono.
 *
 * The packer renders a track twice a frame: up to a trig ([0,s), s often 0), then from it. The DSP reads the track's
 * record once, so the first half is held here and both go out together, under one write lease. A half is only held
 * while the engine took the frame before; the ColdFire renders it otherwise. As FM Synth's sender; a module shares no code. */
#include "stock_hook_write_lease.h"

#define FEATURE 64u
#define SIGN 0x43580000u
#define RECORDS 0x80001c90u  /* the packer's records: 336 bytes a track, two sets */
#define PING (*(volatile uint32_t *)0x800000e0u)
#define IN_DSP 0x40000000u   /* in S_LASTM: the feedback, ramp and pulse history is the DSP's */

typedef uint32_t __attribute__((may_alias)) Word;
#define AT(type, base, offset) (*(type *)((uint8_t *)(base) + (offset)))
#define S_PHC(s) AT(uint32_t, s, 0)
#define S_PHM(s) AT(uint32_t, s, 4)
#define S_INC(s) AT(uint32_t, s, 12)
#define S_INCM(s) AT(uint32_t, s, 16)
#define S_IEFF(s) AT(int32_t, s, 20)
#define S_GAIN(s) AT(int32_t, s, 24)
#define S_FB(s) AT(uint32_t, s, 28)
#define S_LASTM(s) AT(uint32_t, s, 32)
#define S_GPREV(s) AT(uint16_t, s, 38)
#define S_DPWM(s) AT(uint32_t, s, 44)
#define S_DUTY(s) AT(uint32_t, s, 52)
#define S_LASTP(s) AT(uint32_t, s, 56)

extern uint32_t po_clock[], sy_pwmq[8], sy_mixq[8], sy_foldtarget[8];
extern int32_t sy_foldq[8];
extern uint8_t sy_cxparm[8][4];  /* FOLD, SYMM, CAR, MOD */
#define FRAME po_clock[3]        /* CK_FRAMES */

static struct { uint32_t frame, track, start; Word seg[12]; } held;
static uint32_t took[8];         /* the frame after the last one the engine took */

/* One segment of n samples from the state as it stands, and the state after them, as sy_mono leaves it. */
static void segment(Word *to, unsigned track, uint8_t *s, int n)
{
    const uint8_t *knob = sy_cxparm[track];
    int32_t fold = sy_foldq[track], target = (int32_t)sy_foldtarget[track], gain = (S_GAIN(s) - S_GPREV(s)) * n;
    unsigned fresh = S_LASTM(s) != IN_DSP;
    to[0] = (uint32_t)n << 16 | fresh << 24 | knob[1];
    to[1] = S_INC(s); to[2] = S_INCM(s); to[3] = S_PHC(s); to[4] = S_PHM(s);
    to[5] = (uint32_t)S_IEFF(s);
    to[6] = S_FB(s) >> 4 << 16;
    to[7] = (uint32_t)fold >> 2;
    to[8] = (uint32_t)target >> 10 << 16 | sy_mixq[track];
    to[9] = sy_pwmq[track] << 16 | (uint32_t)knob[3] << 7 | knob[2];
    to[10] = (uint32_t)S_GAIN(s) << 16 | S_GPREV(s);
    to[11] = fresh ? S_LASTM(s) << 16 : 0;

    S_PHC(s) += (uint32_t)n * S_INC(s); S_PHM(s) += (uint32_t)n * S_INCM(s);
    if (fold != target) for (int i = n; i; i--) fold += (target - fold) >> 12;
    sy_foldq[track] = fold;
    gain = (S_GPREV(s) * 16 + gain) >> 4;
    S_GPREV(s) = gain < 0 ? 0 : gain;
    S_LASTM(s) = IN_DSP;
}

/* Back to the ColdFire's renderer: no feedback for a sample, and the ramps' history from the phase as it stands. */
static int by_coldfire(uint8_t *s)
{
    if (S_LASTM(s) == IN_DSP) {
        uint32_t before = (S_PHM(s) - S_INCM(s)) >> 16;
        S_LASTM(s) = 0; S_DPWM(s) = before * before >> 16; S_DUTY(s) = 0; S_LASTP(s) = 0;
    }
    return 0;
}

static __attribute__((noinline, noclone)) void cx_dsp_end(struct mw_controller_write_lease *lease)
{
    modwerk_controller_write_end(lease);
    __asm__ volatile("");  /* a real call: the base's trust row names its return address */
}

/* What of the record's front this track may fill: 0 none of it, 1 silence up to the trig, 2 all of it or the held half. */
static __attribute__((noinline, noclone)) unsigned front(unsigned track, const Word *header, unsigned start)
{
    const Word *base = (const Word *)(RECORDS + 336u * track + (PING ? 0xa80u : 0u));
    if (start == 0 || (held.frame == FRAME && held.track == track && held.start == start)) return 2;
    if (header != base + 4 + 2 * start || base[0] != start) return 0;
    for (unsigned i = 0; i < 2 * start; i++) if (base[4 + i]) return 0;
    return 1;               /* a note's first frame: stock's silence up to the trig */
}

/* Not inlined: beside a known source address GCC writes move.l (%a0)+,(%a0,%d1.l), one long too far. */
static __attribute__((noinline, noclone)) volatile Word *put(volatile Word *to, const Word *from)
{
    for (unsigned i = 0; i < 12; i++) *to++ = *from++;
    return to;
}

int __attribute__((noinline, noclone, used)) cx_dsp_frame(unsigned track, Word *header, uint8_t *s)
{
    unsigned n = header[0], start = header[1];
    if (start + n != 16) {
        if (took[track] != FRAME) return by_coldfire(s);
        for (unsigned i = 0; i < 2 * n; i++) header[4 + i] = 0;  /* what plays if the engine goes before the second half */
        segment(held.seg, track, s, n);
        held.frame = FRAME; held.track = track; held.start = n;
        return 1;
    }

    unsigned whole = front(track, header, start);
    struct mw_controller_write_lease lease;
    if (modwerk_controller_write_begin((uintptr_t)cx_dsp_frame, FEATURE, &lease) != 1) return by_coldfire(s);
    took[track] = FRAME + 1;
    if (whole) {
        static Word second[12];  /* only the frame interrupt comes here */
        volatile Word *to = (Word *)(RECORDS + 336u * track + (PING ? 0xa80u : 0u));
        segment(second, track, s, n);
        *to++ = SIGN; *to++ = SIGN;
        if (whole == 1) *to++ = (0x200u | start) << 16;
        else if (start) to = put(to, held.seg);
        put(to, second);
    }
    cx_dsp_end(&lease);
    return whole ? 1 : by_coldfire(s);
}
