/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * DEFROST: a frozen Echo Freeze Delay no longer plays on forever. A frozen
 * echo is a track whose FX2 is the stock DELAY (Echo Freeze Delay, id 8) that
 * can loop forever: LOCK on, or FB at 127 (a trigless trig locking SEND to 0
 * right after a one-shot freezes it).
 *
 * - STOP: its FB drops to LOW_STOP, so the repeats die away like a normal echo
 *   tail, until PLAY puts its own FB back.
 * - A Part change (another Part, or a pattern of another bank) while it rings:
 *   stock applies the new Part's FX2 values at once but keeps the running
 *   effect until the track's next trig, so a DELAY went on with another
 *   effect's values and died in two repeats. Defrost puts the DELAY's own
 *   values back, FB at LOW_PART, until the track's effect really changes, then
 *   gives the new effect its values. When the new Part has DELAY there too, it
 *   only lowers the new FB to LOW_PART, for HOLD ticks of playing.
 *
 * FB falling gradually sounded no different, turning LOCK off moved the last
 * repeat closer, and STOP, STOP, STOP stays stock's: it cuts the echo at once
 * (all heard on an MKI, 1 December 2026).
 *
 * Where it acts (OS 1.40C, read on the unit through the developer base): stock
 * rebuilds the DSP frame record of track t (0x80000110 + 64 t, two copies 512
 * bytes apart) every frame, FX2 page 1 (high bytes of +24..+34) from the scene
 * output 0x80000a50 + 64 t (+48..) and that from the live lane 0x80000810 +
 * 72 t (FX2 page 1 = bytes 24..29, SETUP 0x38..0x3d), which a Part change
 * rewrites and a trig rewrites only where locked. A value is written to all
 * four. The running FX2 id is halfword +56 of the record; the one a Part holds
 * is byte 0x8ed88 + t of Part p (0x18b2 bytes each) in the current bank, whose
 * RAM the long at 0x46c82456 points to. The transport word 0x800065b8 is 1
 * while playing; 0x80000002/0x80000003 hold the current bank and Part.
 *
 * Each tick reads the transport, the Part and the eight FX2 ids, and keeps a
 * copy of the twelve FX2 values of a frozen echo (none at rest); it writes only
 * when a fade starts or ends.
 *
 * generate.py compiles this into defrost_core.s, the unit manifest.py links;
 * verify.py runs it on the host against a fake RAM. */
#include <stdint.h>

/* FB while the loop dies away. At STOP 90 ended it in two repeats and 115 was
 * too long (MKI, 1 December 2026). */
#define LOW_STOP 105u
#define LOW_PART 122u
#define HOLD 1200u               /* UI ticks (60 a second): 20 s of playing */
#define TRACKS 8u
#define SLOTS 12u                /* FX2 page 1 (TIME FB VOL BASE WDTH SEND), then its SETUP page */
#define FB 1u
#define DELAY_ID 8u
#define R_FX2 56u                /* record halfword: the running FX2 id */
#define R_LOCK 52u               /* record byte: FX2 SETUP slot 10 */
#define LANES 0x80000810u
#define OUTS 0x80000a50u
#define RECORDS 0x80000110u
#define PONG 512u
#define TRANSPORT 0x800065b8u
#define BANK_PART 0x80000002u
#define PART 0x80000003u
#define PART_FX2 0x8ed88u
#define PART_SIZE 0x18b2u

#ifdef DEFROST_HOST
extern uint8_t defrost_ram[];    /* the host test's fake 0x80000000 page */
extern uint8_t defrost_bank[];   /* and the current bank's RAM */
#define RAM(a) (defrost_ram + ((a) - 0x80000000u))
#define BANK() (defrost_bank)
#define HIDDEN                   /* the test garbages the state */
#else
#define RAM(a) ((volatile uint8_t *)(a))
#define BANK() ((volatile uint8_t *)(uintptr_t)((uint32_t)*(volatile uint16_t *)0x46c82456u << 16 \
                                                | *(volatile uint16_t *)0x46c82458u))
#define HIDDEN static
#endif

struct defrost_api { volatile uint32_t value; };   /* modwerk_runtime_api */

#define MAGIC 0x44465232u      /* "DFR2": card builds do not zero .bss */

enum { UNTIL_PLAY = 1, UNTIL_TIME, UNTIL_SWITCH };

struct defrost_track {
    uint8_t mode;              /* 0 free, else when its own values come back */
    uint16_t slots;            /* the FX2 slots Defrost wrote, one bit each */
    uint8_t own[SLOTS];        /* the values to put back */
    uint8_t put[SLOTS];        /* the values written: another one means a lock or knob took the slot */
    uint8_t snap[SLOTS];       /* a frozen echo's values, as last seen */
};

struct defrost_state {
    uint32_t magic, fades;     /* fades: how many times a fade started (DIAG's value) */
    uint16_t where;            /* bank << 8 | Part, as last seen */
    uint16_t left;             /* playing ticks left for UNTIL_TIME */
    uint8_t playing;           /* transport as last seen */
    uint8_t frozen;            /* tracks whose snap is current, one bit each */
    struct defrost_track t[TRACKS];
};
HIDDEN struct defrost_state df;
static struct defrost_state *volatile df_at = &df;

