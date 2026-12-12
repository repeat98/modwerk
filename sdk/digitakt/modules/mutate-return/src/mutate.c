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
#define K_TRK    2
#define K_PTN    3
#define K_REC    9
#define K_PLAY   10
#define K_STOP   11
#define K_YES    12
#define K_NO     13
#define K_UP     14
#define K_DOWN   15
#define K_LEFT   16
#define K_RIGHT  17
#define K_PAGE   18
#define K_TRIG1  24
#define K_PG_TRIG 19                    /* the page keys TRIG, SRC, FLTR, AMP, LFO: 19-23 */
#define K_PG_LFO  23
#define K_PUSH_A 40                     /* pressing knob A (AMOUNT): roll the dice */
#define ENC_LEVEL 9                     /* LEVEL/DATA's turn in ev_enc (digiemu, OS 1.54) */
#define F_PRESS  1
#define F_FUNC   2

#define RESTORE_PER_TICK 32             /* steps compared and written per tick while returning */
#define FLASH_TICKS 8                   /* how long a changed step lights up on VIEW, in UI ticks */

static mutret_settings set;
static u32 rng;
static u32 ticks;

static mutret_step snap[MR_TRACKS][MR_STEPS];
static u16 written[MR_TRACKS][MR_STEPS];   /* a check of what we last wrote; 0 = the step is the snapshot's */
static u32 snap_pattern;                /* the pattern the snapshot belongs to; 0 = no snapshot */
static u32 mask;                        /* bit t: track t mutates */
static s32 setting;                     /* VIEW's steps: trig keys place and clear trigs (REC) */
static s32 dice;                        /* a dice roll is visiting the steps: every one is a chaos pass */
static u32 hold;                        /* bit t: track t is frozen as it is (the pairs page) */
static u8 pct[MR_TRACKS];               /* each track's share of AMOUNT, 0-100 % (LEVEL/DATA on VIEW) */
static s32 frozen;
static u8 last[MR_TRACKS];              /* the playhead as last seen; 0xff = unknown */
static u8 pass[MR_TRACKS];              /* loops since PLAY */
static u32 was_playing;
static s32 restoring;                   /* returning to the snapshot: the next track and step to look at */
static s32 restore_t, restore_s;

/* The page */
int mutret_open;
static s32 page;                        /* 0 CHAOS, 1 SHAPE, 2 VIEW */
static s32 style;                       /* VIEW: 0 steps, 1 pairs, 2 solids, 3 pairs 1-4, 4 pairs 5-8 */
/* PAGE on VIEW: steps, pairs 1-4, pairs 5-8, all pairs, solids, and round again */
static const u8 next_style[5] = { 3, 2, 0, 4, 1 };
static s32 dif[MR_TRACKS];              /* objects: how many steps of each track differ, a few tracks a frame */
static s32 dif_next;
static s32 orbit[8], reach[8], turn_a[8], turn_m[8];  /* objects: each pair's float, in 1/16 units */
#define PARTS 128                       /* the solids' particles */
#define PART_CAP 16                     /* the most one solid draws in: its mass at 100 % */
static s32 ptx[PARTS], pty[PARTS], pvx[PARTS], pvy[PARTS];  /* in 1/16 pixel */
static s8 pown[PARTS];                  /* the solid a particle feeds, or -1: free */
static u8 fed[8];                       /* particles at each solid's corners last frame */
static s32 mass[8];                     /* each pair's mass, 0-100 % in 1/16, following fed slowly */                       /* particles that reached each solid last frame */
static s32 parts_ready;
static u32 jit = 0x9e3779b9u;           /* the solids' own jitter: never the mutation's random numbers */
static s32 repaint;
static u32 swallow[2];
static s32 ready;                       /* the settings hold their defaults */
static s32 trk_held;                    /* TRK is down: FUNC + TRK + REC opens VIEW */
static s32 watch = -1;                  /* the track VIEW shows; -1 = the active track */
static u8 flash[MR_TRACKS][MR_STEPS];   /* VIEW: ticks left to light a step that just changed */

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

static void read_step(const u8 *d, s32 s, mutret_step *out)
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

static u16 check(const mutret_step *p)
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

static void write_step(u32 trk, s32 s, const mutret_step *cur, const mutret_step *out)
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
static int adopt(s32 t, s32 s, const mutret_step *cur)
{
    u16 w = written[t][s];
    if (w ? check(cur) == w : mutret_same(cur, &snap[t][s]))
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
    mutret_seed(&rng, ticks * 2654435761u ^ (u32)pat);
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
                mutret_step cur;
                n--;
                read_step(d, s, &cur);
                if (written[t][s] && plain(d, s) && !adopt(t, s, &cur)) {
                    write_step(trk, s, &cur, &snap[t][s]);
                    flash[t][s] = FLASH_TICKS;
                }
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
    mutret_step cur, out;
    mutret_defaults def;
    int chaos;
    if (!plain(d, s))
        return;
    read_step(d, s, &cur);
    if (adopt(t, s, &cur))
        return;
    def.note = (s8)d[D_TNOTE];
    def.vel = (s8)d[D_TVEL];
    def.len = (s8)d[D_TLEN];
    chaos = dice || pass[t] % mutret_every_loops[set.every < MR_EVERIES ? set.every : 0] == 0;
    {
        u8 amount = set.amount;         /* this track's share of AMOUNT, for this step only */
        int changed;
        set.amount = (u8)((u32)amount * pct[t] / 100);
        changed = mutret_mutate(&set, &rng, s, chaos, &snap[t][s], &cur, &def, &out);
        set.amount = amount;
        if (!changed)
            return;
    }
    write_step(trk, s, &cur, &out);
    written[t][s] = mutret_same(&out, &snap[t][s]) ? 0 : check(&out);
    flash[t][s] = FLASH_TICKS;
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
            if (!frozen && !((hold >> t) & 1))
                visit(t, trk, d, s > 0 ? s - 1 : len - 1);
            s = s + 1 >= len ? 0 : s + 1;
            if (s == 0)
                pass[t]++;
            last[t] = (u8)s;
        }
    }
}

