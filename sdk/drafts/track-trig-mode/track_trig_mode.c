/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Aßfalg
 *
 * TRACK TRIG MODE: each audio track keeps its own trig mode (CHROMATIC, SLOTS
 * or SLICES). Idea: Hteah (ot-mods, via octabam's track-trig-mode); this is
 * Modwerk's own implementation and shares no code with it.
 *
 * Stock keeps one trig mode for the whole instrument: a long at 0x460d16f0,
 * 0 TRACKS, 1 CHROMATIC, 2 SLOTS, 3 SLICES, 4 QUICK MUTE, 5 DELAY CONTROL
 * (playmodes/INVESTIGATION.md). The current track is the byte at 0x100b14cc
 * and MIDI mode the long at 0x80000012 (track-solo, bounce). The module takes
 * no key and patches no stock code: once a UI tick it compares those three
 * words with what it saw last and acts only when one changed. After writing
 * the mode it calls stock's trig mode redraw (0x4004581c, no arguments).
 *
 * - A pick between CHROMATIC, SLOTS and SLICES is kept for the current track.
 * - A track change shows the new track's kept mode, when one is showing.
 * - TRACKS, QUICK MUTE and DELAY CONTROL are global: picked, they stay on any
 *   track and are never kept; stepping from them into CHROMATIC, SLOTS or
 *   SLICES lands on the track's kept mode and keeps nothing new.
 * - MIDI mode is left alone.
 * - A project load or a new project forgets every kept mode (ev_banks_load,
 *   ev_project_new). Nothing is saved with the project yet.
 *
 * generate.py compiles this into track_trig_mode_core.s, the unit manifest.py
 * links; verify.py runs it on the host. */
#include <stdint.h>

#define TRACKS 8u
#define NONE 0xffu
#define MAGIC 0x54544d31u      /* "TTM1": card builds do not zero .bss (docs/BUILDER_MEMORY.md) */

#ifdef TTM_HOST
uint32_t host_mode, host_midi, host_draws;
uint8_t host_track;
#define TRIG_MODE (&host_mode)
#define CUR_TRACK (&host_track)
#define MIDI_MODE (&host_midi)
#define DRAW_MODE() (++host_draws)
#else
#define TRIG_MODE ((volatile uint32_t *)0x460d16f0u)
#define CUR_TRACK ((volatile uint8_t *)0x100b14ccu)
#define MIDI_MODE ((volatile uint32_t *)0x80000012u)
/* Stock's no-argument redraw of the trig mode label and trig LEDs, so a mode
 * written here shows at once (not yet seen on a unit). */
#define DRAW_MODE() (((void (*)(void))0x4004581cu)())
#endif

struct ttm_state {
    uint32_t magic, last_mode;
    uint8_t last_track;        /* NONE: unknown (MIDI mode, a load, first tick) */
    uint8_t kept[TRACKS];      /* 0 none, else the track's own mode 1..3 */
};
static struct ttm_state ttm;
/* Read once a call: one relocation a function (butter-fingers' note on the package's relocation list). */
static struct ttm_state *volatile ttm_at = &ttm;

static struct ttm_state *ready(void)
{
    struct ttm_state *s = ttm_at;
    if (s->magic == MAGIC) return s;
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->magic = MAGIC;
    s->last_track = NONE;
    return s;
}

static int own(uint32_t mode) { return mode >= 1 && mode <= 3; }

struct ttm_api { volatile uint32_t value; };   /* modwerk_runtime_api */

void ttm_tick(struct ttm_api *api)
{
    struct ttm_state *s = ready();
    unsigned track = *CUR_TRACK;
    uint32_t mode = *TRIG_MODE;
    (void)api;
    if (*MIDI_MODE || track >= TRACKS) { s->last_track = NONE; return; }
    uint8_t kept = s->kept[track];
    if (track != s->last_track) {
        if (own(mode) && kept) mode = kept;
    } else if (mode != s->last_mode && own(mode)) {
        if (own(s->last_mode)) s->kept[track] = (uint8_t)mode;  /* a pick between the track's own modes */
        else if (kept) mode = kept;                              /* stepping out of a global mode */
    }
    if (mode != *TRIG_MODE) { *TRIG_MODE = mode; DRAW_MODE(); }
    s->last_track = (uint8_t)track;
    s->last_mode = mode;
}

/* ev_banks_load and ev_project_new: the next project starts with no kept modes. */
void ttm_forget(void)
{
    struct ttm_state *s = ready();
    for (unsigned i = 0; i < TRACKS; ++i) s->kept[i] = 0;
    s->last_track = NONE;
}

#ifdef TTM_HOST
void *ttm_state(unsigned *bytes) { *bytes = sizeof ttm; return &ttm; }
#endif
