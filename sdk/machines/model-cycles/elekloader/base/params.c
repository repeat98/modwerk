/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: a machine's own parameters P1 .. P4 (include/mc/machine.h, struct mw_machine_param;
 * include/mc/sound.h), OS 1.13. params.s holds the sites; this file decides.
 *
 * P1 .. P4 are k 23 .. 26 of the track's sound and real parameters of the OS: descriptors 10 .. 13, stock's unused
 * "Error" entries, written at boot (before the OS builds its tables from them) as parameters of every machine (field
 * 7), 0 .. 127 in 8.8, on MIDI CC 20 .. 23, LFO and velocity destinations. Their names, ranges and formatters are
 * those of the selected track's machine, rewritten when that machine changes (each UI tick) and at every lookup.
 *
 * Where it rests (OS 1.13; the Modded-Cycles track filter's way and model27's, notes/47, 63 and 72, on a unit there):
 * - The descriptors' rows (machines.c's mw_desc, which the boot's builder 0x4005a274 reads): +0 field, +4 k, +8 min,
 *   +0x0c max, +0x10 default, +0x18 CC << 16 | LSB CC, +0x1c NRPN, +0x24 flags (0x600: LFO and velocity destination),
 *   +0x28 the order of the LFO's list, +0x2c long name, +0x30 the page's group name, +0x34 short name. The builder
 *   skips field -1 (descriptors 1 .. 13): their CC fields (99/98, 120, 121, 123 on 10 .. 13) are in no table. Those
 *   CCs never reach a table: the CC receiver 0x400829c6 handles 1, 2, 6, 33, 34, 38, 94, 98, 99, 120, 121 and 123 by
 *   number before it asks the CC -> descriptor tables (0x4000f2a2, 0x4005a8ce). CC 20 .. 23 are in no descriptor.
 * - 0x4005a8ce reads CC 16 .. 23 of a track only from its machine's row of eight (mw_ccrows, machine * 8 + CC - 16),
 *   never from the table of every machine's CCs: the boot's builder fills 16 .. 19 with the machine's knobs and leaves
 *   20 .. 23 at 0. The base puts P1 .. P4 there in every machine's row (fill_cc_rows), at boot and at the first UI
 *   tick, after the builder (on a unit, CC 20 .. 23 reached nothing until it did, 30 November 2026).
 * - A descriptor's interface object (0x40a71754 + 100 d): +0x10 its steps, +0x20 its formatter (fn, value, buffer),
 *   +0x2c the "Error" picture, cleared.
 * - ParameterPageView's knob lookup 0x4001e814, reached only through its vtable (0x401005a8): (view, knob, FUNC, track
 *   or -1) ->
 *   the descriptor under the knob, for a turn (-1), the popup at a track change (-1) and Control All (each track).
 *   Knobs: 2 PITCH, 3 DECAY, 4 .. 7 COLOR .. CONTOUR. MACHINES is key 5 (0x4007faf4).
 * - LFO + a knob (0x4001eaa2) takes its descriptor from the machine record's knob list, not from the lookup:
 *   params.s at 0x4001ead8 asks mw_param_lfo.
 * - Descriptor 5, another "Error" entry, is the popup that changes nothing: field -1, k 0. The encoder handler's
 *   question for TRACK (0x4001f886) comes before every edit; params.s ends the handler there on descriptor 5.
 * - The machine setter (0x4001477e) resets the machine's five parameters through 0x40014072 when the machine changes;
 *   params.s calls mw_params_machine_set after it.
 * - The sound record functions (switches.s): after a save mw_params_saved, after a load mw_params_loaded. */
#include <stdint.h>
#include "loader.h"
#include "mc/machine.h"

#define FIRST MW_MACHINE_FIRST
#define DSTRIDE 56
#define P_DESC 10                                /* P1 .. P4: descriptors 10 .. 13 */
#define NA_DESC 5                                /* the popup that changes nothing */
#define P_CC 20                                  /* P1 .. P4: CC 20 .. 23 */
#define P_ORDER 71                               /* in the LFO's list, after CONTOUR (70) */
#define K_FUNC 1
#define K_TRACK 2
#define K_MACHINES 5
#define K_LFO 8
#define MACHINE_AT 38
#define LONG_BYTES 16
#define SHORT_BYTES 6
#define NONE "----"

