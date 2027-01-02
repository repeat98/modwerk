/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Shift Loop for the Digitakt mk1 (OS 1.54): a looping shift register that
 * writes each step's note, velocity and (with GATE) trig into the pattern,
 * one step behind the playhead, so the next pass plays what the register
 * says. MUT sets how often a bit flips as it comes round: 0 freezes the
 * loop, 50 is all chance, 100 inverts it every pass.
 *
 * Open the page with a double press on LFO, or from SETTINGS > SHIFT LOOP. It
 * edits the active track:
 *
 *   A LEN   B MUT    C SCALE  D RANGE
 *   E GATE  F VEL    G DIV    H ON
 *   YES new register, LEFT shift back, RIGHT shift on, NO closes.
 *
 * Timing is the instrument's own: the module reads each track's playhead
 * from the sequencer (sdk/digitakt/research/playhead.md) and writes ordinary
 * step data from the UI task, so tempo, track speed, length and swing are
 * the Digitakt's. It keeps no clock. */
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

/* OS 1.54: the pattern writers (sdk/digitakt/research/pattern-write.md) */
#define APP        ((fn0_t)0x40138882)
#define TSTATE     ((fn1_t)0x40014d86)   /* (app) -> the TrackState */
#define ACTIVE     ((fn1_t)0x4001d27e)   /* (TrackState) -> the active track, 0-15 */
#define PATTERN    ((fn1_t)0x40015786)   /* (app) -> the pattern being edited */
#define PTRACK     ((fn2_t)0x40012a02)   /* (pattern, t) -> its track t */
#define TRIGSET    ((set_t)0x400261c2)   /* a note trig on (resets NOTE/VEL/LEN) or off */
#define NOTESET    ((set_t)0x40024942)
#define VELSET     ((set_t)0x40024b2a)   /* not clamped */
#define EFFLEN     ((fn1_t)0x40024700)   /* (trk) -> the effective length */
#define FILLRECT   ((fill_t)0x400c1bce)  /* colour 0 clears, 1 sets, -1 inverts; y = 0 at the bottom */
#define TEXTF      ((text_t)0x400c27a4)
#define FONT5      ((const void *)0x40200ebc)

/* OS 1.54: the sequencer (sdk/digitakt/research/playhead.md) */
#define SEQ_PATTERN   (*(volatile u32 *)0x4199ec38)       /* the playing pattern's track data */
#define SEQ_STATE     (*(volatile u32 *)0x4199ec2c)       /* 1 while playing */
#define SEQ_RUNNING   ((volatile u32 *)0x4199ebbc)        /* [16]: 1 while the track runs */
#define SEQ_STEP      ((volatile u8 *)0x4199ec1c)         /* [16]: the step playing now */
#define TRACK_SIZE    0x38f

/* Track data (vtable slot 10): u16 flags[64] (bit 0 a trig), NOTE at
 * +0x280, the track's VEL at +0x380 and NOTE at +0x384. */
#define D_NOTE     0x280
#define D_TVEL     0x380
#define D_TNOTE    0x384

#define F_PRESS   1
#define F_FUNC    2
#define F_DOUBLE  4
#define F_REPEAT  8
#define K_FUNC    1
#define K_PLAY    10
#define K_STOP    11
#define K_YES     12
#define K_NO      13
#define K_LEFT    16
#define K_RIGHT   17
#define K_LFO     23

static sl_track tracks[16];
static s32 last[16];            /* the playhead last seen, -1 before the first */
static u32 rng = 0x9e3779b9u;
static u32 ticks, swallow, lfo_at;   /* lfo_at: ticks + 1 at the last LFO press, 0 for none */
static s32 ready, open, repaint, was_playing;

static void init(void)
{
    s32 t;
    if (ready)
        return;
    for (t = 0; t < 16; t++) {
        sl_defaults(&tracks[t]);
        tracks[t].reg = (u16)(0x5a3c ^ (t * 0x1235));
        last[t] = -1;
    }
    ready = 1;
}

static u8 *tdata(u32 trk)
{
    u32 (*get)(u32) = *(u32 (**)(u32))(*(u32 *)trk + 40);
    return (u8 *)get(trk);
}

static s32 active_track(void)
{
    s32 t = (s32)ACTIVE(TSTATE(APP()));
    return t < 0 || t > 15 ? -1 : t;
}

static u32 track_handle(s32 t)
{
    return t < 0 ? 0 : PTRACK(PATTERN(APP()), (u32)t);
}

static s32 track_length(u32 trk)
{
    s32 n = (s32)EFFLEN(trk);
    return n < 1 ? 1 : n > 64 ? 64 : n;
}

