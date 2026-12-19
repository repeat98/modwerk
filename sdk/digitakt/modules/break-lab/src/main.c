/* SPDX-License-Identifier: GPL-3.0-or-later */
/* BREAK_LAB for the Digitakt mk1 (OS 1.54).
 *
 * Sequenced slices of a track's sample: each trig on the steps the musician picks (FX steps: by hand, by
 * chance, euclidean or at random) starts on a slice, in order, backwards or at random, with a chance,
 * a reverse chance and a random tuning. While the pattern plays, each such step gets its slice as a STRT
 * lock (and LEN, PLAY, TUNE locks) a few steps before it plays and the locks are taken back two steps
 * after, from the UI task (ev_tick). So the module keeps no clock: it follows the tempo, each track's speed
 * and length, and swing (docs/module-guides/sequencing.md). It never changes a step's trig, note or other
 * step data, and a lock of the musician's own always wins.
 *
 * Addresses: sdk/digitakt/research/pattern-write.md and playhead.md; lock slots and the sound's values were
 * measured in digiemu (TESTING.md). */
#include "steps.h"

typedef signed char s8;
typedef unsigned char u8;
typedef unsigned short u16;
typedef int s32;
typedef unsigned int u32;

typedef u32 (*fn0_t)(void);
typedef u32 (*fn1_t)(u32);
typedef u32 (*fn2_t)(u32, u32);
typedef s32 (*set_t)(u32 trk, s32 step, s32 v);
typedef s32 (*mask_t)(u32 trk, s32 step, s32 mask, s32 on);
typedef void (*fill_t)(void *bmp, s32 x0, s32 y0, s32 x1, s32 y1, s32 colour);
typedef void (*text_t)(void *bmp, const void *font, s32 x, s32 y, s32 maxlen, const char *fmt, ...);

#define APP        ((fn0_t)0x40138882)
#define TSTATE     ((fn1_t)0x40014d86)   /* (app) -> the TrackState */
#define ACTIVE     ((fn1_t)0x4001d27e)   /* (TrackState) -> the active track, 0-15 */
#define SETACTIVE  ((fn2_t)0x4001d2ae)   /* (TrackState, t): makes track t active, as TRK + a trig key */
#define GRID_REC   (*(volatile u8 *)0x4208d680)    /* 1 while grid recording is on */
#define SEQ_PAGE   (*(volatile u32 *)0x4197c6bc)   /* the pattern page PAGE chose, 0-3 */
#define PATTERN    ((fn1_t)0x40015786)   /* (app) -> the pattern being edited */
#define PTRACK     ((fn2_t)0x40012a02)   /* (pattern, t) -> its track t */
#define EFFLEN     ((fn1_t)0x40024700)   /* (trk) -> the effective length */
#define FILLRECT   ((fill_t)0x400c1bce)  /* colour 0 clears, 1 sets, -1 inverts */
#define TEXTF      ((text_t)0x400c27a4)
#define FONT5      ((const void *)0x40200ebc)
#define INVALIDATE 0x400c9a3a
#define TEMPO      (*(volatile u32 *)0x4020df10)   /* the tempo in use (pattern or global), BPM x 120 */

/* The sequencer's per-track state (playhead.md). */
#define SEQ_RUNNING  ((volatile u32 *)0x4199ebbc)   /* u32[16]: 1 while the track runs */
#define SEQ_NOW      ((volatile u8 *)0x4199ec1c)    /* u8[16]: the step playing now */
#define SEQ_PLAYING  (*(volatile u32 *)0x4199ec2c)  /* the transport: 1 while playing */
#define SEQ_DATA     (*(volatile u32 *)0x4199ec38)  /* the playing pattern's data; track t at + t * 0x38f */
#define TRACK_SIZE   0x38f

/* Track data (pattern-write.md). */
#define D_FLAGS  0x000                  /* u16[64] */
#define D_VEL    0x080
#define D_LEN    0x0c0
#define D_MICRO  0x100
#define D_RLEN   0x140
#define D_RRATE  0x180
#define D_COND   0x200                  /* trig condition, -1 none */
#define D_NOTE   0x280
#define D_CHORD  0x2c0                  /* NOTE 2, 3, 4: s8[64] each, 64 + offset, -1 the track's */
#define D_TVEL   0x380
#define D_TLEN   0x381
#define D_TNOTE  0x384
#define D_TCHORD 0x385                  /* the track's NOTE 2-4, 64 = none */
#define F_TRIG   0x0001
#define F_OTHER  0x4800                 /* a trigless lock's bits: such a step is left alone */
#define F_RETRIG 0x8000

#define K_TRK    2
#define K_RECORD 9
#define K_PAGE   18
#define K_LEFT   16
#define K_RIGHT  17
#define ENC_LEVEL 9
#define K_PLAY   10
#define K_STOP   11
#define K_FUNC   1
#define K_YES    12
#define K_NO     13
#define K_UP     14
#define K_DOWN   15
#define K_TRIG1  24
#define K_PG_TRIG 19                    /* the page keys TRIG, SRC, FLTR, AMP, LFO: 19-23 */
#define K_PG_LFO  23
#define F_PRESS  1
#define F_FUNC   2

#define TRACKS   8                      /* the audio tracks: MIDI tracks have no sample */
#define STEPS    64
#define AHEAD    4                      /* steps locked before they play */
#define MIN_LEN  8                      /* shorter tracks are left alone: the window would wrap onto itself */
#define KEPT     8                      /* steps waiting to get their locks back, per track */
#define PRIME_TICKS 15                  /* after PLAY, ticks to wait for the transport before giving up */
#define HOLD_TICKS  30                  /* after YES, a second without locks: a save or a paste confirmed then sees none */
#define PAGES    5                      /* SLICE, SLICE 2, VIEW, LOCKS and TRACK */
#define SLICE    0
#define SLICE2   1                      /* SLICE's second page: CHNC, LEN, REV, PTCH */
#define VIEW     2
#define PLOCKS   3                      /* the chosen track's steps: their locks and one parameter's values */
#define TRACK    4                      /* everything the chosen track is set to, on one screen */
#define FIELDS   5                      /* the fields the arrows move between: track, page, run, row 1, row 2 */

enum { RUN_OFF, RUN_ON, RUN_FREEZE, RUN_MODES };
enum { SLC_OFF, SLC_ORDER, SLC_REV, SLC_RAND, SLC_MODES };

typedef struct {                        /* everything one track is set to */
    blab_row row[2];
    u16 steps;                          /* the FX steps switched on: bit i, step i + 1 of every 16 */
    u8 run;                             /* RUN_* */
    u8 slc;                             /* SLICE: SLC_* */
    u8 slc_n;                           /* slices 4 << slc_n: 4, 8, 16, 32 */
    u8 slc_rot;                         /* the slice step 1 starts on */
    u8 slc_div;                         /* steps per slice 1 << slc_div: 1, 2, 4, 8 */
    u8 slc_chnc;                        /* SLICE 2: the chance a trig is sliced, 0-100 % */
    u8 slc_len;                         /* 1: LEN locked to the slice's length (AUTO) */
    u8 slc_rev;                         /* the chance a slice plays backwards, 0-100 % */
    u8 slc_ptch;                        /* a slice's random tuning, up to this many semitones either way */
} cfg_t;

typedef struct {
    u32 pat;                            /* the pattern it belongs to */
    u8 step;
    u8 lk_set;                          /* SLICE wrote these of the step's locks: bit j, slc_slot[j] */
    u16 lk_orig[4], lk_w[4];            /* each lock as it was, and as SLICE wrote it */
} kept_t;

static cfg_t cfg[TRACKS];
static u32 trng[TRACKS];                /* each track draws its own random numbers, so FREEZE can repeat them */
static u32 hold_rng[TRACKS];
static u8 hold_ok[TRACKS];
static u16 gate[TRACKS][2];             /* the FX steps of the blocks of 16 being played, by block parity */
static u8 gate_blk[TRACKS][2];          /* which block each holds; 0xff none */
static kept_t kept[TRACKS][KEPT];
static u8 kept_n[TRACKS];
static u8 next[TRACKS];                 /* the next step to write; 0xff = from the playhead */
static u32 was_playing;
static s32 primed;                      /* PLAY pressed: ticks left to wait for the transport */
static s32 ready;

int blab_open;
static u8 stock_pop;                    /* FUNC + PAGE opened the stock length and scale menu over the page */
static s32 page;                        /* 0 SLICE, 1 SLICE 2, 2 VIEW, 3 LOCKS, 4 TRACK */
static s32 hand_k = -1;                 /* the slice a held trig and LEVEL set last, shown while held */
static u32 ticks;                       /* ev_tick calls, 30 a second: VIEW cycles its symbols */
static u32 hold_until;                  /* no locks until this tick: YES was pressed */
static s32 sel;                         /* the track the page shows */
static s32 last_act = -1;               /* the active track when last looked: the page follows it */
static s32 focus;                       /* 0 track, 1 page, 2 run, 3 row 1, 4 row 2 */
static s32 trk_held, func_held;
static u32 trig_held;                   /* VIEW in grid recording: trig keys held, handed to the OS */
static s32 edit_t = -1, edit_s = -1;    /* the step being edited there: BREAK_LAB leaves it alone */
static s32 repaint;
static u32 swallow[2];

/* LOCKS: the parameters its lane can show, each with its menu's letter and its lock slot (TRIG's NOTE,
 * VEL and LEN are step data: 250-252). The slots were measured in digiemu, a knob at a time. */
typedef struct { char menu; char name[5]; u8 slot; } lane_t;
#define LANE_NOTE 250
#define LANE_VEL  251
#define LANE_LEN  252
static const lane_t lanes[] = {
    { 'T', "NOTE", LANE_NOTE }, { 'T', "VEL", LANE_VEL }, { 'T', "LEN", LANE_LEN },
    { 'S', "TUNE", 17 }, { 'S', "PLAY", 18 }, { 'S', "BR", 19 }, { 'S', "SAMP", 20 },
    { 'S', "STRT", 21 }, { 'S', "LEN", 22 }, { 'S', "LOOP", 23 }, { 'S', "LEV", 24 },
    { 'F', "ATK", 29 }, { 'F', "DEC", 30 }, { 'F', "SUS", 31 }, { 'F', "REL", 32 },
    { 'F', "FREQ", 26 }, { 'F', "RESO", 27 }, { 'F', "TYPE", 25 }, { 'F', "ENV", 28 },
    { 'A', "ATK", 38 }, { 'A', "HOLD", 39 }, { 'A', "DEC", 40 }, { 'A', "OVER", 41 },
    { 'A', "DEL", 42 }, { 'A', "REV", 43 }, { 'A', "PAN", 44 }, { 'A', "VOL", 45 },
    { 'L', "SPD", 1 }, { 'L', "MULT", 2 }, { 'L', "FADE", 3 }, { 'L', "DEST", 4 },
    { 'L', "WAVE", 5 }, { 'L', "SPH", 6 }, { 'L', "MODE", 7 }, { 'L', "DEP", 8 },
};
#define LANES ((s32)(sizeof lanes / sizeof lanes[0]))
static s32 lane = 15;                   /* FLTR FREQ */
static char lane_buf[8];

