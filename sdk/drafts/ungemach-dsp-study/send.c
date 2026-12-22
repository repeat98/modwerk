/* SPDX-License-Identifier: MIT
 * Ungemach on the DSP, the ColdFire's end (engine.asm is the other). The waveform bank stays in this image: a frame
 * sends only the samples its slice mixes. Included after engine.c and ug_control.h (rig.py), whose control laws it uses.
 *
 * A frame's figures are worked out on its first call, for all 16 samples; a trig inside the frame changes nothing of
 * them. So a split frame is one record too: the first call holds, the second writes. machine.c calls ug_dsp where it
 * calls ug_render_out, and renders itself when that returns 0. FEATURE is the base's site-5 bit, which the includer
 * names: none is free today (README.md). */
#ifndef RECORDS
#include "stock_hook_write_lease.h"
#define RECORDS 0x80001c90u  /* the packer's records: 336 bytes a track, two sets */
#define PING (*(volatile uint32_t *)0x800000e0u)
#endif
#define SIGN 0x55470000u
#define HALVES 168u

static uint8_t took, made, holding;   /* a bit a track: it may go to the DSP, the DSP has its voice, this frame's first call is held */

static inline void pair(uint16_t *p, uint32_t hi, uint32_t lo)
{
#ifdef __mcoldfire__
    *(uint32_t __attribute__((may_alias)) *)p = hi << 16 | (lo & 0xffffu);
#else
    p[0] = (uint16_t)hi, p[1] = (uint16_t)lo;
#endif
}

/* A frame's words after the signature; the state after it. */
static uint16_t *frame(uint16_t *p, Ungemach *k, const UgControls *c)
{
    /* The low-pass uses the coefficients from before the frame's figures. */
    const uint32_t a1 = (uint32_t)k->fr.a1, a2 = (uint32_t)k->fr.a2, a3 = (uint32_t)k->fr.a3;
    uint16_t *to = p + 12;
    const unsigned slow = !k->fr.ready || !k->vskip;
    if (slow) {
        ug_control_frame(k, c, k->fr.ready ? UG_SLOW : 1u);
        ug_levels(k, c);
        k->vskip = UG_SLOW - 1u;
        pair(to, k->fr.inc[0] >> 16, k->fr.inc[0]), pair(to + 2, (uint32_t)k->r2q >> 10, (uint32_t)k->r3q >> 10);
        uint16_t *d = to + 4;
        for (unsigned v = 0; v < UG_NVOICES; v += 4u) {      /* four biased detune corrections in three words */
            unsigned x[4];
            for (unsigned i = 0; i < 4u; ++i) x[i] = 1024u + (unsigned)(((ug_spread[v + i] * 256 + k->vdrift[v + i]) * UG_CENT) >> 16);
            for (unsigned i = 0; i < 3u; ++i) *d++ = (uint16_t)(x[i] | (x[3] >> (4u * i)) << 12);
        }
        to += 16;
    } else {
        --k->vskip;
        if ((k->pk | k->pc) && (c->pnch & 127u)) ug_levels(k, c);
    }
    uint32_t noises[4], head = 0x8000u | slow << 14 | ((unsigned)k->fr.width & 3u) << 12;
    for (unsigned i = 0; i < 4u; ++i) noises[i] = (uint32_t)(noise(k) + 32768);
    if (k->wleft[0] | k->wleft[1] | k->wleft[2] | k->wleft[3]) for (unsigned t = 0; t < UG_GROUPS; ++t) {
        const unsigned g = k->slice++ & 3u;
        if (!k->wleft[g]) continue;
        const unsigned s = UG_SLICES - k->wleft[g]--, mip = k->gmip[g], a = (unsigned)k->pos >> 8, b = a < UG_WAVES - 1u ? a + 1u : a;
        const int16_t *A = ug_waves + UG_WAVE_STRIDE * a + ug_mip_off[mip], *B = ug_waves + UG_WAVE_STRIDE * b + ug_mip_off[mip];
        if (!ug_mip_shift[mip]) {
            head |= (8u * g + s + 1u) << 1;
            const uint32_t __attribute__((may_alias)) *from[2] = { (const void *)(A + UG_SLICE * s), (const void *)(B + UG_SLICE * s) };
            uint32_t __attribute__((may_alias)) *out = (void *)to;
            for (unsigned j = 0; j < 2u; ++j) for (unsigned i = 0; i < UG_SLICE / 2u; ++i) *out++ = *from[j]++;
            to += 2u * UG_SLICE;
        } else {
            head |= (8u * g + s + 1u) << 1 | 1u;
            for (unsigned j = 0; j < 2u; ++j) for (unsigned i = 0; i < 11u; ++i) *to++ = (uint16_t)(j ? B : A)[(8u * s - 1u + i) & 63u];
        }
        break;
    }
    pair(p, head, a1), pair(p + 2, a2, a3), pair(p + 4, (uint32_t)k->fr.fm, (uint32_t)k->fr.fbk);
    pair(p + 6, (uint32_t)k->fr.sat | (uint32_t)k->pos << 8, (uint32_t)k->fr.gfd), pair(p + 8, noises[0], noises[1]), pair(p + 10, noises[2], noises[3]);
    return to;
}

/* Back to the ColdFire's renderer: its waveforms are made again from what it had, its phases go on from where it left. */
static int by_coldfire(Ungemach *k, unsigned track)
{
    took &= (uint8_t)~(1u << track);
    if (made >> track & 1u) {
        made &= (uint8_t)~(1u << track);
        for (unsigned g = 0; g < UG_GROUPS; ++g) k->wkey[g] = 0xffffffffu;
        if (k->fr.ready) k->fr.width = ug_width[k->fr.width & 3], k->vskip = 0;
    }
    return 0;
}
static __attribute__((noinline, noclone)) void ug_dsp_end(struct mw_controller_write_lease *lease)
{
    modwerk_controller_write_end(lease);
    __asm__ volatile("");    /* a real call: the base's trust row names its return address */
}
/* One packer call: n samples from start, their header at h. 1: the DSP plays them. */
int __attribute__((noinline, noclone)) ug_dsp(Ungemach *k, const UgControls *c, unsigned track, uint32_t *h, unsigned start, unsigned n)
{
    const uint8_t bit = (uint8_t)(1u << track);
    if (start + n != 16u) {
        if (!(took & bit)) return by_coldfire(k, track);
        for (unsigned i = 0; i < 2u * n; ++i) h[4 + i] = 0;  /* what plays if the engine goes before the second half */
        holding |= bit;
        return 1;
    }
    const unsigned mine = holding & bit;
    holding &= (uint8_t)~bit;
    if (start && !mine) return took |= bit, 0;               /* the ColdFire made the first half: the DSP from the next frame */
    struct mw_controller_write_lease lease;
    if (modwerk_controller_write_begin((uintptr_t)ug_dsp, FEATURE, &lease) != 1) return by_coldfire(k, track);
    uint16_t *rec = (uint16_t *)(void *)((uint8_t *)(uintptr_t)RECORDS + 336u * track + (PING ? 0xa80u : 0u));
    const unsigned fresh = !(made & bit);
    if (fresh) for (unsigned g = 0; g < UG_GROUPS; ++g) k->wkey[g] = 0xffffffffu, k->vskip = 0;   /* its waveforms start empty */
    frame(rec + 4, k, c);
    pair(rec, SIGN >> 16, fresh), pair(rec + 2, SIGN >> 16, 0);
    made |= bit, took |= bit;
    ug_dsp_end(&lease);
    return 1;
}
