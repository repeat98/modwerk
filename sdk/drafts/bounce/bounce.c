/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 seniorspiz
 *
 * Bounce, OS 1.40C: record tracks for one pattern pass into the active track's
 * recorder buffer, then make that track a Flex machine playing the take.
 * Prototype 0.1.1: the first build ran on one MKII (TESTING.md); this one has not yet.
 *
 * DOWN+REC (or FUNC+PART > BOUNCE > BOUNCE TRACK) opens BOUNCE. Trig keys 1-8
 * add or remove tracks to merge; YES arms; NO closes or cancels.
 * Arm: the recorder takes the track itself (SRC3 = the track) or, when tracks
 * are merged, CUE with exactly those tracks cued; RLEN is one pass in master
 * 16ths and QREC is PLEN, so stock starts the take on the next pattern start
 * and ends it by itself. Done: the Part gets FLEX on the track's own buffer,
 * FX1/FX2 none and its recorder setup back; the pattern record gets one trig
 * on step 1 and no locks; merged tracks are muted. UNDO BOUNCE puts the Part
 * bytes, the whole pattern record and the mutes back from Bounce's own copy.
 *
 * Every write goes through stock's own routines where one exists (Part paste,
 * track write, the recorder mailbox), so the battery-backed copies follow.
 * Addresses: octabam docs/firmware (PARTS.md, STEP_LOCKS.md, RECORDER.md,
 * MIDI.md) and modules/free-loop/adapter.c; the text call and the lock index
 * as Pattern Sample Locks uses them. TESTING.md says which are measured. */
#include <stdint.h>
#include "modwerk_module.h"
#include "modwerk_events.h"

#define U8(a)  (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))

/* ---- state the UI shows (MIDI.md, PSL's native.c, free-loop's adapter.c) ---- */
#define BANK_PTR    0x46c82456u   /* long: the current bank's RAM */
#define BANK0       0x400e21e0u
#define BANK_STRIDE 0x9b340u
#define CUR_PART    0x100b14cfu   /* the current Part, 0..3 */
#define CUR_PATTERN 0x100b14d0u   /* the current pattern, 0..15 */
#define CUR_TRACK   0x80000000u   /* the current audio track, 0..7 */
#define MIDI_MODE   0x80000012u   /* nonzero: MIDI tracks are shown */
#define TRANSPORT   0x800065b8u   /* long: 1 playing */
#define ROWS        0x46100b18u   /* the key matrix: row (code >> 3), bit (code & 7) */
#define MUTES       0x80000008u   /* long: bit 8+t muted, 16+t cued */
#define MUTES_CS1   0x100b14d4u   /* its battery-backed copy */
#define VOICE       0x800049d8u   /* + 0xa8 t: byte 1 nonzero while t's recorder runs */
#define LIMIT       0x46c7fe24u   /* long [t]: the last take's length, written at its stop */
#define REDRAW      0x46c7c72cu
#define LOCK_INDEX  0x46c7d48cu   /* + step: bit t, the track has a lock on that step */

/* ---- records (PARTS.md, STEP_LOCKS.md, ot_bank.py) ---- */
#define PAT_BYTES   0x8ed8u
#define TRK_BYTES   0x91au
#define PART_AT     0x8ed80u
#define PART_BYTES  0x18b2u
#define PAT_LEN     0x8e53u       /* pattern length, scale, scale mode (0 normal) */
#define PAT_SCALE   0x8e54u
#define PAT_MODE    0x8e55u
#define TRK_LEN     0x50u
#define TRK_SCALE   0x51u
#define TRK_LOCKS   0x59u
#define P_FX1       0x00u         /* + t */
#define P_FX2       0x08u
#define P_MACHINE   0x22u         /* + t: 0 STATIC 1 FLEX 2 THRU 3 NEIGHBOR 4 PICKUP */
#define P_SLOTS     0x2cau        /* + 5 t: the slot bytes, FLEX at +1 */
#define P_REC       0x602u        /* + 12 t: INAB INCD RLEN TRIG SRC3 LOOP FIN FOUT AB QREC QPL CD */
#define REC_INAB 0
#define REC_INCD 1
#define REC_RLEN 2
#define REC_SRC3 4
#define REC_QREC 9
#define SRC3_CUE 10u
#define QREC_PLEN 0u
#define FLEX 1u

