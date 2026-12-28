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
 *   level. At the new pattern's first step stock marks every track as holding no
 *   Part, and a track keeps the old Part's values until its first trig loads the
 *   new one. A Part chosen by hand, or with a pattern while stopped, is loaded
 *   into all eight at once, without a trig: the echo rings on with the new
 *   Part's FB, so that FB is the one held. The hold ends at the track's first
 *   trig, or once the tail is gone, tail() ticks later.
 *   When another effect takes FX2 (from base 0.8.5 at the Part change itself,
 *   before that at the track's next trig) it lets go and writes nothing, so
 *   that effect plays as saved.
 *
 * Turning LOCK off moved the last repeat closer, and STOP, STOP, STOP stays
 * stock's: it cuts the echo at once (heard on an MKI, 1 December 2026). There,
 * on base 0.8.2, stock ended the echo about two repeats after a Part change
 * whatever its values; on an MKII with base 0.8.10 it rings on. Holds are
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
 * playing; 0x80001828/0x80001829 hold the bank and Part the sequencer plays (the
 * ones the screens use, 0x80000002/3, change a step earlier), 0x8000182a + t and
 * 0x80001832 + t those track t has loaded (255: none, set at STOP and at a Part
 * change), and 0x8000181c the tempo as BPM x 24. What tells a trig, 8 bytes
 * a track: 0x8000485b, its place in the 16-sample frame, written only by a trig (one
 * in sixteen has the place of the last, and a track with one trig a bar always, as
 * at each PLAY), and the long 0x8000485c, the time since it,
 * for AMP HOLD: it starts again at each trig and is 0 once the hold is over. A Part
 * loaded without a trig leaves both alone (stock's code and the emulator,
 * 23 December 2026). So each audio frame also keeps bit 4 of 0x46104d0c + t, set in the
 * one frame a voice starts in, for the next tick. 0x8000000a and b: the muted and the soloed tracks. A Part
 * chosen by hand moves 0x80001828/9 first and the eight tracks one by one after it.
 *
 * Each tick reads the transport, the Part and the eight FX2 ids; it writes
 * only when a hold starts or ends. A frame reads two longs and writes only when a voice starts.
 *
 * generate.py compiles this into defrost_core.s, the unit manifest.py links;
 * verify.py runs it on the host against a fake RAM. */
#include <stdint.h>

/* FB while the loop dies away at STOP: 115, 105, 95 and 85 each too long, 60
 * halves 85 (MKI, 1 December 2026). */
#define LOW_STOP 60u
#define RAMP 18u                 /* ticks to reach it (0.3 s): a jump in FB clicked, 0.1 s sometimes */
#define STOP_HOLD 1200u          /* UI ticks (60 a second): 20 s */
#define TAIL_MIN 240u            /* 4 s */
#define TAIL_TIME 12u            /* ticks per step of TIME (128 = a bar), at least: six repeats at 60 BPM */
#define TAIL_TEMPO 17280u        /* over the tempo word: as many repeats at a slower tempo */
#define TAIL_MAX 3600u           /* 60 s */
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
#define NOW_BANK 0x80001828u    /* and the Part after it: read together, or a change between two reads makes a pair that never was */
#define TRACK_BANK 0x8000182au
#define TRACK_PART 0x80001832u
#define NO_PART 0xffffu
#define TEMPO24 0x8000181cu
#define PLACE 0x8000485bu        /* + 8 t: where in a frame the track's last trig was */
#define AGE 0x8000485cu          /* + 8 t: the time since it, while its AMP HOLD runs */
#define MUTED 0x8000000au        /* a bit a track; the byte after it: soloed, heard even if muted */
#define MACHINE 0x80000eb4u      /* a byte a track: the running machine */
#define NEIGHBOR 3u
#define EVENTS 0x46104d0cu       /* a byte a track, written every frame */
#define VOICE_STARTS 0x10101010u /* its bit 4, four tracks at once */

#ifdef DEFROST_HOST
extern uint8_t defrost_ram[];    /* the host test's fake 0x80000000 page */
#define RAM(a) (defrost_ram + ((a) - 0x80000000u))
extern uint32_t defrost_events[];
#define STARTING defrost_events
#define HIDDEN                   /* the test garbages the state */
#define PAIR(p) ((uint16_t)((p)[0] << 8 | (p)[1]))
extern void defrost_irq(void);   /* the test's frame interrupt, where the unit could take one */
static unsigned mask(void) { defrost_irq(); return 0; }
static void unmask(unsigned sr) { (void)sr; }
#else
#define RAM(a) ((volatile uint8_t *)(a))
#define STARTING ((volatile uint32_t *)EVENTS)
#define HIDDEN static
#define PAIR(p) (*(volatile uint16_t *)(p))      /* one read */
/* The frame interrupt loads a Part into a track: keep it out while a decision and its write belong together. */
static unsigned mask(void)
{
    unsigned sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    return sr;
}
static void unmask(unsigned sr)
{
    __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory");
}
#endif

struct defrost_api { volatile uint32_t value; };   /* modwerk_runtime_api */

#define MAGIC 0x44465237u      /* "DFR7": card builds do not zero .bss */

struct defrost_track {
    uint16_t left;             /* ticks until its own FB comes back; 0: not held */
    uint8_t own;               /* its own FB, the new Part's once that is loaded */
    uint8_t put;               /* the FB written: another one means a lock or knob took it */
    uint8_t goal;              /* the FB the ramp is heading for */
    uint16_t from;             /* the bank and Part whose echo it is */
    uint16_t has;              /* the bank and Part the track had loaded, as last seen */
    uint8_t place;             /* PLACE, as last seen */
    uint8_t due;               /* a trig in this Part came while the track was silent */
    uint32_t age;              /* AGE, as last seen */
};

/* What stock's interrupt moves together, read together. */
struct defrost_look {
    uint16_t where, has[TRACKS];
    uint8_t place[TRACKS], silent, started;
    uint32_t age[TRACKS];
};

struct defrost_state {
    uint32_t magic, fades;     /* fades: how many times a hold started (DIAG's value) */
    uint16_t where;            /* bank << 8 | Part, as last seen */
    uint8_t playing;           /* transport as last seen */
    struct defrost_track t[TRACKS];
};
HIDDEN struct defrost_state df;
static struct defrost_state *volatile df_at = &df;
HIDDEN volatile uint32_t df_started[2];     /* the voices started since the last tick: bit 4 of a byte a track */

/* ev_audio_frame_prepare: the frame interrupt, every 16 samples. */
void defrost_frame(void)
{
    uint32_t a = STARTING[0] & VOICE_STARTS, b = STARTING[1] & VOICE_STARTS;
    if (a) df_started[0] |= a;
    if (b) df_started[1] |= b;
}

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

/* The bank and Part track t last loaded. */
static uint16_t loaded(unsigned t)
{
    uint8_t bank = RAM(TRACK_BANK)[t], part = RAM(TRACK_PART)[t];
    return bank == 255u || part == 255u ? NO_PART : (uint16_t)(bank << 8 | part);
}

static void look(struct defrost_look *l)
{
    unsigned sr = mask();
    l->where = PAIR(RAM(NOW_BANK));
    l->started = 0;
    for (unsigned t = 0; t < TRACKS; ++t) l->started |= (uint8_t)((((volatile uint8_t *)df_started)[t] >> 4 & 1u) << t);
    df_started[0] = df_started[1] = 0;
    uint8_t solo = RAM(MUTED)[1], muted = RAM(MUTED)[0];
    l->silent = solo ? (uint8_t)~solo : muted;
    /* A track into a NEIGHBOR is heard through that one, whatever its own mute says. */
    for (unsigned t = TRACKS - 1u; t--;)
        if (RAM(MACHINE)[t + 1u] == NEIGHBOR) l->silent = (uint8_t)((l->silent & ~(1u << t)) | (l->silent >> (t + 1u) & 1u) << t);
    for (unsigned t = 0; t < TRACKS; ++t) {
        l->has[t] = loaded(t);
        l->place[t] = *RAM(PLACE + 8u * t);
        l->age[t] = *(volatile uint32_t *)RAM(AGE + 8u * t);
    }
    unmask(sr);
}

/* FB in the lane, the scene output and both record copies, unless a trig loaded a Part or something else wrote FB since
 * the tick looked: then the next tick lets go. 0: the track's Part changed since. */
static int put_fb(struct defrost_track *d, unsigned t, uint8_t v)
{
    unsigned sr = mask();
    int same = loaded(t) == d->has;
    if (same && lane(t)[FB] == d->put) {
        lane(t)[FB] = v;
        RAM(OUTS)[64u * t + 50u] = v;
        record(0, t)[26u] = v;
        record(1, t)[26u] = v;
        d->put = v;
    }
    unmask(sr);
    return same;
}

/* Ticks until the tail is gone at this TIME and tempo, or the own FB would freeze what is left of it. */
static unsigned tail(unsigned t, unsigned least)
{
    uint32_t tempo = *(volatile uint32_t *)RAM(TEMPO24), step = tempo ? TAIL_TEMPO / tempo : 0;
    unsigned n = lane(t)[TIME] * (step > TAIL_TIME ? step : TAIL_TIME);
    return n < least ? least : n > TAIL_MAX ? TAIL_MAX : n;
}

/* The FB stock has in the lane now is the track's own. */
static void own_fb(struct defrost_track *d, unsigned t)
{
    d->own = d->put = lane(t)[FB];
    d->goal = d->own > LOW_STOP ? LOW_STOP : d->own;
}

/* FB down to LOW_STOP for at least so many ticks; a longer hold stays. */
static void hold(struct defrost_track *d, unsigned t, unsigned ticks, uint16_t from)
{
    if (!d->left) {
        own_fb(d, t);
        d->from = from;
    }
    if (d->left < ticks) d->left = (uint16_t)ticks;
}

/* One step of the ramp towards the goal, RAMP steps from the own FB to it. */
static void ramp(struct defrost_track *d, unsigned t)
{
    if (d->put == d->goal) return;
    unsigned step = (d->own > d->goal ? d->own - d->goal : d->goal - d->own) / RAMP + 1u;
    unsigned v = d->put > d->goal ? (d->put - d->goal > step ? d->put - step : d->goal)
                                  : (d->goal - d->put > step ? d->put + step : d->goal);
    put_fb(d, t, (uint8_t)v);
}

/* Its own FB back, unless a lock or knob changed it since; at the next tick if the track's Part changed just now. */
static void release(struct defrost_track *d, unsigned t)
{
    d->left = !put_fb(d, t, d->own);
}

void defrost_tick(struct defrost_api *api)
{
    struct defrost_state *s = df_at;
    uint8_t playing = *(volatile uint32_t *)RAM(TRANSPORT) == 1u;
    struct defrost_look l;
    look(&l);
    uint16_t where = l.where;
    if (s->magic != MAGIC) {
        uint8_t *p = (uint8_t *)s;
        for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
        s->magic = MAGIC;
        s->playing = playing;
        s->where = where;
        return;
    }
    uint16_t was = s->where;
    int part = where != was, stop = s->playing && !playing, start = !s->playing && playing;
    s->playing = playing;
    s->where = where;

    /* A Part loaded by hand leaves no track without one, and most of the tracks it loads have no trig just then. For the
     * sequencer they have none until their trigs: one track that loads alone has had a trig. */
    unsigned starts = l.started, trigs = 0, quiet = 0, moved = 0, all = 1;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        if (l.place[t] != d->place || (l.age[t] && (!d->age || l.age[t] < d->age))) starts |= 1u << t;
        if (l.has[t] == NO_PART) all = 0;
        else if (l.has[t] != d->has) {
            if (starts >> t & 1u) ++trigs;
            else ++quiet;
            if (d->has != NO_PART) moved = 1;
        }
    }
    int by_hand = all && quiet >= trigs && (part || moved || quiet > 1);

    int any = 0;
    for (unsigned t = 0; t < TRACKS; ++t) {
        struct defrost_track *d = &s->t[t];
        uint16_t has = l.has[t];
        int loads = has != d->has && has != NO_PART;
        /* One of the old Part's, a moment before the change, leaves the track without a Part. One on a silent track is
         * not heard (Mute Modes' OTFX lets it start): the old echo is, and goes on dying until the track is heard. */
        if (part || stop) d->due = 0;
        if (playing && has == where && ((starts >> t & 1u) || (loads && !by_hand))) d->due = 1;
        int trig = d->due && !(l.silent >> t & 1u);
        if (trig) d->due = 0;
        d->has = has;
        d->place = l.place[t];
        d->age = l.age[t];
        /* Another effect took FX2: stock wrote that effect's own values, slot B is its now. Let go, write nothing (its
         * own FB here would be the DELAY's: heard and read on the MKI, 2 December 2026). */
        if (!delay_runs(t)) d->left = 0;
        if (d->left) {
            /* A Part just loaded: stock wrote its FB. */
            if (loads) {
                own_fb(d, t);
                if (trig || (start && where == d->from)) d->left = 0;
            }
            /* A lock or a knob took FB: that value stays. */
            else if (lane(t)[FB] != d->put) d->left = 0;
            /* Its own FB back at a trig, at PLAY unless another Part plays now, or at the end of the hold. */
            else if (trig || (start && where == d->from) || --d->left == 0) release(d, t);
        }
        if ((stop || (part && !trig)) && (d->left || frozen_echo(t))) {
            hold(d, t, tail(t, stop ? STOP_HOLD : TAIL_MIN), was);
            any = 1;
        }
        /* Not in the tick of the Part change or its load: the base may hand FX2 to another effect just after it. */
        if (d->left && !part && !loads) ramp(d, t);
    }
    s->fades += (uint32_t)any;
    api->value = s->fades;
}
