/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: what a module may do to every track's voice, whatever its machine (include/mc/voice.h),
 * OS 1.13. Two tables of events.json: mw_voice_hooks (after each machine update) and mw_sound_word (k 31's owner).
 *
 * Where it rests (OS 1.13, read 1 December 2026):
 * - The voice loop (0x400a7d4a) runs every block, for each track t (0 .. 5): its voice at 0x42308828 + 0x31c t (+0
 *   the machine), the smoothed parameters at the loop's a2 + 14 + 66 t (k at + 2 k), then update (pmod, voice,
 *   params) through mw_update and render (out, voice) through mw_render (machines.c, base.json's sites). The stock amp
 *   chain (0x400a9252 envelope, 0x400a9430 VCA) runs inside render and reads the voice.
 * - Without a hook record mw_update holds the machines' own updates, so the loop calls them as stock does. With one,
 *   every entry is mw_voice_update, which calls the machine's own update (kept in `own`) and then the hooks. The UI
 *   tick switches the entries; each is one 32-bit store, so the audio interrupt reads one or the other.
 * - k 31's descriptor is stock's unused "Error" entry 4 (field -1), written at boot as a parameter of every machine
 *   (field 7) on k 31 with CC 73, an LFO and velocity destination. Without an owner its range is 0 .. 0: a CC or an
 *   edit that reaches it writes 0, which is stock's value (the setter holds a value to the descriptor's range).
 * - The knob's picture: a descriptor's interface object holds a std::function at +0x54 (storage +0x54, manager +0x5c,
 *   invoker +0x60); with a manager the OS calls invoker(storage, bitmap, x, y, value 8.8) in place of the number. Amp
 *   Decay's (0x4004e40c) picks one of 15 Bitmaps by the value and draws it with 0x40071da4(bitmap, picture, x, y, 1).
 *   The owner's pictures go the same way, with the base's own stateless manager. */
#include <stdint.h>
#include "loader.h"
#include "tables.h"
#include "mc/machine.h"
#include "mc/voice.h"

#define MACHINES (MW_MACHINE_FIRST + MW_MACHINE_SLOTS)
#define HOOKS (MODWERK_MW_VOICE_HOOKS - RUNTIME_EVENTS)
#define WORDS (MODWERK_MW_SOUND_WORD - RUNTIME_EVENTS)
#define DSTRIDE 56
#define W_DESC 4                                 /* k 31's descriptor */
#define W_CC 73
#define W_ORDER 75                               /* in the LFO's list, after P1 .. P4 (71 .. 74) */
#define VOICE0 0x42308828u
#define VOICE_BYTES 0x31cu
#define LONG_BYTES 16
#define SHORT_BYTES 6
#define NONE "----"
#define PIC_MGR 0x5c                             /* the interface object's picture: manager (0 none) and invoker */
#define PIC_FN 0x60

extern uint8_t mw_desc[];                        /* machines.c: the descriptors the OS reads */
extern uint32_t mw_update[];                     /* machines.c: the voice loop's updates */

typedef void (*update_fn)(int32_t pmod, char *voice, const char *params);

static uint32_t own[MACHINES];                   /* each machine's own update while mw_update holds mw_voice_update */
static uint8_t hooked;
static const struct mw_sound_word *word_shown;
static uint8_t word_set, word_pictures;
static char word_long[LONG_BYTES], word_short[SHORT_BYTES];

#ifdef MODWERK_HOST                              /* test_voice.c plays the OS */
uint8_t *mw_test_ui(unsigned d);
#define UI(d) mw_test_ui(d)
#define PTR(p) 0
#define VOICE_TRACK(v) ((uint32_t)(uint8_t)(v)[4])   /* the host's voices carry their track at +4 */
void mw_test_own(uint32_t entry, int32_t pmod, char *voice, const char *params);   /* 32-bit entries on a 64-bit host */
#define CALL_OWN(m, p, v, q) mw_test_own(own[m], p, v, q)
void (*mw_test_draw)(void *bitmap, const void *picture, int32_t x, int32_t y);   /* set by test_voice.c */
#define DRAW(b, p, x, y) (mw_test_draw ? mw_test_draw(b, p, x, y) : (void)0)
#else
#define UI(d) ((uint8_t *)0x40a71754u + 100u * (d))
#define PTR(p) ((int32_t)(uintptr_t)(p))
#define VOICE_TRACK(v) ((uint32_t)(((uintptr_t)(v) - VOICE0) / VOICE_BYTES))
#define CALL_OWN(m, p, v, q) ((update_fn)(uintptr_t)own[m])(p, v, q)
#define DRAW(b, p, x, y) ((void (*)(void *, const void *, int32_t, int32_t, int32_t))0x40071da4u)(b, p, x, y, 1)
#endif