/* ---- stock routines ---- */
#define REC_POST    0x40005178u   /* (track, word, quantised): the REC keys' mailbox */
#define PART_PASTE  0x40029a4cu   /* (src, part): working Part and CS1, unsaved bit, applied */
#define CS1_PATTERNS 0x1001614eu  /* the current bank's patterns, battery-backed (STEP_LOCKS.md) */
#define BANK_EDITED 0x9b332u      /* bank + this: the next bank write takes it */
#define PROJ_EDITED 0x100f8598u
#define P_SIG       60u           /* + 30 t: a Modwerk machine's two letters and version (modwerk_events.h) */
#define MACHINE_SET 0x400972fcu   /* (part, track, old machine): the transition Part Reload runs */
#define EDITED      0x40027e00u
#define TRACK_PREP  0x4009da20u   /* (track): prepare the track's steps again */
#define MUTE_EVENT  0x400053d8u   /* (0x1a, 0, 0, 0, 0, 0): the screen after a mute */
#define TEXT        0x40012bd8u
#define FONT        0x400ba876u
#define SURFACE     0x400bf10au

#define K_DOWN 0x20
#define K_REC  0x29
#define K_YES  0x31
#define K_NO   0x32
#define TAKE_WORD 0xc010u         /* start, SRC3 (free-loop's take word) */
#define STOP_WORD 0x80u

enum { CLOSED, SELECT, ARMED, RECORDING, MESSAGE, WAIT_PLAY };

struct slice {                    /* one track's Part bytes Bounce changes */
    uint8_t fx1, fx2, machine, slots[5], rec[12];
};
struct ctx {
    uint32_t bank;
    uint8_t pattern, part, track, merged;
    uint32_t mutes;
    struct slice part_bytes;
};

static unsigned phase, consumed_lo, consumed_hi, shown_ticks;
static const char *message;
static struct ctx arm;            /* the bounce in progress */
static struct ctx last;           /* the last finished bounce, for UNDO */
static unsigned undo_ready;
static uint8_t record_copy[TRK_BYTES];   /* the track's pattern record as it was (UNDO) */
static uint8_t record_new[TRK_BYTES];
static uint8_t part_buf[PART_BYTES];

static void call6(uint32_t fn, uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f)
{ ((void (*)(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t))(uintptr_t)fn)(a, b, c, d, e, f); }
static void call3(uint32_t fn, uint32_t a, uint32_t b, uint32_t c)
{ ((void (*)(uint32_t, uint32_t, uint32_t))(uintptr_t)fn)(a, b, c); }
static void call2(uint32_t fn, uint32_t a, uint32_t b)
{ ((void (*)(uint32_t, uint32_t))(uintptr_t)fn)(a, b); }
static void call1(uint32_t fn, uint32_t a) { ((void (*)(uint32_t))(uintptr_t)fn)(a); }
static void call0(uint32_t fn) { ((void (*)(void))(uintptr_t)fn)(); }

static void copy(uint8_t *to, const volatile uint8_t *from, unsigned n) { while (n--) *to++ = *from++; }
/* Struct copies by hand: there is no memcpy, and gcc calls it for a struct assignment. */
static void copy_ctx(struct ctx *to, const struct ctx *from) { copy((uint8_t *)to, (const uint8_t *)from, sizeof *to); }
static void redraw(void) { U32(REDRAW) = 1; }
static unsigned held(unsigned code) { return (U8(ROWS + (code >> 3)) >> (code & 7u)) & 1u; }
static unsigned recording(unsigned t) { return U8(VOICE + 0xa8u * t + 1u) != 0; }
static unsigned bank_ok(uint32_t b)
{ return b >= BANK0 && b <= BANK0 + 15u * BANK_STRIDE && (b - BANK0) % BANK_STRIDE == 0; }

static uint32_t pattern_at(const struct ctx *c) { return c->bank + c->pattern * PAT_BYTES; }
static uint32_t record_at(const struct ctx *c) { return pattern_at(c) + c->track * TRK_BYTES; }
static uint32_t part_at(const struct ctx *c) { return c->bank + PART_AT + c->part * PART_BYTES; }