static const char *lane_name(void)
{
    const lane_t *l = &lanes[lane];
    s32 i = 0, j = 0;
    lane_buf[i++] = l->menu;
    lane_buf[i++] = ' ';
    while (l->name[j] && i < 7)
        lane_buf[i++] = l->name[j++];
    lane_buf[i] = 0;
    return lane_buf;
}

/* ---- the pattern ---------------------------------------------------------------------------- */

static u8 *tdata(u32 trk)
{
    u32 (*get)(u32) = *(u32 (**)(u32))(*(u32 *)trk + 40);
    return (u8 *)get(trk);
}

/* Parameter locks live after the sixteen tracks' data: per track 0x1b35 bytes, 108 for each of 64 steps
 * (53 locked values, u16 each, 0xffxx for none, then how many are set) and 53 summary bytes. Measured in
 * digiemu (TESTING.md), as the slot of each knob. */
#define LOCKS        0x38f0
#define LOCK_TRACK   0x1b35
#define LOCK_STEP    0x6c
#define LOCK_COUNT   0x6a
#define LOCK_SLOTS   53
#define LOCK_SUM     (64 * LOCK_STEP)   /* per slot, how many steps of the track lock it */
#define SLOT_STRT    21                 /* SRC knob E: STRT, the value x 256 (0.25 is 64, 7.75 is 1984) */
#define STRT_END     (120 * 256)        /* the sample's end: slices divide 0-120 */
#define LOCK_NONE    0xff00
#define SLOT_TUNE    17                 /* SRC knob A: TUNE, (64 + semitones) x 256 */
#define SLOT_PLAY    18                 /* SRC knob B: PLAY x 256: 0 REV, 1 REV.L, 2 FWD.L, 3 FWD */
#define SLOT_LEN     22                 /* SRC knob F: LEN, coded as STRT */
enum { LK_STRT, LK_LEN, LK_PLAY, LK_TUNE, LKS };
static const u8 slc_slot[LKS] = { SLOT_STRT, SLOT_LEN, SLOT_PLAY, SLOT_TUNE };

/* The sound's own values, where a step without a lock gets them (the SRC knobs' u16s follow the lock
 * slots: + 0x14 + 2 x slot). Measured in digiemu. */
#define KIT          (*(u8 *volatile *)0x4199ec44)   /* the UI kit, track t's sound at + 0x20 + 0xa2 t (core 4.4's fw_kit) */
#define SND_SLOT     0x3c               /* the sound's sample slot, in the high byte */
#define SND_TUNE     0x36
#define SND_PLAY     0x38
#define SND_STRT     0x3e               /* the sound's STRT, coded as its lock (SRC knob E follows SMP) */

static u16 snd_get(s32 t, u32 off)
{
    u8 *kit = KIT;
    return kit ? *(const u16 *)(kit + 0x20 + 0xa2 * (u32)t + off) : 0;
}

static u8 *lock_track(u32 pat, s32 t)
{
    return tdata(PTRACK(pat, 0)) + LOCKS + (u32)t * LOCK_TRACK;
}

static u16 lock_get(u32 pat, s32 t, s32 s, s32 slot)
{
    const u8 *v = lock_track(pat, t) + (u32)s * LOCK_STEP + (u32)slot * 2;
    return (u16)(v[0] << 8 | v[1]);
}

/* A lock written as the OS writes it, measured in digiemu: the value, the step's count of locks and the
 * track's count of steps locking the slot. */
static void lock_put(u32 pat, s32 t, s32 s, s32 slot, u16 val)
{
    u8 *tr = lock_track(pat, t), *row = tr + (u32)s * LOCK_STEP, *v = row + slot * 2;
    s32 was = v[0] != 0xff, now = (val >> 8) != 0xff, d = now - was;
    u16 n = (u16)(row[LOCK_COUNT] << 8 | row[LOCK_COUNT + 1]);
    v[0] = (u8)(val >> 8);
    v[1] = (u8)val;
    if (!d)
        return;
    n = (u16)(n + d);
    row[LOCK_COUNT] = (u8)(n >> 8);
    row[LOCK_COUNT + 1] = (u8)n;
    tr[LOCK_SUM + slot] = (u8)(tr[LOCK_SUM + slot] + d);
}

static u16 slice_value(s32 k, s32 n)
{
    return (u16)(k * (STRT_END / n));
}

static s32 track_length(u32 trk)
{
    s32 n = (s32)EFFLEN(trk);
    return n < 1 ? 1 : n > STEPS ? STEPS : n;
}

static s32 active_track(void)
{
    s32 t = (s32)ACTIVE(TSTATE(APP()));
    return t < 0 || t > 15 ? -1 : t;
}


static void copy_bytes(void *to, const void *from, u32 n)
{
    volatile u8 *a = (volatile u8 *)to;  /* volatile: GCC would make the loop a call to memcpy */
    const volatile u8 *b = (const volatile u8 *)from;
    while (n--)
        *a++ = *b++;
}

/* The step's locks back as they were, unless the musician changed them since. */
static void give_back(s32 t, const kept_t *e)
{
    s32 j;
    for (j = 0; j < LKS; j++)           /* the locks back, unless the musician locked them since */
        if (((e->lk_set >> j) & 1) && lock_get(e->pat, t, e->step, slc_slot[j]) == e->lk_w[j])
            lock_put(e->pat, t, e->step, slc_slot[j], e->lk_orig[j]);
}

static void kept_move(kept_t *to, const kept_t *from)
{
    to->pat = from->pat;
    to->step = from->step;
    copy_bytes(to->lk_orig, from->lk_orig, sizeof to->lk_orig);
    copy_bytes(to->lk_w, from->lk_w, sizeof to->lk_w);
    to->lk_set = from->lk_set;
}

static void give_back_oldest(s32 t)
{
    s32 i;
    if (!kept_n[t])
        return;
    give_back(t, &kept[t][0]);
    for (i = 1; i < kept_n[t]; i++)
        kept_move(&kept[t][i - 1], &kept[t][i]);
    kept_n[t]--;
}

static void give_back_all(s32 t)
{
    while (kept_n[t])
        give_back_oldest(t);
}

static void reset_tracks(void);

/* FUNC or YES pressed: every lock back before the OS acts on the key. Copy, paste, clear and save all start
 * with FUNC or end with YES, so they see the pattern as the musician made it. */
static void hand_back(void)
{
    s32 t;
    for (t = 0; t < TRACKS; t++)
        give_back_all(t);
    reset_tracks();                     /* the window starts again from the playhead */
}

/* Step s of track t with its own locks, and no longer ours: the musician edits the step as they made it,
 * and that edit stays. */
static void restore_step(s32 t, s32 s)
{
    s32 i, j;
    for (i = 0; i < kept_n[t]; i++)
        if (kept[t][i].step == s)
            break;
    if (i == kept_n[t])
        return;
    give_back(t, &kept[t][i]);
    for (j = i + 1; j < kept_n[t]; j++)
        kept_move(&kept[t][j - 1], &kept[t][j]);
    kept_n[t]--;
}


/* The steps of a block of 16 from step b that hold a trig of their own. */
static u32 block_trigs(const u8 *d, s32 b, s32 len)
{
    u32 bits = 0;
    s32 i;
    for (i = 0; i < 16 && b + i < len; i++) {
        u16 f = ((const u16 *)(d + D_FLAGS))[b + i];
        if ((f & F_TRIG) && !(f & F_OTHER))
            bits |= 1u << i;
    }
    return bits;
}

static int track_on(s32 t)
{
    return cfg[t].run != RUN_OFF;
}

/* One of SLICE's locks on step s, kept to be taken back; a lock of the musician's own there stays. */
static void slc_lock(kept_t *e, u32 pat, s32 t, s32 s, s32 j, u16 v)
{
    u16 was = lock_get(pat, t, s, slc_slot[j]);
    if (j != LK_STRT && (was >> 8) != 0xff)
        return;
    e->lk_orig[j] = was;
    e->lk_w[j] = v;
    e->lk_set |= (u8)(1u << j);
    lock_put(pat, t, s, slc_slot[j], v);
}

/* Step s of track t, a few steps before it plays: its slice as locks, keeping the locks it had to give back. */
static void process(s32 t, u32 pat, u32 trk, s32 s, s32 len)
{
    const cfg_t *c = &cfg[t];
    const u8 *d = tdata(trk);
    u16 f = ((const u16 *)(d + D_FLAGS))[s];
    kept_t *e;
    s32 blk = s >> 4, par = blk & 1, n, i, k, rev;
    if (s == 0) {                       /* a new pass: FREEZE plays the last one again */
        if (c->run == RUN_FREEZE && hold_ok[t])
            trng[t] = hold_rng[t];
        else {
            hold_rng[t] = trng[t];
            hold_ok[t] = 1;
        }
    }
    if ((s & 15) == 0 || gate_blk[t][par] != blk) {
        gate[t][par] = (u16)blab_block_gate(c->row, c->steps, block_trigs(d, s & ~15, len), &trng[t]);
        gate_blk[t][par] = (u8)blk;
    }
    if (c->slc == SLC_OFF || !(f & F_TRIG) || (f & F_OTHER))
        return;                         /* only a trig of the track's own gets a slice */
    if (!((gate[t][par] >> (s & 15)) & 1))
        return;                         /* not an FX step this time: it plays as it is */
    if (t == edit_t && s == edit_s)
        return;                         /* the musician is editing it */
    if ((lock_get(pat, t, s, SLOT_STRT) >> 8) != 0xff)
        return;                         /* a STRT lock of the musician's own wins */
    if (c->slc_chnc < 100 && blab_rand(&trng[t]) % 100 >= c->slc_chnc)
        return;                         /* CHNC: this time the trig plays as it is */
    if (kept_n[t] >= KEPT)
        give_back_oldest(t);
    e = &kept[t][kept_n[t]];
    e->pat = pat;
    e->step = (u8)s;
    e->lk_set = 0;
    n = 4 << c->slc_n;                  /* the slice this step starts on, as a STRT lock */
    i = s >> c->slc_div;
    if (c->slc == SLC_ORDER)
        k = (i + c->slc_rot) % n;
    else if (c->slc == SLC_REV)
        k = (n - 1 - i % n + c->slc_rot) % n;
    else
        k = (s32)(blab_rand(&trng[t]) % (u32)n);
    slc_lock(e, pat, t, s, LK_STRT, slice_value(k, n));
    rev = c->slc_rev && blab_rand(&trng[t]) % 100 < c->slc_rev;
    if (c->slc_len || rev)              /* the slice's own length: it ends where the next begins */
        slc_lock(e, pat, t, s, LK_LEN, (u16)(STRT_END / n));
    if (rev) {                          /* backwards: FWD to REV, FWD.L to REV.L */
        s32 pm = snd_get(t, SND_PLAY) >> 8;
        if (pm >= 2)
            slc_lock(e, pat, t, s, LK_PLAY, (u16)((3 - pm) << 8));
    }
    if (c->slc_ptch) {                  /* a random tuning, whole semitones from the sound's */
        s32 off = (s32)(blab_rand(&trng[t]) % (u32)(2 * c->slc_ptch + 1)) - c->slc_ptch;
        s32 tu = (s32)snd_get(t, SND_TUNE) + off * 256;
        if (off)
            slc_lock(e, pat, t, s, LK_TUNE, (u16)(tu < 40 * 256 ? 40 * 256 : tu > 88 * 256 ? 88 * 256 : tu));
    }
    if (e->lk_set)
        kept_n[t]++;
}