extern uint8_t mw_desc[];                        /* machines.c: the descriptors the OS reads */
extern uint32_t mw_ccrows[];                     /* machines.c: per machine, the descriptors of CC 16 .. 23 */
extern const char *mw_names[];                   /* machines.c: every machine's name */
const struct mw_machine *mw_machine_at(unsigned slot);   /* machines.c: the row's record for an added slot, or 0 */
void mw_machines_hold_used(void);               /* switches.c: MACHINES acted as a modifier */
int mw_word_owned(void);                         /* voice.c: k 31 has an owner */
uint32_t mw_word_desc(void);                     /* voice.c: k 31's descriptor, or 0 without an owner */

uint8_t mw_param_lfo_keep;                       /* params.s: LFO + MACHINES + a knob without a param keeps the destination */

static const struct mw_machine *shown;           /* the machine whose params the descriptors show */
static uint8_t shown_set, cc_rows_set;
static char longs[4][LONG_BYTES], shorts[4][SHORT_BYTES], na_title[LONG_BYTES];

#ifdef MODWERK_HOST                              /* test_params.c plays the OS */
int mw_test_held(int key);
int mw_test_selected(void);
uint8_t *mw_test_sound(int track);
uint8_t *mw_test_track_sound(void *track);
uint8_t *mw_test_ui(unsigned d);
uint32_t mw_test_lookup(void *view, uint32_t knob, uint32_t func, int32_t track);
uint8_t *mw_test_playing(unsigned t);
uint8_t *mw_test_targets(unsigned t);
#define HELD(k) mw_test_held(k)
#define SELECTED() mw_test_selected()
#define SOUND(t) mw_test_sound(t)
#define TRACK_SOUND(tr) mw_test_track_sound(tr)
#define UI(d) mw_test_ui(d)
#define LOOKUP(v, k, f, t) mw_test_lookup(v, k, f, t)
#define PLAYING(t) mw_test_playing(t)
#define TARGETS(t) mw_test_targets(t)
#define PTR(p) 0                                 /* the descriptors hold 32-bit pointers on the unit only */
#else
typedef uint32_t word_t;                         /* the firmware returns pointers in d0 */
#define CALL0(a) ((word_t (*)(void))(a))()
#define CALL1(a, x) ((word_t (*)(word_t))(a))((word_t)(x))
#define HELD(k) ((int (*)(int))0x4007faf4u)(k)
#define UI(d) ((uint8_t *)0x40a71754u + 100u * (d))
uint32_t mw_param_knob_stock(void *view, uint32_t knob, uint32_t func, int32_t track);   /* params.s */
#define LOOKUP(v, k, f, t) mw_param_knob_stock(v, k, f, t)
#define PLAYING(t) (((uint8_t *const volatile *)0x800017ecu)[t])   /* the sound the track's note plays, or 0 */
#define TARGETS(t) ((uint8_t *)0x800015aeu + 66u * (t))            /* the audio's copy of its k 0 .. 32 */
#define PTR(p) ((int32_t)(uintptr_t)(p))

static int SELECTED(void)
{
    word_t project = CALL0(0x400cf866u);
    return project ? (int)CALL1(0x40012412u, CALL1(0x4000eb90u, project)) : -1;
}

/* A project track's sound: the method at +40 of its vtable. */
static uint8_t *TRACK_SOUND(void *track)
{
    word_t vt = track ? *(word_t *)track : 0, get = vt ? *(word_t *)(vt + 40u) : 0;
    return get ? (uint8_t *)CALL1(get, track) : 0;
}

static uint8_t *SOUND(int t)
{
    word_t project = CALL0(0x400cf866u);
    return project && t >= 0 && t < 6 ? TRACK_SOUND((void *)(project + 212u + 68u * (word_t)t)) : 0;
}
#endif

#define L(p, o) (*(volatile int32_t *)((uint8_t *)(p) + (o)))
static uint8_t *desc(unsigned d) { return mw_desc + DSTRIDE * d; }

