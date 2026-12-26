/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Nathaniel Pavel
 *
 * IMPROVED READOUTS for the Octatrack, OS 1.40C: finer envelope times (envelope.s), and the
 * AMP page's ATK, HOLD and REL and the stock FILTER's ATK and DEC read as times; the FILTER's BASE and WDTH, the
 * EQUALIZER's FRQ1 and FRQ2 and the DJ EQUALIZER's LS F and HS F read in Hz.
 *
 * Every ir_ function but ir_dial, ir_apply, ir_env_tempo, ir_in_use and ir_loaded is a stock value formatter, void f(char *text,
 * int value). The page drawer (0x4004d948) resolves the value it draws (the held
 * trig's lock, the held scene's lock, or the Part's) and the dial 0x400479b4 prints
 * the text, at most 15 characters. manifest.py points words of four stock page
 * descriptors here.
 *
 * Times. envelope.s gives the AMP's ATK and REL and the FILTER's ATK and DEC the times of
 * curve.py; ir_times and ir_filter_times are the same tables. The AMP's follow the tempo with
 * AMP SETUP's SYNC on (120 / BPM of the table); the FILTER's never do. A track with a module's
 * effect keeps its tempo word (envelope.s), under which no ramp is shorter than 4.07 ms at
 * 120 BPM: the texts say so. With ENVELOPE TIMES at STOCK they read stock's own law, a ramp of
 * 3.90625 ms * 2^(value * 120 / 1024) at 120 BPM, which the FILTER plays by the tempo. HOLD is stock's, the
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
#define BANK0 0x400e21e0u      /* the first of the project's 16 banks, all in RAM, BANK_LEN apart */
#define BANK_LEN 0x9b340u
#define PATTERN_LEN 0x8ed8u    /* bank + pattern * this + track * TRACK_LEN + LOCKS + step * 32: a step's locks */
#define TRACK_LEN 0x91au
#define LOCKS 0x59u
#define SCENES 0x662u          /* Part + this + scene * 256 + track * 32: a scene's locks */
#define STOPPED 0x8000184au    /* a bit for each track stock holds stopped */
#define PING 0x800000e0u       /* which of the two sets of track records is the newest */
#define RECORDS 0x80000110u    /* + 512 * ping + 64 * track: +54 the FX1 id, +56 the FX2 id, halfwords below 128 */

#ifdef IR_HOST
uint32_t ir_r(uint32_t addr, unsigned bytes);
void ir_stock_hold(char *p, int v);
void ir_stock_dial(int x, int y, int knob, int v, int flags, void *format, void *screen);
#define R8(a) ir_r((a), 1)
#define R32(a) ir_r((a), 4)
#else
#define R8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define R32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define ir_stock_hold ((void (*)(char *, int))0x4003b3d0u)
#define ir_stock_dial ((void (*)(int, int, int, int, int, void *, void *))0x400479b4u)
#endif

static int last_base; /* the FILTER BASE last drawn */

/* ENVELOPE TIMES: 0 FINE, 1 STOCK. envelope.s reads it too. */
#ifdef IR_HOST
uint32_t ir_stock;
#else
extern uint32_t ir_stock;
#endif
void ir_apply(unsigned choice) { ir_stock = choice == 1; }

static void text(char *p, const char *s) { while ((*p++ = *s++)) {} }

/* n with `decimals` digits after the point, then the unit. */
static void show(char *p, uint32_t n, unsigned decimals, const char *unit)
{
    uint32_t d = 1;
    unsigned digits = 1;
    while (n / d > 9 || digits <= decimals) { d *= 10; ++digits; }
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

static uint32_t at_tempo(uint32_t t, uint32_t t24) { return (t * T120 + t24 / 2) / t24; }

/* The current track plays a module's effect, so envelope.s leaves it its tempo word. */
static int keeps_tempo(void)
{
    uint32_t r = RECORDS + (R32(PING) & 1u) * 512u + 64u * R8(CUR_TRACK), a = R8(r + 55u), b = R8(r + 57u);
    return a > 31 || b > 31 || !(IR_STOCK_FX >> a & IR_STOCK_FX >> b & 1u);
}

/* Stock's ramp at tempo24, in 0.01 ms. */
static uint32_t ramp(int v, uint32_t t24)
{
    uint32_t e = (uint32_t)knob(v) * 120u; /* 1/1024 octave */
    if (!e) return 0;
    return (((((36000000u / t24) * pow2((e & 1023u) << 6)) >> 15) << (e >> 10)) + 16u) >> 5;
}

static uint32_t amp_ramp(int v)
{
    uint32_t t24 = amp_sync();
    return ramp(v, t24 ? t24 : T120);
}

/* An AMP time. The envelope has a shortest one: `least` where a high tempo asks for less, `kept` at 120 BPM on a track
 * that keeps its tempo. */
static uint32_t amp_time(int v, uint32_t least, uint32_t kept)
{
    uint32_t t = ir_times[knob(v)], t24 = amp_sync();
    if (!t) return 0;
    if (keeps_tempo()) {
        if (t < kept) t = kept;
        least = 0;
    }
    if (t24) {
        t = at_tempo(t, t24);
        if (t < least) t = least;
    }
    return t;
}

void ir_amp_atk(char *p, int v)
{
    show_time(p, ir_stock ? amp_ramp(v) : amp_time(v, 36, IR_REAL_ATK));
}

void ir_amp_rel(char *p, int v)
{
    uint32_t t;
    if (v >= 127) text(p, "INF");
    else if (!ir_stock) show_time(p, amp_time(v, 19, IR_REAL_REL));
    else {
        t = amp_ramp(v);
        show_time(p, (t >> 8) * 133u + (((t & 255u) * 133u + 128u) >> 8)); /* 0.5195 */
    }
}

void ir_amp_hold(char *p, int v)
{
    if (v >= 127) text(p, "INF");
    else if (amp_sync()) ir_stock_hold(p, v);
    else show_time(p, (R32(HOLD_TIMES + 4u * (uint32_t)knob(v)) + 635u) / 1270u); /* / 2880 / 0.441 */
}

void ir_flt_time(char *p, int v)
{
    uint32_t t = ir_filter_times[knob(v)], least;
    if (ir_stock) t = ramp(v, tempo());
    else if (t && keeps_tempo()) {
        least = at_tempo(IR_REAL_ATK, tempo());
        if (t < least) t = least;
    }
    show_time(p, t);
}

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

/* The stock dial for the FILTER's BASE (knob 0) and WDTH (knob 1). Both are drawn on whichever
 * of their two records has risen further, so turning one shows both ends of the band; the dial
 * uses its knob number for that record only. */
void ir_dial(int x, int y, int k, int v, int flags, void *format, void *screen)
{
    k = (int)R32(KNOB_POP + 20u) > (int)R32(KNOB_POP);
    ir_stock_dial(x, y, k, v, flags, format, screen);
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

/* ---- Resting ----
 * A project that uses none of these envelopes, or ENVELOPE TIMES at STOCK, has no need of ir_env in its frames. The
 * base asks ir_in_use at every tick of the UI task, about 64 a second, and while it answers 0 the frame interrupt runs
 * stock's own call at 0x4000d0e4 (runtime.json "rests").
 *
 * FINE rests once a look through the whole project, 10 s, has found nothing: no ATK, no REL from 1 to 126 and no FILTER
 * DPTH on a knob, a scene or a trig, no lock in DPTH's place of another effect, and no LFO aimed at any of these, in
 * any bank, saved Parts included. So a pattern, Part or bank
 * change or a Part reload brings nothing new. Awake it asks again once a second, where it last found one. Resting it
 * looks at the records (a MIDI CC) at every tick, and within four at what a player edits: the current Part's knobs, and
 * the current track's locks in its scenes and in the current pattern. An edit elsewhere (a paste, live recording) shows
 * in the records when it first plays, so that note starts with stock's times; the look that goes on finds it too. */
#ifdef IR_HOST
uint32_t ir_rest;
#else
extern uint32_t ir_rest;       /* envelope.s: frames until it looks at the records again */
#endif
#define CUR_PATTERN 0x100b14d0u
#define SAVED 0x62cau          /* a working Part + this: its saved copy */
#define PART_UNITS 512u        /* a quarter of a Part's scenes, its knobs with the first: 16 banks, 8 Parts */
#define UNITS (PART_UNITS + 2048u) /* and a track of a pattern: 16 banks, 16 patterns, 8 tracks */

static uint32_t looked, clean; /* the next unit, and how many in a row had nothing */
static uint8_t resting, pause, turn;
static volatile uint8_t loaded;

static int needs(unsigned atk, unsigned rel, unsigned dpth1, unsigned dpth2)
{
    return atk || (rel && rel < 127) || dpth1 != 64 || dpth2 != 64;
}

/* 32 locks of a step or a scene, 255 for none. DPTH's place counts for every effect. */
static int locks_need(uint32_t at)
{
    unsigned a = R8(at + 12), r = R8(at + 14), d1 = R8(at + 21), d2 = R8(at + 27);
    return needs(a == 255 ? 0 : a, r, d1 == 255 ? 64 : d1, d2 == 255 ? 64 : d2);
}

static int part_needs(uint32_t part)
{
    unsigned t, i, k;
    for (t = 0; t < 8; ++t) {
        uint32_t p = part + 24u * t;
        if (needs(R8(p + 0x120u), R8(p + 0x122u), R8(part + t) == 4 ? R8(p + 0x129u) : 64,
                  R8(part + 8u + t) == 4 ? R8(p + 0x12fu) : 64)) return 1;
        for (i = 0; i < 3; ++i) { /* an LFO's PMTR, numbered as the locks are */
            k = R8(part + 0x2f2u + 30u * t + i);
            if (k == 12 || k == 14 || k == 21 || k == 27) return 1;
        }
    }
    return 0;
}

static int track_needs(uint32_t bank, unsigned pattern, unsigned track)
{
    uint32_t at = bank + pattern * PATTERN_LEN + track * TRACK_LEN + LOCKS, end = at + 2048u;
    for (; at < end; at += 32) if (locks_need(at)) return 1;
    return 0;
}

static int unit_needs(uint32_t n)
{
    uint32_t at, end;
    if (n >= PART_UNITS) {
        n -= PART_UNITS;
        return track_needs(BANK0 + (n >> 7) * BANK_LEN, n >> 3 & 15u, n & 7u);
    }
    at = BANK0 + (n >> 5) * BANK_LEN + PARTS + (n >> 4 & 1u) * SAVED + (n >> 2 & 3u) * PART_LEN;
    if (!(n & 3u) && part_needs(at)) return 1;
    at += SCENES + (n & 3u) * 1024u;
    for (end = at + 1024u; at < end; at += 32) if (locks_need(at)) return 1;
    return 0;
}

/* The newest frame's records, but for the tracks stock holds stopped in its own fade. */
static int records_need(void)
{
    uint32_t r = RECORDS + (R32(PING) & 1u) * 512u;
    unsigned t, stopped = R8(STOPPED), rel;
    for (t = 0; t < 8; ++t, r += 64) {
        if (stopped >> t & 1u) continue;
        rel = R8(r + 4) << 8 | R8(r + 5);
        if (R8(r) || R8(r + 1) > 127 || (rel > 127 && rel <= 0x7ee6u)
            || (R8(r + 55) == 4 && (R8(r + 18) != 64 || R8(r + 19)))
            || (R8(r + 57) == 4 && (R8(r + 30) != 64 || R8(r + 31)))) return 1;
    }
    return 0;
}

/* What is edited at the panel, a part of it a turn. */
static int edits_need(uint32_t bank, unsigned what)
{
    uint32_t part = bank + PARTS + (R8(CUR_PART) & 3u) * PART_LEN, at, end;
    unsigned track = R8(CUR_TRACK) & 7u;
    if (what == 1) return track_needs(bank, R8(CUR_PATTERN) & 15u, track);
    if (part_needs(part)) return 1;
    at = part + SCENES + 32u * track;
    for (end = at + 4096u; at < end; at += 256) if (locks_need(at)) return 1;
    return 0;
}

/* ev_bank_loaded: banks came from the card (a project, a reload), in another task: ir_in_use starts over. */
unsigned ir_loaded(void) { loaded = 1; return 0; }

unsigned ir_in_use(void)
{
    uint32_t bank = R32(BANK_PTR);
    unsigned n = 4, found = bank - BANK0 >= 16u * BANK_LEN; /* no project yet */
    if (loaded || ir_stock) {
        loaded = 0, clean = 0, resting = 0, pause = 0;
        return !ir_stock;
    }
    if (pause) return --pause, 1;
    if (resting && !found) {
        turn = (turn + 1) & 3u;
        found = records_need() || (turn < 2 && edits_need(bank, turn));
        n = turn >> 1;
    }
    while (!found && n--) {
        found = unit_needs(looked);
        if (found) break;
        if (++looked == UNITS) looked = 0;
        if (!resting && ++clean == UNITS) resting = 1;
    }
    if (found) {
        if (resting) ir_rest = 0; /* its first frame looks at the records */
        clean = 0, resting = 0, pause = 63;
    }
    return !resting;
}
