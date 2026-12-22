/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * DEFROST: a frozen Echo Freeze Delay no longer plays on forever. A frozen
 * echo is a track whose FX2 is the stock DELAY (Echo Freeze Delay, id 8) that
 * can loop forever: LOCK on, or FB at 127 (a trigless trig locking SEND to 0
 * right after a one-shot freezes it).
 *
 * - STOP: its FB falls to LOW_STOP in RAMP ticks, so the repeats die away like a normal echo
 *   tail; its own FB comes back at PLAY or STOP_HOLD ticks later, once the
 *   tail is gone.
 * - A Part change (another Part, or a pattern of another bank) while it rings
 *   and DELAY stays on the track: the same fall to LOW_STOP. A track without a
 *   trig in the new pattern, or muted in the arrangement, would ring on at full
 *   level. The own FB comes back at the track's first trig, so its notes echo as
 *   saved (a trig at the change itself: no fade), or once the tail is gone,
 *   part_hold() ticks later.
 *   When another effect takes FX2 (from base 0.8.5 at the Part change itself,
 *   before that at the track's next trig) it lets go and writes nothing, so
 *   that effect plays as saved.
 *
 * Turning LOCK off moved the last repeat closer, and STOP, STOP, STOP stays
 * stock's: it cuts the echo at once (heard on an MKI, 1 December 2026). There,
 * on base 0.8.2, stock ended the echo about two repeats after a Part change
 * whatever its values; under ot_emu with base 0.8.10 it rings on. Holds are
 * short because a value Defrost wrote stays in the lane if the base removes it
 * mid-hold.
 *
 * Where it acts (OS 1.40C, read on the unit through the developer base): stock
 * rebuilds the DSP frame record of track t (0x80000110 + 64 t, two copies 512
 * bytes apart) every frame, FX2 page 1 (high bytes of +24..+34) from the scene
 * output 0x80000a50 + 64 t (+48..) and that from the live lane 0x80000810 +
 * 72 t (FX2 page 1 = bytes 24..29, SETUP 0x38..0x3d), which a trig rewrites
 * only where locked. A value is written to all four. The running FX2 id is
 * halfword +56 of the record. The transport word 0x800065b8 is 1 while
 * playing; 0x80000002/0x80000003 hold the current bank and Part.
 *
 * Each tick reads the transport, the Part and the eight FX2 ids; it writes
 * only when a hold starts or ends.
 *
 * generate.py compiles this into defrost_core.s, the unit manifest.py links;
 * verify.py runs it on the host against a fake RAM. */
#include <stdint.h>

/* FB while the loop dies away at STOP: 115, 105, 95 and 85 each too long, 60
 * halves 85 (MKI, 1 December 2026). */
#define LOW_STOP 60u
#define RAMP 18u                 /* ticks to reach it (0.3 s): a jump in FB clicked, 0.1 s sometimes */
#define STOP_HOLD 1200u          /* UI ticks (60 a second): 20 s */
#define PART_HOLD_MIN 240u       /* 4 s */
#define PART_HOLD_TIME 12u       /* ticks per step of TIME: six repeats at 60 BPM (TIME 128 = a bar), so the tail is gone */
#define TRIG_FRESH 6u            /* ticks (0.1 s) a trig counts as the new Part's: it can come before the tick sees the Part */
#define PLAY_FRESH 30u           /* ticks (0.5 s) after PLAY in which a Part change is the start itself, no fade */
#define TRACKS 8u
#define TIME 24u                 /* lane byte: FX2 page 1 slot A */
#define FB 25u                   /* lane byte: FX2 page 1 slot B */
#define DELAY_ID 8u
#define R_FX2 56u                /* record halfword: the running FX2 id */
#define R_LOCK 52u               /* record byte: FX2 SETUP slot 10 */
#define LANES 0x80000810u
#define OUTS 0x80000a50u
#define RECORDS 0x80000110u
#define PONG 512u
#define TRANSPORT 0x800065b8u
#define BANK_PART 0x80000002u

#ifdef DEFROST_HOST
extern uint8_t defrost_ram[];    /* the host test's fake 0x80000000 page */
#define RAM(a) (defrost_ram + ((a) - 0x80000000u))
#define HIDDEN                   /* the test garbages the state */
#else
#define RAM(a) ((volatile uint8_t *)(a))
#define HIDDEN static
#endif

struct defrost_api { volatile uint32_t value; };   /* modwerk_runtime_api */

#define MAGIC 0x44465235u      /* "DFR5": card builds do not zero .bss */

struct defrost_track {
    uint16_t left;             /* ticks until its own FB comes back; 0: not held */
    uint8_t own;               /* its own FB */
    uint8_t put;               /* the FB written: another one means a lock or knob took it */
    uint8_t goal;              /* the FB the ramp is heading for */
    volatile uint8_t trig;     /* a voice started since the last tick (defrost_trig) */
    uint8_t fresh;             /* ticks left in which that trig still counts for a Part change */
};

struct defrost_state {
    uint32_t magic, fades;     /* fades: how many times a hold started (DIAG's value) */
    uint16_t where;            /* bank << 8 | Part, as last seen */
    uint8_t playing;           /* transport as last seen */
    uint8_t started;           /* ticks left of PLAY_FRESH */
    uint8_t frozen;            /* tracks with a frozen echo, as last seen, one bit each */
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
    return delay_runs(t) && (record(0, t)[R_LOCK] != 0 || lane(t)[FB] >= 127u);
}

/* FB in the lane, the scene output and both record copies. */
static void put_fb(unsigned t, uint8_t v)
{
    lane(t)[FB] = v;
    RAM(OUTS)[64u * t + 50u] = v;
    record(0, t)[26u] = v;
    record(1, t)[26u] = v;
}

static void hold(struct defrost_track *d, unsigned t, uint8_t v, unsigned ticks)
{
    if (!d->left) d->own = d->put = lane(t)[FB];
    d->goal = v;
    d->left = (uint16_t)ticks;
}

/* A Part change: long enough for the tail at this TIME, or the own FB would freeze what is left of it. */
static unsigned part_hold(unsigned t)
{
    unsigned n = lane(t)[TIME] * PART_HOLD_TIME;
    return n < PART_HOLD_MIN ? PART_HOLD_MIN : n > STOP_HOLD ? STOP_HOLD : n;
}

/* One step of the ramp towards the goal, RAMP steps from the own FB to it. */
static void ramp(struct defrost_track *d, unsigned t)
{
    if (d->put == d->goal) return;
    unsigned step = (d->own > d->goal ? d->own - d->goal : d->goal - d->own) / RAMP + 1u;
    unsigned v = d->put > d->goal ? (d->put - d->goal > step ? d->put - step : d->goal)
                                  : (d->goal - d->put > step ? d->put + step : d->goal);
    put_fb(t, (uint8_t)v);
    d->put = (uint8_t)v;
}

/* Its own FB back, unless a lock or knob changed it since. */
static void release(struct defrost_track *d, unsigned t)
{
    if (lane(t)[FB] == d->put) put_fb(t, d->own);
    d->left = 0;
}

/* ev_voice_bind_run: stock starts a track's voice afresh; muted tracks get none. Frame interrupt or a task. */
void defrost_trig(unsigned track)
{
    if (track < TRACKS) df_at->t[track].trig = 1;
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
    int part = where != s->where, stop = !part && s->playing && !playing, start = !s->playing && playing;
    s->playing = playing;
    s->where = where;
    if (start) s->started = PLAY_FRESH;
    else if (s->started) --s->started;

    uint8_t frozen = 0;
    int any = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        int voice = d->trig, trig = voice && playing;
        d->trig = 0;
        if (voice) d->fresh = TRIG_FRESH;
        else if (d->fresh) --d->fresh;
        /* Another effect took FX2: stock wrote that effect's own values, slot B is its now. Let go, write nothing (its
         * own FB here would be the DELAY's: heard and read on the MKI, 2 December 2026). */
        if (d->left && !delay_runs(t)) d->left = 0;
        /* Its own FB back at PLAY, at a trig or at the end of the hold, never if a lock or knob took it. */
        if (d->left && (lane(t)[FB] != d->put || start || trig || --d->left == 0)) release(d, t);
        int parted = part && !s->started && (s->frozen >> t & 1u) && delay_runs(t) && !d->fresh;
        if (parted || (stop && (d->left || frozen_echo(t)))) {
            uint8_t fb = d->left ? d->goal : lane(t)[FB];
            hold(d, t, fb > LOW_STOP ? (uint8_t)LOW_STOP : fb, parted ? part_hold(t) : STOP_HOLD);
            any = 1;
        }
        /* Not in the tick of the Part change: the base may hand FX2 to another effect just after it. */
        if (d->left && !parted) ramp(d, t);
        if (frozen_echo(t)) frozen |= (uint8_t)(1u << t);
    }
    s->frozen = frozen;
    s->fades += (uint32_t)any;
    api->value = s->fades;
}