void mutret_tick(u8 *ctrl)                  /* ev_tick */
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
    if (snap_pattern && PATTERN(APP()) != snap_pattern
        && (!playing || (u32)tdata(track_handle(0)) == SEQ_DATA)) {
        restoring = 0;                  /* another pattern now plays or shows: it becomes the snapshot; */
        take_snapshot();                /* the one before keeps the changes it has */
        repaint = 1;
    }
    if (restoring)
        restore_some();
    else if (playing && snap_pattern && mask)
        follow();
    if (mutret_open && page == 2) {         /* VIEW: changed steps fade */
        u8 *f = &flash[0][0];
        for (t = 0; t < MR_TRACKS * MR_STEPS; t++)
            if (f[t])
                f[t]--;
    }
    if (mutret_open || repaint) {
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
        case 6: TEXTF(bmp, FONT5, x, y, -1, "%d", mutret_every_loops[set.every]); break;
        case 7: TEXTF(bmp, FONT5, x, y, -1, "%d", set.order); break;
        }
    } else {
        switch (i) {
        case 0: TEXTF(bmp, FONT5, x, y, -1, "%s", note_name[set.root % 12]); break;
        case 1: TEXTF(bmp, FONT5, x, y, -1, "%s", mutret_scale_name[set.scale]); break;
        case 2: TEXTF(bmp, FONT5, x, y, -1, "%s", mode_name[set.mode]); break;
        case 3: TEXTF(bmp, FONT5, x, y, -1, "%s", keep_name[set.keep]); break;
        }
    }
}

/* VIEW: sixteen steps of one track, the window the playhead is in. The line is the snapshot; a trig
 * floats above or below it by how far its note has wandered, is as tall as its velocity and leans with
 * its micro timing. A hollow block is a trig chaos added, a gap in the line one it took away. A step that
 * just changed lights up; the bar at the bottom is how much of the track differs from the snapshot. */
#define LANE_Y 26                       /* y counts up from the bottom of the screen */

static s32 clamp(s32 v, s32 lo, s32 hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}

/* A step's NOTE or VEL of -1 plays the track's own value. */
static s32 eff(s8 v, u8 track_value)
{
    return v < 0 ? (s32)(s8)track_value : (s32)v;
}

/* sin over a 256-step circle, quarter wave, 127 = 1 */
static const u8 quarter[65] = {
    0, 3, 6, 9, 12, 16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46, 49, 51, 54, 57, 60, 63, 65, 68, 71, 73, 76, 78,
    81, 83, 85, 88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 107, 109, 111, 112, 113, 115, 116, 117, 118, 120,
    121, 122, 122, 123, 124, 125, 125, 126, 126, 126, 127, 127, 127, 127
};

static s32 isin(s32 a)
{
    a &= 255;
    if (a < 64) return quarter[a];
    if (a < 128) return quarter[128 - a];
    if (a < 192) return -(s32)quarter[a - 128];
    return -(s32)quarter[256 - a];
}

/* A line, drawn as the fewest FILLRECT runs: a run grows while it stays on one row or one column. */
static void line(void *bmp, s32 x0, s32 y0, s32 x1, s32 y1)
{
    s32 dx = x1 > x0 ? x1 - x0 : x0 - x1, sx = x0 < x1 ? 1 : -1;
    s32 dy = y1 > y0 ? y0 - y1 : y1 - y0, sy = y0 < y1 ? 1 : -1;
    s32 err = dx + dy, rx = x0, ry = y0, guard = 256;
    while (guard-- > 0) {
        s32 e2 = 2 * err, nx = x0, ny = y0;
        if (x0 == x1 && y0 == y1)
            break;
        if (e2 >= dy) { err += dy; nx += sx; }
        if (e2 <= dx) { err += dx; ny += sy; }
        if (nx != rx && ny != ry) {     /* leaves the run's row and column: draw it, start the next */
            FILLRECT(bmp, rx < x0 ? rx : x0, ry < y0 ? ry : y0, rx < x0 ? x0 : rx, ry < y0 ? y0 : ry, 1);
            rx = nx;
            ry = ny;
        }
        x0 = nx;
        y0 = ny;
    }
    FILLRECT(bmp, rx < x0 ? rx : x0, ry < y0 ? ry : y0, rx < x0 ? x0 : rx, ry < y0 ? y0 : ry, 1);
}

/* The solids, vertices on a radius of 127; y is up, as on the screen. In the order a pair grows through as
 * particles feed it: tetrahedron, octahedron, truncated tetrahedron, cube, cuboctahedron, truncated cube,
 * dodecahedron, icosahedron. */