/* The pattern being edited is the one playing (or, stopped, the one shown). */
static int ours(s32 t, u32 trk)
{
    return !SEQ_PLAYING || (u32)tdata(trk) == SEQ_DATA + (u32)t * TRACK_SIZE;
}

static void reset_tracks(void)
{
    s32 t;
    for (t = 0; t < TRACKS; t++) {
        next[t] = 0xff;
        gate_blk[t][0] = gate_blk[t][1] = 0xff;
    }
}

/* Locks the steps from the playhead up to AHEAD steps past it. */
static void run_ahead(s32 t, u32 pat, u32 trk, s32 now, s32 len)
{
    s32 guard = AHEAD + 1, dist = next[t] == 0xff ? 0 : (next[t] - now + len) % len;
    if (dist == 0 || dist > AHEAD + 1 || next[t] >= len)
        next[t] = (u8)((now + 1) % len);
    while (guard-- > 0) {
        s32 s = next[t];
        dist = (s - now + len) % len;
        if (dist == 0 || dist > AHEAD)
            break;
        process(t, pat, trk, s, len);
        next[t] = (u8)((s + 1) % len);
    }
}

static void follow(void)
{
    u32 pat = PATTERN(APP());
    s32 t;
    for (t = 0; t < TRACKS; t++) {
        u32 trk;
        s32 len, now;
        if (kept_n[t] && kept[t][0].pat != pat)
            give_back_all(t);           /* another pattern: the old one gets its locks back */
        if (!track_on(t) || !SEQ_RUNNING[t]) {
            give_back_all(t);
            next[t] = 0xff;
            continue;
        }
        trk = PTRACK(pat, (u32)t);
        len = track_length(trk);
        if (!ours(t, trk) || len < MIN_LEN) {
            give_back_all(t);
            next[t] = 0xff;
            continue;
        }
        now = SEQ_NOW[t];
        if (now >= len)
            continue;
        while (kept_n[t]) {             /* played: two steps behind, and not in the window ahead */
            s32 behind = (now - kept[t][0].step + len) % len;
            if (behind < 2 || behind >= len - AHEAD)
                break;
            give_back_oldest(t);
        }
        run_ahead(t, pat, trk, now, len);
    }
}

/* PLAY pressed while stopped: the first steps are locked before the transport starts. */
static void prime(void)
{
    u32 pat = PATTERN(APP());
    s32 t;
    reset_tracks();
    for (t = 0; t < TRACKS; t++) {
        u32 trk;
        s32 len, now;
        if (!track_on(t))
            continue;
        trk = PTRACK(pat, (u32)t);
        len = track_length(trk);
        if (len < MIN_LEN)
            continue;
        now = SEQ_NOW[t] < len ? SEQ_NOW[t] : 0;
        next[t] = (u8)now;              /* the step that plays first is written too */
        run_ahead(t, pat, trk, (now + len - 1) % len, len);
    }
    primed = PRIME_TICKS;
}

void blab_tick(u8 *ctrl)                 /* ev_tick */
{
    u32 playing = SEQ_PLAYING;
    s32 t;
    if (playing) {
        if (!was_playing && !primed)
            reset_tracks();             /* started without the PLAY key (MIDI): from the playhead */
        primed = 0;
        if (!func_held && (s32)(hold_until - ticks) <= 0)
            follow();                   /* while FUNC is held, or just after YES, nothing is locked */
    } else if (primed) {
        primed--;                       /* PLAY pressed: the transport starts at a later tick */
    } else {
        for (t = 0; t < TRACKS; t++)    /* stopped: every lock as it was */
            give_back_all(t);
    }
    was_playing = playing;
    ticks++;
    if (blab_open || repaint) {
        repaint = 0;
        ctrl[0x20] = 1;
    }
}

/* ---- the page ----------------------------------------------------------------------------------
 * The screen is 128 x 64; FILLRECT and TEXTF count y up from the bottom. These helpers take y down from
 * the top, as the layout is drawn. */

static const char *const page_name[PAGES] = { "SLICE", "SLICE2", "VIEW", "LOCKS", "TRACK" };
static const char *const slc_name[SLC_MODES] = { "OFF", "ORDER", "REV", "RAND" };
static const char *const run_name[RUN_MODES] = { "OFF", "RUN", "FREEZE" };
static const char *const filt_mark[BLAB_FILTERS] = { "", " T", " O", " E" };
static const char *const filt_name[BLAB_FILTERS] = { "", "TRIG", "ODD", "EVEN" };
static const s32 page_knobs[PAGES] = { 4, 4, 1, 1, 1 };
static const char *const label[PAGES][5] = {
    { "MODE", "SLCS", "ROT", "DIV", "" },
    { "CHNC", "LEN", "REV", "PTCH", "" },
    { "", "", "", "", "" },
    { "", "", "", "", "" },
    { "", "", "", "", "" },
};

#define TY(top) (59 - (top))            /* TEXTF's y for text whose top row is top */

static void box(void *b, s32 x0, s32 y0, s32 x1, s32 y1, s32 c)
{
    FILLRECT(b, x0, 63 - y1, x1, 63 - y0, c);
}

static void frame(void *b, s32 x0, s32 y0, s32 x1, s32 y1)
{
    box(b, x0, y0, x1, y0, 1);
    box(b, x0, y1, x1, y1, 1);
    box(b, x0, y0, x0, y1, 1);
    box(b, x1, y0, x1, y1, 1);
}

/* 3 x 4 figures for the step numbers, a row of three bits each, top first. */
static const u16 tiny_glyph[10] = { 0x56a, 0xc97, 0xee7, 0xecf, 0xb79, 0xf8f, 0x9ef, 0xe52, 0xfef, 0xf79 };

static void tiny(void *b, s32 x, s32 top, s32 n, s32 c)
{
    char dig[2];
    s32 k = 0, i, r, col;
    if (n >= 10)
        dig[k++] = (char)(n / 10);
    dig[k++] = (char)(n % 10);
    for (i = 0; i < k; i++, x += 4)
        for (r = 0; r < 4; r++)
            for (col = 0; col < 3; col++)
                if ((tiny_glyph[(s32)dig[i]] >> (9 - r * 3 + 2 - col)) & 1)
                    box(b, x + col, top + r, x + col, top + r, c);
}

/* The stock metronome, 7 x 6. */
static const u8 metronome[6] = { 0x09, 0x16, 0x14, 0x2a, 0x22, 0x7f };

static void draw_metronome(void *b, s32 x, s32 top)
{
    s32 r, col;
    for (r = 0; r < 6; r++)
        for (col = 0; col < 7; col++)
            if ((metronome[r] >> (6 - col)) & 1)
                box(b, x + col, top + r, x + col, top + r, 1);
}

static void cell(void *bmp, const cfg_t *c, s32 i, s32 x, s32 y)
{
    const char *str = 0;
    s32 n = -1000;
    switch (page * 8 + i) {
    case 0: str = slc_name[c->slc]; break;
    case 1: n = 4 << c->slc_n; break;
    case 2: n = c->slc_rot + 1; break;
    case 3: n = 1 << c->slc_div; break;
    case 8: n = c->slc_chnc; break;
    case 9: str = c->slc_len ? "AUTO" : "OFF"; break;
    case 10: n = c->slc_rev; break;
    case 11: n = c->slc_ptch; break;
    }
    if (str)
        TEXTF(bmp, FONT5, x, y, -1, "%s", str);
    else if (n != -1000)
        TEXTF(bmp, FONT5, x, y, -1, page == SLICE2 && (i == 0 || i == 2) ? "%d%%"
                                    : page == SLICE2 && i == 3 && n ? "+-%d" : "%d", n);
}

/* The steps of track t that hold a trig of their own. */
static void own_trigs(s32 t, const u8 *d, s32 len, u32 *bits)
{
    s32 s;
    (void)t;
    bits[0] = bits[1] = 0;
    for (s = 0; s < len; s++) {
        u16 f = ((const u16 *)(d + D_FLAGS))[s];
        if ((f & F_TRIG) && !(f & F_OTHER))
            bits[s >> 5] |= 1u << (s & 31);
    }
}

static int bit_at(const u32 *bits, s32 s)
{
    return (bits[s >> 5] >> (s & 31)) & 1;
}

static void row_info(void *bmp, const cfg_t *c, s32 r, s32 top)
{
    const blab_row *w = &c->row[r];
    s32 n = c->row[1].mode == BLAB_ROW_LINK ? 16 : 8;
    if (r == 1 && w->mode == BLAB_ROW_LINK) {
        TEXTF(bmp, FONT5, 99, TY(top + 1), -1, "LINK");
        return;
    }
    if (w->mode == BLAB_ROW_EUC && w->rot % n)
        TEXTF(bmp, FONT5, 99, TY(top + 1), -1, "EUC>%d", w->rot % n);
    else
        TEXTF(bmp, FONT5, 99, TY(top + 1), -1, "%s", blab_row_name[w->mode]);
    switch (w->mode) {
    case BLAB_ROW_MAN: TEXTF(bmp, FONT5, 99, TY(top + 8), -1, "%s", filt_name[w->filt]); break;
    case BLAB_ROW_PRB: TEXTF(bmp, FONT5, 99, TY(top + 8), -1, "%d%%%s", w->prb, filt_mark[w->filt]); break;
    case BLAB_ROW_EUC: TEXTF(bmp, FONT5, 99, TY(top + 8), -1, "%d/%d%s", w->euc > n ? n : w->euc, n, filt_mark[w->filt]); break;
    case BLAB_ROW_RND: TEXTF(bmp, FONT5, 99, TY(top + 8), -1, "%d/%d%s", w->rnd > n ? n : w->rnd, n, filt_mark[w->filt]); break;
    }
}

