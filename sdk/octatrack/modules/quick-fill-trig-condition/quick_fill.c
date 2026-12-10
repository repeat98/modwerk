/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Nathaniel Pavel
 *
 * QUICK FILL TRIG CONDITION for the Octatrack, OS 1.40C: in GRID RECORDING, hold
 * a trig and press PAGE to lock its condition: FILL, then NOT FILL, then no
 * lock. Stock's MICRO TIMING menu opens (or refreshes) to show it, as TRIG +
 * LEFT/RIGHT opens it. The Analog Rytm MKII module's FILL gesture, on PAGE.
 *
 * Several held trigs: the lowest held step's condition decides the next one and
 * every held step takes it, so they end up alike (the Rytm module's rule).
 *
 * The key comes through the base's module_key event, before stock's layers: no
 * stock code is patched. PAGE is taken only where stock would give it to its
 * pattern-page handler 0x4004ffc4 (the key cache, 0x46c7d8de + code * 24, press
 * at +0): a window whose layer binds PAGE keeps it. FUNC + PAGE (SCALE SETUP)
 * and UP/DOWN + PAGE (fill mode) stay stock. A taken press takes its release,
 * which would otherwise move the pattern page.
 *
 * What it writes is what stock's MICRO TIMING LEVEL editor 0x4002da60 writes:
 * the trig word's condition bits (6-0) in bank RAM and in the battery copy
 * 0x1001614e, the bank's edited flag (+0x9b332) and 0x100f8598, 0x40027e00 per
 * step, then the track's rebuild 0x4009da20 (track + 8 on a MIDI track). Then
 * the tail of stock's lock editor (0x40050ec2..): the held trigs count as used,
 * so they stay when released, and the trig LEDs. Then stock's TRIG + LEFT/RIGHT
 * handler 0x400435c4 opens MICRO TIMING, or refreshes it when it is open. PAGE
 * stays stock's wherever stock's MICRO TIMING would not open and write a
 * condition: an edit state other than 0 (0x4004361c..: states 1 and 2 open
 * nothing, and stock keeps the held-trig mask only in states 0 and 3; state 3
 * writes no condition), an audio track's machine 4, or LEFT not routed to the
 * trig-held handler while MICRO TIMING is closed (a window that binds neither).
 *
 * MKII and MKI panel codes (octabam docs/firmware/PANEL.md): TRIG 1-16 are keys
 * 0x00-0x0f, PAGE 0x1b, DOWN 0x20, FUNC 0x2d, UP 0x33, LEFT 0x34. Stock's
 * per-key state: 0x46c7d8f1 + code * 24, nonzero while the key is down.
 *
 * generate.py compiles this into quick_fill_core.s, the unit manifest.py
 * links; verify.py runs it on the host against a model of the memory it reads. */
#include <stdint.h>

#define TRIGS 16
#define KEY_PAGE 0x1b
#define KEY_DOWN 0x20
#define KEY_FUNC 0x2d
#define KEY_UP 0x33
#define KEY_LEFT 0x34

#define KEY_CACHE 0x46c7d8deu    /* + code * 24: the handlers stock's layers give the key; press at +0 */
#define KEY_STATE 0x46c7d8f1u    /* + code * 24: nonzero while the key is down */
#define PAGE_HANDLER 0x4004ffc4u /* stock's pattern-page key handler */
#define HELD_TRIGS 0x460d174au   /* u16, a bit per trig key held in GRID RECORDING */
#define HELD_PAGE 0x460d174cu    /* u32, the first step of the page those keys name */
#define GRID 0x460d1736u         /* GRID RECORDING */
#define MIDI_MODE 0x80000012u
#define EDIT_STATE 0x460d5db4u
#define BANK_PTR 0x46c82456u     /* the current bank's RAM */
#define CUR_TRACK 0x100b14ccu
#define CUR_PART 0x100b14cfu
#define CUR_PAT 0x100b14d0u
#define PAT_CS1 0x1001614eu      /* the current bank's patterns, battery copy: the same offsets */
#define BANK_EDITED 0x9b332u     /* bank + this */
#define EDITED 0x100f8598u
#define TRIG_USED 0x460d173au    /* the held trigs were used: stock keeps them on release */
#define PEND_KEEP 0x460d1a9eu    /* five u16 masks stock's lock editor clears */
#define PEND_X 0x460d10dcu

#define PAT_LEN 0x8ed8u
#define PARTS 0x8ed80u           /* bank + this + part * PART_LEN: the working Parts */
#define PART_LEN 0x18b2u
#define PART_MACHINE 0x22u       /* + track */
#define AUDIO_TRACK 0x91au
#define AUDIO_WORDS 0x89au       /* + step * 2: the trig word, condition in the low byte */
#define MIDI_TRACKS 0x48d0u
#define MIDI_TRACK 0x8b0u
#define MIDI_WORDS 0x830u

#define UNDO_OFF 0x40027e00u     /* () after each step's write, as the editors call it */
#define REBUILD 0x4009da20u      /* (track): the sequencer reads the track again */
#define LEDS 0x400418e0u         /* () */
#define MICRO_TIMING 0x400435c4u /* (key, edge): TRIG + LEFT/RIGHT, opens or refreshes MICRO TIMING */
#define MT_WINDOW 0x460d1014u    /* MICRO TIMING's window, nonzero while it is open */

#define COND_MASK 0x7fu
#define COND_NONE 0
#define COND_FILL 1
#define COND_NOT_FILL 2
#define MACHINE_NO_MT 4          /* stock opens no MICRO TIMING on an audio track with this machine */

#define MAGIC 0x51464331u        /* "QFC1": card builds do not zero .bss (docs/BUILDER_MEMORY.md) */

#ifdef QFC_HOST
/* verify.py's model: big-endian memory by target address, and a log of the stock calls. */
uint32_t qfc_r(uint32_t addr, unsigned bytes);
void qfc_w(uint32_t addr, unsigned bytes, uint32_t value);
void qfc_call(uint32_t addr, int a, int b);
#define R8(a) qfc_r((a), 1)
#define R16(a) qfc_r((a), 2)
#define R32(a) qfc_r((a), 4)
#define W8(a, v) qfc_w((a), 1, (v))
#define W16(a, v) qfc_w((a), 2, (v))
#define W32(a, v) qfc_w((a), 4, (v))
#define CALL0(f) qfc_call((f), 0, 0)
#define CALL1(f, x) qfc_call((f), (x), 0)
#define CALL2(f, x, y) qfc_call((f), (x), (y))
#else
#define R8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define R16(a) (*(volatile uint16_t *)(uintptr_t)(a))
#define R32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define W8(a, v) (*(volatile uint8_t *)(uintptr_t)(a) = (uint8_t)(v))
#define W16(a, v) (*(volatile uint16_t *)(uintptr_t)(a) = (uint16_t)(v))
#define W32(a, v) (*(volatile uint32_t *)(uintptr_t)(a) = (uint32_t)(v))
#define CALL0(f) ((void (*)(void))(uintptr_t)(f))()
#define CALL1(f, x) ((void (*)(int))(uintptr_t)(f))(x)
#define CALL2(f, x, y) ((void (*)(int, int))(uintptr_t)(f))((x), (y))
#endif

struct qfc_state {
    uint32_t magic;
    uint32_t taken;              /* PAGE presses taken (DIAG-style count) */
    uint8_t release;             /* a taken press waits for its release */
};
static struct qfc_state qfc;
/* Read once a call, so the state is addressed through a register: one relocation a function (as Butter Fingers). */
static struct qfc_state *volatile qfc_at = &qfc;

static struct qfc_state *ready(void)
{
    struct qfc_state *s = qfc_at;
    if (s->magic == MAGIC) return s;
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->magic = MAGIC;
    return s;
}

#ifdef QFC_HOST
void *qfc_state(unsigned *bytes) { *bytes = sizeof qfc; return &qfc; }   /* verify.py's garbage-state check */
#endif

static int key_down(int code) { return R8(KEY_STATE + (uint32_t)code * 24u) != 0; }

/* FILL, then NOT FILL, then no lock; any other condition goes to FILL. */
static unsigned next_fill(unsigned condition)
{
    if (condition == COND_FILL) return COND_NOT_FILL;
    return condition == COND_NOT_FILL ? COND_NONE : COND_FILL;
}

/* The held steps of the current track, a bit per trig key: the mask stock keeps, counting only keys that are down. */
static unsigned held_steps(void)
{
    unsigned mask = R16(HELD_TRIGS), held = 0;
    for (int key = 0; key < TRIGS; ++key)
        if (mask >> key & 1u && key_down(key)) held |= 1u << key;
    return held;
}

/* Whether stock's TRIG + LEFT would open MICRO TIMING here and its LEVEL write a condition (0x400435c4, 0x4002d338, 0x4002da60). */
static int condition_editable(unsigned bank, unsigned track, int midi)
{
    if (R32(EDIT_STATE) != 0) return 0;
    if (!R32(MT_WINDOW) && R32(KEY_CACHE + KEY_LEFT * 24u) != MICRO_TIMING) return 0;
    if (!midi) {
        uint32_t part = bank + PARTS + R8(CUR_PART) * PART_LEN;
        if (R8(part + PART_MACHINE + track) == MACHINE_NO_MT) return 0;
    }
    return 1;
}

/* Every held step takes the step after the lowest one's condition. Returns whether anything was written. */
static int write_held(unsigned held)
{
    uint32_t bank = R32(BANK_PTR);
    unsigned track = R8(CUR_TRACK), midi = R32(MIDI_MODE) != 0;
    uint32_t first = R32(HELD_PAGE);
    if (!condition_editable(bank, track, midi)) return 0;
    uint32_t words = R8(CUR_PAT) * PAT_LEN
        + (midi ? MIDI_TRACKS + track * MIDI_TRACK + MIDI_WORDS : track * AUDIO_TRACK + AUDIO_WORDS);
    int condition = -1;
    for (int key = 0; key < TRIGS; ++key) {
        if (!(held >> key & 1u)) continue;
        uint32_t at = words + (first + (uint32_t)key) * 2u + 1u;   /* the trig word's low byte */
        uint8_t byte = (uint8_t)R8(bank + at);
        if (condition < 0) condition = (int)next_fill(byte & COND_MASK);
        W8(bank + at, (byte & ~COND_MASK) | (unsigned)condition);
        W8(PAT_CS1 + at, (R8(PAT_CS1 + at) & ~COND_MASK) | (unsigned)condition);
        W32(bank + BANK_EDITED, 1);
        W32(EDITED, 1);
        CALL0(UNDO_OFF);
    }
    if (condition < 0) return 0;
    CALL1(REBUILD, (int)(midi ? track + 8u : track));
    /* As stock's lock editor ends: the held trigs were used, so a quick press does not remove them on release. */
    W32(TRIG_USED, 1);
    for (unsigned i = 0; i < 5; ++i) W16(PEND_KEEP + 2u * i, 0);
    W16(PEND_X, 0);
    CALL0(LEDS);
    return 1;
}

int qfc_key(int code, int pressed)
{
    struct qfc_state *s = ready();
    if (code != KEY_PAGE) return 0;
    if (!pressed) {
        if (!s->release) return 0;
        s->release = 0;
        return 1;
    }
    s->release = 0;              /* a press stock takes owns its release, whatever came before */
    if (!R32(GRID) || R32(KEY_CACHE + KEY_PAGE * 24u) != PAGE_HANDLER) return 0;
    if (key_down(KEY_FUNC) || key_down(KEY_UP) || key_down(KEY_DOWN)) return 0;
    unsigned held = held_steps();
    if (!held || !write_held(held)) return 0;
    CALL2(MICRO_TIMING, KEY_LEFT, 1);
    s->release = 1;
    s->taken++;
    return 1;
}