/* The context the UI shows now; 0 when it is not an audio track view. */
static int current(struct ctx *c)
{
    uint32_t b = U32(BANK_PTR);
    unsigned p = U8(CUR_PATTERN), part = U8(CUR_PART), t = U8(CUR_TRACK);
    if (!bank_ok(b) || p >= 16u || part >= 4u || t >= 8u || U32(MIDI_MODE)) return 0;
    c->bank = b; c->pattern = (uint8_t)p; c->part = (uint8_t)part; c->track = (uint8_t)t;
    return 1;
}
static int same_place(const struct ctx *a, const struct ctx *b)
{ return a->bank == b->bank && a->pattern == b->pattern && a->part == b->part; }

/* One pass of the track, in master 16ths (6 ticks), or 0 when it is not a
 * whole number from 1 to 64 (RLEN's range). PER TRACK mode: the track's own
 * length and scale (rlen-plen's cave reads the same pair). */
static unsigned pass_steps(const struct ctx *c)
{
    static const uint8_t ticks[7] = {3, 4, 6, 8, 12, 24, 48};   /* 2X ... 1/8X */
    uint32_t pat = pattern_at(c), rec = record_at(c);
    unsigned per_track = U8(pat + PAT_MODE) != 0;
    unsigned len = per_track ? U8(rec + TRK_LEN) : U8(pat + PAT_LEN);
    unsigned scale = per_track ? U8(rec + TRK_SCALE) : U8(pat + PAT_SCALE);
    if (scale > 6u || !len) return 0;
    unsigned t = len * ticks[scale];
    if (t % 6u || t / 6u > 64u) return 0;
    return t / 6u;
}

static void read_slice(struct slice *s, uint32_t part, unsigned t)
{
    s->fx1 = U8(part + P_FX1 + t); s->fx2 = U8(part + P_FX2 + t); s->machine = U8(part + P_MACHINE + t);
    copy(s->slots, (const volatile uint8_t *)(uintptr_t)(part + P_SLOTS + 5u * t), 5);
    copy(s->rec, (const volatile uint8_t *)(uintptr_t)(part + P_REC + 12u * t), 12);
}
static void write_slice(uint8_t *part, const struct slice *s, unsigned t)
{
    part[P_FX1 + t] = s->fx1; part[P_FX2 + t] = s->fx2; part[P_MACHINE + t] = s->machine;
    for (unsigned i = 0; i < 5u; ++i) part[P_SLOTS + 5u * t + i] = s->slots[i];
    for (unsigned i = 0; i < 12u; ++i) part[P_REC + 12u * t + i] = s->rec[i];
}

/* The mute and cue long and its battery-backed copy, as stock's mute stores it. */
static void set_mutes(uint32_t value)
{
    uint16_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    U32(MUTES) = value; U32(MUTES_CS1) = value;
    __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory");
    call6(MUTE_EVENT, 0x1a, 0, 0, 0, 0, 0);
}

/* The lock index of the current pattern, for one track, from its record. */
static void lock_index(const struct ctx *c)
{
    uint32_t rec = record_at(c);
    for (unsigned step = 0; step < 64u; ++step) {
        unsigned locked = 0;
        for (unsigned slot = 0; slot < 31u && !locked; ++slot)
            locked = U8(rec + TRK_LOCKS + 32u * step + slot) != 0xffu;
        uint8_t bit = (uint8_t)(1u << c->track), v = U8(LOCK_INDEX + step);
        U8(LOCK_INDEX + step) = locked ? (uint8_t)(v | bit) : (uint8_t)(v & ~bit);
    }
}

/* Bytes into the working record and its battery-backed copy, interrupts held
 * for one span at a time so the sequencer reads a span wholly old or new. */
static void write_span(uint32_t work, uint32_t cs1, const uint8_t *src, unsigned n)
{
    uint16_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    for (unsigned i = 0; i < n; ++i) { U8(work + i) = src[i]; U8(cs1 + i) = src[i]; }
    __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory");
}
/* The whole record: stock's track write (0x40029754) left it unchanged on the
 * unit (2 December 2026), so Bounce writes it as Pattern Sample Locks does. */