static unsigned rd16(const uint8_t *a) { return (unsigned)a[0] << 8 | a[1]; }
static void wr16(uint8_t *a, unsigned v) { a[0] = (uint8_t)(v >> 8), a[1] = (uint8_t)v; }

static void copy(char *to, const char *from, unsigned bytes)
{
    unsigned i = 0;
    for (; from && from[i] && i + 1 < bytes; i++)
        to[i] = from[i];
    to[i] = 0;
}

/* ---------------------------------------------------------------- a machine's params */

static const struct mw_machine *machine_of(const uint8_t *sound)
{
    return sound ? mw_machine_at(sound[MACHINE_AT]) : 0;
}

/* Param i of machine m, or 0 when it has none. */
static const struct mw_machine_param *param(const struct mw_machine *m, unsigned i)
{
    return m && i < MW_MACHINE_PARAMS && m->params[i].name ? &m->params[i] : 0;
}

/* A param the knobs reach: named, and not hidden. */
static int turned(const struct mw_machine_param *p)
{
    return p && p->display != MW_PARAM_HIDDEN;
}

/* switches.c: MACHINES held on a track of this slot is a modifier (the list opens on the release). */
int mw_params_take(unsigned slot);
int mw_params_take(unsigned slot)
{
    const struct mw_machine *m = slot >= FIRST ? mw_machine_at(slot) : 0;
    if (mw_word_owned())                         /* MACHINES + DECAY on every track */
        return 1;
    for (unsigned i = 0; i < MW_MACHINE_PARAMS; i++)
        if (turned(param(m, i)))
            return 1;
    return 0;
}

/* A param's range as the record gives it, held to 0 .. 127 and min <= def <= max. */
static void range(const struct mw_machine_param *p, int32_t *lo, int32_t *hi, int32_t *def)
{
    int32_t a = p ? p->min : 0, b = p ? p->max : 127, d = p ? p->def : 0;
    b = b > 127 ? 127 : b;
    a = a > b ? b : a;
    *lo = a, *hi = b, *def = d < a ? a : d > b ? b : d;
}

/* ---------------------------------------------------------------- what the OS shows */

static void fmt(unsigned i, int32_t v, char *buf);
static void fmt_p1(void *fn, int32_t v, char *buf) { (void)fn; fmt(0, v, buf); }
static void fmt_p2(void *fn, int32_t v, char *buf) { (void)fn; fmt(1, v, buf); }
static void fmt_p3(void *fn, int32_t v, char *buf) { (void)fn; fmt(2, v, buf); }
static void fmt_p4(void *fn, int32_t v, char *buf) { (void)fn; fmt(3, v, buf); }
static void (*const FMT[4])(void *, int32_t, char *) = { fmt_p1, fmt_p2, fmt_p3, fmt_p4 };

/* Descriptors 10 .. 13 show machine m's params: names, range, default and formatter; "----" where it has none. */
static void show(const struct mw_machine *m)
{
    for (unsigned i = 0; i < 4; i++) {
        const struct mw_machine_param *p = param(m, i);
        int32_t lo, hi, def;                     /* the default stays 0: a new sound's, on every machine */
        uint8_t *d = desc(P_DESC + i), *o = UI(P_DESC + i);
        range(turned(p) ? p : 0, &lo, &hi, &def);
        copy(longs[i], turned(p) ? p->name : NONE, LONG_BYTES);
        copy(shorts[i], turned(p) ? p->label : NONE, SHORT_BYTES);
        L(d, 0x08) = lo << 8;
        L(d, 0x0c) = hi << 8;
        L(d, 0x24) = turned(p) ? 0x600 : 0;      /* an LFO and velocity destination only where the machine has it */
        L(o, 0x20) = PTR(FMT[i]);
        L(o, 0x2c) = 0;                          /* no "Error" picture */
    }
    shown = m;
    shown_set = 1;
}

/* Three characters at most: the screen shows no more (notes/47 §3.3). */
static void number(int32_t n, char *buf)
{
    if (n < 0) {
        *buf++ = '-';
        n = -n;
    }
    if (n >= 100)
        *buf++ = (char)('0' + n / 100);
    if (n >= 10)
        *buf++ = (char)('0' + n / 10 % 10);
    *buf++ = (char)('0' + n % 10);
    *buf = 0;
}