static const s8 TETRA_v[][3] = { { 73, 73, 73 }, { 73, -73, -73 }, { -73, 73, -73 }, { -73, -73, 73 } };
static const u8 TETRA_e[][2] = { { 0, 1 }, { 0, 2 }, { 0, 3 }, { 1, 2 }, { 1, 3 }, { 2, 3 } };
static const s8 OCTA_v[][3] = { { 127, 0, 0 }, { 0, 0, 127 }, { 0, 127, 0 }, { 0, 0, -127 }, { -127, 0, 0 }, { 0, -127, 0 } };
static const u8 OCTA_e[][2] = { { 0, 1 }, { 0, 2 }, { 0, 3 }, { 0, 5 }, { 1, 2 }, { 1, 4 }, { 1, 5 }, { 2, 3 }, { 2, 4 }, { 3, 4 }, { 3, 5 }, { 4, 5 } };
static const s8 TRTET_v[][3] = { { 38, 38, 115 }, { -38, 38, -115 }, { 38, -38, -115 }, { -38, -38, 115 }, { -38, 115, -38 }, { 38, 115, 38 }, { -38, -115, 38 }, { 38, -115, -38 }, { -115, -38, 38 }, { -115, 38, -38 }, { 115, -38, -38 }, { 115, 38, 38 } };
static const u8 TRTET_e[][2] = { { 0, 3 }, { 0, 5 }, { 0, 11 }, { 1, 2 }, { 1, 4 }, { 1, 9 }, { 2, 7 }, { 2, 10 }, { 3, 6 }, { 3, 8 }, { 4, 5 }, { 4, 9 }, { 5, 11 }, { 6, 7 }, { 6, 8 }, { 7, 10 }, { 8, 9 }, { 10, 11 } };
static const s8 CUBE_v[][3] = { { -73, -73, -73 }, { -73, -73, 73 }, { -73, 73, -73 }, { -73, 73, 73 }, { 73, -73, -73 }, { 73, -73, 73 }, { 73, 73, -73 }, { 73, 73, 73 } };
static const u8 CUBE_e[][2] = { { 0, 1 }, { 0, 2 }, { 0, 4 }, { 1, 3 }, { 1, 5 }, { 2, 3 }, { 2, 6 }, { 3, 7 }, { 4, 5 }, { 4, 6 }, { 5, 7 }, { 6, 7 } };
static const s8 CUBOCT_v[][3] = { { -90, 0, 90 }, { 90, 0, -90 }, { 0, -90, 90 }, { -90, 90, 0 }, { 90, -90, 0 }, { 0, 90, -90 }, { 0, -90, -90 }, { -90, -90, 0 }, { -90, 0, -90 }, { 90, 0, 90 }, { 90, 90, 0 }, { 0, 90, 90 } };
static const u8 CUBOCT_e[][2] = { { 0, 2 }, { 0, 3 }, { 0, 7 }, { 0, 11 }, { 1, 4 }, { 1, 5 }, { 1, 6 }, { 1, 10 }, { 2, 4 }, { 2, 7 }, { 2, 9 }, { 3, 5 }, { 3, 8 }, { 3, 11 }, { 4, 6 }, { 4, 9 }, { 5, 8 }, { 5, 10 }, { 6, 7 }, { 6, 8 }, { 7, 8 }, { 9, 10 }, { 9, 11 }, { 10, 11 } };
static const s8 TRCUBE_v[][3] = { { 36, 86, -86 }, { 86, 36, -86 }, { -86, 36, 86 }, { -86, 86, 36 }, { 86, -86, 36 }, { 36, -86, 86 }, { -36, 86, 86 }, { 86, -36, 86 }, { 86, 86, -36 }, { -86, -86, -36 }, { -86, -36, -86 }, { -36, -86, -86 }, { 86, 86, 36 }, { 86, 36, 86 }, { 36, 86, 86 }, { -86, -36, 86 }, { -36, -86, 86 }, { 86, -36, -86 }, { -86, 86, -36 }, { 86, -86, -36 }, { -36, 86, -86 }, { 36, -86, -86 }, { -86, 36, -86 }, { -86, -86, 36 } };
static const u8 TRCUBE_e[][2] = { { 0, 1 }, { 0, 8 }, { 0, 20 }, { 1, 8 }, { 1, 17 }, { 2, 3 }, { 2, 6 }, { 2, 15 }, { 3, 6 }, { 3, 18 }, { 4, 5 }, { 4, 7 }, { 4, 19 }, { 5, 7 }, { 5, 16 }, { 6, 14 }, { 7, 13 }, { 8, 12 }, { 9, 10 }, { 9, 11 }, { 9, 23 }, { 10, 11 }, { 10, 22 }, { 11, 21 }, { 12, 13 }, { 12, 14 }, { 13, 14 }, { 15, 16 }, { 15, 23 }, { 16, 23 }, { 17, 19 }, { 17, 21 }, { 18, 20 }, { 18, 22 }, { 19, 21 }, { 20, 22 } };
static const s8 DODECA_v[][3] = { { -73, -73, -73 }, { -73, -73, 73 }, { -73, 73, -73 }, { -73, 73, 73 }, { 73, -73, -73 }, { 73, -73, 73 }, { 73, 73, -73 }, { 73, 73, 73 }, { 0, 45, 119 }, { 45, 119, 0 }, { 119, 0, 45 }, { -45, -119, 0 }, { -119, 0, -45 }, { 0, -45, -119 }, { 119, 0, -45 }, { -45, 119, 0 }, { 0, -45, 119 }, { -119, 0, 45 }, { 45, -119, 0 }, { 0, 45, -119 } };
static const u8 DODECA_e[][2] = { { 0, 11 }, { 0, 12 }, { 0, 13 }, { 1, 11 }, { 1, 16 }, { 1, 17 }, { 2, 12 }, { 2, 15 }, { 2, 19 }, { 3, 8 }, { 3, 15 }, { 3, 17 }, { 4, 13 }, { 4, 14 }, { 4, 18 }, { 5, 10 }, { 5, 16 }, { 5, 18 }, { 6, 9 }, { 6, 14 }, { 6, 19 }, { 7, 8 }, { 7, 9 }, { 7, 10 }, { 8, 16 }, { 9, 15 }, { 10, 14 }, { 11, 18 }, { 12, 17 }, { 13, 19 } };
static const s8 ICOSA_v[][3] = { { 0, -67, 108 }, { -67, 108, 0 }, { 108, 0, -67 }, { 67, -108, 0 }, { 0, 67, -108 }, { -108, 0, 67 }, { 67, 108, 0 }, { 108, 0, 67 }, { 0, 67, 108 }, { -108, 0, -67 }, { -67, -108, 0 }, { 0, -67, -108 } };
static const u8 ICOSA_e[][2] = { { 0, 3 }, { 0, 5 }, { 0, 7 }, { 0, 8 }, { 0, 10 }, { 1, 4 }, { 1, 5 }, { 1, 6 }, { 1, 8 }, { 1, 9 }, { 2, 3 }, { 2, 4 }, { 2, 6 }, { 2, 7 }, { 2, 11 }, { 3, 7 }, { 3, 10 }, { 3, 11 }, { 4, 6 }, { 4, 9 }, { 4, 11 }, { 5, 8 }, { 5, 9 }, { 5, 10 }, { 6, 7 }, { 6, 8 }, { 7, 8 }, { 9, 10 }, { 9, 11 }, { 10, 11 } };

typedef struct {
    const s8 (*v)[3];
    const u8 (*e)[2];
    u8 nv, ne;
} solid_t;

#define SOLID(n) { n##_v, n##_e, sizeof n##_v / sizeof n##_v[0], sizeof n##_e / sizeof n##_e[0] }
static const solid_t solids[8] = {
    SOLID(TETRA), SOLID(OCTA), SOLID(TRTET), SOLID(CUBE), SOLID(CUBOCT), SOLID(TRCUBE), SOLID(DODECA), SOLID(ICOSA)
};

/* Turns v about the vertical axis by yaw, then tips it towards the viewer by pitch (256 a circle). */
static void rot3(const s32 *v, s32 yaw, s32 pitch, s32 *out)
{
    s32 cy = isin(yaw + 64), sy = isin(yaw), cp = isin(pitch + 64), sp = isin(pitch);
    s32 x = (v[0] * cy + v[2] * sy) / 127, z = (v[2] * cy - v[0] * sy) / 127;
    out[0] = x;
    out[1] = (v[1] * cp - z * sp) / 127;
    out[2] = (v[1] * sp + z * cp) / 127;
}

/* A point of radius-127 space, r pixels at most from (cx, cy), nearer points a little larger. */
static void project(const s32 *v, s32 cx, s32 cy, s32 r, s32 *x, s32 *y)
{
    s32 f = 256 + v[2] / 3;
    *x = clamp(cx + v[0] * r * f / (127 * 256), 1, 126);
    *y = clamp(cy + v[1] * r * f / (127 * 256), 4, 44);
}