static void write_record(const struct ctx *c, const uint8_t *src)
{
    uint32_t work = record_at(c), cs1 = CS1_PATTERNS + c->pattern * PAT_BYTES + c->track * TRK_BYTES;
    write_span(work, cs1, src, TRK_LOCKS);
    for (unsigned step = 0; step < 64u; ++step)
        write_span(work + TRK_LOCKS + 32u * step, cs1 + TRK_LOCKS + 32u * step, src + TRK_LOCKS + 32u * step, 32u);
    write_span(work + TRK_LOCKS + 64u * 32u, cs1 + TRK_LOCKS + 64u * 32u, src + TRK_LOCKS + 64u * 32u,
               TRK_BYTES - TRK_LOCKS - 64u * 32u);
    lock_index(c);
    U32(c->bank + BANK_EDITED) = 1; U32(PROJ_EDITED) = 1;
    call0(EDITED);
    call1(TRACK_PREP, c->track);
}

/* A Modwerk machine (Grain, POLY8 ...) signs the track in the Part; only the
 * base switches a track off one, so Bounce does not bounce into it yet. */
static unsigned modwerk_machine(uint32_t part, unsigned t)
{
    uint32_t s = part + P_SIG + 30u * t;
    unsigned a = U8(s), b = U8(s + 1), v = U8(s + 2);
    return a >= 'A' && a <= 'Z' && ((b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9')) && v >= 1u && v <= 9u
           && U8(part + P_MACHINE + t) == FLEX;
}

static void show(const char *text) { message = text; phase = MESSAGE; shown_ticks = 0; redraw(); }
static void close_view(void) { phase = CLOSED; message = 0; redraw(); }

/* ---- arm, cancel, finish, undo ---- */
static void open_select(void)
{
    struct ctx c;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY) return;
    if (!current(&c)) { show("AUDIO TRACKS ONLY"); return; }
    copy_ctx(&arm, &c); arm.merged = (uint8_t)(1u << c.track);
    phase = SELECT; message = 0; redraw();
}

static void start(void)
{
    struct ctx now;
    if (!current(&now) || !same_place(&now, &arm) || now.track != arm.track) { show("TRACK CHANGED"); return; }
    unsigned t = arm.track, steps = pass_steps(&arm);
    unsigned merge = arm.merged != (uint8_t)(1u << t);
    if (!steps) { show("PASS OVER 64 STEPS"); return; }
    if (recording(t)) { show("RECORDER BUSY"); return; }
    uint32_t part = part_at(&arm);
    if (modwerk_machine(part, t)) { show("MODWERK MACHINE: SET FLEX"); return; }
    arm.mutes = U32(MUTES);
    read_slice(&arm.part_bytes, part, t);
    copy(record_copy, (const volatile uint8_t *)(uintptr_t)record_at(&arm), TRK_BYTES);

    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    uint8_t *r = part_buf + P_REC + 12u * t;
    r[REC_INAB] = 0; r[REC_INCD] = 0; r[REC_RLEN] = (uint8_t)(steps - 1u);
    r[REC_SRC3] = (uint8_t)(merge ? SRC3_CUE : t + 1u); r[REC_QREC] = QREC_PLEN;
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, arm.part);
    if (merge) set_mutes((arm.mutes & ~0x00ff0000u) | (uint32_t)arm.merged << 16);
    U32(LIMIT + 4u * t) = 0;
    if (U32(TRANSPORT)) { call3(REC_POST, t, TAKE_WORD, 1); phase = ARMED; }
    else phase = WAIT_PLAY;          /* stopped: stock started the take at once (unit, 2 December 2026) */
    redraw();
}

/* Put back the recorder setup (and the cue bits) without any bounce. */
static void cancel(const char *why)
{
    unsigned t = arm.track;
    if (recording(t)) call3(REC_POST, t, STOP_WORD, 0);
    struct ctx now;
    if (current(&now) && same_place(&now, &arm)) {
        uint32_t part = part_at(&arm);
        copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
        for (unsigned i = 0; i < 12u; ++i) part_buf[P_REC + 12u * t + i] = arm.part_bytes.rec[i];
        call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, arm.part);
    }
    if (U32(MUTES) != arm.mutes) set_mutes(arm.mutes);
    show(why);
}

