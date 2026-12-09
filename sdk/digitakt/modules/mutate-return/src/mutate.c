/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Mutate Return for the Digitakt mk1 (OS 1.54).
 *
 * YES on its page takes a snapshot of the pattern. While the pattern plays, every step that has just
 * played may drift away from the snapshot (CHAOS page), and ORDER pulls changed steps back to it. The
 * steps are written as ordinary trigs through the OS's own step setters, from the UI task (ev_tick),
 * two steps behind the playhead, so the module keeps no clock: it follows the tempo, each track's
 * speed and length, and swing (docs/module-guides/sequencing.md). STOP returns the pattern to the
 * snapshot. A step edited by hand becomes part of the snapshot and is never overwritten.
 *
 * Addresses: sdk/digitakt/research/pattern-write.md and playhead.md. */
#include "engine.h"

typedef signed char s8;
typedef unsigned char u8;
typedef unsigned short u16;
typedef int s32;
typedef unsigned int u32;

typedef u32 (*fn0_t)(void);
typedef u32 (*fn1_t)(u32);
typedef u32 (*fn2_t)(u32, u32);
typedef s32 (*set_t)(u32 trk, s32 step, s32 v);
typedef void (*fill_t)(void *bmp, s32 x0, s32 y0, s32 x1, s32 y1, s32 colour);
typedef void (*text_t)(void *bmp, const void *font, s32 x, s32 y, s32 maxlen, const char *fmt, ...);

#define APP        ((fn0_t)0x40138882)
#define TSTATE     ((fn1_t)0x40014d86)   /* (app) -> the TrackState */
#define ACTIVE     ((fn1_t)0x4001d27e)   /* (TrackState) -> the active track, 0-15 */
#define PATTERN    ((fn1_t)0x40015786)   /* (app) -> the pattern being edited */
#define PTRACK     ((fn2_t)0x40012a02)   /* (pattern, t) -> its track t */
#define TRIGSET    ((set_t)0x400261c2)   /* a note trig on (resets NOTE/VEL/LEN) or off */
#define NOTESET    ((set_t)0x40024942)
#define VELSET     ((set_t)0x40024b2a)
#define LENSET     ((set_t)0x40024ba4)
#define MICROSET   ((set_t)0x40024c1e)   /* takes micro timing + 64 */
#define EFFLEN     ((fn1_t)0x40024700)   /* (trk) -> the effective length */
#define FILLRECT   ((fill_t)0x400c1bce)  /* colour 0 clears, 1 sets, -1 inverts */
#define TEXTF      ((text_t)0x400c27a4)
#define FONT5      ((const void *)0x40200ebc)
#define INVALIDATE 0x400c9a3a

/* The sequencer's per-track state (playhead.md). */
#define SEQ_RUNNING  ((volatile u32 *)0x4199ebbc)   /* u32[16]: 1 while the track runs */
#define SEQ_NOW      ((volatile u8 *)0x4199ec1c)    /* u8[16]: the step playing now */
#define SEQ_PLAYING  (*(volatile u32 *)0x4199ec2c)  /* the transport: 1 while playing */
#define SEQ_DATA     (*(volatile u32 *)0x4199ec38)  /* the playing pattern's data; track t at + t * 0x38f */
#define TRACK_SIZE   0x38f

/* Track data (pattern-write.md). */
#define D_FLAGS  0x000                  /* u16[64]; bit 0 a trig */
#define D_VEL    0x080
#define D_LEN    0x0c0
#define D_MICRO  0x100
#define D_NOTE   0x280
#define D_TVEL   0x380
#define D_TLEN   0x381
#define D_TNOTE  0x384
#define F_TRIG   0x0001
/* The other bits are the trig's own switches: in digiemu on OS 1.54 note trigs read 0x0281, 0x2281 and
 * 0x2291, empty steps 0x0000, 0x0010 or 0x0290, and a trigless lock (FUNC + trig in grid recording)
 * 0x6811. A step with a trigless lock's bits is left alone. */
#define F_OTHER  0x4800