static s32 shake(s32 j)
{
    jit = jit * 1664525u + 1013904223u;
    return j ? (s32)((jit >> 24) % (u32)(2 * j + 1)) - j : 0;
}

/* A solid as a wire frame: r pixels across from its centre, turned by yaw and pitch, its corners shaking
 * by up to j pixels. Its corners are always dots; only its first nd edges are drawn as lines. The
 * corners' places go to ox, oy when they are given. */
static s32 solid(void *bmp, const solid_t *p, s32 cx, s32 cy, s32 r, s32 yaw, s32 pitch, s32 j, s32 nd,
                 s32 *ox, s32 *oy)
{
    s32 k, x[24], y[24];
    for (k = 0; k < p->nv; k++) {
        s32 v[3], w[3];
        v[0] = p->v[k][0];
        v[1] = p->v[k][1];
        v[2] = p->v[k][2];
        rot3(v, yaw, pitch, w);
        project(w, cx, cy, r, &x[k], &y[k]);
        if (j) {
            x[k] = clamp(x[k] + shake(j), 1, 126);
            y[k] = clamp(y[k] + shake(j), 4, 44);
        }
        FILLRECT(bmp, x[k], y[k], x[k], y[k], 1);
        if (ox) {
            ox[k] = x[k];
            oy[k] = y[k];
        }
    }
    for (k = 0; k < p->ne && k < nd; k++) {
        s32 a = p->e[k][0], b = p->e[k][1];
        line(bmp, x[a], y[a], x[b], y[b]);
    }
    return p->nv;
}

#define SOLID_PITCH 28                  /* how far the solids lean towards the viewer */

/* The playing step of track t, or -1. */
static s32 playing_step(s32 t)
{
    return SEQ_PLAYING && SEQ_RUNNING[t] ? SEQ_NOW[t] : -1;
}

/* Parameter locks live after the sixteen tracks' data: per track 0x1b35 bytes, 108 for each step (53
 * locked values, -1 for none, then how many of them are set) and 53 summary bytes. */
#define LOCKS        0x38f0
#define LOCK_TRACK   0x1b35
#define LOCK_STEP    0x6c
#define LOCK_COUNT   0x6a

static int step_locked(const u8 *d, s32 t, s32 i)
{
    const u8 *l = d - (u32)t * TRACK_SIZE + LOCKS + (u32)t * LOCK_TRACK + (u32)i * LOCK_STEP + LOCK_COUNT;
    return l[0] | l[1];
}

/* One half of a cell on the track pairs, h pixels tall from y: the trig of track t at step i, against the
 * snapshot when it is this pattern's. A trig fills the half, a trig the chaos added is narrow, one it took
 * away a dot; the step playing now is inverted, so a trig blinks as it fires. A trig with parameter locks
 * is hollow, open towards the cell's middle, so a cell whose two trigs both lock reads as an open square.
 * A trigless lock is the outer row's two end pixels. outer is the half's row away from the cell's middle. */
static void pair_half(void *bmp, const u8 *d, s32 t, s32 i, s32 x, s32 y, s32 h, s32 outer, int same, s32 now)
{
    u16 fl = ((const u16 *)(d + D_FLAGS))[i];
    s32 on = (fl & F_TRIG) ? 1 : 0, was = same ? snap[t][i].on : on;
    s32 top = y + h - 1;
    int lk = step_locked(d, t, i);
    if (fl & F_OTHER)                   /* a trigless step the chaos leaves alone: only its locks show */
        on = was = 0;
    if (on && was) {
        FILLRECT(bmp, x, y, x + 3, top, 1);
        if (lk)                         /* hollow: clear the middle columns but for the outer row */
            FILLRECT(bmp, x + 1, outer == y ? y + 1 : y, x + 2, outer == y ? top : top - 1, 0);
    } else if (on)
        FILLRECT(bmp, x + 1, y, x + 2, top, 1);
    else {
        if (was)
            FILLRECT(bmp, x + 1, y + (h - 1) / 2, x + 1 + (h > 2), y + (h - 1) / 2, 1);
        if (lk) {
            FILLRECT(bmp, x, outer, x, outer, 1);
            FILLRECT(bmp, x + 3, outer, x + 3, outer, 1);
        }
    }
    if (i == now)
        FILLRECT(bmp, x, y, x + 3, top, -1);
}

/* A 3 x 4 pixel figure set for the pairs page's counts: 0-9 and '/', a row of three bits each, top first.
 * The 0 is round, so the 8 (square, filled in its upper half) never reads as one. */
static const u16 tiny_glyph[11] = { 0x56a, 0xc97, 0xee7, 0xecf, 0xb79, 0xf8f, 0x9ef, 0xe52, 0xfef, 0xf79, 0x294 };

/* Draws text of digits and '/' with its top left at (x, y + 3); returns the x after it. */
static s32 tiny(void *bmp, s32 x, s32 y, const char *p)
{
    for (; *p; p++) {
        s32 g = *p == '/' ? 10 : *p - '0', r, c;
        if (g < 0 || g > 10)
            continue;
        for (r = 0; r < 4; r++) {
            s32 bits = (tiny_glyph[g] >> (9 - r * 3)) & 7, run = -1;
            for (c = 0; c <= 3; c++) {          /* each row's lit pixels as runs */
                s32 lit = c < 3 && ((bits >> (2 - c)) & 1);
                if (lit && run < 0)
                    run = c;
                if (!lit && run >= 0) {
                    FILLRECT(bmp, x + run, y + 3 - r, x + c - 1, y + 3 - r, 1);
                    run = -1;
                }
            }
        }
        x += 4;
    }
    return x;
}

static void put_num(char *b, s32 n)     /* n 0..99 as text */
{
    if (n >= 10)
        *b++ = (char)('0' + n / 10);
    *b++ = (char)('0' + n % 10);
    *b = 0;
}

static s32 trig_count(const u8 *d, s32 len)
{
    s32 s, n = 0;
    for (s = 0; s < len; s++)
        n += (((const u16 *)(d + D_FLAGS))[s] & (F_TRIG | F_OTHER)) == F_TRIG;   /* trigless locks do not count */
    return n;
}