static void fmt(unsigned i, int32_t v, char *buf)
{
    const struct mw_machine_param *p = param(shown, i);
    int32_t lo, hi, def, n = (int32_t)(int16_t)v >> 8;
    if (!turned(p)) {
        copy(buf, "---", 4);
        return;
    }
    range(p, &lo, &hi, &def);
    n = n < lo ? lo : n > hi ? hi : n;
    if (p->display == MW_PARAM_SWITCH)
        copy(buf, n > lo ? "ON" : "OFF", 4);
    else
        number(p->display == MW_PARAM_BIPOLAR ? n - (lo + hi + 1) / 2 : n, buf);
}

static void fmt_na(void *fn, int32_t v, char *buf)
{
    (void)fn, (void)v;
    copy(buf, "---", 4);
}

#ifdef MODWERK_HOST                              /* test_params.c: the formatters and names behind the pointers */
void mw_test_fmt(unsigned i, int32_t v, char *buf);
const char *mw_test_param_name(unsigned i, int label);
const char *mw_test_na_title(void);
void mw_test_fmt(unsigned i, int32_t v, char *buf) { i < 4 ? FMT[i](0, v, buf) : fmt_na(0, v, buf); }
const char *mw_test_param_name(unsigned i, int label) { return label ? shorts[i] : longs[i]; }
const char *mw_test_na_title(void) { return na_title; }
#endif

/* Descriptor 5's popup over "---": the param's name for a hidden one, else the machine's name. */
static uint32_t na_popup(const uint8_t *sound, const struct mw_machine_param *p)
{
    unsigned m = sound ? sound[MACHINE_AT] : 0;
    copy(na_title, p ? p->name : m < FIRST + MW_MACHINE_SLOTS ? mw_names[m] : NONE, LONG_BYTES);
    L(UI(NA_DESC), 0x10) = L(UI(1), 0x10);       /* a knob's steps, as model27's filter slot (notes/72 §3) */
    L(UI(NA_DESC), 0x20) = PTR(fmt_na);
    L(UI(NA_DESC), 0x2c) = 0;
    return NA_DESC;
}

/* CC 20 .. 23 on every machine's row: P1 .. P4 (descriptors 10 .. 13). */
static void fill_cc_rows(void)
{
    for (unsigned m = 0; m < FIRST + MW_MACHINE_SLOTS; m++)
        for (unsigned i = 0; i < 4; i++)
            mw_ccrows[8 * m + 4 + i] = P_DESC + i;
}

/* ev_tick (order 243): the descriptors follow the selected track's machine, for every page that names them (the LFO's
 * destination among them). The first tick fills the CC rows again, after the boot's builder. */
void mw_params_tick(void *ctrl);
void mw_params_tick(void *ctrl)
{
    const struct mw_machine *m = machine_of(SOUND(SELECTED()));
    (void)ctrl;
    if (!cc_rows_set) {
        fill_cc_rows();
        cc_rows_set = 1;
    }
    if (!shown_set || m != shown)
        show(m);
}

/* ev_boot (order 3, after mw_machines_boot copied stock's descriptors): descriptors 10 .. 13 become P1 .. P4 and 5 the
 * popup that changes nothing, before the OS builds its tables from them. */
void mw_params_boot(void);
void mw_params_boot(void)
{
    for (unsigned i = 0; i < 4; i++) {
        uint8_t *d = desc(P_DESC + i);
        copy(longs[i], NONE, LONG_BYTES);
        copy(shorts[i], NONE, SHORT_BYTES);
        L(d, 0x00) = 7;                          /* every machine */
        L(d, 0x04) = (int32_t)(MW_K_P1 + i);
        L(d, 0x08) = 0;
        L(d, 0x0c) = 127 << 8;
        L(d, 0x10) = 0;
        L(d, 0x14) = 0;
        L(d, 0x18) = (int32_t)((uint32_t)(P_CC + i) << 16 | 0xffffu);   /* no LSB CC */
        L(d, 0x1c) = -1;                         /* no NRPN */
        L(d, 0x20) = 0;
        L(d, 0x24) = 0x600;                      /* an LFO and velocity destination */
        L(d, 0x28) = (int32_t)(P_ORDER + i);
        L(d, 0x2c) = PTR(longs[i]);
        L(d, 0x30) = L(desc(51), 0x30);          /* SNARE COLOR's group name */
        L(d, 0x34) = PTR(shorts[i]);
    }
    copy(na_title, NONE, LONG_BYTES);
    uint8_t *d = desc(NA_DESC);                  /* field -1 stays: no table, CC, LFO or p-lock row */
    L(d, 0x04) = 0;                              /* k 0, unused: an edit that slipped through would write nothing */
    L(d, 0x08) = 0;
    L(d, 0x0c) = 127 << 8;
    L(d, 0x10) = 0;
    L(d, 0x18) = -1;                             /* stock's row carries CC 10 */
    L(d, 0x1c) = -1;
    L(d, 0x2c) = PTR(na_title);
    fill_cc_rows();
    shown = 0;
    shown_set = 0;
    cc_rows_set = 0;
}