#define K_FUNC   1
#define K_PLAY   10
#define K_STOP   11
#define K_YES    12
#define K_NO     13
#define K_UP     14
#define K_DOWN   15
#define K_LEFT   16
#define K_RIGHT  17
#define K_TRIG1  24
#define F_PRESS  1
#define F_FUNC   2

#define RESTORE_PER_TICK 32             /* steps compared and written per tick while returning */

static mr_settings set;
static u32 rng;
static u32 ticks;

static mr_step snap[MR_TRACKS][MR_STEPS];
static u16 written[MR_TRACKS][MR_STEPS];   /* a check of what we last wrote; 0 = the step is the snapshot's */
static u32 snap_pattern;                /* the pattern the snapshot belongs to; 0 = no snapshot */
static u32 mask;                        /* bit t: track t mutates */
static s32 frozen;
static u8 last[MR_TRACKS];              /* the playhead as last seen; 0xff = unknown */
static u8 pass[MR_TRACKS];              /* loops since PLAY */
static u32 was_playing;
static s32 restoring;                   /* returning to the snapshot: the next track and step to look at */
static s32 restore_t, restore_s;

/* The page */
int mr_open;
static s32 page;                        /* 0 CHAOS, 1 SHAPE */
static s32 repaint;
static u32 swallow[2];

static u8 *tdata(u32 trk)
{
    u32 (*get)(u32) = *(u32 (**)(u32))(*(u32 *)trk + 40);
    return (u8 *)get(trk);
}

static u32 track_handle(s32 t)
{
    return PTRACK(PATTERN(APP()), (u32)t);
}

static s32 track_length(u32 trk)
{
    s32 n = (s32)EFFLEN(trk);
    return n < 1 ? 1 : n > MR_STEPS ? MR_STEPS : n;
}

static s32 active_track(void)
{
    s32 t = (s32)ACTIVE(TSTATE(APP()));
    return t < 0 || t > 15 ? -1 : t;
}

static void read_step(const u8 *d, s32 s, mr_step *out)
{
    u16 f = ((const u16 *)(d + D_FLAGS))[s];
    out->on = (f & F_TRIG) ? 1 : 0;
    if (out->on) {
        out->note = (s8)d[D_NOTE + s];
        out->vel = (s8)d[D_VEL + s];
        out->len = (s8)d[D_LEN + s];
        out->micro = (s8)d[D_MICRO + s];
    } else
        out->note = out->vel = out->len = -1, out->micro = 0;
}

static int plain(const u8 *d, s32 s)
{
    return !(((const u16 *)(d + D_FLAGS))[s] & F_OTHER);
}

static u16 check(const mr_step *p)
{
    u32 h = (u32)(u8)p->on * 0x9e37u ^ (u32)(u8)p->note * 0x85ebu ^ (u32)(u8)p->vel * 0xc2b2u
          ^ (u32)(u8)p->len * 0x27d4u ^ (u32)(u8)p->micro * 0x1656u;
    h ^= h >> 16;
    return (u16)(h | 1);
}

/* The pattern the snapshot belongs to is the one being edited and the one playing (or, stopped, the
 * one shown). Otherwise nothing is written. */
static int ours(s32 t, u32 trk)
{
    if (!snap_pattern || PATTERN(APP()) != snap_pattern)
        return 0;
    return !SEQ_PLAYING || (u32)tdata(trk) == SEQ_DATA + (u32)t * TRACK_SIZE;
}

static void write_step(u32 trk, s32 s, const mr_step *cur, const mr_step *out)
{
    if (out->on != cur->on) {
        TRIGSET(trk, s, out->on);
        if (!out->on)
            return;
        NOTESET(trk, s, out->note);
        VELSET(trk, s, out->vel);
        LENSET(trk, s, out->len);
        MICROSET(trk, s, out->micro + 64);
        return;
    }
    if (!out->on)
        return;
    if (out->note != cur->note) NOTESET(trk, s, out->note);
    if (out->vel != cur->vel) VELSET(trk, s, out->vel);
    if (out->len != cur->len) LENSET(trk, s, out->len);
    if (out->micro != cur->micro) MICROSET(trk, s, out->micro + 64);
}