/* VIEW as rows of steps, one for each pair of tracks that share a trig key: track 1 and track 9 (MIDI 1)
 * in one row, and so on. All eight pairs in rows 5 pixels apart (style 1), or four of them twice as tall
 * (style 3 pairs 1-4, style 4 pairs 5-8). A cell's upper half is the audio track's trig, its lower half
 * the MIDI track's, so a full cell is both; a hollow half is a trig with parameter locks, two end dots a
 * trigless lock. Each track shows the sixteen steps its playhead is in. The box at a row's start marks a
 * frozen track (upper audio, lower MIDI); then come how many trigs each track has now, and a bar for each
 * track's share of AMOUNT. The chosen track's row is drawn in negative. */
static void pairs_draw(void *bmp, s32 watched, s32 first, s32 rows)
{
    s32 r, s, h = rows == 8 ? 2 : 4, pitch = rows == 8 ? 5 : 10;
    int same = snap_pattern && PATTERN(APP()) == snap_pattern;
    for (r = 0; r < rows; r++) {
        s32 k = first + r, y = 45 - pitch * (r + 1), ya = y + h;   /* MIDI y..y+h-1, audio above */
        s32 na = playing_step(k), nm = playing_step(k + 8);
        const u8 *da = tdata(track_handle(k)), *dm = tdata(track_handle(k + 8));
        s32 la = track_length(track_handle(k)), lm = track_length(track_handle(k + 8));
        s32 ba = na >= 0 && na < la ? na / 16 * 16 : 0, bm = nm >= 0 && nm < lm ? nm / 16 * 16 : 0;
        for (s = 0; s < 16; s++) {
            s32 x = 3 + s * 5;
            if (ba + s < la)
                pair_half(bmp, da, k, ba + s, x, ya, h, ya + h - 1, same, na);
            if (bm + s < lm)
                pair_half(bmp, dm, k + 8, bm + s, x, y, h, y, same, nm);
        }
        if ((hold >> k) & 1)
            FILLRECT(bmp, 0, ya, 1, ya + h - 1, 1);
        if ((hold >> (k + 8)) & 1)
            FILLRECT(bmp, 0, y, 1, y + h - 1, 1);
        {
            char b[4];
            s32 x;
            s32 yc = rows == 8 ? y : y + 2;     /* audio/MIDI on one line, in the row's middle */
            put_num(b, trig_count(da, la));
            x = tiny(bmp, 84, yc, b);
            x = tiny(bmp, x, yc, "/");
            put_num(b, trig_count(dm, lm));
            tiny(bmp, x, yc, b);
        }
        FILLRECT(bmp, 107, ya + h / 2 - 1, 107 + pct[k] / 5, ya + h / 2, 1);   /* each track's share of AMOUNT */
        FILLRECT(bmp, 107, y + h / 2 - 1, 107 + pct[k + 8] / 5, y + h / 2, 1);
        if ((watched & 7) == k)         /* the chosen track's row, in negative */
            FILLRECT(bmp, 0, y - 1, 127, ya + h, -1);
    }
}

/* The solids' particles: free ones float and bounce around the screen; a solid that drifts takes free
 * ones (demand) and each flies to one of its corners. Seven in eight of them at most are taken at once, so
 * some always float. */
static void particles(void *bmp, s32 (*vx)[24], s32 (*vy)[24], const s32 *nv, s32 *demand, s32 total)
{
    s32 i, k, have[8];
    for (k = 0; k < 8; k++)
        have[k] = 0;
    if (!parts_ready) {                 /* spread evenly, each with a slow drift of its own */
        for (i = 0; i < PARTS; i++) {
            ptx[i] = (4 + (i % 16) * 8) * 16;
            pty[i] = (6 + (i / 16) * 5) * 16;
            pvx[i] = shake(5);
            pvy[i] = shake(3);
            if (!pvx[i] && !pvy[i])
                pvx[i] = 3;
            pown[i] = -1;
        }
        parts_ready = 1;
    }
    if (total > PARTS * 7 / 8)
        for (k = 0; k < 8; k++)
            demand[k] = demand[k] * (PARTS * 7 / 8) / total;
    for (i = 0; i < PARTS; i++)
        if (pown[i] >= 0)
            have[(s32)pown[i]]++;
    for (i = 0; i < PARTS; i++) {       /* let go of what a solid no longer draws */
        k = pown[i];
        if (k >= 0 && have[k] > demand[k]) {
            have[k]--;
            pown[i] = -1;
        }
    }
    for (k = 0; k < 8; k++)             /* and take free ones for what it does */
        for (i = 0; i < PARTS && have[k] < demand[k]; i++)
            if (pown[i] < 0) {
                pown[i] = (s8)k;
                have[k]++;
            }
    for (k = 0; k < 8; k++)             /* a solid's mass: the particles it has drawn in */
        fed[k] = (u8)have[k];
    for (i = 0; i < PARTS; i++) {
        k = pown[i];
        if (k >= 0) {
            s32 tx = vx[k][i % nv[k]] * 16, ty = vy[k][i % nv[k]] * 16, dx = tx - ptx[i], dy = ty - pty[i];
            ptx[i] += dx / 3 + (dx > 0) - (dx < 0);
            pty[i] += dy / 3 + (dy > 0) - (dy < 0);
        } else {
            ptx[i] += pvx[i];
            pty[i] += pvy[i];
            if (ptx[i] < 16 || ptx[i] > 126 * 16)
                pvx[i] = -pvx[i], ptx[i] = clamp(ptx[i], 16, 126 * 16);
            if (pty[i] < 4 * 16 || pty[i] > 44 * 16)
                pvy[i] = -pvy[i], pty[i] = clamp(pty[i], 4 * 16, 44 * 16);
        }
        FILLRECT(bmp, ptx[i] >> 4, pty[i] >> 4, ptx[i] >> 4, pty[i] >> 4, 1);
    }
}

/* VIEW as eight floating solids, one for each pair of tracks that share a trig key: track 1 and
 * track 9 (MIDI 1), 2 and 10, and so on. The audio track is the outer solid, the MIDI track its dual,
 * small, inside. The more a pair differs from the snapshot, the wider it circles its place; each solid
 * turns in space with its own track's drift and its corners shake. A track that plays a trig pulses. Back on
 * the snapshot every object settles where it started.
 * Particles float evenly over the screen. A pair that drifts draws particles to its corners, the more the
 * further it drifts, and the more particles have reached it, the more of its edges are drawn: at rest a
 * solid is only its corners. The chosen pair's place is drawn in negative. */
