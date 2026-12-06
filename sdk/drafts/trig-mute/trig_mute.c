/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Assfalg
 *
 * TRIG MUTE for the Octatrack, OS 1.40C: in GRID RECORDING on an audio track,
 * hold one or more steps and press FUNC to mute those trigs; again to unmute.
 * The lowest held step decides: it flips, and every other held step follows it.
 * An empty step held this way gets stock's new trig (placed on the press) muted.
 *
 * Modwerk's own implementation. The key comes through the base's module_key
 * event, before stock's layers: no stock code is patched. FUNC is taken only in
 * GRID RECORDING with a trig key of the current audio track down, not with UP or
 * DOWN, and outside an edit state; its release is taken with it. The held trigs
 * are marked used, as stock's lock editor does, so a held trig stays on release.
 *
 * The mute lives in this module's RAM, a 64-step mask per pattern and track of
 * the current bank (1 KiB), tagged with that bank's RAM pointer: another bank's
 * first gesture starts a clean table, and a power cycle forgets it. Nothing is
 * written to the pattern, the bank file or battery RAM, so a project opened
 * without the module is unchanged.
 *
 * What it does NOT do yet (no base hook): stop a muted trig from playing, and
 * blink its LED. tm_muted() is the query a base step hook and LED hook would
 * call (README, "Needs from the base").
 *
 * Stock addresses are those Quick Fill Trig Condition reads (its quick_fill.c
 * names each); verify.py runs this file on the host against a model of them. */
#include <stdint.h>

#define TRIGS 16
#define STEPS 64
#define PATTERNS 16
#define TRACKS 8
#define KEY_DOWN 0x20
#define KEY_FUNC 0x2d
#define KEY_UP 0x33

#define KEY_STATE 0x46c7d8f1u    /* + code * 24: nonzero while the key is down */
#define HELD_TRIGS 0x460d174au   /* u16, a bit per trig key held in GRID RECORDING */
#define HELD_PAGE 0x460d174cu    /* u32, the first step of the page those keys name */
#define GRID 0x460d1736u         /* GRID RECORDING */
#define MIDI_MODE 0x80000012u
#define EDIT_STATE 0x460d5db4u
#define BANK_PTR 0x46c82456u     /* the current bank's RAM */
#define CUR_TRACK 0x100b14ccu
#define CUR_PAT 0x100b14d0u
#define TRIG_USED 0x460d173au    /* the held trigs were used: stock keeps them on release */
#define PEND_KEEP 0x460d1a9eu    /* five u16 masks stock's lock editor clears */
#define PEND_X 0x460d10dcu
#define LEDS 0x400418e0u         /* () redraw the trig LEDs */

#define MAGIC 0x544d5431u        /* "TMT1": card builds do not zero .bss (docs/BUILDER_MEMORY.md) */

#ifdef TM_HOST
uint32_t tm_r(uint32_t addr, unsigned bytes);
void tm_w(uint32_t addr, unsigned bytes, uint32_t value);
void tm_call(uint32_t addr);
#define R8(a) tm_r((a), 1)
#define R16(a) tm_r((a), 2)
#define R32(a) tm_r((a), 4)
#define W16(a, v) tm_w((a), 2, (v))
#define W32(a, v) tm_w((a), 4, (v))
#define CALL0(f) tm_call(f)
#else
#define R8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define R16(a) (*(volatile uint16_t *)(uintptr_t)(a))
#define R32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define W16(a, v) (*(volatile uint16_t *)(uintptr_t)(a) = (uint16_t)(v))
#define W32(a, v) (*(volatile uint32_t *)(uintptr_t)(a) = (uint32_t)(v))
#define CALL0(f) ((void (*)(void))(uintptr_t)(f))()
#endif

struct tm_state {
    uint32_t magic;
    uint32_t bank;               /* the bank RAM pointer the table belongs to */
    uint32_t muted[PATTERNS][TRACKS][STEPS / 32];
    uint8_t release;             /* a taken FUNC press waits for its release */
};
static struct tm_state tm;
/* Read once a call, so the state is addressed through a register: one relocation a function. */
static struct tm_state *volatile tm_at = &tm;

static void clear(struct tm_state *s, uint32_t magic)
{
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->magic = magic;
}

static struct tm_state *ready(void)
{
    struct tm_state *s = tm_at;
    if (s->magic != MAGIC) clear(s, MAGIC);
    return s;
}

#ifdef TM_HOST
void *tm_state(unsigned *bytes) { *bytes = sizeof tm; return &tm; }
#endif

static int key_down(int code) { return R8(KEY_STATE + (uint32_t)code * 24u) != 0; }

/* Whether the step's trig is muted in the current bank: what a base step hook and LED hook would ask. */
int tm_muted(unsigned pattern, unsigned track, unsigned step)
{
    struct tm_state *s = ready();
    if (pattern >= PATTERNS || track >= TRACKS || step >= STEPS || s->bank != R32(BANK_PTR)) return 0;
    return (int)(s->muted[pattern][track][step >> 5] >> (step & 31u) & 1u);
}

/* Flip the lowest held step; the others follow it. Returns whether anything changed. */
static int toggle_held(struct tm_state *s)
{
    unsigned mask = R16(HELD_TRIGS), track = R8(CUR_TRACK), pattern = R8(CUR_PAT);
    uint32_t first = R32(HELD_PAGE), bank = R32(BANK_PTR);
    if (track >= TRACKS || pattern >= PATTERNS) return 0;
    if (s->bank != bank) {
        clear(s, MAGIC);
        s->bank = bank;
    }
    uint32_t *words = s->muted[pattern][track];
    int mute = -1;
    for (int key = 0; key < TRIGS; ++key) {
        if (!(mask >> key & 1u) || !key_down(key)) continue;
        uint32_t step = first + (uint32_t)key;
        if (step >= STEPS) continue;
        uint32_t bit = 1u << (step & 31u);
        if (mute < 0) mute = !(words[step >> 5] & bit);
        if (mute) words[step >> 5] |= bit;
        else words[step >> 5] &= ~bit;
    }
    return mute >= 0;
}

int tm_key(int code, int pressed)
{
    struct tm_state *s = ready();
    if (code != KEY_FUNC) return 0;
    if (!pressed) {
        if (!s->release) return 0;
        s->release = 0;
        return 1;
    }
    s->release = 0;              /* a press stock takes owns its release */
    if (!R32(GRID) || R32(MIDI_MODE) || R32(EDIT_STATE)) return 0;
    if (key_down(KEY_UP) || key_down(KEY_DOWN)) return 0;
    if (!toggle_held(s)) return 0;
    /* As stock's lock editor ends: the held trigs were used, so releasing them does not remove them. */
    W32(TRIG_USED, 1);
    for (unsigned i = 0; i < 5; ++i) W16(PEND_KEEP + 2u * i, 0);
    W16(PEND_X, 0);
    CALL0(LEDS);
    s->release = 1;
    return 1;
}