/* ---- VIEW: every track of one bank at a glance -----------------------------------------------------
 * A row for each of T1-T8 (or M1-M8, the bank of the chosen track), the sixteen steps its playhead is in:
 * a dot an empty step, a block a trig, a hollow block a trig with parameter locks, two bars and a dot a
 * trigless lock. The playing step is inverted. On the right the step playing now and the track's length;
 * at the bottom the master length, a bar with a mark for every 16 steps that fills as the pattern plays.
 * Above each step of the chosen track, a symbol for the menu it locks a parameter in; a step that locks
 * in several menus shows them in turn. UP, DOWN and LEVEL choose the track. */

#define P_MLEN       0x1ec54            /* the pattern's master length, u16; 1 = INF */
#define P_SCALE      0x1ec59            /* 1 per track, 0 per pattern */
#define SEQ_MASTER   (*(volatile u16 *)0x4199ebb8)   /* the master step, wrapping at the master length */

enum { M_LFO, M_SRC, M_TRIG, M_FLTR, M_AMP, MENUS };
#define M_NONE 0xff
/* The menu each lock slot belongs to, the same on audio and MIDI tracks (digiemu, TESTING.md): LFO 1-8,
 * SRC 17-24, FLTR 25-32, AMP 38-45. The other slots no knob reached; they light nothing. */
static u8 slot_menu(s32 i)
{
    return i >= 1 && i <= 8 ? M_LFO : i >= 17 && i <= 24 ? M_SRC : i >= 25 && i <= 32 ? M_FLTR
         : i >= 38 && i <= 45 ? M_AMP : M_NONE;
}

static const u8 menu_icon[MENUS][7] = {   /* 4 x 7, a row each, top first, the left pixel the high bit */
    { 0x0, 0xe, 0xa, 0xa, 0xa, 0xa, 0xb },   /* LFO: a square wave */
    { 0x0, 0x6, 0x9, 0x9, 0x6, 0x2, 0x1 },   /* SRC: a magnifier */
    { 0x0, 0x3, 0x2, 0x2, 0xe, 0xe, 0x0 },   /* TRIG: a note */
    { 0x0, 0x2, 0xf, 0x2, 0x4, 0xf, 0x4 },   /* FLTR: two sliders */
    { 0x8, 0xc, 0xe, 0xf, 0xe, 0xc, 0x8 },   /* AMP: a triangle */
};

static void menu_symbol(void *b, s32 x, u32 menus)   /* one of the menus, in turn every half second */
{
    s32 n = 0, k, i, r, col;
    for (i = 0; i < MENUS; i++)
        n += (menus >> i) & 1;
    if (!n)
        return;
    k = (s32)(ticks / 15 % (u32)n);
    for (i = 0; i < MENUS; i++)
        if (((menus >> i) & 1) && k-- == 0)
            break;
    for (r = 0; r < 7; r++)
        for (col = 0; col < 4; col++)
            if ((menu_icon[i][r] >> (3 - col)) & 1)
                box(b, x + col, 1 + r, x + col, 1 + r, 1);
}

/* 3 x 4 letters: T, M, '/', '-', I, N, F, S, A, L (tiny() draws the figures). */
static const u16 tiny_letter[10] = { 0xe92, 0xbed, 0x294, 0x1c0, 0xe97, 0xd6d, 0xf34, 0x70e, 0x57d, 0x927 };

static void tiny_ch(void *b, s32 x, s32 top, s32 g, s32 c)
{
    s32 r, col;
    for (r = 0; r < 4; r++)
        for (col = 0; col < 3; col++)
            if ((tiny_letter[g] >> (9 - r * 3 + 2 - col)) & 1)
                box(b, x + col, top + r, x + col, top + r, c);
}

static void tiny2(void *b, s32 x, s32 top, s32 n, s32 c)   /* two figures, 0-99 */
{
    tiny(b, x, top, n / 10 % 10, c);
    tiny(b, x + 4, top, n % 10, c);
}

static void rec_mark(void *b, s32 x)    /* REC and the page the trig keys edit, such as 1/2 */
{
    s32 pages = (track_length(PTRACK(PATTERN(APP()), (u32)sel)) + 15) >> 4;
    TEXTF(b, FONT5, x, TY(2), -1, "REC");
    tiny(b, 116, 3, (s32)(SEQ_PAGE & 3) + 1, 1);
    tiny_ch(b, 120, 3, 2, 1);
    tiny(b, 124, 3, pages, 1);
}

static const u8 *lock_row(const u8 *d0, s32 t, s32 s)
{
    return d0 + LOCKS + (u32)t * LOCK_TRACK + (u32)s * LOCK_STEP;
}

static int step_locked(const u8 *d0, s32 t, s32 s)
{
    const u8 *l = lock_row(d0, t, s) + LOCK_COUNT;
    return l[0] | l[1];
}

/* The menus step s of track t locks, a bit each. NOTE, VEL and LEN of a trig count for TRIG. */
static u32 step_menus(const u8 *d0, s32 t, s32 s)
{
    const u8 *l = lock_row(d0, t, s), *d = d0 + (u32)t * TRACK_SIZE;
    u32 m = 0;
    s32 i;
    if (step_locked(d0, t, s))
        for (i = 0; i < LOCK_SLOTS; i++)
            if (l[i * 2] != 0xff && slot_menu(i) != M_NONE)
                m |= 1u << slot_menu(i);
    if ((((const u16 *)(d + D_FLAGS))[s] & (F_TRIG | F_OTHER))
        && ((s8)d[D_NOTE + s] != -1 || (s8)d[D_VEL + s] != -1 || (s8)d[D_LEN + s] != -1))
        m |= 1u << M_TRIG;              /* an empty step keeps stale values: only a trig's count */
    return m;
}

static s32 view_now(s32 t, s32 len)    /* the step track t plays, or -1 */
{
    return SEQ_PLAYING && SEQ_RUNNING[t] && SEQ_NOW[t] < len ? SEQ_NOW[t] : -1;
}

static void view_cell(void *bmp, const u8 *d, s32 s, int trig, int lock, s32 x, s32 y, s32 c)
{
    u16 f = ((const u16 *)(d + D_FLAGS))[s];
    if (f & F_OTHER) {                  /* a trigless lock */
        box(bmp, x, y, x, y + 3, c);
        box(bmp, x + 3, y, x + 3, y + 3, c);
        box(bmp, x + 1, y + 2, x + 2, y + 2, c);
    } else if (trig && lock) {          /* hollow, open below */
        box(bmp, x, y, x + 3, y, c);
        box(bmp, x, y, x, y + 3, c);
        box(bmp, x + 3, y, x + 3, y + 3, c);
    } else if (trig)
        box(bmp, x, y, x + 3, y + 3, c);
    else
        box(bmp, x + 1, y + 2, x + 2, y + 2, c);
}

static s32 slice_playing(s32 t);

static void view_draw(void *bmp)
{
    u32 pat = PATTERN(APP());
    const u8 *d0 = tdata(PTRACK(pat, 0));
    s32 bank = sel & 8, r, i, x;
    FILLRECT(bmp, 0, 0, 127, 63, 0);

    /* the rows */
    for (r = 0; r < 8; r++) {
        s32 t = bank + r, top = 11 + r * 6;
        u32 trk = PTRACK(pat, (u32)t), bits[2];
        const u8 *d = tdata(trk);
        s32 len = track_length(trk), now = view_now(t, len), blk = GRID_REC ? (s32)(SEQ_PAGE & 3)
                                                                     : now < 0 ? 0 : now >> 4;
        u32 slm = 0;
        own_trigs(t, d, len, bits);
        if (track_on(t) && cfg[t].slc != SLC_OFF) {   /* the trigs that get a slice: a line under each */
            u32 trigs = (bits[blk >> 1] >> ((blk & 1) * 16)) & 0xffff;
            slm = trigs & (now >= 0 && gate_blk[t][blk & 1] == blk ? gate[t][blk & 1]
                                                                    : blab_block_allowed(cfg[t].row, cfg[t].steps, trigs));
        }
        tiny_ch(bmp, 1, top + 1, bank ? 1 : 0, 1);
        tiny(bmp, 5, top + 1, r + 1, 1);
        for (i = 0; i < 16; i++) {
            s32 s = blk * 16 + i;
            x = 12 + i * 5 + (i >> 2) * 2;
            if (s >= len)
                continue;
            view_cell(bmp, d, s, bit_at(bits, s), step_locked(d0, t, s), x, top + 1, 1);
            if ((slm >> i) & 1)
                box(bmp, x, top + 5, x + 3, top + 5, 1);
            if (s == now)
                box(bmp, x - 1, top, x + 4, top + 5, -1);
        }
        if (now >= 0) tiny2(bmp, 104, top + 1, now + 1, 1); else { tiny_ch(bmp, 104, top + 1, 3, 1); tiny_ch(bmp, 108, top + 1, 3, 1); }
        tiny_ch(bmp, 112, top + 1, 2, 1);
        tiny2(bmp, 116, top + 1, len, 1);
        if (t == sel) {
            box(bmp, 0, top, 127, top + 5, -1);
            for (i = 0; i < 16 && blk * 16 + i < len; i++)   /* the header: what each step locks */
                menu_symbol(bmp, 12 + i * 5 + (i >> 2) * 2, step_menus(d0, t, blk * 16 + i));
        }
    }
    for (i = 1; i < 4; i++)             /* the bars between the groups of four */
        box(bmp, 12 + i * 22 - 2, 11, 12 + i * 22 - 2, 58, 1);
    box(bmp, 101, 10, 101, 63, 1);
    box(bmp, 10, 10, 10, 63, 1);

    /* the master length */
    {
        s32 per_track = d0[P_SCALE] == 1, ml = per_track ? (s32)((d0[P_MLEN] << 8) | d0[P_MLEN + 1])
                                                         : track_length(PTRACK(pat, 0));
        s32 pos = SEQ_PLAYING ? (s32)SEQ_MASTER : -1, x0 = 12, w = 86, k;
        box(bmp, 0, 59, 127, 59, 1);
        tiny_ch(bmp, 3, 60, 1, 1);
        if (ml <= 1) {                  /* INF */
            tiny_ch(bmp, 104, 60, 4, 1), tiny_ch(bmp, 108, 60, 5, 1), tiny_ch(bmp, 112, 60, 6, 1);
            if (pos >= 0)
                box(bmp, x0 + (pos % 16) * w / 16, 61, x0 + (pos % 16) * w / 16 + 4, 62, 1);
        } else {
            if (pos >= ml) pos %= ml;
            frame(bmp, x0, 60, x0 + w - 1, 63);
            if (pos >= 0)
                box(bmp, x0, 60, x0 + (pos + 1) * (w - 1) / ml, 63, 1);
            if (ml <= 256)
                for (k = 16; k < ml; k += 16)
                    box(bmp, x0 + k * (w - 1) / ml, 60, x0 + k * (w - 1) / ml, 63, -1);
            if (ml < 100 && pos >= 0) {     /* where the pattern is / its master length */
                tiny2(bmp, 104, 60, pos + 1, 1);
                tiny_ch(bmp, 112, 60, 2, 1);
                tiny2(bmp, 116, 60, ml, 1);
            } else {
                x = 104;
                if (ml >= 100) {
                    if (ml >= 1000)
                        tiny(bmp, x, 60, ml / 1000, 1), x += 4;
                    tiny(bmp, x, 60, ml / 100 % 10, 1);
                    x += 4;
                }
                tiny2(bmp, x, 60, ml % 100, 1);
            }
        }
    }

    /* the header: the track, the symbols above its steps (drawn with its row), P-LEN */
    TEXTF(bmp, FONT5, 1, TY(2), -1, "T%d", sel + 1);
    for (i = 1; i < 4; i++)
        box(bmp, 12 + i * 22 - 2, 1, 12 + i * 22 - 2, 8, 1);
    if (hand_k >= 0 && trig_held) {     /* LEVEL set a held step's slice */
        box(bmp, 99, 0, 127, 8, 0);
        TEXTF(bmp, FONT5, 100, TY(2), -1, "S%d/%d", hand_k + 1, 4 << cfg[sel].slc_n);
    } else if (GRID_REC)                /* grid recording: the trig keys edit this page of the chosen track */
        rec_mark(bmp, 100);
    else {                              /* the slice the chosen track plays, or the module's name */
        s32 k = slice_playing(sel), n = 4 << cfg[sel].slc_n;
        if (k >= 0)
            TEXTF(bmp, FONT5, 100, TY(2), -1, "S%d/%d", k + 1, n);
        else
            TEXTF(bmp, FONT5, 103, TY(2), -1, "LAB");
    }
    box(bmp, 0, 9, 127, 9, 1);
}