/* Write what the register says into step s, for its next visit. */
static void write_step(sl_track *st, u32 trk, u8 *d, s32 s)
{
    sl_step out;
    s32 nbase = (s8)d[D_TNOTE], vbase = (s8)d[D_TVEL];
    s32 has = ((u16 *)d)[s] & 1;
    if (nbase < 0 || nbase > 127)
        nbase = 60;
    if (vbase < 1 || vbase > 127)
        vbase = 100;
    sl_step_of(st, nbase, vbase, &out);
    if (st->gate) {
        if (!out.on) {
            if (has)
                TRIGSET(trk, s, 0);
            return;
        }
        if (!has)
            TRIGSET(trk, s, 1);
    } else if (!has) {
        return;                         /* GATE OFF: only the track's own trigs */
    }
    if ((s8)d[D_NOTE + s] != out.note)
        NOTESET(trk, s, out.note);
    if (st->vel && (s8)d[0x080 + s] != out.vel)
        VELSET(trk, s, out.vel);
}

/* Each track that is on: for every step the playhead has left since the
 * last tick, shift the register and write that step. */
static void follow(void)
{
    s32 t, playing = SEQ_STATE == 1;
    u32 pat = SEQ_PATTERN, edit;
    if (!playing) {
        if (was_playing)
            for (t = 0; t < 16; t++)
                last[t] = -1;
        was_playing = 0;
        return;
    }
    was_playing = 1;
    edit = PATTERN(APP());
    for (t = 0; t < 16; t++) {
        sl_track *st = &tracks[t];
        u32 trk;
        u8 *d;
        s32 cur, len, s, n;
        if (!st->on || SEQ_RUNNING[t] != 1)
            continue;
        cur = SEQ_STEP[t];
        if (last[t] < 0) {
            last[t] = cur;
            continue;
        }
        if (cur == last[t])
            continue;
        trk = PTRACK(edit, (u32)t);
        d = tdata(trk);
        /* Write only the pattern that plays: while another one is queued
         * or being edited, the edited one is left alone. */
        if ((u32)d != pat + (u32)t * TRACK_SIZE) {
            last[t] = cur;
            continue;
        }
        len = track_length(trk);
        s = last[t];
        for (n = 0; s != cur && n < 64; n++) {
            if (s >= 0 && s < len) {
                sl_advance(st, &rng);
                write_step(st, trk, d, s);
            }
            s = s + 1 >= len ? 0 : s + 1;
        }
        last[t] = cur;
    }
}

void shift_loop_open(void)
{
    init();
    if (active_track() < 0)
        return;
    open = 1;
}

/* A second LFO press within DOUBLE_TICKS of the first (30 Hz ticks), or one
 * the OS flags as a double press. The OS's own flag did not arrive on a
 * unit, so Shift Loop times the two presses itself. */
#define DOUBLE_TICKS 12
static s32 lfo_double(s32 fl)
{
    s32 hit = (fl & F_DOUBLE) || (lfo_at && ticks + 1 - lfo_at <= DOUBLE_TICKS);
    lfo_at = hit ? 0 : ticks + 1;
    return hit;
}

int shift_loop_key(void *brain, void *ev)
{
    s32 key = *(s32 *)((u8 *)ev + 12), fl = *(s32 *)((u8 *)ev + 16);
    s32 press = (fl & F_PRESS) && !(fl & F_REPEAT);
    u32 bit = key >= 0 && key < 32 ? 1u << key : 0;
    s32 t;
    (void)brain;
    init();
    if (!(fl & F_PRESS)) {               /* a release: swallow the ones we took */
        if (swallow & bit) {
            swallow &= ~bit;
            return 1;
        }
        return 0;
    }
    if (!open) {
        /* A double press on LFO: the first press shows the LFO page as
         * usual, the second opens Shift Loop. FUNC + LFO (the stock
         * compressor shortcut) stays stock's. */
        if (key == K_LFO && press && !(fl & F_FUNC) && lfo_double(fl) && active_track() >= 0) {
            open = 1;
            swallow |= bit;
            return 1;
        }
        return 0;
    }
    if (key == K_PLAY || key == K_STOP || key == K_FUNC)
        return 0;
    swallow |= bit;
    if (!press)
        return 1;
    t = active_track();
    switch (key) {
    case K_NO:
        open = 0;
        repaint = 1;
        break;
    case K_LFO:                          /* a second double press closes too */
        if (!(fl & F_FUNC) && lfo_double(fl))
            open = 0, repaint = 1;
        break;
    case K_YES:
        if (t >= 0)
            tracks[t].reg = (u16)(sl_rand(&rng) & sl_mask(tracks[t].len));
        break;
    case K_LEFT:
        if (t >= 0)
            sl_unshift(&tracks[t]);
        break;
    case K_RIGHT:
        if (t >= 0)
            sl_shift(&tracks[t], &rng);
        break;
    }
    return 1;
}

static s32 clampi(s32 v, s32 lo, s32 hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}

