/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Aßfalg
 *
 * LAZY CHOP: slice a sample by tapping the trig keys while it plays.
 * Idea: 8thmyth (octabam LAZY CHOP); this is Modwerk's own implementation on the
 * base's sample-editor service (sdk/machines/octatrack/SAMPLE_EDITOR.md).
 *
 * The base adds a LAZY CHOP row to the AED SLICE menu (ot_sample_editor_actions)
 * and calls lc_open with a one-use token. From then on, on the UI task:
 *   TRIG 1          the current track plays its sample (a stock trigger, as a
 *                   MIDI note-on posts it); slice 1 starts at trim start.
 *   next trig       ends the slice and starts the next one where the track's
 *                   voice is reading. Pages of 16: after TRIG 16, TRIG 1 again.
 *   last trig again undoes the last cut (TRIG 1 with only slice 1: plays again).
 *   PAGE            ZERO SNAP on or off (the base's analysis, after its YES).
 *   YES             hands the starts to the base, which asks the stock
 *                   CREATE/REPLACE SLICES? question and writes them.
 *   NO              ends the mode; nothing was written.
 *   PLAY, STOP      stock, the mode stays. Any other key ends the mode
 *                   (nothing written) and goes to stock.
 * The 64th slice hands the starts over by itself.
 *
 * Nothing is written while chopping: the cuts live here until the base's
 * confirmation, so NO or leaving the page leaves the old slices untouched.
 * While chopping, ev_voice_bind drops the sequencer's restarts of the chopped
 * track (one pass for our own trigger), so the take plays straight on while
 * the pattern runs; ev_in_use is 1 only then, so the hook rests otherwise.
 *
 * Stock RAM read (OS 1.40C, as other Modwerk modules read it): the current
 * track 0x100b14cc (Play Modes, Midiverb); the per-track voice records at
 * 0x800049d8 + 168 t, active byte at +0, reader frame at +68 (Amiga); the
 * per-track command words at 0x46c80354 + 4 t, 29 = trigger (POLY8).
 * Toasts go through stock's 0x4005a2b8(text, ticks), only from key handling
 * (Play Modes: opening it from the frame path crashed a unit).
 */
#include <stdint.h>
#include "modwerk_module.h" /* sdk/runtime/loader, on the include path */
#include "../../machines/octatrack/include/modwerk_sample_editor.h"
#include "../../machines/octatrack/include/modwerk_events.h"

#define KEY_PAGE 0x1b
#define KEY_STOP 0x27
#define KEY_PLAY 0x28
#define KEY_YES 0x31
#define KEY_NO 0x32
#define TRIGS 16u
#define MAX_SLICES MODWERK_SAMPLE_EDITOR_SLICES
#define MIN_FRAMES 64u          /* stock's shortest slice */
#define CMD_TRIGGER 29u
#define TOAST_TICKS 0x3cu       /* 1 s at the 60 Hz UI tick; must be > 0 */
#define BUSY_TICKS 120u        /* 2 s of asking a busy editor again */
#define ARM_TICKS 6u            /* our trigger's one pass through ev_voice_bind lapses after this */

#ifdef LC_HOST
uint8_t lc_host_track, lc_host_active[8];
uint32_t lc_host_reader[8], lc_host_command[8];
char lc_host_toast[32];
static void lc_toast(const char *s)
{ unsigned i = 0; while (s[i] && i < 31) { lc_host_toast[i] = s[i]; ++i; } lc_host_toast[i] = 0; }
#define CUR_TRACK (lc_host_track)
#define VOICE_ACTIVE(t) (lc_host_active[t])
#define VOICE_READER(t) (lc_host_reader[t])
#define COMMAND(t) (lc_host_command[t])
#else
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define CUR_TRACK U8(0x100b14ccu)
#define VOICE_ACTIVE(t) U8(0x800049d8u + 168u * (t))
#define VOICE_READER(t) U32(0x800049d8u + 168u * (t) + 68u)
#define COMMAND(t) U32(0x46c80354u + 4u * (t))
static void lc_toast(const char *s) { ((void (*)(const char *, unsigned))0x4005a2b8u)(s, TOAST_TICKS); }
#endif

enum { IDLE, READY, CHOPPING, SENDING };

static const struct modwerk_sample_editor_api *editor;
static uint32_t token, state, track, snap, armed, reply, busy, code_toast;
static uint32_t trim_start, trim_end, old_count;
static struct modwerk_sample_grid cuts;      /* cuts.count slices placed, starts[0] = trim start */
static uint32_t taken[2];                    /* keys whose release we take too */
static char text[24];

static const struct modwerk_sample_editor_options_api *options(void)
{
    return editor && editor->bytes >= sizeof(struct modwerk_sample_editor_options_api) ?
        (const struct modwerk_sample_editor_options_api *)(const void *)editor : 0;
}

static void finish(void)
{
    if (editor && token && state != SENDING) editor->cancel(token);
    editor = 0; token = 0; state = IDLE; armed = 0; cuts.count = 0;
}

static char *put(char *at, const char *s) { while (*s) *at++ = *s++; *at = 0; return at; }
static char *num(char *at, uint32_t v)
{
    if (v >= 10) *at++ = (char)('0' + v / 10u);
    *at++ = (char)('0' + v % 10u); *at = 0; return at;
}
static void say_slice(uint32_t n) { num(put(text, "SLICE "), n); lc_toast(text); }
static void say_page(uint32_t first)
{ char *at = num(put(text, "SLICES "), first); *at++ = '-'; num(at, first + 15u); lc_toast(text); }

static void play(void)
{
    armed = ARM_TICKS;
    COMMAND(track) = CMD_TRIGGER;
}

/* Hand the starts to the base: it owns the stock question, the write and SNAP. */
static void send(void)
{
    const struct modwerk_sample_editor_options_api *o = options();
    reply = snap && o && o->replace_options ? o->replace_options(token, &cuts, MODWERK_SAMPLE_SNAP_ZERO)
                                            : editor->replace(token, &cuts);
    if (reply == MODWERK_SAMPLE_CONFIRMING) { state = SENDING; finish(); return; }   /* the base owns it now */
    if (reply == MODWERK_SAMPLE_BUSY && state != SENDING) { state = SENDING; busy = BUSY_TICKS; return; }
    if (reply == MODWERK_SAMPLE_BUSY && busy && --busy) return;                     /* module_tick asks again */
    state = CHOPPING;                                                               /* so finish() cancels */
    if (code_toast) lc_toast(reply == MODWERK_SAMPLE_BUSY ? "EDITOR BUSY" : "CHOP REFUSED");
    finish();
}

void lc_open(uint32_t opened, const struct modwerk_sample_editor_api *api)
{
    struct modwerk_sample_view view;
    finish();
    if (!opened || !api || api->abi != MODWERK_SAMPLE_EDITOR_ABI || api->bytes < sizeof *api ||
        !api->copy || !api->cancel || !api->replace) return;
    editor = api; token = opened;
    if (api->copy(opened, &view) != MODWERK_SAMPLE_OK || view.trim_end <= view.trim_start ||
        view.trim_end - view.trim_start < 2u * MIN_FRAMES || CUR_TRACK >= 8u) {
        lc_toast("CANNOT CHOP THIS");
        finish();
        return;
    }
    track = CUR_TRACK; trim_start = view.trim_start; trim_end = view.trim_end; old_count = view.count;
    if (!options() || !options()->replace_options) snap = 0;
    cuts.count = 0; state = READY;
    lc_toast(snap ? "LAZY CHOP SNAP: TRIG 1" : "LAZY CHOP: TRIG 1");
}

const struct modwerk_sample_action lc_sample_action = {
    MODWERK_SAMPLE_EDITOR_ABI, MODWERK_SAMPLE_ACTION_BYTES, 0x4c43484fu /* "LCHO" */, 0, lc_open,
    "LAZY CHOP", {0, 0, 0}
};

static void trig(uint32_t key)
{
    uint32_t n = cuts.count, expected = n % TRIGS, last = (n + TRIGS - 1u) % TRIGS;
    if (state == READY) {
        if (key != 0) return;
        cuts.starts[0] = trim_start; cuts.count = 1; state = CHOPPING;
        play();
        return;
    }
    if (n == 1 && key == 0) { play(); return; }                /* start again from the top */
    if (key == last && n > 1) {                               /* undo the last cut */
        cuts.count = --n;
        if (n % TRIGS == 0) say_page(n - TRIGS + 1u); else lc_toast("UNDO");
        return;
    }
    if (key != expected) return;                              /* only the next key in order cuts */
    if (!VOICE_ACTIVE(track)) { lc_toast("NOT PLAYING"); return; }
    uint32_t at = VOICE_READER(track), prev = cuts.starts[n - 1];
    if (at < prev) { lc_toast("LOOPED"); return; }
    if (at < prev + MIN_FRAMES || at + MIN_FRAMES > trim_end) return;
    cuts.starts[n] = at; cuts.count = ++n;
    if (n == MAX_SLICES) { send(); return; }
    if (n % TRIGS == 0) say_page(n + 1u); else say_slice(n);
}

/* Keys while the mode is open. The release of a key we took is taken too. */
int module_key(int code, int pressed)
{
    if (code < 0 || code >= 64) return 0;
    uint32_t bit = 1u << ((unsigned)code & 31u), *mask = &taken[(unsigned)code >> 5];
    if (!pressed) { if (*mask & bit) { *mask &= ~bit; return 1; } return 0; }
    if (state != READY && state != CHOPPING) return 0;
    code_toast = 1;
    if (code == KEY_PLAY || code == KEY_STOP) return 0;          /* transport stays stock */
    if (code < (int)TRIGS) trig((uint32_t)code);
    else if (code == KEY_PAGE) {
        const struct modwerk_sample_editor_options_api *o = options();
        snap = o && o->replace_options ? !snap : 0;
        lc_toast(o && o->replace_options ? (snap ? "ZERO SNAP ON" : "ZERO SNAP OFF") : "NO SNAP ON THIS BASE");
    }
    else if (code == KEY_YES) {
        if (cuts.count) send(); else { lc_toast("NO SLICES"); finish(); }
    }
    else if (code == KEY_NO) { lc_toast("CHOP CANCELLED"); finish(); }
    else { code_toast = 0; finish(); return 0; }               /* leaving: nothing written */
    code_toast = 0;
    *mask |= bit;
    return 1;
}

/* The encoders would move stock's markers under the cuts: hold them while chopping. */
int module_enc(int encoder, int delta)
{
    (void)encoder; (void)delta;
    return state == READY || state == CHOPPING;
}

void module_tick(struct modwerk_runtime_api *api)
{
    if (armed) --armed;
    if (state == SENDING && editor) send();                     /* the base was busy: ask again */
    if (api) api->value = 0x4c430000u | (state << 8) | cuts.count;
}

/* While chopping, the sequencer does not restart the chopped track; our own trigger passes once. */
int lc_voice_bind(unsigned t)
{
    if (state != CHOPPING || t != track) return MODWERK_EV_PASS;
    if (armed) { armed = 0; return MODWERK_EV_PASS; }
    return MODWERK_EV_DROP;
}

unsigned lc_in_use(void) { return state == READY || state == CHOPPING; }

#ifdef LC_HOST
uint32_t lc_host_state(void) { return state; }
uint32_t lc_host_count(void) { return cuts.count; }
uint32_t lc_host_start(uint32_t i) { return cuts.starts[i]; }
uint32_t lc_host_snap(void) { return snap; }
#endif