/* A step the musician changed since we last looked becomes part of the snapshot. Returns 1 then. */
static int adopt(s32 t, s32 s, const mr_step *cur)
{
    u16 w = written[t][s];
    if (w ? check(cur) == w : mr_same(cur, &snap[t][s]))
        return 0;
    snap[t][s] = *cur;
    written[t][s] = 0;
    return 1;
}

static void take_snapshot(void)
{
    s32 t, s;
    u32 pat = PATTERN(APP());
    for (t = 0; t < MR_TRACKS; t++) {
        const u8 *d = tdata(PTRACK(pat, (u32)t));
        for (s = 0; s < MR_STEPS; s++) {
            read_step(d, s, &snap[t][s]);
            written[t][s] = 0;
        }
    }
    snap_pattern = pat;
    restoring = 0;
    if (!mask) {
        t = active_track();
        if (t >= 0)
            mask = 1u << t;
    }
    mr_seed(&rng, ticks * 2654435761u ^ (u32)pat);
}

static void start_restore(void)
{
    if (!snap_pattern)
        return;
    restoring = 1;
    restore_t = 0;
    restore_s = 0;
}

/* Returns the pattern to the snapshot, RESTORE_PER_TICK steps a tick. */
static void restore_some(void)
{
    s32 n = RESTORE_PER_TICK;
    while (restoring && n > 0) {
        s32 t = restore_t;
        u32 trk;
        if (t >= MR_TRACKS) {
            restoring = 0;
            break;
        }
        trk = track_handle(t);
        if (!ours(t, trk))
            break;                      /* another pattern: the return waits until the snapshot's is back */
        {
            const u8 *d = tdata(trk);
            s32 len = track_length(trk), s = restore_s;
            if (s < len) {
                mr_step cur;
                n--;
                read_step(d, s, &cur);
                if (written[t][s] && plain(d, s) && !adopt(t, s, &cur))
                    write_step(trk, s, &cur, &snap[t][s]);
                written[t][s] = 0;
                restore_s++;
            } else {
                restore_t++;
                restore_s = 0;
            }
        }
    }
}

/* One step of track t has just played. */
static void visit(s32 t, u32 trk, const u8 *d, s32 s)
{
    mr_step cur, out;
    mr_defaults def;
    int chaos;
    if (!plain(d, s))
        return;
    read_step(d, s, &cur);
    if (adopt(t, s, &cur))
        return;
    def.note = (s8)d[D_TNOTE];
    def.vel = (s8)d[D_TVEL];
    def.len = (s8)d[D_TLEN];
    chaos = pass[t] % mr_every_loops[set.every < MR_EVERIES ? set.every : 0] == 0;
    if (!mr_mutate(&set, &rng, s, chaos, &snap[t][s], &cur, &def, &out))
        return;
    write_step(trk, s, &cur, &out);
    written[t][s] = mr_same(&out, &snap[t][s]) ? 0 : check(&out);
}

static void follow(void)
{
    s32 t;
    for (t = 0; t < MR_TRACKS; t++) {
        u32 trk;
        const u8 *d;
        s32 len, now, guard = MR_STEPS;
        if (!((mask >> t) & 1) || !SEQ_RUNNING[t]) {
            last[t] = 0xff;
            continue;
        }
        trk = track_handle(t);
        if (!ours(t, trk)) {
            last[t] = 0xff;
            continue;
        }
        d = tdata(trk);
        len = track_length(trk);
        now = SEQ_NOW[t];
        if (last[t] == 0xff || last[t] >= len || now >= len) {
            last[t] = (u8)now;
            continue;
        }
        while (last[t] != now && guard-- > 0) {     /* every step passed since the last tick, in order */
            /* The step byte moves on the straight grid; swing and late micro timing play a trig a little
             * after it (digiemu: 76 % swing left the byte's intervals even). So the step written is the
             * one before the step just left: two steps behind the playhead. */
            s32 s = last[t];
            if (!frozen)
                visit(t, trk, d, s > 0 ? s - 1 : len - 1);
            s = s + 1 >= len ? 0 : s + 1;
            if (s == 0)
                pass[t]++;
            last[t] = (u8)s;
        }
    }
}