/* ---- SLICE: the sample and the steps that start in it --------------------------------------------
 * Left of the FX step rows, the track's sample as a waveform with a line at each slice, and below it the
 * sixteen steps on show, each with the slice it starts on: filled where SLICE sets it, framed where a STRT
 * lock of the musician's own does, a dash where RAND has yet to choose (SLICE's only while RUN is on). The
 * slice playing is inverted on the waveform from its trig to the next one; a held trig's slice too. */

#define SMP_TABLE    0x4031a3a0         /* per sample slot, 16 bytes: the PCM, its rate (u16 at + 4), frames (+ 8) */
#define WAVE_W       96
#define WAVE_TOP     31
#define WAVE_MID     37
#define WAVE_H       6

static u8 wave[WAVE_W];                 /* each column's peak, 0-WAVE_H */
static u32 wave_pcm, wave_len;          /* the sample drawn */
static s32 flash_v[8] = { -1, -1, -1, -1, -1, -1, -1, -1 };   /* the STRT of the trig playing, per track */

static int wave_load(s32 t)             /* the track's sample into wave[]: 0 when it has none */
{
    u8 *kit = KIT;
    u32 slot, pcm, len, c, i, step, peak, top = 1;
    const short *p;
    u8 raw[WAVE_W];
    if (!kit)
        return 0;
    slot = *(const u16 *)(kit + 0x20 + 0xa2 * (u32)t + SND_SLOT) >> 8;
    if (!slot || slot >= 128)
        return 0;
    pcm = *(const u32 *)(SMP_TABLE + slot * 16);
    len = *(const u32 *)(SMP_TABLE + slot * 16 + 8);
    if (!pcm || len < WAVE_W)
        return 0;
    if (pcm == wave_pcm && len == wave_len)
        return 1;
    p = (const short *)pcm;
    step = len / WAVE_W / 48 + 1;       /* at most some 48 frames looked at per column */
    for (c = 0; c < WAVE_W; c++) {
        u32 a = len / WAVE_W * c, b = c == WAVE_W - 1 ? len : len / WAVE_W * (c + 1);
        peak = 0;
        for (i = a; i < b; i += step) {
            s32 v = p[i];
            v = v < 0 ? -v : v;
            if ((u32)v > peak)
                peak = (u32)v;
        }
        raw[c] = (u8)(peak >> 7);       /* 0-255 */
        if (raw[c] > top)
            top = raw[c];
    }
    for (c = 0; c < WAVE_W; c++) {      /* the loudest column fills the height; a square root, so quiet */
        u32 q = (u32)raw[c] * WAVE_H * WAVE_H / top, h = 0;   /* hits still show */
        while ((h + 1) * (h + 1) <= q)
            h++;
        wave[c] = (u8)h;
    }
    wave_pcm = pcm;
    wave_len = len;
    return 1;
}

/* The slice track t plays now: the STRT of its last trig (a lock, or the sound's), while it plays; -1 when
 * it does not play. Updated while VIEW or SLICE is drawn. */
static s32 slice_playing(s32 t)
{
    u32 pat = PATTERN(APP()), trk = PTRACK(pat, (u32)t);
    const u8 *d = tdata(trk);
    s32 len = track_length(trk), now = view_now(t, len), n = 4 << cfg[t].slc_n, w = STRT_END / n, k;
    u8 *kit = KIT;
    if (now < 0) {
        flash_v[t] = -1;
        return -1;
    }
    if (((const u16 *)(d + D_FLAGS))[now] & F_TRIG) {
        u16 v = lock_get(pat, t, now, SLOT_STRT);
        flash_v[t] = (v >> 8) == 0xff ? (kit ? *(const u16 *)(kit + 0x20 + 0xa2 * (u32)t + SND_STRT) : 0) : v;
    }
    if (flash_v[t] < 0 || flash_v[t] >= STRT_END)
        return -1;
    k = (flash_v[t] + w / 2) / w;
    return k >= n ? n - 1 : k;
}

static s32 strt_x(s32 v)                /* a STRT value's column */
{
    return v * WAVE_W / STRT_END;
}

static int slc_written(s32 t, s32 s, u16 v)   /* the lock is one SLICE wrote */
{
    s32 i;
    for (i = 0; i < kept_n[t]; i++)
        if (kept[t][i].step == s && (kept[t][i].lk_set & 1) && kept[t][i].lk_w[LK_STRT] == v)
            return 1;
    return 0;
}

static void slice_draw(void *bmp, const cfg_t *c, u32 pat, const u8 *d, const u32 *bits, s32 len, s32 blk,
                       s32 now, u32 show)
{
    s32 n = 4 << c->slc_n, w = STRT_END / n, i, k, x, has = wave_load(sel);
    u8 *kit = KIT;

    /* the waveform and the slices */
    if (has)
        for (x = 0; x < WAVE_W; x++)
            box(bmp, x, WAVE_MID - wave[x], x, WAVE_MID + wave[x], 1);
    else {
        box(bmp, 0, WAVE_MID, WAVE_W - 1, WAVE_MID, 1);
        TEXTF(bmp, FONT5, 22, TY(WAVE_TOP), -1, "NO SAMPLE");
    }
    for (k = 1; k < n; k++) {
        x = strt_x(k * w);
        for (i = WAVE_TOP; i <= WAVE_TOP + 12; i += n > 16 ? 12 : 2)
            box(bmp, x, i, x, i, -1);
    }

    /* the slice playing: the STRT of the last trig, until the next */
    if (now >= 0 && (bit_at(bits, now) || (((const u16 *)(d + D_FLAGS))[now] & F_TRIG))) {
        u16 v = lock_get(pat, sel, now, SLOT_STRT);
        flash_v[sel] = (v >> 8) == 0xff ? (kit ? *(const u16 *)(kit + 0x20 + 0xa2 * (u32)sel + SND_STRT) : 0) : v;
    } else if (now < 0)
        flash_v[sel] = -1;
    if (hand_k >= 0 && trig_held)
        box(bmp, strt_x(hand_k * w), WAVE_TOP, strt_x((hand_k + 1) * w) - 1, WAVE_TOP + 12, -1);
    else if (flash_v[sel] >= 0 && flash_v[sel] < STRT_END)
        box(bmp, strt_x(flash_v[sel]), WAVE_TOP,
            strt_x(flash_v[sel] + w > STRT_END ? STRT_END : flash_v[sel] + w) - 1, WAVE_TOP + 12, -1);

    /* the steps and their slices */
    for (i = 0; i < 16; i++) {
        s32 s = blk * 16 + i, y = 46 + (i >> 3) * 9, own = 0, ink;
        u16 v;
        x = (i & 7) * 12;
        if (s >= len)
            continue;
        k = -1;
        if (bit_at(bits, s)) {
            v = lock_get(pat, sel, s, SLOT_STRT);
            if ((v >> 8) != 0xff) {
                own = !slc_written(sel, s, v);
                k = (v + w / 2) / w;
                k = k >= n ? n - 1 : k;
            } else if (c->slc != SLC_OFF && track_on(sel) && ((show >> i) & 1)) {
                s32 j = s >> c->slc_div;
                k = c->slc == SLC_ORDER ? (j + c->slc_rot) % n
                  : c->slc == SLC_REV ? (n - 1 - j % n + c->slc_rot) % n : -2;
            }
        }
        if (k == -1) {
            if (bit_at(bits, s))
                box(bmp, x + 4, y + 3, x + 6, y + 4, 1);       /* a trig: its sample's own STRT */
            else
                box(bmp, x + 5, y + 4, x + 5, y + 4, 1);       /* an empty step */
        } else {
            if (own)
                frame(bmp, x, y, x + 10, y + 7);
            else
                box(bmp, x, y, x + 10, y + 7, 1);
            ink = own ? 1 : 0;
            if (k == -2) {
                tiny_ch(bmp, x + 2, y + 2, 3, ink);
                tiny_ch(bmp, x + 6, y + 2, 3, ink);
            } else
                tiny(bmp, x + (k + 1 < 10 ? 4 : 2), y + 2, k + 1, ink);
        }
        if (s == now)
            box(bmp, x - 1, y - 1, x + 11, y + 8, -1);           /* the playhead */
    }
}

/* ---- TRACK: everything the chosen track is set to ------------------------------------------------
 * A line per page, a bar before its name where it changes what plays: SLICE, SLICE 2 and the two FX step
 * rows. At the bottom the FX steps of the
 * sixteen on show (a block an FX step this pass, a line under a trig of the track's own, the playing
 * step inverted), and the step playing and the track's length. */