#define L(p, o) (*(volatile int32_t *)((uint8_t *)(p) + (o)))
static uint8_t *desc(unsigned d) { return mw_desc + DSTRIDE * d; }

static void copy(char *to, const char *from, unsigned bytes)
{
    unsigned i = 0;
    for (; from && from[i] && i + 1 < bytes; i++)
        to[i] = from[i];
    to[i] = 0;
}

/* ---------------------------------------------------------------- the voice hooks */

/* Every machine's update while a hook record is in the row: each hook's `before`, the machine's own update, each
 * hook's `updated`, in the row's order. The machine is read after `before`, as the loop wrote it. */
void mw_voice_update(int32_t pmod, char *voice, const char *params);
void mw_voice_update(int32_t pmod, char *voice, const char *params)
{
    uint32_t m, t = VOICE_TRACK(voice);
    MW_FOR_RECORDS(row, MW_LINKED_VOICE_HOOKS, HOOKS) {
        const struct mw_voice_hook *h = (const struct mw_voice_hook *)*row;
        if (h->abi == MW_VOICE_HOOK_ABI && h->before)
            h->before(t, voice, params);
    }
    m = *(const uint32_t *)voice;
    if (m < MACHINES && own[m])
        CALL_OWN(m, pmod, voice, params);
    MW_FOR_RECORDS(row, MW_LINKED_VOICE_HOOKS, HOOKS) {
        const struct mw_voice_hook *h = (const struct mw_voice_hook *)*row;
        if (h->abi == MW_VOICE_HOOK_ABI && h->updated)
            h->updated(t, voice, params);
    }
}

static int any_hook(void)
{
    MW_FOR_RECORDS(row, MW_LINKED_VOICE_HOOKS, HOOKS)
        if (((const struct mw_voice_hook *)*row)->abi == MW_VOICE_HOOK_ABI)
            return 1;
    return 0;
}

/* mw_update's entries: mw_voice_update while a hook is in the row, else the machines' own (as at boot). */
static void hook_updates(int on)
{
    if (on && !hooked) {
        for (unsigned m = 0; m < MACHINES; m++)
            own[m] = mw_update[m];
        hooked = 1;
        for (unsigned m = 0; m < MACHINES; m++)
            mw_update[m] = (uint32_t)(uintptr_t)mw_voice_update;
    } else if (!on && hooked) {
        for (unsigned m = 0; m < MACHINES; m++)
            mw_update[m] = own[m];
        hooked = 0;
    }
}

/* ---------------------------------------------------------------- k 31 */

/* The owner of k 31: the first record with this ABI in the row's order, or 0. */
static const struct mw_sound_word *word(void)
{
    MW_FOR_RECORDS(row, MW_LINKED_SOUND_WORD, WORDS) {
        const struct mw_sound_word *w = (const struct mw_sound_word *)*row;
        if (w->abi == MW_SOUND_WORD_ABI && w->max)
            return w;
    }
    return 0;
}

static unsigned word_max(const struct mw_sound_word *w)
{
    return w ? (w->max > 127 ? 127 : w->max) : 0;
}

static void number(int32_t n, char *buf)
{
    if (n >= 100)
        *buf++ = (char)('0' + n / 100);
    if (n >= 10)
        *buf++ = (char)('0' + n / 10 % 10);
    *buf++ = (char)('0' + n % 10);
    *buf = 0;
}

static void fmt_word(void *fn, int32_t v, char *buf)
{
    const struct mw_sound_word *w = word_shown;
    int32_t n = (int32_t)(int16_t)v >> 8, max = (int32_t)word_max(w);
    (void)fn;
    if (!w) {
        copy(buf, "---", 4);
        return;
    }
    n = n < 0 ? 0 : n > max ? max : n;
    if (w->format)
        w->format(n, buf);
    else
        number(n, buf);
}

/* The knob's picture while the owner has pictures: the frame for the value, as Amp Decay's. */
static void draw_word(void *store, void *bitmap, int32_t x, int32_t y, int32_t v)
{
    const struct mw_sound_word *w = word_shown;
    int32_t n = v >> 8, max = (int32_t)word_max(w);
    (void)store;
    if (!w || !w->pictures || w->frames < 2 || !max)
        return;
    n = n < 0 ? 0 : n > max ? max : n;
    DRAW(bitmap, w->pictures + (w->frames - 1) * n / max, x, y);
}

/* Its std::function manager: the functor has no state (op 1 its address, 2 a copy of the 8 bytes, 0 and 3 nothing). */
static int32_t keep_word(void *dest, const void *src, int32_t op)
{
    if (op == 1)
        *(const void **)dest = src;
    else if (op == 2) {
        ((uint32_t *)dest)[0] = ((const uint32_t *)src)[0];
        ((uint32_t *)dest)[1] = ((const uint32_t *)src)[1];
    }
    return 0;
}