void mr_tick(u8 *ctrl)                  /* ev_tick */
{
    u32 playing = SEQ_PLAYING;
    s32 t;
    ticks++;
    if (playing && !was_playing) {      /* PLAY: phase and loop count start again; a return under way */
        for (t = 0; t < MR_TRACKS; t++) /* finishes first */
            last[t] = 0xff, pass[t] = 0;
    } else if (!playing && was_playing)
        start_restore();                /* STOP: back to the snapshot */
    was_playing = playing;
    if (restoring)
        restore_some();
    else if (playing && snap_pattern && mask)
        follow();
    if (mr_open || repaint) {
        repaint = 0;
        ctrl[0x20] = 1;
    }
}

/* ---- the page ---------------------------------------------------------------------------------- */

static const char *const note_name[12] = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
static const char *const mode_name[MR_MODES] = { "DRIFT", "WOBBL" };
static const char *const keep_name[MR_KEEPS] = { "OFF", "BEAT", "TRIGS", "BOTH" };
static const char *const label[2][8] = {
    { "AMNT", "TRIG", "NOTE", "VEL", "LEN", "TIME", "EVRY", "ORDR" },
    { "ROOT", "SCALE", "MODE", "KEEP", "", "", "", "" },
};

static const char *status(void)
{
    if (!snap_pattern) return "NO SNAP";
    if (PATTERN(APP()) != snap_pattern) return "OTHER PTN";
    if (restoring) return "RETURN";
    if (frozen) return "FROZEN";
    return SEQ_PLAYING ? "RUN" : "READY";
}

static void cell(void *bmp, s32 i, s32 x, s32 y)
{
    if (page == 0) {
        switch (i) {
        case 0: TEXTF(bmp, FONT5, x, y, -1, "%d", set.amount); break;
        case 1: TEXTF(bmp, FONT5, x, y, -1, "%d", set.trig); break;
        case 2: TEXTF(bmp, FONT5, x, y, -1, "%d", set.note); break;
        case 3: TEXTF(bmp, FONT5, x, y, -1, "%d", set.vel); break;
        case 4: TEXTF(bmp, FONT5, x, y, -1, "%d", set.len); break;
        case 5: TEXTF(bmp, FONT5, x, y, -1, "%d", set.time); break;
        case 6: TEXTF(bmp, FONT5, x, y, -1, "%d", mr_every_loops[set.every]); break;
        case 7: TEXTF(bmp, FONT5, x, y, -1, "%d", set.order); break;
        }
    } else {
        switch (i) {
        case 0: TEXTF(bmp, FONT5, x, y, -1, "%s", note_name[set.root % 12]); break;
        case 1: TEXTF(bmp, FONT5, x, y, -1, "%s", mr_scale_name[set.scale]); break;
        case 2: TEXTF(bmp, FONT5, x, y, -1, "%s", mode_name[set.mode]); break;
        case 3: TEXTF(bmp, FONT5, x, y, -1, "%s", keep_name[set.keep]); break;
        }
    }
}

static void page_draw(void *bmp)
{
    s32 i, k, act = active_track();
    FILLRECT(bmp, 0, 0, 127, 63, 0);
    TEXTF(bmp, FONT5, 2, 56, -1, "%s", page ? "MUTATE SHAPE" : "MUTATE CHAOS");
    TEXTF(bmp, FONT5, 80, 56, -1, "%s", status());
    FILLRECT(bmp, 0, 54, 127, 63, -1);
    for (i = 0; i < 8; i++) {
        s32 x = 2 + (i & 3) * 32, y = i < 4 ? 44 : 24;
        if (!label[page][i][0])
            continue;
        TEXTF(bmp, FONT5, x, y, -1, "%s", label[page][i]);
        cell(bmp, i, x, y - 9);
    }
    for (k = 0; k < MR_TRACKS; k++) {   /* TRIG 1-16: the tracks that mutate */
        s32 x = 1 + k * 8;
        FILLRECT(bmp, x, 1, x + 5, 6, 1);
        if (!((mask >> k) & 1))
            FILLRECT(bmp, x + 1, 2, x + 4, 5, 0);
        if (k == act)
            FILLRECT(bmp, x, 8, x + 5, 8, 1);
    }
}