int shift_loop_enc(void *brain, void *ev)
{
    s32 enc = *(s32 *)((u8 *)ev + 12), dv = *(s32 *)((u8 *)ev + 16);
    s32 one = dv > 0 ? 1 : dv < 0 ? -1 : 0;
    s32 t = active_track();
    sl_track *st;
    (void)brain;
    if (!open)
        return 0;
    if (t < 0)
        return 1;
    st = &tracks[t];
    switch (enc) {
    case 1:
        st->len = (u8)clampi(st->len + one, SL_LEN_MIN, SL_LEN_MAX);
        st->reg &= sl_mask(st->len);
        break;
    case 2: st->mut = (u8)clampi(st->mut + dv, 0, SL_MUT_MAX); break;
    case 3: st->scale = (u8)clampi(st->scale + one, 0, SL_SCALES - 1); break;
    case 4: st->range = (u8)clampi(st->range + one, 0, SL_RANGE_MAX); break;
    case 5: st->gate = (u8)clampi(st->gate + dv, 0, SL_GATE_MAX); break;
    case 6: st->vel = (u8)clampi(st->vel + dv, 0, SL_VEL_MAX); break;
    case 7: st->div = (u8)clampi(st->div + one, 0, SL_DIVS - 1); break;
    case 8:
        if (one) {
            st->on = one > 0;
            last[t] = -1;                /* start following at the next step */
        }
        break;
    default: break;
    }
    return 1;
}

void shift_loop_tick(void *ctrl)
{
    ticks++;
    init();
    follow();
    if (repaint) {                       /* closed: let the OS draw its own page again */
        repaint = 0;
        *((u8 *)ctrl + 0x20) = 1;
    }
    if (open)
        *((u8 *)ctrl + 0x20) = 1;        /* keep the page drawn */
}

static void cell(void *bmp, s32 col, s32 y, const char *label, const char *fmt, s32 v, const char *sv)
{
    s32 x = col * 32 + 2;
    if (sv)
        TEXTF(bmp, FONT5, x, y + 7, 8, "%s", sv);
    else
        TEXTF(bmp, FONT5, x, y + 7, 8, fmt, v);
    TEXTF(bmp, FONT5, x, y, 8, "%s", label);
}

/* The register as a row of boxes, the newest bit on the right. */
static void draw_register(void *bmp, const sl_track *st)
{
    s32 i, len = st->len, w = 128 / SL_LEN_MAX;
    for (i = 0; i < len; i++) {
        s32 x0 = (SL_LEN_MAX - len + i) * w + 1, x1 = x0 + w - 3;
        if ((st->reg >> (len - 1 - i)) & 1) {
            FILLRECT(bmp, x0, 38, x1, 46, 1);       /* a set bit: a solid box */
        } else {
            FILLRECT(bmp, x0, 38, x1, 38, 1);       /* a clear bit: its outline */
            FILLRECT(bmp, x0, 46, x1, 46, 1);
            FILLRECT(bmp, x0, 38, x0, 46, 1);
            FILLRECT(bmp, x1, 38, x1, 46, 1);
        }
    }
}

void shift_loop_draw(void *bmp, void *ctrl)
{
    static const char *const divs[SL_DIVS] = { "1", "2", "4" };
    s32 t;
    u32 trk;
    sl_track *st;
    (void)ctrl;
    if (!open)
        return;
    t = active_track();
    if (t < 0)
        return;
    st = &tracks[t];
    trk = track_handle(t);
    FILLRECT(bmp, 0, 0, 127, 63, 0);
    TEXTF(bmp, FONT5, 2, 57, 32, "SHIFT LOOP  %s%d  LEN %d", t < 8 ? "T" : "M",
          t < 8 ? t + 1 : t - 7, trk ? track_length(trk) : 0);
    FILLRECT(bmp, 0, 56, 127, 63, -1);
    draw_register(bmp, st);
    cell(bmp, 0, 22, "LEN", "%d", st->len, 0);
    cell(bmp, 1, 22, "MUT", "%d", st->mut, 0);
    cell(bmp, 2, 22, "SCALE", 0, 0, sl_scale_name(st->scale));
    cell(bmp, 3, 22, "RANGE", "%d", st->range, 0);
    if (st->gate)
        cell(bmp, 0, 8, "GATE", "%d", st->gate, 0);
    else
        cell(bmp, 0, 8, "GATE", 0, 0, "OFF");
    cell(bmp, 1, 8, "VEL", "%d", st->vel, 0);
    cell(bmp, 2, 8, "DIV", 0, 0, divs[st->div < SL_DIVS ? st->div : 0]);
    cell(bmp, 3, 8, "ON", 0, 0, st->on ? "ON" : "OFF");
    TEXTF(bmp, FONT5, 2, 0, 32, "YES NEW  < BACK  > SHIFT");
}
