/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * DEFROST: a frozen Echo Freeze Delay no longer plays on forever. On STOP, or
 * when the Part changes (another Part, or a pattern of another bank), every
 * track whose FX2 is the stock DELAY (Echo Freeze Delay, id 8) that can loop
 * forever (LOCK on, or FB at 127; a trigless trig locking SEND to 0 freezes it)
 * fades its delay VOL to zero over FADE ticks, then sets FB and LOCK to 0, so
 * the frozen loop ends and the line empties silently. The track's next trig
 * rebuilds its frame record from the Part and locks, so nothing is saved and
 * the next PLAY sounds as stock. STOP, STOP, STOP stays stock's: it already
 * zeroes FB and VOL at once (heard on an MKI, 1 December 2026).
 *
 * Where it acts (OS 1.40C, read on the unit through the developer base): the
 * DSP frame record of track t is 0x80000110 + 64 t, in two copies 512 bytes
 * apart (ping and pong); stock's per-frame builder rewrites only the effect
 * ids there, and the FX2 slots only change on a trig. FX2 id is halfword +56,
 * FX2 page 1 sits in the high bytes of +24..+34 (FB +26, VOL +28), its SETUP
 * page in bytes +48..+53 (LOCK +52). Both copies are written.
 *
 * The transport word 0x800065b8 is 1 while playing; 0x80000002/0x80000003
 * hold the current bank and Part. The tick reads three words each tick and
 * touches the records only during a fade (3 s) -- nothing is scanned at rest.
 *
 * generate.py compiles this into defrost_core.s, the unit manifest.py links;
 * verify.py runs it on the host against a fake RAM. */
#include <stdint.h>

#define FADE 180u                /* UI ticks (60 a second): 3 s */
#define TRACKS 8u
#define DELAY_ID 8u
#define R_FX2 56u                /* halfword: FX2 id */
#define R_FB 26u                 /* byte: FX2 page 1 slot B */
#define R_VOL 28u                /* byte: FX2 page 1 slot C */
#define R_LOCK 52u               /* byte: FX2 SETUP slot 10 */

#ifdef DEFROST_HOST
extern uint8_t defrost_ram[];    /* the host test's fake 0x80000000 page */
#define RAM(a) (defrost_ram + ((a) - 0x80000000u))
#define HIDDEN                   /* the test garbages the state */
#else
#define RAM(a) ((volatile uint8_t *)(a))
#define HIDDEN static
#endif
#define RECORDS 0x80000110u
#define PONG 512u
#define TRANSPORT 0x800065b8u
#define BANK_PART 0x80000002u

struct defrost_api { volatile uint32_t value; };   /* modwerk_runtime_api */

#define MAGIC 0x44465231u      /* "DFR1": card builds do not zero .bss */

struct defrost_state {
    uint32_t magic, fades;     /* fades: how many times a fade started (DIAG's value) */
    uint16_t where;            /* bank << 8 | Part, as last seen */
    uint8_t playing;           /* transport as last seen */
    uint8_t fading;            /* tracks still fading, one bit each */
    uint16_t left;             /* ticks left in the fade */
    uint8_t vol[TRACKS];       /* each fading track's VOL when it began */
    uint8_t wrote[TRACKS];     /* the VOL last written: another value means a trig rebuilt it */
};
HIDDEN struct defrost_state df;
static struct defrost_state *volatile df_at = &df;

static volatile uint8_t *record(unsigned copy, unsigned t)
{
    return RAM(RECORDS) + copy * PONG + 64u * t;
}

static int frozen_echo(volatile uint8_t *r)
{
    return r[R_FX2] == 0 && r[R_FX2 + 1u] == DELAY_ID && (r[R_LOCK] != 0 || r[R_FB] >= 127u);
}

/* Both copies of one byte. */
static void put(unsigned t, unsigned at, uint8_t v)
{
    record(0, t)[at] = v;
    record(1, t)[at] = v;
}

static void begin(struct defrost_state *s)
{
    uint8_t any = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        volatile uint8_t *r = record(0, t);
        if (!frozen_echo(r)) continue;
        s->vol[t] = s->wrote[t] = r[R_VOL];
        any |= (uint8_t)(1u << t);
    }
    s->fading = any;
    s->left = any ? FADE : 0;
    if (any) ++s->fades;
}

static void step(struct defrost_state *s)
{
    unsigned left = --s->left;
    for (unsigned t = 0; t < TRACKS; ++t) {
        if (!(s->fading >> t & 1u)) continue;
        volatile uint8_t *r = record(0, t);
        if (r[R_FX2] != 0 || r[R_FX2 + 1u] != DELAY_ID || r[R_VOL] != s->wrote[t]) {
            s->fading &= (uint8_t)~(1u << t);   /* a trig rebuilt the record: it is stock's again */
            continue;
        }
        uint8_t v = (uint8_t)(s->vol[t] * left / FADE);
        put(t, R_VOL, v);
        s->wrote[t] = v;
        if (left == 0) {
            put(t, R_FB, 0);
            put(t, R_LOCK, 0);
        }
    }
    if (left == 0) s->fading = 0;
}

void defrost_tick(struct defrost_api *api)
{
    struct defrost_state *s = df_at;
    uint8_t playing = *(volatile uint32_t *)RAM(TRANSPORT) == 1u;
    uint16_t where = *(volatile uint16_t *)RAM(BANK_PART);
    if (s->magic != MAGIC) {
        uint8_t *p = (uint8_t *)s;
        for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
        s->magic = MAGIC;
        s->playing = playing;
        s->where = where;
        return;
    }
    if ((s->playing && !playing) || where != s->where) begin(s);
    s->playing = playing;
    s->where = where;
    if (s->fading) step(s);
    api->value = s->fades;
}