void mr_draw(void *bmp, void *ctrl)     /* ev_draw */
{
    (void)ctrl;
    if (mr_open)
        page_draw(bmp);
}

static void close_page(void)
{
    mr_open = 0;
    repaint = 1;
}

int mr_key(void *brain, void *ev)       /* ev_key */
{
    s32 key = *(s32 *)((u8 *)ev + 12), fl = *(s32 *)((u8 *)ev + 16);
    u32 *word = &swallow[key >= 32];
    u32 bit = key >= 0 && key < 64 ? 1u << (key & 31) : 0;
    (void)brain;
    if (!(fl & F_PRESS)) {              /* a release: swallow the ones we took */
        if (*word & bit) {
            *word &= ~bit;
            return 1;
        }
        return 0;
    }
    if (!mr_open)
        return 0;
    if (key == K_PLAY || key == K_STOP || key == K_FUNC || (fl & F_FUNC))
        return 0;                       /* the transport and FUNC combinations work as usual */
    *word |= bit;
    if (key >= K_TRIG1 && key < K_TRIG1 + MR_TRACKS) {
        mask ^= 1u << (key - K_TRIG1);
        return 1;
    }
    switch (key) {
    case K_YES: take_snapshot(); frozen = 0; break;
    case K_LEFT: start_restore(); break;
    case K_RIGHT: frozen = !frozen; break;
    case K_UP: page = 0; break;
    case K_DOWN: page = 1; break;
    case K_NO: close_page(); break;
    default: break;
    }
    return 1;
}

static u8 bump(u8 v, s32 d, s32 hi)
{
    s32 n = (s32)v + d;
    return (u8)(n < 0 ? 0 : n > hi ? hi : n);
}

int mr_enc(void *brain, void *ev)       /* ev_enc */
{
    s32 enc = *(s32 *)((u8 *)ev + 12), dv = *(s32 *)((u8 *)ev + 16);
    s32 one = dv > 0 ? 1 : dv < 0 ? -1 : 0;
    (void)brain;
    if (!mr_open)
        return 0;
    if (page == 0) {
        switch (enc) {
        case 1: set.amount = bump(set.amount, dv, 127); break;
        case 2: set.trig = bump(set.trig, dv, 127); break;
        case 3: set.note = bump(set.note, one, MR_NOTE_MAX); break;
        case 4: set.vel = bump(set.vel, dv, 127); break;
        case 5: set.len = bump(set.len, dv, 127); break;
        case 6: set.time = bump(set.time, dv, 127); break;
        case 7: set.every = bump(set.every, one, MR_EVERIES - 1); break;
        case 8: set.order = bump(set.order, dv, 127); break;
        }
    } else {
        switch (enc) {
        case 1: set.root = (u8)((set.root + 12 + one) % 12); break;
        case 2: set.scale = bump(set.scale, one, MR_SCALES - 1); break;
        case 3: set.mode = bump(set.mode, one, MR_MODES - 1); break;
        case 4: set.keep = bump(set.keep, one, MR_KEEPS - 1); break;
        }
    }
    return 1;
}

/* ---- the SETTINGS row (row.s builds its label) ---------------------------------------------------- */

void mr_select(void **payload)          /* YES on SETTINGS > MUTATE */
{
    static int ready;
    if (!ready) {
        mr_defaults_init(&set);
        mr_seed(&rng, 0x2545f491u);
        ready = 1;
    }
    mr_open = 1;
    page = 0;
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

void mr_change(void **payload, int unused, int delta)
{
    (void)unused; (void)delta;
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

void mr_rowdraw(void *a, void *b, void *bmp, int x, int y)
{
    (void)a; (void)b;
    TEXTF(bmp, FONT5, x + 58, y, -1, "%s", !snap_pattern ? "OFF" : frozen ? "FRZ" : "ON");
}