static void finish(void)
{
    struct ctx now;
    unsigned t = arm.track;
    if (!current(&now) || !same_place(&now, &arm)) { cancel("PATTERN CHANGED"); return; }
    if (!U32(LIMIT + 4u * t)) { cancel("TAKE INCOMPLETE"); return; }
    uint32_t part = part_at(&arm);
    unsigned old = U8(part + P_MACHINE + t);
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    struct slice s;                           /* the recorder setup as it was */
    copy((uint8_t *)&s, (const uint8_t *)&arm.part_bytes, sizeof s);
    s.machine = FLEX; s.fx1 = 0; s.fx2 = 0; s.slots[FLEX] = (uint8_t)(0x80u + t);
    write_slice(part_buf, &s, t);
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, arm.part);
    if (old != FLEX) call3(MACHINE_SET, arm.part, t, old);

    for (unsigned i = 0; i < TRK_BYTES; ++i) record_new[i] = record_copy[i];
    for (unsigned i = 0; i < 64u; ++i) record_new[i] = 0;                 /* the eight step masks */
    record_new[7] = 1;                                                    /* mask 0, step 1 */
    for (unsigned i = 0; i < 64u * 32u; ++i) record_new[TRK_LOCKS + i] = 0xffu;
    write_record(&arm, record_new);

    uint32_t mutes = arm.mutes | ((uint32_t)(arm.merged & (uint8_t)~(1u << t)) << 8);
    if (U32(MUTES) != mutes) set_mutes(mutes);
    copy_ctx(&last, &arm); undo_ready = 1;
    show("BOUNCED");
}

static void undo(void)
{
    struct ctx now;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY) return;
    if (!undo_ready) { show("NOTHING TO UNDO"); return; }
    if (!current(&now) || !same_place(&now, &last)) { show("UNDO: OPEN ITS PATTERN"); return; }
    unsigned t = last.track;
    uint32_t part = part_at(&last);
    unsigned old = U8(part + P_MACHINE + t);
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    write_slice(part_buf, &last.part_bytes, t);
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, last.part);
    if (old != last.part_bytes.machine) call3(MACHINE_SET, last.part, t, old);
    write_record(&last, record_copy);
    uint32_t bits = (uint32_t)last.merged << 8;
    uint32_t mutes = (U32(MUTES) & ~bits) | (last.mutes & bits);
    if (U32(MUTES) != mutes) set_mutes(mutes);
    undo_ready = 0;
    show("BOUNCE UNDONE");
}

/* ---- hooks ---- */
void module_tick(struct modwerk_runtime_api *api)
{
    if (phase == WAIT_PLAY) {
        if (U32(TRANSPORT)) { call3(REC_POST, arm.track, TAKE_WORD, 1); phase = ARMED; redraw(); }
    } else if (phase == ARMED) {
        if (recording(arm.track)) { phase = RECORDING; redraw(); }
    } else if (phase == RECORDING) {
        if (!U32(TRANSPORT)) cancel("STOPPED - NO BOUNCE");
        else if (!recording(arm.track)) finish();
    } else if (phase == MESSAGE && ++shown_ticks > 90u) close_view();
    /* The readout: phase, merged tracks, transport, the track's recorder, UNDO ready. */
    api->value = (uint32_t)phase << 24 | (uint32_t)arm.merged << 16 | (U32(TRANSPORT) ? 0x200u : 0)
               | (recording(arm.track) ? 0x100u : 0) | undo_ready;
}

int module_key(int code, int pressed)
{
    if (code < 0 || code >= 64) return 0;
    unsigned *consumed = code < 32 ? &consumed_lo : &consumed_hi;
    unsigned bit = 1u << ((unsigned)code & 31u);
    if (!pressed) {
        if (!(*consumed & bit)) return 0;
        *consumed &= ~bit; return 1;
    }
    if (*consumed & bit) return 1;
    if (phase == CLOSED) {
        if (code != K_REC || !held(K_DOWN)) return 0;
        open_select();
    } else if (phase == SELECT) {
        if (code < 8) {
            if ((unsigned)code != arm.track) arm.merged ^= (uint8_t)(1u << code);
            redraw();
        } else if (code == K_YES) start();
        else if (code == K_NO) close_view();
        else { close_view(); return 0; }
    } else if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY) {
        if (code != K_NO) return 0;
        cancel("BOUNCE CANCELLED");
    } else {
        close_view();
        if (code != K_YES && code != K_NO) return 0;
    }
    *consumed |= bit;
    return 1;
}