static void row_text(void *bmp, const cfg_t *c, s32 r, s32 x, s32 top)
{
    const blab_row *w = &c->row[r];
    s32 n = c->row[1].mode == BLAB_ROW_LINK ? 16 : 8;
    switch (w->mode) {
    case BLAB_ROW_MAN: TEXTF(bmp, FONT5, x, TY(top), -1, "MAN%s", filt_mark[w->filt]); break;
    case BLAB_ROW_PRB: TEXTF(bmp, FONT5, x, TY(top), -1, "P%d%%%s", w->prb, filt_mark[w->filt]); break;
    case BLAB_ROW_EUC: TEXTF(bmp, FONT5, x, TY(top), -1, "E%d/%d%s", w->euc > n ? n : w->euc, n, filt_mark[w->filt]); break;
    case BLAB_ROW_RND: TEXTF(bmp, FONT5, x, TY(top), -1, "R%d/%d%s", w->rnd > n ? n : w->rnd, n, filt_mark[w->filt]); break;
    default: TEXTF(bmp, FONT5, x, TY(top), -1, "LINK"); break;
    }
}

static void track_draw(void *bmp, const cfg_t *c, const u8 *d)
{
    static const char *const tag[3] = { "SLC", "SL2", "ROW" };
    u32 trk = PTRACK(PATTERN(APP()), (u32)sel), bits[2];
    s32 len = track_length(trk), now = -1, blk, i, y, act[3];
    u32 trigs, show, tmp = 1;
    act[0] = c->slc != SLC_OFF;
    act[1] = act[0] && (c->slc_chnc < 100 || c->slc_len || c->slc_rev || c->slc_ptch);
    act[2] = c->steps != 0xffff || c->row[0].mode != BLAB_ROW_MAN || c->row[1].mode != BLAB_ROW_MAN;
    for (i = 0; i < 3; i++) {
        y = 10 + i * 6;
        TEXTF(bmp, FONT5, 4, TY(y), -1, "%s", tag[i]);
        if (act[i])
            box(bmp, 0, y, 1, y + 4, 1);   /* a bar: it changes what plays */
    }
    TEXTF(bmp, FONT5, 23, TY(10), -1, "%s %d R%d D%d", slc_name[c->slc], 4 << c->slc_n, c->slc_rot + 1,
          1 << c->slc_div);
    TEXTF(bmp, FONT5, 23, TY(16), -1, "C%d%% %s R%d%% P%d", c->slc_chnc, c->slc_len ? "AUTO" : "OFF",
          c->slc_rev, c->slc_ptch);
    row_text(bmp, c, 0, 23, 22);
    row_text(bmp, c, 1, 73, 22);

    /* the FX steps on show */
    if (SEQ_PLAYING && SEQ_RUNNING[sel] && ours(sel, trk) && SEQ_NOW[sel] < len)
        now = SEQ_NOW[sel];
    blk = GRID_REC ? (s32)(SEQ_PAGE & 3) : now < 0 ? 0 : now >> 4;
    own_trigs(sel, d, len, bits);
    trigs = (bits[blk >> 1] >> ((blk & 1) * 16)) & 0xffff;
    show = now >= 0 && track_on(sel) && gate_blk[sel][blk & 1] == blk ? gate[sel][blk & 1]
                                                                   : blab_block_gate(c->row, c->steps, trigs, &tmp);
    box(bmp, 0, 58, 127, 58, 1);
    for (i = 0; i < 16; i++) {
        s32 s = blk * 16 + i, x = i * 6;
        if (s >= len)
            continue;
        if ((show >> i) & 1)
            box(bmp, x + 1, 60, x + 4, 62, 1);
        else
            box(bmp, x + 2, 61, x + 3, 61, 1);
        if (bit_at(bits, s))
            box(bmp, x + 1, 63, x + 4, 63, 1);
        if (s == now)
            box(bmp, x, 59, x + 5, 63, -1);
    }
    if (now >= 0) tiny2(bmp, 100, 60, now + 1, 1); else { tiny_ch(bmp, 100, 60, 3, 1); tiny_ch(bmp, 104, 60, 3, 1); }
    tiny_ch(bmp, 108, 60, 2, 1);
    tiny2(bmp, 112, 60, len, 1);
}

/* ---- LOCKS: the chosen track's steps ------------------------------------------------------------
 * The sixteen steps on show, a column each. Above, a row per menu (TRIG, SRC, FLTR, AMP, LFO): a block
 * where the step has a trig (TRIG) or locks a parameter of that menu. Below, the lane: the value each
 * step plays of the parameter knob A (or the header's field) picks, a bar where the step locks it, a
 * line at its height where a trig plays the sound's own value, which runs dotted across; on its right
 * the value playing (stopped: the sound's). Between them the track's LFO (destination, depth, wave)
 * and BREAK_LAB's slices; when the LFO reaches the lane's parameter, its curve runs over the bars. The LFO's
 * curve is drawn from its settings, taking SPD x MULT = 128 as a cycle every 16 steps (an assumption,
 * not read from the sound engine), FADE left out. */

#define SND_PARAM(slot) (0x14 + 2 * (u32)(slot))   /* the sound's value of a lock slot, measured in digiemu */
static const char *const lfo_wave[7] = { "TRI", "SIN", "SQR", "SAW", "EXP", "RMP", "RND" };

static const char *slot_name(s32 slot)
{
    s32 i;
    if (slot == 33) return "BASE";
    if (slot == 34) return "WDTH";
    for (i = 3; i < LANES; i++)
        if (lanes[i].slot == slot)
            return lanes[i].name;
    return "OFF";
}

static s32 wave_at(s32 w, s32 ph)       /* a wave at phase 0-255: -127..127 */
{
    ph &= 255;
    switch (w) {
    case 0: return ph < 128 ? -127 + ph * 2 : 383 - ph * 2 > 127 ? 127 : 383 - ph * 2;   /* TRI */
    case 2: return ph < 128 ? 127 : -127;                                                /* SQR */
    case 3: return 127 - ph;                                                             /* SAW, falling */
    case 4: return (255 - ph) * (255 - ph) / 256 - 127;                                  /* EXP, decaying */
    case 5: return ph / 2;                                                               /* RMP, 0 up */
    case 1: {                                                                            /* SIN */
        s32 v = ph < 128 ? ph : ph - 128;
        v = v * (128 - v) / 32;
        v = v > 127 ? 127 : v;
        return ph < 128 ? v : -v;
    }
    }
    return 0;
}

static s32 lane_value(const u8 *d, const u8 *d0, s32 s, int *locked)   /* 0-127, or -1 */
{
    const lane_t *l = &lanes[lane];
    s32 v;
    *locked = 0;
    if (l->slot >= LANE_NOTE) {
        s32 off = l->slot == LANE_NOTE ? D_NOTE : l->slot == LANE_VEL ? D_VEL : D_LEN;
        s32 def = l->slot == LANE_NOTE ? D_TNOTE : l->slot == LANE_VEL ? D_TVEL : D_TLEN;
        v = (s8)d[off + s];
        if (v >= 0) {
            *locked = 1;
            return v;
        }
        v = (s8)d[def];
        return v < 0 ? -1 : v;
    }
    v = lock_row(d0, sel, s)[l->slot * 2];
    if (v != 0xff) {
        *locked = 1;
        return v;
    }
    return sel < 8 ? snd_get(sel, SND_PARAM(l->slot)) >> 8 : -1;
}

static void locks_draw(void *bmp, const cfg_t *c, const u8 *d)
{
    static const char menu_ch[5] = { 'T', 'S', 'F', 'A', 'L' };
    static const u8 menu_glyph[5] = { 0, 7, 6, 8, 9 };
    static const u8 menu_bit[5] = { M_TRIG, M_SRC, M_FLTR, M_AMP, M_LFO };
    u32 pat = PATTERN(APP()), trk = PTRACK(pat, (u32)sel), bits[2];
    const u8 *d0 = tdata(PTRACK(pat, 0));
    s32 len = track_length(trk), now = -1, blk, i, r, x, y, base = -1, dest = 0, dep = 0, lw = 0, inc = 0, ph0 = 0, lmode = 0;
    int lk;
    if (SEQ_PLAYING && SEQ_RUNNING[sel] && SEQ_NOW[sel] < len)
        now = SEQ_NOW[sel];
    blk = GRID_REC ? (s32)(SEQ_PAGE & 3) : now < 0 ? 0 : now >> 4;
    if (now >> 4 != blk)
        now = -1;
    own_trigs(sel, d, len, bits);

    /* the menus' rows */
    for (r = 0; r < 5; r++) {
        y = 11 + r * 5;
        tiny_ch(bmp, 1, y - 1, menu_glyph[r], 1);
        if (lanes[lane].menu == menu_ch[r])
            box(bmp, 0, y - 2, 4, y + 3, -1);   /* the lane's menu */
        for (i = 0; i < 16; i++) {
            s32 s = blk * 16 + i;
            u32 m;
            x = 6 + i * 7;
            if (s >= len)
                continue;
            if (r == 0) {
                if (bit_at(bits, s))
                    box(bmp, x, y, x + 4, y + 2, 1);
                else if (((const u16 *)(d + D_FLAGS))[s] & F_OTHER)
                    frame(bmp, x, y, x + 4, y + 2);   /* a trigless lock */
                else
                    box(bmp, x + 2, y + 1, x + 2, y + 1, 1);
                continue;
            }
            m = step_menus(d0, sel, s);
            if ((m >> menu_bit[r]) & 1)
                box(bmp, x, y, x + 4, y + 2, 1);
        }
    }

    /* the modulators: the track's LFO and MOD */
    if (sel < 8) {
        s32 spd = (snd_get(sel, SND_PARAM(1)) >> 8) - 64, mi = snd_get(sel, SND_PARAM(2)) >> 8;
        dest = snd_get(sel, SND_PARAM(4)) >> 8;
        dep = (snd_get(sel, SND_PARAM(8)) >> 8) - 64;
        lw = snd_get(sel, SND_PARAM(5)) >> 8;
        ph0 = (snd_get(sel, SND_PARAM(6)) >> 8) * 2;
        lmode = snd_get(sel, SND_PARAM(7)) >> 8;
        inc = spd * (1 << (mi % 12)) / 8;   /* 1/256 cycles a step */
        if (dest && dep)
            TEXTF(bmp, FONT5, 1, TY(36), -1, "L:%s%+d %s", slot_name(dest), dep, lw < 7 ? lfo_wave[lw] : "");
        else
            TEXTF(bmp, FONT5, 1, TY(36), -1, "L:OFF");
    }
    if (c->slc != SLC_OFF)              /* BREAK_LAB: the slices it locks STRT to */
        TEXTF(bmp, FONT5, 74, TY(36), -1, "S:%s %d", slc_name[c->slc], 4 << c->slc_n);
    else
        TEXTF(bmp, FONT5, 74, TY(36), -1, "S:OFF");
    box(bmp, 0, 42, 127, 42, 1);

    /* the lane */
    {
        const lane_t *l = &lanes[lane];
        s32 lfo_on = sel < 8 && dest && dep && dest == l->slot && lw < 6;
        s32 ph = ph0;
        if (l->slot >= LANE_NOTE) {
            s32 def = (s8)d[l->slot == LANE_NOTE ? D_TNOTE : l->slot == LANE_VEL ? D_TVEL : D_TLEN];
            base = def < 0 ? -1 : def;
        } else if (sel < 8)
            base = snd_get(sel, SND_PARAM(l->slot)) >> 8;
        if (base >= 0)
            for (x = 6; x < 117; x += 2)
                box(bmp, x, 62 - base * 18 / 127, x, 62 - base * 18 / 127, 1);
        for (i = 0; i < 16; i++) {
            s32 s = blk * 16 + i, v, top;
            x = 6 + i * 7;
            if (s >= len)
                continue;
            v = lane_value(d, d0, s, &lk);
            if (v >= 0) {
                v = v > 127 ? 127 : v;
                top = 62 - v * 18 / 127;
                if (lk)
                    box(bmp, x, top, x + 4, 62, 1);
                else if (bit_at(bits, s))
                    box(bmp, x, top, x + 4, top, 1);
            }
            if (lfo_on) {               /* the LFO's curve over the step, a pixel a column */
                s32 k;
                if (lmode && bit_at(bits, s))
                    ph = ph0;           /* TRG, HLD, ONE, HLF: from the start phase at each trig */
                for (k = 0; k < 7; k++) {
                    s32 p = ph + inc * k / 7, w, m, yv;
                    if ((lmode == 3 && p - ph0 >= 256) || (lmode == 4 && p - ph0 >= 128))
                        p = lmode == 3 ? ph0 + 255 : ph0 + 127;   /* ONE, HLF: then it stops */
                    w = lmode == 2 ? wave_at(lw, ph) : wave_at(lw, p);
                    m = base + dep * w / 127;
                    m = m < 0 ? 0 : m > 127 ? 127 : m;
                    yv = 62 - m * 18 / 127;
                    box(bmp, x + k, yv, x + k, yv, -1);
                }
                ph += inc;
            }
        }
    }
    {                                   /* right of the lane: the value playing, or the sound's */
        s32 v = base;
        if (now >= 0)
            v = lane_value(d, d0, now, &lk);
        if (v >= 0) {
            if (v >= 100)
                tiny(bmp, 116, 44, v / 100, 1);
            tiny2(bmp, 120, 44, v % 100, 1);
        }
    }
    if (now >= 0) {                     /* the playhead: a mark under its column and over the rows */
        x = 6 + (now & 15) * 7;
        box(bmp, x, 63, x + 4, 63, 1);
        box(bmp, x - 1, 10, x + 5, 34, -1);
    }
}