static volatile uint8_t *record(unsigned copy, unsigned t)
{
    return RAM(RECORDS) + copy * PONG + 64u * t;
}

static volatile uint8_t *lane(unsigned t)
{
    return RAM(LANES) + 72u * t;
}

static int delay_runs(unsigned t)
{
    volatile uint8_t *r = record(0, t);
    return r[R_FX2] == 0 && r[R_FX2 + 1u] == DELAY_ID;
}

static int frozen_echo(unsigned t)
{
    return delay_runs(t) && (record(0, t)[R_LOCK] != 0 || lane(t)[24u + FB] >= 127u);
}

/* FX2 slot k (0-11) in the lane: page 1 at 24.., SETUP at 0x38.. */
static volatile uint8_t *slot(unsigned t, unsigned k)
{
    return lane(t) + (k < 6u ? 24u + k : 0x38u + k - 6u);
}

/* One FX2 slot in the lane, the scene output (page 1 only) and both record copies. */
static void put1(unsigned t, unsigned k, uint8_t v)
{
    unsigned at = k < 6u ? 24u + 2u * k : 48u + k - 6u;
    *slot(t, k) = v;
    if (k < 6u) RAM(OUTS)[64u * t + 48u + 2u * k] = v;
    record(0, t)[at] = v;
    record(1, t)[at] = v;
}

static void write(struct defrost_track *d, unsigned t, unsigned k, uint8_t v)
{
    put1(t, k, v);
    d->put[k] = v;
    d->slots |= (uint16_t)(1u << k);
}

/* Its own values back, in every slot nobody has changed since. */
static void release(struct defrost_track *d, unsigned t)
{
    for (unsigned k = 0; k < SLOTS; ++k)
        if ((d->slots >> k & 1u) && *slot(t, k) == d->put[k]) put1(t, k, d->own[k]);
    d->mode = 0;
    d->slots = 0;
}

static uint8_t lower(uint8_t fb, unsigned low)
{
    return fb > low ? (uint8_t)low : fb;
}

static void on_stop(struct defrost_state *s)
{
    int any = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        if (d->mode) {                          /* already held: only lower */
            if (d->mode == UNTIL_TIME) d->mode = UNTIL_PLAY;
            write(d, t, FB, lower(d->put[FB], LOW_STOP));
            any = 1;
        } else if (frozen_echo(t)) {
            d->own[FB] = lane(t)[24u + FB];
            write(d, t, FB, lower(d->own[FB], LOW_STOP));
            d->mode = UNTIL_PLAY;
            any = 1;
        }
    }
    s->fades += (uint32_t)any;
}

static void on_part(struct defrost_state *s)
{
    volatile uint8_t *ids = BANK() + *RAM(PART) * PART_SIZE + PART_FX2;
    int any = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        d->mode = 0;                            /* the Part rewrote the lane: nothing to put back */
        d->slots = 0;
        if (!(s->frozen >> t & 1u) || !delay_runs(t)) continue;
        for (unsigned k = 0; k < SLOTS; ++k) d->own[k] = *slot(t, k);
        if (ids[t] == DELAY_ID) {               /* DELAY here too: its values, a lower FB */
            write(d, t, FB, lower(d->own[FB], LOW_PART));
            d->mode = UNTIL_TIME;
        } else {                                /* another effect waits for the trig: the DELAY's values meanwhile */
            for (unsigned k = 0; k < SLOTS; ++k)
                write(d, t, k, k == FB ? lower(d->snap[FB], LOW_PART) : d->snap[k]);
            d->mode = UNTIL_SWITCH;
        }
        any = 1;
    }
    s->left = HOLD;
    s->fades += (uint32_t)any;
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
    if (where != s->where) on_part(s);
    else if (s->playing && !playing) on_stop(s);
    int start = !s->playing && playing;
    int timed = playing && s->left && --s->left == 0;
    s->playing = playing;
    s->where = where;

    uint8_t frozen = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        if (d->mode) {
            int taken = 0;
            for (unsigned k = 0; k < SLOTS; ++k)
                if ((d->slots >> k & 1u) && *slot(t, k) != d->put[k]) taken = 1;
            if (taken                                           /* a lock or knob took a slot */
                || (d->mode == UNTIL_PLAY && start)
                || (d->mode == UNTIL_TIME && timed)
                || (d->mode == UNTIL_SWITCH && !delay_runs(t))) /* the trig changed the effect */
                release(d, t);
            if (d->mode == UNTIL_SWITCH) continue;              /* its lane holds the old DELAY's values */
        }
        if (frozen_echo(t)) {
            for (unsigned k = 0; k < SLOTS; ++k) d->snap[k] = *slot(t, k);
            frozen |= (uint8_t)(1u << t);
        }
    }
    s->frozen = frozen;
    api->value = s->fades;
}
