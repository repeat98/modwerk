/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 repeat98
 *
 * PAGE LOOP for the Octatrack, OS 1.40C: in GRID RECORDING, hold PAGE and tap
 * trig 1-4. The current track loops that 16-step page while every other track
 * plays the whole pattern. The same combo ends it, and so does a pattern or
 * bank change; the track then lands where it would have been, in time.
 *
 * The sequencer keeps one step byte a track (0x800064d0 + track: audio 0-7,
 * MIDI 8-15) and every reader (the trig build, locks, micro timing, the LEDs)
 * reads it. Once a track step, stock adds one to it and compares the sum with
 * the track's length; at the length it clears the byte. Two detours a pass
 * (hooks.s) hand those moments to pl_step and pl_wrap. For the looped track
 * they keep the true position in pl_true and store the page's step in the
 * byte; the length compare still sees the true position, so the pattern's end
 * and the swing grid stay stock's. A byte that is not the one PAGE LOOP stored
 * was written by stock (PLAY, a restart, a pattern change) and becomes the
 * true position.
 *
 * Timing: nothing here counts time. The step hooks run when stock advances a
 * track, so tempo, track speed, scale and swing are the sequencer's own.
 *
 * Contexts: pl_key runs on the UI task (the base's module_key event, before
 * stock's layers). pl_step and pl_wrap run in the sequencer tick: they read
 * and write only this module's state and the step byte, and call nothing.
 * They share one word, pl.cfg (track | page << 8), written by the UI in one
 * store, so the tick never sees half of a change.
 *
 * generate.py compiles this into pageloop_unit.s with hooks.s; verify.py runs
 * it on the host against a model of the memory it reads. */
#include <stdint.h>

#define KEY_PAGE 0x1b
#define KEY_FUNC 0x2d
#define KEY_STATE 0x46c7d8f1u    /* + code * 24: nonzero while the key is down */
#define KEY_CACHE 0x46c7d8deu    /* + code * 24: the handler stock gave the key at its press */
#define PAGE_HANDLER 0x4004ffc4u /* stock's PAGE key handler */
#define PAGE_USED 0x460d1754u    /* nonzero: PAGE's release flips no page (stock's PAGE + REC/PLAY/STOP set it) */
#define GRID 0x460d1736u         /* GRID RECORDING */
#define MIDI_MODE 0x80000012u
#define CUR_TRACK 0x100b14ccu
#define CUR_PAT 0x100b14d0u
#define BANK_PTR 0x46c82456u     /* the current bank's RAM */
#define BANKS 0x400e21e0u        /* bank 0's RAM; a bank is BANK_LEN */
#define BANK_LEN 0x9b340u
#define TRACK_PAT 0x46c77b89u    /* + track: the pattern the sequencer plays on it */
#define TRACK_BANK 0x46c769b0u   /* + track: its bank */
#define TOAST 0x4005a2b8u        /* (text, duration in 1/60 s): key context only */

#define PAT_LEN 0x8ed8u
#define PAT_STEPS 0x8e53u        /* the pattern's length */
#define PAT_PER_TRACK 0x8e55u    /* nonzero: each track has its own length */
#define AUDIO_LEN 0x50u          /* + track * AUDIO_TRACK: an audio track's own length */
#define AUDIO_TRACK 0x91au
#define MIDI_LEN 0x48f8u         /* + (track - 8) * MIDI_TRACK */
#define MIDI_TRACK 0x8b0u

#define TRACKS 16
#define PAGES 4
#define NONE 0xffu
#define MAGIC 0x504c4f31u        /* "PLO1": card builds do not zero .bss (docs/BUILDER_MEMORY.md) */

#ifdef PL_HOST
uint32_t pl_r(uint32_t addr, unsigned bytes);
void pl_w(uint32_t addr, unsigned bytes, uint32_t value);
void pl_toast(const char *text, int duration);
#define R8(a) pl_r((a), 1)
#define R32(a) pl_r((a), 4)
#define W32(a, v) pl_w((a), 4, (v))
#define SAY(t) pl_toast((t), 60)
#else
#define R8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define R32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define W32(a, v) (*(volatile uint32_t *)(uintptr_t)(a) = (uint32_t)(v))
#define SAY(t) ((void (*)(const char *, int))(uintptr_t)TOAST)((t), 60)
#endif

struct pl_state {
    uint32_t magic;
    volatile uint32_t cfg;       /* looped track (NONE: none) | page << 8; the UI's one store */
    uint8_t taken;               /* a taken trig key (code + 1) waits for its release */
    uint8_t live[TRACKS];        /* the tick has a true position for this track */
    uint8_t pos[TRACKS];         /* the true position */
    uint8_t shown[TRACKS];       /* what PAGE LOOP stored in the step byte */
    uint8_t pat[TRACKS];         /* the pattern and bank it loops: a change ends it */
    uint8_t bank[TRACKS];
};
static struct pl_state pl = { 0 };
/* Read once a call, so the state is addressed through a register: one relocation a function. */
static struct pl_state *volatile pl_at = &pl;

static struct pl_state *ready(void)
{
    struct pl_state *s = pl_at;
    if (s->magic == MAGIC) return s;
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->cfg = NONE;
    s->magic = MAGIC;
    return s;
}

#ifdef PL_HOST
void *pl_state_at(unsigned *bytes) { *bytes = sizeof pl; return &pl; }
#endif

/* A track's length in the pattern at `pattern` (its own under per-track scale, else the pattern's). */
static unsigned track_len(uint32_t pattern, unsigned track)
{
    if (!R8(pattern + PAT_PER_TRACK)) return R8(pattern + PAT_STEPS);
    if (track < 8) return R8(pattern + AUDIO_LEN + track * AUDIO_TRACK);
    return R8(pattern + MIDI_LEN + (track - 8) * MIDI_TRACK);
}

/* The step the looped track plays at true position `pos`: the same place in the page, wrapped at a short page. */
static unsigned page_step(unsigned page, unsigned len, unsigned pos)
{
    unsigned first = page * 16u, span = len - first;
    if (span > 16u) span = 16u;
    return first + (pos & 15u) % span;
}

/* Sequencer tick, once per track step: `stored` is the step byte before stock adds one. Returns the byte to
 * store in bits 7-0 and the position stock compares with the length in bits 15-8. */
unsigned pl_step(unsigned track, unsigned stored)
{
    struct pl_state *s = ready();
    uint32_t cfg = s->cfg;
    stored &= 0xffu;
    if ((cfg & 0xffu) != track) {
        if (!s->live[track]) return ((stored + 1u) & 0xffu) * 0x101u;   /* stock's own step */
        /* It looped and was let go: land on the true position, as if it had never looped. */
        unsigned pos = (stored == s->shown[track] ? s->pos[track] + 1u : stored + 1u) & 0xffu;
        s->live[track] = 0;
        return pos * 0x101u;
    }
    unsigned pat = R8(TRACK_PAT + track), bank = R8(TRACK_BANK + track);
    if (!s->live[track] || stored != s->shown[track]) {
        if (!s->live[track]) s->pat[track] = (uint8_t)pat, s->bank[track] = (uint8_t)bank;
        s->pos[track] = (uint8_t)stored;
    }
    unsigned pos = (s->pos[track] + 1u) & 0xffu;
    unsigned page = cfg >> 8 & 0xffu;
    uint32_t pattern = BANKS + (bank & 0x7fu) * BANK_LEN + (pat & 0x7fu) * PAT_LEN;
    unsigned len = track_len(pattern, track);
    if (pat != s->pat[track] || bank != s->bank[track] || page * 16u >= len) {
        /* A pattern or bank change, or a length that no longer has the page: the loop ends here. */
        if (s->cfg == cfg) s->cfg = NONE;
        s->live[track] = 0;
        return pos * 0x101u;
    }
    unsigned shown = page_step(page, len, pos);
    s->pos[track] = (uint8_t)pos;
    s->shown[track] = (uint8_t)shown;
    s->live[track] = 1;
    return shown | pos << 8;
}

/* Sequencer tick: stock reached the track's length and cleared its step byte. Returns the byte to store. */
unsigned pl_wrap(unsigned track)
{
    struct pl_state *s = ready();
    uint32_t cfg = s->cfg;
    if ((cfg & 0xffu) != track || !s->live[track]) return 0;
    unsigned first = (cfg >> 8 & 0xffu) * 16u;
    s->pos[track] = 0;
    s->shown[track] = (uint8_t)first;
    return first;
}

static const char *const loop_text[PAGES] = { "LOOP PAGE 1", "LOOP PAGE 2", "LOOP PAGE 3", "LOOP PAGE 4" };

/* The base's module_key: PAGE held + trig 1-4 in GRID RECORDING. Nonzero takes the key from stock. */
int pl_key(int code, int pressed)
{
    struct pl_state *s = ready();
    if (!pressed) {
        if (s->taken != code + 1) return 0;
        s->taken = 0;
        return 1;
    }
    if (code < 0 || code >= PAGES) return 0;
    if (!R32(GRID) || !R8(KEY_STATE + KEY_PAGE * 24u) || R32(KEY_CACHE + KEY_PAGE * 24u) != PAGE_HANDLER) return 0;
    if (R8(KEY_STATE + KEY_FUNC * 24u)) return 0;
    unsigned track = R8(CUR_TRACK) & 7u;
    if (R32(MIDI_MODE)) track += 8u;
    unsigned page = (unsigned)code;
    uint32_t cfg = s->cfg;
    s->taken = (uint8_t)(code + 1);
    W32(PAGE_USED, 1);           /* PAGE's release then pops its layer and flips no page */
    if (cfg == (track | page << 8)) {
        s->cfg = NONE;
        SAY("LOOP OFF");
        return 1;
    }
    uint32_t pattern = R32(BANK_PTR) + R8(CUR_PAT) * PAT_LEN;
    if (page * 16u >= track_len(pattern, track)) {
        SAY("NO SUCH PAGE");
        return 1;
    }
    s->cfg = track | page << 8;  /* one store: a track it leaves lands at its next step */
    SAY(loop_text[page]);
    return 1;
}