/* ---------------------------------------------------------------- the knobs */

/* ParameterPageView's knob lookup (a jmp at its start, 0x4001e814): MACHINES held + COLOR, SHAPE, SWEEP or CONTOUR gives P1 ..
 * P4 of the track's machine, also with FUNC, TRACK, LFO or a trig held; a knob without a param gives descriptor 5,
 * which changes nothing. Control All (track >= 0, after the selected track's answer was a param) sets the param on
 * every track, where nothing reads it on a machine without it; a hidden param keeps its word (descriptor 5: the edit
 * goes to the unused k 0). Every other knob and key is stock's. */
uint32_t mw_param_knob(void *view, uint32_t knob, uint32_t func, int32_t track);
uint32_t mw_param_knob(void *view, uint32_t knob, uint32_t func, int32_t track)
{
    uint32_t d = LOOKUP(view, knob, func, track), i = knob - 4, w;
    const uint8_t *sound;
    const struct mw_machine *m;
    const struct mw_machine_param *p;
    if (knob == 3 && HELD(K_MACHINES) && (w = mw_word_desc()) != 0) {   /* DECAY: k 31, while a module owns it */
        if (track < 0)
            mw_machines_hold_used();
        return w;
    }
    if (knob < 4 || knob > 7 || !HELD(K_MACHINES))
        return d;
    if (track >= 0) {
        p = param(machine_of(SOUND(track)), i);
        return p && !turned(p) ? NA_DESC : P_DESC + i;
    }
    sound = SOUND(SELECTED());
    m = machine_of(sound);
    p = param(m, i);
    show(m);
    mw_machines_hold_used();
    return turned(p) ? P_DESC + i : na_popup(sound, p);
}

/* params.s at 0x4001ead8, in LFO + a knob: knob 0 PITCH, 1 DECAY, 2 .. 5 COLOR .. CONTOUR; stock the descriptor the
 * machine record's list gives. With MACHINES held, COLOR .. CONTOUR give P1 .. P4; a knob without a param keeps the
 * destination as it was (mw_param_lfo_keep). */
uint32_t mw_param_lfo(uint32_t knob, uint32_t stock);
uint32_t mw_param_lfo(uint32_t knob, uint32_t stock)
{
    const struct mw_machine *m;
    uint32_t w;
    mw_param_lfo_keep = 0;
    if (knob == 1 && HELD(K_MACHINES) && (w = mw_word_desc()) != 0) {   /* DECAY: k 31, while a module owns it */
        mw_machines_hold_used();
        return w;
    }
    if (knob < 2 || knob > 5 || !HELD(K_MACHINES))
        return stock;
    m = machine_of(SOUND(SELECTED()));
    show(m);
    mw_machines_hold_used();
    if (turned(param(m, knob - 2)))
        return P_DESC + knob - 2;
    mw_param_lfo_keep = 1;
    return stock;
}

/* ---------------------------------------------------------------- a machine change */

/* params.s, after the setter's reset (0x40014072): a track that changed to an added machine takes every param it has at
 * its def, in its sound and in the audio's copy for each track whose note plays that sound. */