static void page_draw(void *bmp)
{
    const cfg_t *c = &cfg[sel];
    s32 i, n = page_knobs[page], w = 128 / page_knobs[page], len, blk = 0, now = -1, playing = 0;
    u32 bits[2] = { 0, 0 }, trigs, show, bpm = (TEMPO + 60) / 120;
    u32 trk = PTRACK(PATTERN(APP()), (u32)sel);
    const u8 *d = tdata(trk);
    blab_u32 tmp = 1;
    if (page == VIEW) {
        view_draw(bmp);
        return;
    }
    FILLRECT(bmp, 0, 0, 127, 63, 0);

    /* the header: track, page, run, tempo */
    TEXTF(bmp, FONT5, 2, TY(2), -1, "T%d", sel + 1);
    TEXTF(bmp, FONT5, 17, TY(2), -1, "%s", page_name[page]);
    box(bmp, 57, 2, 59, 2, 1); box(bmp, 56, 3, 60, 3, 1);         /* the arrows: UP and DOWN choose */
    box(bmp, 56, 5, 60, 5, 1); box(bmp, 57, 6, 59, 6, 1);
    if (hand_k >= 0 && trig_held)       /* LEVEL set a held step's slice */
        TEXTF(bmp, FONT5, 66, TY(2), -1, "S%d/%d", hand_k + 1, 4 << c->slc_n);
    else
        TEXTF(bmp, FONT5, 66, TY(2), -1, "%s", page == PLOCKS ? lane_name() : run_name[c->run]);
    if (GRID_REC)
        rec_mark(bmp, 99);
    else {
        draw_metronome(bmp, 99, 1);
        TEXTF(bmp, FONT5, 109, TY(2), -1, "%d", (s32)bpm);
    }
    if (focus == 0) box(bmp, 0, 0, 13, 8, -1);
    if (focus == 1) box(bmp, 15, 0, 62, 8, -1);
    if (focus == 2) box(bmp, 64, 0, 96, 8, -1);
    box(bmp, 0, 9, 127, 9, 1);

    if (page == TRACK) {
        track_draw(bmp, c, d);
        return;
    }
    if (page == PLOCKS) {
        locks_draw(bmp, c, d);
        return;
    }

    /* the knobs */
    for (i = 0; i < n; i++) {
        TEXTF(bmp, FONT5, i * w + 2, TY(12), -1, "%s", label[page][i]);
        cell(bmp, c, i, i * w + 2, TY(21));
    }
    box(bmp, 0, 29, 127, 29, 1);

    /* the sample, its slices and the steps of the block of 16 on show */
    len = track_length(trk);
    if (SEQ_PLAYING && SEQ_RUNNING[sel] && ours(sel, trk) && SEQ_NOW[sel] < len) {
        now = SEQ_NOW[sel];
        blk = now >> 4;
        playing = track_on(sel) && gate_blk[sel][blk & 1] == blk;
    }
    own_trigs(sel, d, len, bits);
    if (GRID_REC)
        blk = (s32)(SEQ_PAGE & 3);
    if (now >> 4 != blk)
        playing = 0;
    trigs = (bits[blk >> 1] >> ((blk & 1) * 16)) & 0xffff;
    show = playing ? gate[sel][blk & 1] : blab_block_gate(c->row, c->steps, trigs, &tmp);
    if (!playing && (c->row[0].mode == BLAB_ROW_PRB || c->row[0].mode == BLAB_ROW_RND))
        show &= c->row[1].mode == BLAB_ROW_LINK ? 0 : 0xff00;
    if (!playing && (c->row[1].mode == BLAB_ROW_PRB || c->row[1].mode == BLAB_ROW_RND))
        show &= 0x00ff;
    slice_draw(bmp, c, PATTERN(APP()), d, bits, len, blk, now >> 4 == blk ? now : -1, show);
    row_info(bmp, c, 0, 31);
    row_info(bmp, c, 1, 47);
    if (focus == 3) box(bmp, 97, 31, 127, 45, -1);
    if (focus == 4) box(bmp, 97, 47, 127, 61, -1);
}

static void follow_active(void)
{
    s32 act = active_track();
    if (act >= 0 && act < TRACKS && act != last_act) {   /* TRK + a trig key chose a track: the page shows it */
        last_act = act;
        sel = act;
    }
}

void blab_draw(void *bmp, void *ctrl)    /* ev_draw */
{
    (void)ctrl;
    if (blab_open && !stock_pop) {
        follow_active();
        page_draw(bmp);
    }
}

static void init_once(void)
{
    s32 t;
    if (!ready) {
        for (t = 0; t < TRACKS; t++) {
            blab_row_init(&cfg[t].row[0]);
            blab_row_init(&cfg[t].row[1]);
            cfg[t].steps = 0xffff;
            cfg[t].run = RUN_OFF;
            cfg[t].slc = SLC_OFF;
            cfg[t].slc_n = 2;           /* 16 slices: STRT 0, 7.5, 15 ... 112.5 */
            cfg[t].slc_rot = 0;
            cfg[t].slc_div = 0;
            cfg[t].slc_chnc = 100;
            cfg[t].slc_len = 0;
            cfg[t].slc_rev = 0;
            cfg[t].slc_ptch = 0;
            blab_seed(&trng[t], 0x2b1e5a17u + (u32)t * 7919u);
        }
        reset_tracks();
        ready = 1;
    }
}

static int any_on(void)
{
    s32 t;
    for (t = 0; t < TRACKS; t++)
        if (track_on(t))
            return 1;
    return 0;
}

static void stale(s32 t)                /* the FX steps changed: drawn again from the next step */
{
    gate_blk[t][0] = gate_blk[t][1] = 0xff;
}

static s32 wrap(s32 v, s32 d, s32 n)
{
    return ((v + d) % n + n) % n;
}

/* UP, DOWN (and LEVEL on the header) on the field in focus. */
static void field_step(s32 d)
{
    cfg_t *c = &cfg[sel];
    if (page == VIEW)
        focus = 0;                      /* VIEW has one field: the track */
    switch (focus) {
    case 0:
        sel = wrap(sel, d, TRACKS);
        if (page == VIEW) {             /* VIEW: the row is the active track, for grid recording */
            SETACTIVE(TSTATE(APP()), (u32)sel);
            last_act = sel;
        }
        break;
    case 1:
        page = wrap(page, d, PAGES);
        if (page == VIEW)
            focus = 0;
        break;
    case 2:
        if (page == PLOCKS)
            lane = wrap(lane, d, LANES);  /* LOCKS: the parameter its lane shows */
        else
            c->run = (u8)wrap(c->run, d, RUN_MODES);
        break;
    case 3: c->row[0].mode = (u8)wrap(c->row[0].mode, d, BLAB_ROW_LINK); stale(sel); break;
    case 4: c->row[1].mode = (u8)wrap(c->row[1].mode, d, BLAB_ROW_MODES); stale(sel); break;
    }
}

/* The page keys choose the pages: TRIG SLICE (again: SLICE 2), LFO VIEW (again: LOCKS, again: TRACK).
 * SRC, FLTR and AMP do nothing here. */
static void page_key(s32 key)
{
    if (key == K_PG_TRIG)
        page = page == SLICE ? SLICE2 : SLICE;
    else if (key == K_PG_LFO) {         /* VIEW; again LOCKS, again TRACK, and back */
        page = page == VIEW ? PLOCKS : page == PLOCKS ? TRACK : VIEW;
        focus = 0;
    }
}