int module_enc(int encoder, int delta)
{
    (void)encoder; (void)delta;
    return phase == SELECT;           /* no stock edit under the open window */
}

/* ---- drawing: frame[x * 8 + 7 - y / 8], bit y % 8 (hello.c) ---- */
static void dot(unsigned char *f, unsigned x, unsigned y, unsigned on)
{
    unsigned char *b = &f[x * 8u + 7u - y / 8u], m = (unsigned char)(1u << (y % 8u));
    *b = on ? (unsigned char)(*b | m) : (unsigned char)(*b & ~m);
}
static void fill(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h, unsigned on)
{ for (unsigned a = x; a < x + w; ++a) for (unsigned b = y; b < y + h; ++b) dot(f, a, b, on); }
static void invert(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h)
{
    for (unsigned a = x; a < x + w; ++a) for (unsigned b = y; b < y + h; ++b)
        f[a * 8u + 7u - b / 8u] ^= (unsigned char)(1u << (b % 8u));
}
static void frame_box(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h)
{
    fill(f, x, y, w, 1, 1); fill(f, x, y + h - 1u, w, 1, 1);
    fill(f, x, y, 1, h, 1); fill(f, x + w - 1u, y, 1, h, 1);
}
static void text(unsigned char *f, unsigned x, unsigned top, const char *s)
{
    uint32_t surface[7];
    for (unsigned i = 0; i < 7u; ++i) surface[i] = U32(SURFACE + 4u * i);
    surface[3] = (uint32_t)(uintptr_t)f;
    ((void (*)(uint32_t, void *, int, int, int, const char *))(uintptr_t)TEXT)
        (FONT, surface, (int)x, 59 - (int)top, -1, s);
}
static void number(char *at, unsigned v)
{
    if (v >= 10u) *at++ = (char)('0' + v / 10u);
    *at++ = (char)('0' + v % 10u); *at = 0;
}
static void append(char *at, const char *s)
{
    while (*at) ++at;
    while ((*at++ = *s++)) ;
}

void module_draw(unsigned char *frame)
{
    if (phase == CLOSED || !frame) return;
    fill(frame, 6, 10, 116, 44, 0);
    frame_box(frame, 6, 10, 116, 44);
    char title[12];
    title[0] = 0; append(title, "BOUNCE T");
    title[8] = (char)('1' + arm.track); title[9] = 0;
    text(frame, 10, 13, phase == MESSAGE ? "BOUNCE" : title);
    invert(frame, 7, 12, 114, 7);
    if (phase == MESSAGE) { text(frame, 10, 27, message ? message : ""); return; }
    for (unsigned t = 0; t < 8u; ++t) {
        char label[3];
        label[0] = 'T'; label[1] = (char)('1' + t); label[2] = 0;
        unsigned x = 10u + 14u * t;
        text(frame, x, 22, label);
        if (arm.merged & (1u << t)) invert(frame, x - 1u, 21, 12, 7);
    }
    if (phase == SELECT) {
        char line[24];
        line[0] = 0; append(line, "PASS ");
        unsigned steps = pass_steps(&arm);
        if (steps) { number(line + 5, steps); append(line, " STEPS"); }
        else append(line, "OVER 64 STEPS");
        text(frame, 10, 31, line);
        text(frame, 10, 38, "TRIG 1-8: MERGE");
        text(frame, 10, 45, "YES: REC  NO: CLOSE");
    } else {
        text(frame, 10, 31, phase == WAIT_PLAY ? "PRESS PLAY" : phase == ARMED ? "WAITS FOR PATTERN START" : "RECORDING ONE PASS");
        text(frame, 10, 45, "NO: CANCEL");
    }
}

/* ---- FUNC+PART: the base's Part Edit window (ot_part_menu) ---- */
static const char *const bounce_actions[2] = {"BOUNCE TRACK", "UNDO BOUNCE"};
static void bounce_choose(unsigned action) { if (action) undo(); else open_select(); }
struct modwerk_part_menu bounce_part_menu = {MODWERK_PART_MENU_ABI, "BOUNCE", 2u, bounce_actions, bounce_choose, 0};
