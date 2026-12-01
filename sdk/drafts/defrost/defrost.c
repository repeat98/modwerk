/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * DEFROST: a frozen Echo Freeze Delay no longer plays on forever. On STOP, or
 * when the Part changes (another Part, or a pattern of another bank), every
 * track whose FX2 is the stock DELAY (Echo Freeze Delay, id 8) that can loop
 * forever (LOCK on, or FB at 127; a trigless trig locking SEND to 0 freezes it)
 * lowers its FB to zero over FADE ticks, then closes SEND and LOCK, so the
 * loop dies away like a normal echo tail. HOLD ticks later, or at PLAY, it puts
 * the track's own FB, SEND and LOCK back, so nothing is saved and the next
 * PLAY sounds as stock. STOP, STOP, STOP stays stock's: it already
 * zeroes FB and VOL at once (heard on an MKI, 1 December 2026).
 *
 * Where it acts (OS 1.40C, read on the unit through the developer base): the
 * DSP frame record of track t is 0x80000110 + 64 t, in two copies 512 bytes
 * apart (ping and pong). FX2 id is halfword +56, FX2 page 1 sits in the high
 * bytes of +24..+34 (FB +26, VOL +28, SEND +34), its SETUP page in bytes
 * +48..+53 (LOCK +52). Writing only the record changed nothing heard (MKI,
 * 1 December 2026): stock rebuilds it every frame, see LANES below.
 *
 * The transport word 0x800065b8 is 1 while playing; 0x80000002/0x80000003
 * hold the current bank and Part. The tick reads three words each tick and
 * touches the records only during a fade (3 s) -- nothing is scanned at rest.
 *
 * generate.py compiles this into defrost_core.s, the unit manifest.py links;
 * verify.py runs it on the host against a fake RAM. */
#include <stdint.h>

#define FADE 180u                /* UI ticks (60 a second): 3 s of FB falling */
#define HOLD 120u                /* then 2 s with FB, SEND and LOCK at 0: the line empties */
#define TRACKS 8u
#define DELAY_ID 8u
#define R_FX2 56u                /* halfword: FX2 id */
#define R_FB 26u                 /* byte: FX2 page 1 slot B */
#define R_SEND 34u               /* byte: FX2 page 1 slot F */
#define R_LOCK 52u               /* byte: FX2 SETUP slot 10 */
/* Stock rebuilds the frame record every frame (0x4000cae8): page 1 from the
 * scene/LFO output 0x80000a50 + 64 t (+48.. = record +24..), SETUP from the
 * live lane 0x80000810 + 72 t, which a trig rewrites (slot k at byte k, FX2
 * page 1 = 24..29, FX2 SETUP = 0x38..0x3d). A value is written to all of them. */
#define LANES 0x80000810u
#define OUTS 0x80000a50u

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
    uint8_t active;            /* tracks Defrost holds, one bit each: fading, then emptying */
    uint16_t left;             /* ticks left: FADE + HOLD down to 0 */
    uint8_t fb[TRACKS], send[TRACKS], lock[TRACKS];   /* each held track's values when it began */
    uint8_t wrote[TRACKS];     /* the FB last written: another value means a lock or knob took it */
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

static volatile uint8_t *lane(unsigned t)
{
    return RAM(LANES) + 72u * t;
}

/* One FX2 page 1 slot (0-5) in the lane, the scene output and both record copies. */
static void put1(unsigned t, unsigned slot, uint8_t v)
{
    lane(t)[24u + slot] = v;
    RAM(OUTS)[64u * t + 48u + 2u * slot] = v;
    record(0, t)[24u + 2u * slot] = v;
    record(1, t)[24u + 2u * slot] = v;
}

static void setlock(unsigned t, uint8_t v)
{
    lane(t)[0x3cu] = v;
    record(0, t)[R_LOCK] = v;
    record(1, t)[R_LOCK] = v;
}

/* A trig rewrites only the locked slots of the lane, so what Defrost wrote
 * would stay: it puts each held track's own values back once the line is
 * empty, at PLAY, or before it starts again. */
static void restore(struct defrost_state *s)
{
    for (unsigned t = 0; t < TRACKS; ++t) {
        if (!(s->active >> t & 1u)) continue;
        if (lane(t)[25] == s->wrote[t]) {     /* a lock or a knob that took FB keeps it */
            put1(t, 1, s->fb[t]);
            put1(t, 5, s->send[t]);
            setlock(t, s->lock[t]);
        }
    }
    s->active = 0;
    s->left = 0;
}

static void begin(struct defrost_state *s)
{
    uint8_t any = 0;
    restore(s);
    for (unsigned t = 0; t < TRACKS; ++t) {
        volatile uint8_t *r = record(0, t);
        if (!frozen_echo(r)) continue;
        volatile uint8_t *l = lane(t);
        s->fb[t] = s->wrote[t] = l[25];
        s->send[t] = l[29];
        s->lock[t] = l[0x3c];
        any |= (uint8_t)(1u << t);
    }
    s->active = any;
    s->left = any ? FADE + HOLD : 0;
    if (any) ++s->fades;
}

static void step(struct defrost_state *s)
{
    unsigned left = --s->left;
    if (left == 0) {
        restore(s);
        return;
    }
    if (left < HOLD) return;
    unsigned fade = left - HOLD;
    for (unsigned t = 0; t < TRACKS; ++t) {
        if (!(s->active >> t & 1u)) continue;
        if (lane(t)[25] != s->wrote[t]) {
            s->active &= (uint8_t)~(1u << t);   /* a lock or a knob took FB: it is stock's again */
            continue;
        }
        uint8_t v = (uint8_t)(s->fb[t] * fade / FADE);   /* FB falls: the loop dies away */
        put1(t, 1, v);
        s->wrote[t] = v;
        if (fade == 0) {
            put1(t, 5, 0);                              /* SEND closed: nothing new comes in */
            setlock(t, 0);
        }
    }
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
    else if (!s->playing && playing) restore(s);
    s->playing = playing;
    s->where = where;
    if (s->active) step(s);
    api->value = s->fades;
}