int blab_key(void *brain, void *ev)      /* ev_key */
{
    s32 key = *(s32 *)((u8 *)ev + 12), fl = *(s32 *)((u8 *)ev + 16);
    u32 *word = &swallow[key >= 32];
    u32 bit = key >= 0 && key < 64 ? 1u << (key & 31) : 0;
    (void)brain;
    if (key == K_TRK)
        trk_held = (fl & F_PRESS) ? 1 : 0;
    if (key == K_FUNC)
        func_held = (fl & F_PRESS) ? 1 : 0;
    if ((fl & F_PRESS) && (key == K_FUNC || key == K_YES || (fl & F_FUNC))) {
        hand_back();
        if (key == K_YES)
            hold_until = ticks + HOLD_TICKS;
    }
    if (key == K_PLAY && (fl & F_PRESS) && !(fl & F_FUNC) && !SEQ_PLAYING && any_on())
        prime();                        /* then PLAY works as usual */
    if (!(fl & F_PRESS) && key >= K_TRIG1 && key < K_TRIG1 + 16 && ((trig_held >> (key - K_TRIG1)) & 1)) {
        trig_held &= ~(1u << (key - K_TRIG1));
        if (!trig_held) {
            edit_t = edit_s = -1;
            hand_k = -1;
        }
        return 0;                       /* the OS had the press: it gets the release */
    }
    if (!(fl & F_PRESS)) {              /* a release: swallow the ones we took */
        if (*word & bit) {
            *word &= ~bit;
            return 1;
        }
        return 0;
    }
    if (!blab_open)
        return 0;
    if (stock_pop) {                    /* the stock menu is on screen: every key is the OS's */
        if (key == K_NO || (key == K_PAGE && ((fl & F_FUNC) || func_held))) {
            stock_pop = 0;              /* it closes: the page comes back */
            repaint = 1;
        }
        return 0;
    }
    if (key == K_PAGE && ((fl & F_FUNC) || func_held)) {
        stock_pop = 1;                  /* FUNC + PAGE: the stock length and scale menu, shown over the page */
        repaint = 1;
        return 0;
    }
    if (key == K_PLAY || key == K_STOP || key == K_FUNC || key == K_TRK || (fl & F_FUNC))
        return 0;                       /* the transport, TRK and FUNC combinations work as usual */
    if (key >= K_TRIG1 && key < K_TRIG1 + 16 && trk_held)
        return 0;                       /* TRK + a trig key chooses the track, as usual */
    if (key == K_RECORD || key == K_PAGE)
        return 0;                       /* RECORD and PAGE as usual */
    if (GRID_REC && key >= K_TRIG1 && key < K_TRIG1 + 16) {   /* grid recording, on every page */
        s32 s = (s32)(SEQ_PAGE & 3) * 16 + key - K_TRIG1;
        if ((s32)ACTIVE(TSTATE(APP())) != sel)
            SETACTIVE(TSTATE(APP()), (u32)sel);
        restore_step(sel, s);           /* the step as the musician made it, and their edit stays */
        edit_t = sel;
        edit_s = s;
        trig_held |= 1u << (key - K_TRIG1);
        return 0;                       /* the OS edits it: a trig on or off, a lock with a knob */
    }
    if (trig_held && key >= K_PG_TRIG && key <= K_PG_LFO)
        return 0;                       /* a trig held: the page whose knobs lock */
    *word |= bit;
    if (key >= K_TRIG1 && key < K_TRIG1 + 16 && page == VIEW)
        ;                               /* VIEW only shows */
    else if (key >= K_TRIG1 && key < K_TRIG1 + 16) {
        cfg[sel].steps ^= (u16)(1u << (key - K_TRIG1));
        stale(sel);
    } else if (key >= K_PG_TRIG && key <= K_PG_LFO)
        page_key(key);
    else if (page == VIEW && (key == K_LEFT || key == K_RIGHT))
        ;                               /* VIEW has one field: the track */
    else if ((page == TRACK || page == PLOCKS) && (key == K_LEFT || key == K_RIGHT))
        focus = wrap(focus, key == K_LEFT ? -1 : 1, 3);   /* TRACK: the track, the page, RUN */
    else if (key == K_LEFT)
        focus = wrap(focus, -1, FIELDS);
    else if (key == K_RIGHT)
        focus = wrap(focus, 1, FIELDS);
    else if (key == K_UP)
        field_step(-1);
    else if (key == K_DOWN)
        field_step(1);
    else if (key == K_NO) {
        blab_open = 0;
        repaint = 1;
    }
    return 1;
}

static u8 bump(u8 v, s32 d, s32 lo, s32 hi)
{
    s32 n = (s32)v + d;
    return (u8)(n < lo ? lo : n > hi ? hi : n);
}

/* LEVEL on a row: its value; FUNC + LEVEL: EUC's rotation, or the filter. */
static void row_level(s32 r, s32 dv, s32 one)
{
    cfg_t *c = &cfg[sel];
    blab_row *w = &c->row[r];
    s32 n = c->row[1].mode == BLAB_ROW_LINK ? 16 : 8;
    if (r == 1 && w->mode == BLAB_ROW_LINK)
        return;
    if (func_held || w->mode == BLAB_ROW_MAN) {
        if (w->mode == BLAB_ROW_EUC && func_held)
            w->rot = (u8)wrap(w->rot % n, one, n);
        else
            w->filt = (u8)wrap(w->filt, one, BLAB_FILTERS);
    } else if (w->mode == BLAB_ROW_PRB)
        w->prb = bump(w->prb, dv, 0, 100);
    else if (w->mode == BLAB_ROW_EUC)
        w->euc = bump(w->euc > n ? n : w->euc, one, 0, n);
    else if (w->mode == BLAB_ROW_RND)
        w->rnd = bump(w->rnd > n ? n : w->rnd, one, 0, n);
    stale(sel);
}

/* The steps held in grid recording start on the next or previous slice of the track's SLCS: a STRT lock
 * of the musician's own, kept with the pattern. */
static void hand_slice(s32 one)
{
    u32 pat = PATTERN(APP());
    s32 n = 4 << cfg[sel].slc_n, i, s, k;
    for (i = 0; i < 16; i++) {
        if (!((trig_held >> i) & 1))
            continue;
        s = (s32)(SEQ_PAGE & 3) * 16 + i;
        k = lock_get(pat, sel, s, SLOT_STRT);
        k = (k >> 8) == 0xff ? (one > 0 ? 0 : 1) : (k + STRT_END / n / 2) / (STRT_END / n) + one;
        k = k < 0 ? 0 : k >= n ? n - 1 : k;
        lock_put(pat, sel, s, SLOT_STRT, slice_value(k, n));
        hand_k = k;
    }
    repaint = 1;
}

/* Knobs over a short list (a mode, a shape, a scale) move a value every third detent, as stock's move about
 * so, ROT every second; a turn after a pause moves at once. */
static s8 enc_acc[10];
static u32 enc_last[10];
static s32 slow(s32 enc, s32 one, s32 per)   /* a move every per detents */
{
    s32 a = enc_acc[enc];
    if (!one)
        return 0;
    if (ticks - enc_last[enc] > 15 || (a > 0) != (one > 0))
        a = 0;                          /* a pause or a turn back: the first detent counts */
    enc_last[enc] = ticks;
    if (a == 0) {
        enc_acc[enc] = (s8)one;
        return one;
    }
    a += one;
    if (a > per || a < -per)
        a = one;
    enc_acc[enc] = (s8)a;
    return a == one ? one : 0;
}

static int is_list(s32 id)              /* page * 8 + knob: a short list of names */
{
    switch (id) {
    case 0: case 1: case 2: case 3: case 9:
        return 1;
    }
    return 0;
}

int blab_enc(void *brain, void *ev)      /* ev_enc */
{
    s32 enc = *(s32 *)((u8 *)ev + 12), dv = *(s32 *)((u8 *)ev + 16);
    s32 one = dv > 0 ? 1 : dv < 0 ? -1 : 0;
    cfg_t *c = &cfg[sel];
    (void)brain;
    if (!blab_open || stock_pop)
        return 0;                       /* closed, or the stock menu has the knobs */
    if (enc == ENC_LEVEL && trig_held && GRID_REC) {
        if (one)
            hand_slice(one);            /* a trig held: LEVEL picks the slice it starts on */
        return 1;
    }
    if (enc == ENC_LEVEL) {             /* LEVEL/DATA: the field in focus */
        if (page == VIEW)
            focus = 0;                  /* UP, DOWN and LEVEL choose the track */
        if (focus >= 3)
            row_level(focus - 3, dv, one);
        else if (focus && (one = slow(ENC_LEVEL, one, 3)) != 0)
            field_step(one);           /* the page and RUN: slowed as a list */
        else if (!focus && one)
            field_step(one);
        return 1;
    }
    if (trig_held && enc >= 1 && enc <= 8)
        return 0;                       /* a trig held in grid recording: the knob locks, as usual */
    if (page == PLOCKS && enc == 1) {    /* LOCKS: knob A picks the lane's parameter */
        if ((one = slow(enc, one, 2)) != 0)
            lane = wrap(lane, one, LANES);
        return 1;
    }
    if (enc < 1 || enc > 8 || page >= VIEW)
        return 1;                       /* VIEW, LOCKS and TRACK only show */
    if (is_list(page * 8 + enc - 1) && (one = slow(enc, one, page * 8 + enc - 1 == 2 ? 2 : 3)) == 0)
        return 1;
    switch (page * 8 + enc - 1) {
    case 0: c->slc = bump(c->slc, one, 0, SLC_MODES - 1); break;
    case 1: c->slc_n = bump(c->slc_n, one, 0, 3); c->slc_rot = (u8)(c->slc_rot % (4 << c->slc_n)); break;
    case 2: c->slc_rot = (u8)wrap(c->slc_rot, one, 4 << c->slc_n); break;
    case 3: c->slc_div = bump(c->slc_div, one, 0, 3); break;
    case 8: c->slc_chnc = bump(c->slc_chnc, dv, 0, 100); break;
    case 9: c->slc_len = bump(c->slc_len, one, 0, 1); break;
    case 10: c->slc_rev = bump(c->slc_rev, dv, 0, 100); break;
    case 11: c->slc_ptch = bump(c->slc_ptch, one, 0, 12); break;
    }
    return 1;
}

/* ---- the SETTINGS row (row.s builds its label) ---------------------------------------------------- */

void blab_select(void **payload)        /* YES on SETTINGS > BREAK_LAB */
{
    init_once();
    blab_open = 1;
    stock_pop = 0;
    last_act = -1;                      /* opens on the active track */
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

static u8 parked[TRACKS];               /* the run states the SETTINGS row switched off */
static u8 parked_any;

void blab_change(void **payload, int unused, int delta)  /* LEFT on the row parks every track, RIGHT brings them back */
{
    s32 t;
    (void)unused;
    init_once();
    if (delta < 0 && any_on()) {
        for (t = 0; t < TRACKS; t++) {
            parked[t] = cfg[t].run;
            cfg[t].run = RUN_OFF;       /* follow() gives every lock back at the next tick */
        }
        parked_any = 1;
    } else if (delta > 0 && !any_on() && parked_any) {
        for (t = 0; t < TRACKS; t++)
            cfg[t].run = parked[t];
        parked_any = 0;
    }
    ((void (*)(void *))INVALIDATE)((char *)*payload + 0x38);
}

void blab_rowdraw(void *a, void *b, void *bmp, int x, int y)
{
    (void)a; (void)b;
    TEXTF(bmp, FONT5, x + 58, y, -1, "%s", ready && any_on() ? "ON" : "OFF");
}