static void objects_draw(void *bmp, s32 watched)
{
    s32 k, n, vx[8][24], vy[8][24], nv[8], demand[8], total = 0;
    int same = snap_pattern && PATTERN(APP()) == snap_pattern;
    for (n = 0; n < 2; n++) {           /* two tracks a frame: all sixteen counted every eight frames */
        s32 t = dif_next, s, len, c = 0;
        u32 trk = track_handle(t);
        const u8 *d = tdata(trk);
        dif_next = (dif_next + 1) % MR_TRACKS;
        len = track_length(trk);
        if (same)
            for (s = 0; s < len; s++) {
                mutret_step cur;
                read_step(d, s, &cur);
                c += !mutret_same(&cur, &snap[t][s]);
            }
        dif[t] = len > 0 ? c * 16 / len : 0;     /* 0..16 */
    }
    for (k = 0; k < 8; k++) {
        s32 da = dif[k], dm = dif[k + 8], f = da + dm, cx, cy, r, ra, rm, now;
        s32 want = f * 9 * 16 / 32;     /* up to 9 pixels away */
        if (f)
            orbit[k] = (orbit[k] + 8 + f * 3) & 4095;
        reach[k] += (want - reach[k]) / 6 + (want > reach[k]) - (want < reach[k]);
        if (da)
            turn_a[k] = (turn_a[k] + 4 + da * 6) & 4095;
        else {
            s32 v = ((turn_a[k] + 2048) & 4095) - 2048;
            turn_a[k] = (v - v / 5 - (v > 0) + (v < 0)) & 4095;
        }
        if (dm)
            turn_m[k] = (turn_m[k] - 4 - dm * 6) & 4095;
        else {
            s32 v = ((turn_m[k] + 2048) & 4095) - 2048;
            turn_m[k] = (v - v / 5 - (v > 0) + (v < 0)) & 4095;
        }
        cx = 16 + (k & 3) * 32 + isin((orbit[k] >> 4) + 64) * (reach[k] >> 4) / 127;
        cy = (k < 4 ? 33 : 14) + isin(orbit[k] >> 4) * (reach[k] >> 4) / 254;
        ra = 9;
        now = playing_step(k);
        if (now >= 0 && (((const u16 *)(tdata(track_handle(k)) + D_FLAGS))[now] & F_TRIG))
            ra++;                       /* a trig plays: the form swells */
        rm = 4;
        now = playing_step(k + 8);
        if (now >= 0 && (((const u16 *)(tdata(track_handle(k + 8)) + D_FLAGS))[now] & F_TRIG))
            rm++;
        {
            s32 m, mi, so, si, eo, ei;
            r = (fed[k] > PART_CAP ? PART_CAP : fed[k]) * 100 * 16 / PART_CAP;
            mass[k] += (r - mass[k]) / 8;   /* the mass follows what has arrived, slowly: no flicker */
            m = mass[k] >> 4;
            mi = f ? m * dm / f : 0;        /* the MIDI track's part of it */
            so = m < 15 ? 0 : (m - 15) * 8 / 86;    /* under 15 % a tetrahedron builds up edge by edge; */
            si = mi < 15 ? 0 : (mi - 15) * 8 / 86;  /* then one solid on to the next, the icosahedron at 100 % */
            eo = !f ? 0 : m < 15 ? solids[0].ne * m / 15 : solids[so].ne;
            ei = !dm ? 0 : mi < 15 ? solids[0].ne * mi / 15 : solids[si].ne;
            nv[k] = solid(bmp, &solids[so], cx, cy, ra, 24 + (turn_a[k] >> 4), SOLID_PITCH + (turn_a[k] >> 5),
                          da / 6, eo, vx[k], vy[k]);
            solid(bmp, &solids[si], cx, cy, rm, 24 + (turn_m[k] >> 4), SOLID_PITCH - (turn_m[k] >> 5), dm / 6, ei,
                  0, 0);
        }
        want = f * PART_CAP / 8;        /* how many particles this pair draws in: all, once half its steps differ */
        demand[k] = want > PART_CAP ? PART_CAP : want;
        total += demand[k];
    }
    particles(bmp, vx, vy, nv, demand, total);
    if (watched >= 0) {                 /* the chosen pair's place, in negative */
        k = watched & 7;
        FILLRECT(bmp, (k & 3) * 32, k < 4 ? 24 : 4, (k & 3) * 32 + 31, k < 4 ? 44 : 23, -1);
    }
}

static void view_draw(void *bmp)
{
    s32 t = watch >= 0 ? watch : active_track(), s, len, base, now, differ = 0;
    u32 trk;
    const u8 *d;
    if (t < 0)
        return;
    trk = track_handle(t);
    d = tdata(trk);
    len = track_length(trk);
    now = SEQ_PLAYING && SEQ_RUNNING[t] ? SEQ_NOW[t] : -1;
    base = now >= 0 && now < len ? now / 16 * 16 : 0;
    if (snap_pattern && PATTERN(APP()) == snap_pattern)
        for (s = 0; s < len; s++) {
            mutret_step cur;
            read_step(d, s, &cur);
            differ += !mutret_same(&cur, &snap[t][s]);
        }
    TEXTF(bmp, FONT5, 2, 46, -1, "T%d%s", t + 1, (mask >> t) & 1 ? "" : " OFF");
    if (style)                          /* pairs and solids: the chosen track's share of AMOUNT */
        TEXTF(bmp, FONT5, 38, 46, -1, "%d%%", pct[t]);
    else
        TEXTF(bmp, FONT5, 38, 46, -1, "%d/%d", base / 16 + 1, (len + 15) / 16);
    TEXTF(bmp, FONT5, 70, 46, -1, "A%d O%d", set.amount, set.order);
    if (style == 2) {
        objects_draw(bmp, t);
        s = 16;
    } else if (style) {
        pairs_draw(bmp, t, style == 4 ? 4 : 0, style == 1 ? 8 : 4);
        s = 16;                         /* the drift bar below, not the steps */
    } else
        s = 0;
    for (; s < 16 && base + s < len; s++) {
        s32 i = base + s, x = s * 8 + 1;
        mutret_step cur;
        const mutret_step *was = &snap[t][i];
        read_step(d, i, &cur);
        if (!snap_pattern || PATTERN(APP()) != snap_pattern) {
            if (cur.on)
                FILLRECT(bmp, x, LANE_Y - 1, x + 5, LANE_Y + 1, 1);
            else
                FILLRECT(bmp, x + 2, LANE_Y, x + 3, LANE_Y, 1);
            continue;
        }
        if (was->on && !cur.on) {       /* chaos took the trig away: a broken line */
            FILLRECT(bmp, x, LANE_Y, x, LANE_Y, 1);
            FILLRECT(bmp, x + 5, LANE_Y, x + 5, LANE_Y, 1);
        } else if (was->on)
            FILLRECT(bmp, x, LANE_Y, x + 5, LANE_Y, 1);
        else if (!cur.on)
            FILLRECT(bmp, x + 2, LANE_Y, x + 3, LANE_Y, 1);
        if (cur.on) {
            s32 dy = was->on ? clamp((eff(cur.note, d[D_TNOTE]) - eff(was->note, d[D_TNOTE])) * 2, -15, 15) : 0;
            s32 h = 1 + clamp(eff(cur.vel, d[D_TVEL]), 0, 127) / 43;
            s32 dx = clamp(cur.micro / 12, -1, 1);
            s32 y = LANE_Y + dy;
            FILLRECT(bmp, x + dx, y - h, x + dx + 5, y + h, 1);
            if (!was->on)               /* a trig chaos added: hollow */
                FILLRECT(bmp, x + dx + 1, y - h + 1, x + dx + 4, y + h - 1, 0);
        }
        if (flash[t][i])
            FILLRECT(bmp, x - 1, 9, x + 6, 43, -1);
        if (i == now)
            FILLRECT(bmp, x + 1, 5, x + 4, 7, 1);
    }
    FILLRECT(bmp, 1, 0, 126, 2, 1);     /* how far the track has drifted */
    FILLRECT(bmp, 2 + differ * 123 / len, 1, 125, 1, 0);
}