void mw_params_machine_set(void *track);
void mw_params_machine_set(void *track)
{
    uint8_t *sound = TRACK_SOUND(track);
    const struct mw_machine *m = machine_of(sound);
    for (unsigned i = 0; m && i < MW_MACHINE_PARAMS; i++) {
        const struct mw_machine_param *p = param(m, i);
        int32_t lo, hi, def;
        if (!p)
            continue;
        range(p, &lo, &hi, &def);
        wr16(sound + MW_SOUND_K(MW_K_P1 + i), (unsigned)def << 8);
        for (unsigned t = 0; t < 6; t++)
            if (PLAYING(t) == sound)
                wr16(TARGETS(t) + 2u * (MW_K_P1 + i), (unsigned)def << 8);
    }
}

/* ---------------------------------------------------------------- the record */

/* A destination on P1 .. P4 or k 31 as slot 4's low byte keeps it: 1 .. 4, MW_DEST_WORD; else 0. */
static unsigned dest_p(uint32_t k)
{
    if (k == MW_K_WORD)
        return MW_DEST_WORD;
    return k >= MW_K_P1 && k < MW_K_P1 + MW_MACHINE_PARAMS ? k - MW_K_P1 + 1 : 0;
}

/* The k a kept destination names, or 0. */
static unsigned dest_k(unsigned d)
{
    if (d == MW_DEST_WORD)
        return MW_K_WORD;
    return d >= 1 && d <= MW_MACHINE_PARAMS ? MW_K_P1 + d - 1 : 0;
}

/* switches.s, after a save that did its work: P1 .. P4 into slots 24 .. 27 and k 31 into slot 31 as they are; an LFO's
 * or velocity's destination on one of them into slot 4's low byte, and "none" where stock saved it (slot 4's high byte, +94). */
void mw_params_saved(uint8_t *rec, const uint8_t *sound);
void mw_params_saved(uint8_t *rec, const uint8_t *sound)
{
    uint32_t vel = (uint32_t)rd16(sound + MW_SOUND_VEL_DEST) << 16 | rd16(sound + MW_SOUND_VEL_DEST + 2);
    unsigned lfo = dest_p(sound[MW_SOUND_LFO_DEST]), v = dest_p(vel), dests = 0;
    for (unsigned i = 0; i < MW_MACHINE_PARAMS; i++)
        wr16(rec + MW_RECORD_SLOT(MW_SLOT_P1 + i), rd16(sound + MW_SOUND_K(MW_K_P1 + i)));
    wr16(rec + MW_RECORD_SLOT(MW_SLOT_WORD), rd16(sound + MW_SOUND_K(MW_K_WORD)));
    if (lfo) {
        rec[MW_RECORD_SLOT(4)] = 0;
        dests |= lfo;
    }
    if (v) {
        rec[94] = 0;
        dests |= v << MW_DEST_VEL_SHIFT;
    }
    rec[MW_RECORD_DESTS] = (uint8_t)dests;
}

/* switches.s, after a load that did its work (stock cleared k 0 .. 32 and read slots 0 .. 23): P1 .. P4 back from
 * slots 24 .. 27 and k 31 from slot 31 (whether a module owns it or not), and the destinations kept in slot 4's low byte back on k 4's high byte and the velocity's long,
 * whatever the machine: on a machine without that param it moves nothing, and a save keeps it. */
void mw_params_loaded(uint8_t *sound, const uint8_t *rec);
void mw_params_loaded(uint8_t *sound, const uint8_t *rec)
{
    unsigned dests = rec[MW_RECORD_DESTS], lfo = dest_k(dests & MW_DEST_LFO);
    unsigned v = dest_k((dests & MW_DEST_VEL) >> MW_DEST_VEL_SHIFT);
    for (unsigned i = 0; i < MW_MACHINE_PARAMS; i++)
        wr16(sound + MW_SOUND_K(MW_K_P1 + i), rd16(rec + MW_RECORD_SLOT(MW_SLOT_P1 + i)));
    wr16(sound + MW_SOUND_K(MW_K_WORD), rd16(rec + MW_RECORD_SLOT(MW_SLOT_WORD)));
    if (lfo)
        wr16(sound + MW_SOUND_LFO_DEST, lfo << 8);
    if (v) {
        wr16(sound + MW_SOUND_VEL_DEST, 0);
        wr16(sound + MW_SOUND_VEL_DEST + 2, v);
    }
}
