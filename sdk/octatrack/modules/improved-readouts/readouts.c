/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Nathaniel Pavel
 *
 * IMPROVED READOUTS for the Octatrack, OS 1.40C: finer envelope times (envelope.s), and the
 * AMP page's ATK, HOLD and REL and the stock FILTER's ATK and DEC read as times; the FILTER's BASE and WDTH, the
 * EQUALIZER's FRQ1 and FRQ2 and the DJ EQUALIZER's LS F and HS F read in Hz.
 *
 * Every ir_ function but ir_dial and ir_env_tempo is a stock value formatter, void f(char *text,
 * int value). The page drawer (0x4004d948) resolves the value it draws (the held
 * trig's lock, the held scene's lock, or the Part's) and the dial 0x400479b4 prints
 * the text, at most 15 characters. manifest.py points words of four stock page
 * descriptors here.
 *
 * Times. envelope.s gives the AMP's ATK and REL and the FILTER's ATK and DEC the times of
 * curve.py; ir_times and ir_filter_times are the same tables. The AMP's follow the tempo with
 * AMP SETUP's SYNC on (120 / BPM of the table); the FILTER's never do. HOLD is stock's, the
 * ColdFire's: a table of samples * tempo24 (0x400a9690), read against the tempo or, with SYNC
 * off, against 120 BPM. So with SYNC on HOLD keeps stock's steps. ATK and the FILTER's DEC are
 * the whole ramp. REL is the time to -60 dB: its gain is 0.939 L^12 + 0.0606 L^6 + 0.0005 L^2 of
 * the ramp L, which is there after 0.519 of it.
 *
 * Frequencies. FILTER and EQUALIZER look up 5 Hz * 4400^(value / 128). An EQ band peaks
 * exactly there; the FILTER's resonance sits 1.5 % lower, so it reads 4.925 Hz * ... .
 * The DJ EQUALIZER's bands meet at 125 Hz * 4^(value / 128) and 1 kHz * 10^(value / 128).
 *
 * WDTH reads the band's upper end, BASE + WDTH. The drawer goes through a page's knobs
 * in order, BASE just before WDTH, so WDTH uses the BASE just drawn, locks included. */
#include <stdint.h>
#include "curve.h"

#define TEMPO24 0x80001814u    /* BPM * 24 */
#define BANK_PTR 0x46c82456u   /* the current bank's RAM */
#define CUR_TRACK 0x100b14ccu
#define CUR_PART 0x100b14cfu
#define PARTS 0x8ed80u         /* bank + this + part * PART_LEN: the working Parts */
#define PART_LEN 0x18b2u
#define AMP_SYNC 0x2f9u        /* Part + this + 30 * track: AMP SETUP's SYNC, 0 off */
#define HOLD_TIMES 0x400a9690u /* u32[128]: samples * tempo24, 127 never ends */
#define KNOB_POP 0x46c7d248u   /* int, 20 bytes a knob: how far its dial has risen, text above 3 */
#define T120 2880u

#ifdef IR_HOST
uint32_t ir_r(uint32_t addr, unsigned bytes);
void ir_stock_hold(char *p, int v);
void ir_stock_dial(int x, int y, int knob, int v, int flags, void *format, void *screen);
void ir_stock_invert(void *screen, int x0, int y0, int x1, int y1, int mode);
#define R8(a) ir_r((a), 1)
#define R32(a) ir_r((a), 4)
#else
#define R8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define R32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define ir_stock_hold ((void (*)(char *, int))0x4003b3d0u)
#define ir_stock_dial ((void (*)(int, int, int, int, int, void *, void *))0x400479b4u)
#define ir_stock_invert ((void (*)(void *, int, int, int, int, int))0x40012254u)
#endif

static int last_base; /* the FILTER BASE last drawn */
static int wide;      /* the text last written fills the dial's 17 pixels: 1.58k, 1.375 */

static void text(char *p, const char *s) { while ((*p++ = *s++)) {} }

/* n with `decimals` digits after the point, then the unit. */
static void show(char *p, uint32_t n, unsigned decimals, const char *unit)
{
    uint32_t d = 1;
    unsigned digits = 1;
    while (n / d > 9 || digits <= decimals) { d *= 10; ++digits; }
    wide = digits + (decimals != 0) + (*unit != 0) > 4;
    for (; digits; d /= 10) {
        *p++ = (char)('0' + n / d % 10);
        if (--digits == decimals && decimals) *p++ = '.';
    }
    text(p, unit);
}

/* Three digits: n in hundredths of the plain unit; from 1000 on in thousands, with `kilo`. */
static void show3(char *p, uint32_t n, const char *plain, const char *kilo)
{
    if (n < 995) show(p, (n + 5) / 10, 1, plain);          /* 0.1 .. 9.9 */
    else if (n < 99950) show(p, (n + 50) / 100, 0, plain); /* 10 .. 999 */
    else if (n < 999500) show(p, (n + 500) / 1000, 2, kilo);
    else if (n < 9995000) show(p, (n + 5000) / 10000, 1, kilo);
    else show(p, (n + 50000) / 100000, 0, kilo);
}

/* 2^(x / 65536) in Q15 for a fraction x < 65536: 32768 .. 65535. */
static uint32_t pow2(uint32_t x)
{
    static const uint16_t root[12] = { /* 2^(1/2), 2^(1/4) ... */
        46341, 38968, 35734, 34219, 33486, 33125, 32946, 32857, 32812, 32790, 32779, 32774};
    uint32_t m = 32768;
    for (unsigned i = 0; i < 12; ++i)
        if (x & (0x8000u >> i))
            m = (m * root[i] + 0x4000u) >> 15;
    return m;
}

static int knob(int v) { return v < 0 ? 0 : v > 127 ? 127 : v; }

/* t in 0.01 ms: 0.4m 1.1m 18m 747m 1.25s 12.5s 118s */
static void show_time(char *p, uint32_t t)
{
    if (!t) text(p, "0");
    else show3(p, t, "m", "s");
}

static uint32_t tempo(void) { uint32_t t = R32(TEMPO24); return t ? t : T120; }

/* The tempo the AMP envelope runs at; 0 with SYNC off. */
static uint32_t amp_sync(void)
{
    uint32_t bank = R32(BANK_PTR);
    return bank && R8(bank + PARTS + R8(CUR_PART) * PART_LEN + AMP_SYNC + 30u * R8(CUR_TRACK)) ? tempo() : 0;
}

/* An AMP time of the table. A high tempo can ask for less than the envelope can do, `least`. */
static uint32_t amp_time(int v, uint32_t least)
{
    uint32_t t = ir_times[knob(v)], t24 = amp_sync();
    if (t && t24) {
        t = (t * T120 + t24 / 2) / t24;
        if (t < least) t = least;
    }
    return t;
}

void ir_amp_atk(char *p, int v) { show_time(p, amp_time(v, 36)); }

void ir_amp_rel(char *p, int v)
{
    if (v >= 127) text(p, "INF");
    else show_time(p, amp_time(v, 19));
}

void ir_amp_hold(char *p, int v)
{
    if (v >= 127) text(p, "INF");
    else if (amp_sync()) { ir_stock_hold(p, v); wide = p[1] && p[2] && p[3] && p[4]; }
    else show_time(p, (R32(HOLD_TIMES + 4u * (uint32_t)knob(v)) + 635u) / 1270u); /* / 2880 / 0.441 */
}

void ir_flt_time(char *p, int v) { show_time(p, ir_filter_times[knob(v)]); }

/* base in 1/6400 Hz, up by e / 65536 octaves. */
static void show_hz(char *p, uint32_t base, uint32_t e)
{
    show3(p, ((base * pow2(e & 0xffffu)) >> 15) << (e >> 16) >> 6, "", "k");
}

#define OCT_4400 6197u /* log2(4400) / 128 */

void ir_flt_base(char *p, int v)
{
    last_base = v = knob(v);
    show_hz(p, 31520u, (uint32_t)v * OCT_4400); /* 4.925 Hz */
}

void ir_flt_wdth(char *p, int v)
{
    v = knob(v) + knob(last_base);
    if (v >= 127) text(p, "OPEN");
    else show_hz(p, 31520u, (uint32_t)v * OCT_4400);
}

void ir_eq_freq(char *p, int v) { show_hz(p, 32000u, (uint32_t)knob(v) * OCT_4400); }                      /* 5 Hz */
void ir_dj_low(char *p, int v) { show_hz(p, 50000u, (4u << 16) + (uint32_t)knob(v) * 1024u); }             /* 125 Hz */
void ir_dj_high(char *p, int v) { show_hz(p, 50000u, (7u << 16) + ((uint32_t)knob(v) * 108853u >> 6)); }   /* 1 kHz */

/* The stock dial for the knobs above. The FILTER's BASE (knob 0) and WDTH (knob 1) are
 * drawn on whichever of their two records has risen further, so turning one shows both
 * ends of the band; the dial uses its knob number for that record only. A locked value's
 * box is 17 pixels, x + 1 .. x + 17: a text that fills it gets a column more each side. */
void ir_dial(int x, int y, int k, int v, int flags, void *format, void *screen)
{
    if (format == (void *)ir_flt_base || format == (void *)ir_flt_wdth)
        k = (int)R32(KNOB_POP + 20u) > (int)R32(KNOB_POP);
    wide = 0;
    ir_stock_dial(x, y, k, v, flags, format, screen);
    if (wide && (flags & 3) == 1) { /* locked, full-size dial */
        ir_stock_invert(screen, x, y + 1, x, y + 18, -1);
        ir_stock_invert(screen, x + 18, y + 1, x + 18, y + 18, -1);
    }
}

/* envelope.s calls this in the frame interrupt when the tempo has changed: what an AMP value
 * gains with SYNC on, log2(120 BPM / tempo) at 2184.53 an octave. */
#ifdef IR_HOST
uint32_t ir_tempo;
int32_t ir_offset;
#else
extern uint32_t ir_tempo;
extern int32_t ir_offset;
#endif
int32_t ir_env_tempo(uint32_t t24)
{
    uint32_t m = t24 ? t24 : T120, e = 15, i;
    ir_tempo = t24;
    while (!(m & 0x8000u)) { m <<= 1; --e; }
    i = (m >> 9) & 63u;
    i = ((e * IR_LOG_OCTAVE + 128u) >> 8) + ir_log[i] + (((uint32_t)(ir_log[i + 1] - ir_log[i]) * (m & 511u) + 256u) >> 9);
    return ir_offset = (IR_LOG_2880 - (int32_t)i + 8) >> 4;
}