static void page_draw(void *bmp)
{
    s32 i, k, act = active_track();
    static const char *const title[3] = { "MUTATE CHAOS", "MUTATE SHAPE", "MUTATE VIEW" };
    FILLRECT(bmp, 0, 0, 127, 63, 0);
    TEXTF(bmp, FONT5, 2, 56, -1, "%s", page == 2 && style == 0 && setting ? "MUTATE REC"
          : page == 2 && style == 3 ? "MUTATE T1-4" : page == 2 && style == 4 ? "MUTATE T5-8" : title[page]);
    TEXTF(bmp, FONT5, 80, 56, -1, "%s", status());
    FILLRECT(bmp, 0, 54, 127, 63, -1);
    if (page == 2) {
        view_draw(bmp);
        return;
    }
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

void mutret_draw(void *bmp, void *ctrl)     /* ev_draw */
{
    (void)ctrl;
    if (mutret_open)
        page_draw(bmp);
}

static void close_page(void)
{
    mutret_open = 0;
    repaint = 1;
}

static void init_once(void)
{
    if (!ready) {
        s32 t;
        mutret_defaults_init(&set);
        mutret_seed(&rng, 0x2545f491u);
        for (t = 0; t < MR_TRACKS; t++)
            pct[t] = 100;
        ready = 1;
    }
}

/* The track VIEW shows and LEVEL/DATA sets: the one chosen, or else the active track. */
static s32 chosen(void)
{
    s32 t = watch >= 0 ? watch : active_track();
    return t < 0 ? 0 : t;
}

/* The sixteen steps VIEW shows for track t: the ones its playhead is in. */
static s32 view_base(s32 t, u32 trk)
{
    s32 len = track_length(trk), now = SEQ_PLAYING && SEQ_RUNNING[t] ? SEQ_NOW[t] : -1;
    return now >= 0 && now < len ? now / 16 * 16 : 0;
}

/* REC on VIEW's steps: trig key k places a trig on, or clears one from, that step of the chosen track, as
 * grid recording does. It is the musician's edit, so it becomes part of the snapshot. Steps with more than
 * a plain trig (a trigless lock) are left alone. */
static void place(s32 k)
{
    s32 t = chosen(), s;
    u32 trk = track_handle(t);
    const u8 *d = tdata(trk);
    s = view_base(t, trk) + k;
    if (s >= track_length(trk) || !plain(d, s))
        return;
    TRIGSET(trk, s, (((const u16 *)(d + D_FLAGS))[s] & F_TRIG) ? 0 : 1);
    if (snap_pattern && PATTERN(APP()) == snap_pattern) {
        read_step(d, s, &snap[t][s]);
        written[t][s] = 0;
    }
    flash[t][s] = FLASH_TICKS;
}

/* Pressing knob A: every step of every mutating track has one chaos pass at once, with the settings as
 * they are; a frozen track and the steps around a playhead are left to their own pass. */
static void roll_dice(void)
{
    s32 t, s;
    if (!snap_pattern)
        take_snapshot();
    if (restoring || frozen)
        return;
    dice = 1;
    for (t = 0; t < MR_TRACKS; t++) {
        u32 trk;
        const u8 *d;
        s32 len, now;
        if (!((mask >> t) & 1) || ((hold >> t) & 1))
            continue;
        trk = track_handle(t);
        if (!ours(t, trk))
            continue;
        d = tdata(trk);
        len = track_length(trk);
        now = SEQ_PLAYING && SEQ_RUNNING[t] ? SEQ_NOW[t] : -1;
        for (s = 0; s < len; s++) {
            if (now >= 0 && (s == now || s == (now + 1) % len || s == (now + len - 1) % len
                             || s == (now + len - 2) % len))
                continue;               /* the step playing, the next, and the two the pass is on */
            visit(t, trk, d, s);
        }
    }
    dice = 0;
}

int mutret_key(void *brain, void *ev)       /* ev_key */
{
    s32 key = *(s32 *)((u8 *)ev + 12), fl = *(s32 *)((u8 *)ev + 16);
    u32 *word = &swallow[key >= 32];
    u32 bit = key >= 0 && key < 64 ? 1u << (key & 31) : 0;
    (void)brain;
    if (key == K_TRK)
        trk_held = (fl & F_PRESS) ? 1 : 0;
    if (key == K_PTN && (fl & F_PRESS) && !(fl & F_FUNC) && trk_held) {
        /* TRK + PTN, from any screen: VIEW opens, or closes when it is showing. Stock OS 1.54 does nothing
         * with TRK + PTN (digiemu: screen and pattern as with TRK alone, on the TRIG and SRC pages and in
         * grid recording), and no manual or guide gives it a job. */
        *word |= bit;
        if (mutret_open && page == 2)
            close_page();
        else {
            init_once();
            mutret_open = 1;
            page = 2;
            watch = -1;
            repaint = 1;
        }
        return 1;
    }
    if (!(fl & F_PRESS)) {              /* a release: swallow the ones we took */
        if (*word & bit) {
            *word &= ~bit;
            return 1;
        }
        return 0;
    }
    if (!mutret_open)
        return 0;
    if (key == K_PLAY || key == K_STOP || key == K_FUNC || (fl & F_FUNC))
        return 0;                       /* the transport and FUNC combinations work as usual */
    *word |= bit;
    if (key >= K_TRIG1 && key < K_TRIG1 + MR_TRACKS) {
        if (page == 2 && trk_held)      /* VIEW, TRK held: choose the track */
            watch = key - K_TRIG1;
        else if (page == 2 && style == 0 && setting)    /* REC on the steps: place or clear a trig */
            place(key - K_TRIG1);
        else if (page == 2 && (style == 1 || style >= 3))  /* the pairs: freeze that track, or let it go */
            hold ^= 1u << (key - K_TRIG1);
        else if (page == 2)             /* VIEW: watch that track */
            watch = key - K_TRIG1;
        else
            mask ^= 1u << (key - K_TRIG1);
        return 1;
    }
    if (key >= K_PG_TRIG && key <= K_PG_LFO) {
        /* The five page keys reach each screen at once: TRIG CHAOS, again SHAPE; SRC the pairs 1-4 and
         * FLTR 5-8, twice as tall; AMP the steps, again the solids; LFO all eight pairs. On the stock
         * pages they keep their own jobs: only taken here. */
        s32 to = -1;
        switch (key - K_PG_TRIG) {
        case 0: page = page == 0 ? 1 : 0; break;
        case 1: to = 3; break;
        case 2: to = 4; break;
        case 3: to = page == 2 && style == 0 ? 2 : 0; break;
        default: to = 1; break;
        }
        if (to >= 0) {
            if (page != 2 || style != to)
                setting = 0;
            page = 2;
            style = to;
        }
        repaint = 1;
        return 1;
    }
    switch (key) {
    case K_YES: take_snapshot(); frozen = 0; break;
    case K_LEFT: start_restore(); break;
    case K_RIGHT: frozen = !frozen; break;
    case K_UP:
    case K_DOWN:
        if (page == 2 && (style == 1 || style >= 3)) {  /* the pairs: the track before or after */
            watch = (chosen() + (key == K_UP ? MR_TRACKS - 1 : 1)) % MR_TRACKS;
            if (style >= 3)             /* the four pairs follow the chosen track */
                style = (chosen() & 7) < 4 ? 3 : 4;
        } else if (key == K_UP && page > 0)
            page--;
        else if (key == K_DOWN && page < 2)
            page++;
        break;
    case K_REC: if (page == 2 && style == 0) setting = !setting; break;
    case K_PUSH_A: roll_dice(); break;
    case K_NO: close_page(); break;
    case K_PAGE: if (page == 2) style = next_style[style], setting = 0; break;
    default: break;
    }
    return 1;
}

static u8 bump(u8 v, s32 d, s32 hi)
{
    s32 n = (s32)v + d;
    return (u8)(n < 0 ? 0 : n > hi ? hi : n);
}

/* LEVEL/DATA on the pairs: track t gets one trig more (dir 1) at a random empty step, or one fewer (dir -1)
 * at a random trig. It is a chaos change, so LEFT and STOP return it, and ORDER may too. Steps KEEP's BEAT
 * protects, steps with more than a plain trig, empty steps KEEP's TRIGS protects (for a new trig) and trigs
 * with parameter locks (removing one would clear its locks) are left alone. An added trig takes the snapshot's fields where the snapshot had one, else the track's. */
static void retrig(s32 t, s32 dir)
{
    s32 s, len, n = 0, pick;
    u32 trk;
    const u8 *d;
    int beat = set.keep == MR_KEEP_BEAT || set.keep == MR_KEEP_BOTH;
    int keep_empty = set.keep == MR_KEEP_TRIGS || set.keep == MR_KEEP_BOTH;
    if (!snap_pattern)
        take_snapshot();
    trk = track_handle(t);
    if (restoring || !ours(t, trk))
        return;
    d = tdata(trk);
    len = track_length(trk);
    for (pick = -1; pick < 1; pick++) {     /* count the candidates, then take the chosen one */
        s32 k = pick < 0 ? 0 : (s32)(mutret_rand(&rng) % (u32)n);
        if (pick == 0 && n == 0)
            return;
        for (s = 0; s < len; s++) {
            int on = (((const u16 *)(d + D_FLAGS))[s] & F_TRIG) != 0;
            mutret_step cur, out;
            if (!plain(d, s) || (beat && (s & 3) == 0) || on != (dir < 0)
                || (dir > 0 && keep_empty && !snap[t][s].on) || (dir < 0 && step_locked(d, t, s)))
                continue;
            if (pick < 0) {
                n++;
                continue;
            }
            if (k-- > 0)
                continue;
            read_step(d, s, &cur);
            if (dir > 0 && snap[t][s].on)
                out = snap[t][s];
            else
                out.on = dir > 0, out.note = out.vel = out.len = -1, out.micro = 0;
            write_step(trk, s, &cur, &out);
            written[t][s] = mutret_same(&out, &snap[t][s]) ? 0 : check(&out);
            flash[t][s] = FLASH_TICKS;
            return;
        }
    }
}

int mutret_enc(void *brain, void *ev)       /* ev_enc */
{
    s32 enc = *(s32 *)((u8 *)ev + 12), dv = *(s32 *)((u8 *)ev + 16);
    s32 one = dv > 0 ? 1 : dv < 0 ? -1 : 0;
    (void)brain;
    if (!mutret_open)
        return 0;
    if (page == 2 && (style == 1 || style >= 3) && enc == ENC_LEVEL && !trk_held) {    /* the pairs: its trig count */
        if (one)                        /* a turn event a trig (digiemu: one detent, dv of 4 or more) */
            retrig(chosen(), one);
        return 1;
    }
    if (page == 2 && enc == ENC_LEVEL) {    /* VIEW: the chosen track's share of AMOUNT; TRK + it on the pairs */
        s32 t = watch >= 0 ? watch : active_track();
        if (t >= 0)
            pct[t] = bump(pct[t], dv, 100);
        return 1;
    }
    if (page != 1) {                    /* CHAOS, and VIEW plays the same knobs */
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

void mutret_select(void **payload)          /* YES on SETTINGS > MUTATE */
{
    init_once();
    mutret_open = 1;
    page = 0;
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

void mutret_change(void **payload, int unused, int delta)
{
    (void)unused; (void)delta;
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

void mutret_rowdraw(void *a, void *b, void *bmp, int x, int y)
{
    (void)a; (void)b;
    TEXTF(bmp, FONT5, x + 58, y, -1, "%s", !snap_pattern ? "OFF" : frozen ? "FRZ" : "ON");
}