/* Descriptor 4 shows k 31's owner: its names, range and formatter; without one "----" and the range 0 .. 0. */
static void show_word(const struct mw_sound_word *w)
{
    uint8_t *d = desc(W_DESC), *o = UI(W_DESC);
    copy(word_long, w ? w->name : NONE, LONG_BYTES);
    copy(word_short, w ? w->label : NONE, SHORT_BYTES);
    L(d, 0x0c) = (int32_t)word_max(w) << 8;
    L(d, 0x24) = w ? 0x600 : 0;                  /* an LFO and velocity destination only while a module owns it */
    L(o, 0x20) = PTR(fmt_word);
    L(o, 0x2c) = 0;                              /* no "Error" picture */
    word_pictures = w && w->pictures && w->frames >= 2 && w->frames <= 64;
    if (word_pictures) {                         /* the invoker before the manager that switches it on */
        L(o, PIC_FN) = PTR(draw_word);
        L(o, PIC_MGR) = PTR(keep_word);
    } else {
        L(o, PIC_MGR) = 0;
        L(o, PIC_FN) = 0;
    }
    word_shown = w;
    word_set = 1;
}

/* params.c: k 31 has an owner (MACHINES + DECAY turns it, MACHINES is a modifier on every track). */
int mw_word_owned(void);
int mw_word_owned(void)
{
    return word() != 0;
}

/* params.c, MACHINES held + DECAY (the knob lookup) or LFO + MACHINES + DECAY: k 31's descriptor, or 0 without an
 * owner. The descriptor follows the owner at once. */
uint32_t mw_word_desc(void);
uint32_t mw_word_desc(void)
{
    const struct mw_sound_word *w = word();
    if (!word_set || w != word_shown)
        show_word(w);
    return w ? W_DESC : 0;
}

#ifdef MODWERK_HOST
void mw_test_fmt_word(int32_t v, char *buf);
const char *mw_test_word_name(int label);
int mw_test_hooked(void);
int mw_test_word_pictures(void);
void mw_test_draw_word(void *bitmap, int32_t x, int32_t y, int32_t v);
int32_t mw_test_keep_word(void *dest, const void *src, int32_t op);
int mw_test_word_pictures(void) { return word_pictures; }
void mw_test_draw_word(void *bitmap, int32_t x, int32_t y, int32_t v) { draw_word(0, bitmap, x, y, v); }
int32_t mw_test_keep_word(void *dest, const void *src, int32_t op) { return keep_word(dest, src, op); }
void mw_test_fmt_word(int32_t v, char *buf) { fmt_word(0, v, buf); }
const char *mw_test_word_name(int label) { return label ? word_short : word_long; }
int mw_test_hooked(void) { return hooked; }
#endif

/* ---------------------------------------------------------------- boot and tick */

/* ev_tick (order 244): the updates follow the hook row, descriptor 4 the owner of k 31. */
void mw_voice_tick(void *ctrl);
void mw_voice_tick(void *ctrl)
{
    const struct mw_sound_word *w = word();
    (void)ctrl;
    hook_updates(any_hook());
    if (!word_set || w != word_shown)
        show_word(w);
}

/* ev_boot (order 4, after mw_params_boot): descriptor 4 becomes k 31, a parameter of every machine on CC 73, before the
 * OS builds its tables from it; its range is 0 .. 0 until a module owns the word. */
void mw_voice_boot(void);
void mw_voice_boot(void)
{
    uint8_t *d = desc(W_DESC);
    copy(word_long, NONE, LONG_BYTES);
    copy(word_short, NONE, SHORT_BYTES);
    L(d, 0x00) = 7;                              /* every machine */
    L(d, 0x04) = (int32_t)MW_K_WORD;
    L(d, 0x08) = 0;
    L(d, 0x0c) = 0;                              /* 0 .. 0 without an owner */
    L(d, 0x10) = 0;
    L(d, 0x14) = 0;
    L(d, 0x18) = (int32_t)((uint32_t)W_CC << 16 | 0xffffu);   /* no LSB CC */
    L(d, 0x1c) = -1;                             /* no NRPN */
    L(d, 0x20) = 0;
    L(d, 0x24) = 0x600;                          /* an LFO and velocity destination */
    L(d, 0x28) = W_ORDER;
    L(d, 0x2c) = PTR(word_long);
    L(d, 0x30) = L(desc(51), 0x30);              /* SNARE COLOR's group name, as P1 .. P4 */
    L(d, 0x34) = PTR(word_short);
    word_shown = 0;
    word_set = 0;
    word_pictures = 0;
    hooked = 0;
}
