/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: the machine table mw_machines (events.json, include/mc/machine.h), OS 1.13.
 *
 * The OS knows six machines. The base gives it fourteen: it moves the tables the OS reads per machine into its own
 * memory, sized for eight more slots (6 to 13), and owns the sites that read them (base.json, machines.s). Every bound
 * is fixed at fourteen machines and every slot has its descriptors from boot on, so no stock code changes when a
 * module comes or goes: the loader puts a machine module's record into the table's row, and the next UI tick copies
 * what the OS shows (name, knob names and defaults, the highest machine one can pick) into the base's own memory.
 * What sounds follows the row at once: the voice loop's update and render of an added slot are the base's, which call
 * the record the row holds for that slot, or stay silent.
 *
 * Where it rests (OS 1.13, read from the code by Modded-Cycles, model27 notes/18 and notes/60):
 * - Descriptors: 76 of 56 bytes at 0x4010dce0 (+0x00 machine field, +0x0c max, +0x10 default, +0x2c long name,
 *   +0x34 short name); a machine has four knob descriptors (COLOR, SHAPE, SWEEP, CONTOUR) and an Amp Decay, SNARE's
 *   are 51 to 55. An added slot's knobs carry field 6 and its own range (builder_row, desc_machine), as the stock
 *   values 6 to 9 name groups of machines. Descriptor 41, "Algorithm", is the machine: its max is what one can pick
 *   by its setter (p-locks, CC 70).
 * - Per descriptor, a 100-byte object (0x40a71754): an added slot's knobs share SNARE's (state_at, state_connect).
 * - Per machine: the knob rows (8 descriptors, 0x40a79418) and CC rows (0x40a7ada4), built at boot by 0x4005a274
 *   from the descriptors; names (0x401177e4), the voice loop's update and render (0x40118628, 0x40118610) through a
 *   machine -> entry map (0x40118640); a record of the knobs (76 bytes, 0x40a71540 + 76 x (machine + 1)) that an added
 *   slot builds from SNARE's on first use.
 * - Pictures: three vectors of six 28-byte Bitmaps (*0x40fe32cc the MACHINES card, *0x40fe384c its icon and the main
 *   screen's, *0x40fe37f0 the track icon of the preset dialogs). */
#include <stdint.h>
#include "loader.h"
#include "tables.h"

#ifdef MODWERK_HOST                              /* tables.h: the build's lists, set by a test */
const uintptr_t *mw_test_linked[4];
const uintptr_t mw_test_no_records[1];
#endif
#include "mc/machine.h"

#define FIRST MW_MACHINE_FIRST
#define SLOTS MW_MACHINE_SLOTS
#define MACHINES (FIRST + SLOTS)                 /* 14 */
#define NDESC 76                                 /* stock descriptors */
#define DESCS (NDESC + 5 * SLOTS)                /* 116 */
#define DSTRIDE 56
#define SNARE_DESC 51
#define ALG_DESC 41
#define ROW (MODWERK_MW_MACHINES - RUNTIME_EVENTS)
#define NAME_BYTES 8
#define LONG_BYTES 16
#define SHORT_BYTES 6

uint8_t mw_desc[DESCS * DSTRIDE] __attribute__((aligned(4)));
uint32_t mw_rows[MACHINES * 8];
uint32_t mw_ccrows[MACHINES * 8];
const char *mw_names[MACHINES];
uint32_t mw_update[MACHINES], mw_render[MACHINES];
uint8_t mw_map[(MACHINES + 3) & ~3] __attribute__((aligned(4)));
const uint32_t mw_knob_tab[MACHINES] = { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 };
/* 1 for each machine the wheel and the setter may pick: the six stock ones and each slot a module fills. */
uint8_t mw_selectable[MACHINES] __attribute__((aligned(4)));
uint8_t mw_machines_installed;                   /* slots a module fills; 0 leaves every stock flow as it was */

static const struct mw_machine *applied[SLOTS];  /* the records the OS's names and defaults show (UI task) */
static char names[SLOTS][NAME_BYTES], longs[SLOTS][4][LONG_BYTES], shorts[SLOTS][4][SHORT_BYTES];
static const char PLACEHOLDER[] = "----";

#ifdef MODWERK_HOST                              /* test_machines.c maps the stock tables onto its own */
extern uint8_t mw_test_stock_desc[NDESC * DSTRIDE];
#define STOCK_DESC mw_test_stock_desc
#else
#define STOCK_DESC ((const uint8_t *)0x4010dce0u)
#endif
#define L(p, o) (*(volatile int32_t *)((uint8_t *)(p) + (o)))
static uint8_t *desc(unsigned d) { return mw_desc + DSTRIDE * d; }

/* ---------------------------------------------------------------- the row */

/* The record for an added slot, or 0: the first with this ABI and slot, the build's before the loader's row (tables.h),
 * each in its (order, module id) order.
 * The audio interrupt and the UI task both ask; the loader rewrites the row with every interrupt masked. */
static const struct mw_machine *record_for(unsigned slot)
{
    MW_FOR_RECORDS(row, MW_LINKED_MACHINES, ROW) {
        const struct mw_machine *m = (const struct mw_machine *)*row;
        if (m->abi == MW_MACHINE_ABI && m->slot == slot)
            return m;
    }
    return 0;
}

/* switches.c: the row's record for an added slot, or 0. */
const struct mw_machine *mw_machine_at(unsigned slot);
const struct mw_machine *mw_machine_at(unsigned slot)
{
    return slot >= FIRST && slot < MACHINES ? record_for(slot) : 0;
}

/* ---------------------------------------------------------------- the voice loop */

static void update_slot(unsigned slot, int32_t pmod, char *voice, const char *params)
{
    const struct mw_machine *m = record_for(slot);
    if (m && m->update)
        m->update(pmod, voice, params);
}

static void render_slot(unsigned slot, int32_t *out, char *voice)
{
    const struct mw_machine *m = record_for(slot);
    if (m && m->render) {
        m->render(out, voice);
        return;
    }
    for (int i = 0; i < 32; i++)                 /* a slot no module fills: silence, never another machine */
        out[i] = 0;
}


#define SLOT_FNS(s) \
    static void update_##s(int32_t p, char *v, const char *q) { update_slot(s, p, v, q); } \
    static void render_##s(int32_t *o, char *v) { render_slot(s, o, v); }
SLOT_FNS(6) SLOT_FNS(7) SLOT_FNS(8) SLOT_FNS(9) SLOT_FNS(10) SLOT_FNS(11) SLOT_FNS(12) SLOT_FNS(13)
static void (*const updates[SLOTS])(int32_t, char *, const char *) =
    { update_6, update_7, update_8, update_9, update_10, update_11, update_12, update_13 };
static void (*const renders[SLOTS])(int32_t *, char *) =
    { render_6, render_7, render_8, render_9, render_10, render_11, render_12, render_13 };

#ifdef MODWERK_HOST                              /* test_machines.c */
void mw_test_render(unsigned slot, int32_t *out, char *voice);
const char *mw_test_knob_name(unsigned slot, unsigned k, int label);
void mw_test_render(unsigned slot, int32_t *out, char *voice) { render_slot(slot, out, voice); }
const char *mw_test_knob_name(unsigned slot, unsigned k, int label)
{
    return label ? shorts[slot - FIRST][k] : longs[slot - FIRST][k];
}
#endif

/* ---------------------------------------------------------------- what the OS shows */

static void copy(char *to, const char *from, unsigned bytes)
{
    unsigned i = 0;
    for (; from && from[i] && i + 1 < bytes; i++)
        to[i] = from[i];
    to[i] = 0;
}

/* A slot's name, knob names and defaults from its record, or SNARE's defaults and "----" for an empty slot. */
static void apply(unsigned s, const struct mw_machine *m)
{
    copy(names[s], m ? m->name : PLACEHOLDER, NAME_BYTES);
    for (unsigned k = 0; k < 4; k++) {
        uint8_t *d = desc(NDESC + 5 * s + k);
        copy(longs[s][k], m ? m->knobs[k].name : PLACEHOLDER, LONG_BYTES);
        copy(shorts[s][k], m ? m->knobs[k].label : PLACEHOLDER, SHORT_BYTES);
        L(d, 0x10) = m ? (int32_t)(m->knobs[k].def > 127 ? 127 : m->knobs[k].def) << 8 : L(STOCK_DESC + DSTRIDE * (SNARE_DESC + k), 0x10);
    }
    L(desc(NDESC + 5 * s + 4), 0x10) = m ? (int32_t)(m->decay > 127 ? 127 : m->decay) << 8
                                         : L(STOCK_DESC + DSTRIDE * (SNARE_DESC + 4), 0x10);
    applied[s] = m;
}

/* The wheel's and the setter's choices: the stock machines and the filled slots; "Algorithm" goes up to the last. */
static void choices(void)
{
    unsigned top = FIRST - 1, n = 0;
    for (unsigned s = 0; s < SLOTS; s++) {
        mw_selectable[FIRST + s] = applied[s] != 0;
        if (applied[s]) {
            top = FIRST + s;
            n++;
        }
    }
    mw_machines_installed = (uint8_t)n;
    L(desc(ALG_DESC), 0x0c) = (int32_t)top << 8;
}

/* ev_tick, after the link and the loader (order 242): the OS shows what the row holds from this tick's draw on. */
void mw_machines_tick(void *ctrl)
{
    int changed = 0;
    for (unsigned s = 0; s < SLOTS; s++) {
        const struct mw_machine *m = record_for(FIRST + s);
        if (m != applied[s]) {
            apply(s, m);
            changed = 1;
        }
    }
    if (!changed)
        return;
    choices();
    if (ctrl)
        ((volatile uint8_t *)ctrl)[0x20] = 1;
}

/* ev_boot (order 2, after the RAM boot's gate): the moved tables from the user's own OS, every slot empty. Before the
 * OS starts, so the rows it builds at boot already count fourteen machines. */
void mw_machines_boot(void)
{
    for (unsigned i = 0; i < NDESC * DSTRIDE; i++)
        mw_desc[i] = STOCK_DESC[i];
    for (unsigned s = 0; s < SLOTS; s++)
        for (unsigned k = 0; k < 5; k++) {
            uint8_t *d = desc(NDESC + 5 * s + k);
            for (unsigned i = 0; i < DSTRIDE; i++)
                d[i] = STOCK_DESC[DSTRIDE * (SNARE_DESC + k) + i];
            if (k < 4) {
                L(d, 0x00) = 6;                  /* an added machine's knob: builder_row and desc_machine place it */
#ifndef MODWERK_HOST                             /* 32-bit pointers: the host test reads the names through its own */
                L(d, 0x2c) = (int32_t)(uintptr_t)longs[s][k];
                L(d, 0x34) = (int32_t)(uintptr_t)shorts[s][k];
#endif
            }
        }
    for (unsigned m = 0; m < MACHINES; m++)
        mw_selectable[m] = m < FIRST;
#ifndef MODWERK_HOST
    for (unsigned m = 0; m < FIRST; m++) {
        mw_names[m] = ((const char *const *)0x401177e4u)[m];
        mw_update[m] = ((const uint32_t *)0x40118628u)[m];
        mw_render[m] = ((const uint32_t *)0x40118610u)[m];
        mw_map[m] = ((const uint8_t *)0x40118640u)[m];
    }
#endif
    for (unsigned s = 0; s < SLOTS; s++) {
        mw_names[FIRST + s] = names[s];
        mw_update[FIRST + s] = (uint32_t)(uintptr_t)updates[s];
        mw_render[FIRST + s] = (uint32_t)(uintptr_t)renders[s];
        mw_map[FIRST + s] = (uint8_t)(FIRST + s);
        apply(s, 0);
    }
    choices();
}

/* ---------------------------------------------------------------- picking a machine */

/* The MACHINES wheel (machines.s, 0x400148aa): from a machine one can pick, `delta` steps through the machines one
 * can pick, held at both ends. From any other number (a slot whose module is gone, a project's number past the
 * slots), current + delta, then the next machine one can pick in the turn's direction, or the last one before it.
 * Without an added machine both are stock's: current + delta held to 0 .. 5. */
int32_t mw_wheel_step(int32_t current, int32_t delta)
{
    int32_t list[MACHINES], n = 0, at = -1, v;
    for (int32_t m = 0; m < MACHINES; m++)
        if (mw_selectable[m]) {
            if (m == current)
                at = n;
            list[n++] = m;
        }
    if (at >= 0) {
        at += delta;
        return list[at < 0 ? 0 : at >= n ? n - 1 : at];
    }
    v = current + delta;
    v = v < 0 ? 0 : v > MACHINES - 1 ? MACHINES - 1 : v;
    if (delta >= 0) {
        for (int32_t k = 0; k < n; k++)
            if (list[k] >= v)
                return list[k];
        return list[n - 1];
    }
    for (int32_t k = n - 1; k >= 0; k--)
        if (list[k] <= v)
            return list[k];
    return list[0];
}

/* The position marks under the MACHINES card (machines.s, 0x400a26a2), while a slot is filled: one a machine one can
 * pick, the current one filled; up to seven on stock's row, past seven two rows of seven. */
#ifdef MODWERK_HOST
void mw_test_mark(void *bmp, int x0, int y0, int x1, int y1, int filled);
#define MARK(b, x0, y0, x1, y1, f) mw_test_mark(b, x0, y0, x1, y1, f)
#else
typedef void (*fill_t)(void *bmp, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t colour);
#define MARK(b, x0, y0, x1, y1, f) ((fill_t)((f) ? 0x40070efcu : 0x40070c4eu))(b, x0, y0, x1, y1, 1)
#endif
void mw_marks_draw(void *bmp, int32_t current)
{
    int32_t n = 0;
    for (int32_t m = 0; m < MACHINES; m++)
        n += mw_selectable[m];
    for (int32_t m = 0, i = 0; m < MACHINES; m++) {
        if (!mw_selectable[m])
            continue;
        int32_t column = n > 7 && i >= 7 ? i - 7 : i, y = n <= 7 ? 8 : i < 7 ? 11 : 4, x = 80 + 7 * column;
        MARK(bmp, x - 4, y, x, y + 4, m == current);
        i++;
    }
}

/* ---------------------------------------------------------------- the knobs' descriptors */

/* An added slot's knob descriptor (four of its five; the fifth, Amp Decay, is a group's): its machine, or -1. */
static int32_t knob_machine(int32_t d)
{
    return d >= NDESC && d < DESCS && (d - NDESC) % 5 < 4 ? FIRST + (d - NDESC) / 5 : -1;
}

/* 0x4005a50a (whole function): a descriptor's machine. An added slot's four knobs are its own; anything else reads
 * its field, and a descriptor past the table reads the first's. */
int32_t mw_desc_machine(int32_t d)
{
    int32_t m = knob_machine(d);
    return m >= 0 ? m : L(desc((uint32_t)d < DESCS ? (unsigned)d : 0u), 0x00);
}

/* machines.s mw_builder_row: the row the boot's builder puts a descriptor of field 0 .. 6 in. */
int32_t mw_desc_row(int32_t d, int32_t field)
{
    int32_t m = knob_machine(d);
    return m >= 0 ? m : field;
}

#ifndef MODWERK_HOST
/* 0x4004df40 and 0x4004dfa2 (whole functions): an added slot's descriptors share SNARE's five objects. */
static int32_t object_of(int32_t d)
{
    if ((uint32_t)d < NDESC)                     /* unsigned, as stock's accessors compare */
        return d;
    if ((uint32_t)d >= DESCS)
        return 0;
    return SNARE_DESC + (d - NDESC) % 5;
}

uint32_t mw_state_at(int32_t d)
{
    return 0x40a71754u + 100u * (uint32_t)object_of(d);
}

typedef void (*connect_t)(uint32_t object, uint32_t with, uint32_t holder);
uint32_t mw_state_connect(int32_t d, uint32_t with)
{
    ((connect_t)0x400ddf60u)(0x40a71768u + 100u * (uint32_t)object_of(d), with, 0x40a71500u);
    return 0x40a71500u;
}

/* ---------------------------------------------------------------- the machines' records */

#define REC_BASE 0x40a71540u
#define REC_BYTES 76
#define REC_SNARE (REC_BASE + 2u * REC_BYTES)
static uint8_t records[SLOTS][80] __attribute__((aligned(4)));  /* 76 bytes and a built flag */

/* An added slot's record, built from SNARE's on first use: its two strings copied with their reference count
 * (0x400f8f02), then its 17 descriptors with SNARE's knobs 51..55 moved to the slot's. */
typedef void (*string_copy_t)(void *to, const void *from);
static uint32_t record_of_slot(unsigned s)
{
    uint8_t *r = records[s];
    if (!r[REC_BYTES]) {
        int32_t shift = NDESC + 5 * (int32_t)s - SNARE_DESC;
        ((string_copy_t)0x400f8f02u)(r, (const void *)REC_SNARE);
        ((string_copy_t)0x400f8f02u)(r + 4, (const void *)(REC_SNARE + 4u));
        for (unsigned k = 0; k < 17; k++) {
            int32_t d = L(REC_SNARE, 8 + 4 * k);
            L(r, 8 + 4 * k) = d >= SNARE_DESC && d <= SNARE_DESC + 4 ? d + shift : d;
        }
        r[REC_BYTES] = 1;
    }
    return (uint32_t)(uintptr_t)r;
}

/* 0x4004df5c (whole function): the record of machine i - 1. Out of range, KICK's (the OS would read before its
 * table). */
uint32_t mw_record_at(int32_t i)
{
    if (i > FIRST && i <= MACHINES)
        return record_of_slot((unsigned)(i - 1 - FIRST));
    return REC_BASE + REC_BYTES * (uint32_t)(i >= 0 && i <= FIRST ? i : 1);
}

/* 0x4004df76 (whole function): the record of machine m, a stock one through stock's map (0x401091b4). */
uint32_t mw_record_of(int32_t m)
{
    int32_t i = 1;
    if (m >= FIRST && m < MACHINES)
        return record_of_slot((unsigned)(m - FIRST));
    if (m >= 0 && m < FIRST) {
        i = ((const int8_t *)0x401091b4u)[m];
        if (i < 0 || i > FIRST)
            i = 1;
    }
    return REC_BASE + REC_BYTES * (uint32_t)i;
}

/* ---------------------------------------------------------------- pictures */

static const uint32_t VECTORS[3] = { 0x40fe32ccu, 0x40fe384cu, 0x40fe37f0u };
static uint32_t stock_sprite(int32_t picture, unsigned kind)
{
    return *(const uint32_t *)VECTORS[kind] + 28u * (uint32_t)picture;
}

/* machines.s: machine m's sprite of a kind (0 the MACHINES card, 1 its icon, 2 the track icon): a stock machine's,
 * a filled slot's own or its borrowed picture's, or, for a slot no module fills or a number past the machines,
 * 0 when `bounded` is 0 (the MACHINES card draws none) or else stock's choice, 0 below and CHORD above. */
uint32_t mw_machine_sprite(int32_t m, unsigned kind, int bounded)
{
    if (m >= 0 && m < FIRST)
        return stock_sprite(m, kind);
    if (m >= FIRST && m < MACHINES && applied[m - FIRST]) {
        const struct mw_machine *r = applied[m - FIRST];
        uint32_t own = r->pictures ? (uint32_t)(uintptr_t)r->pictures[kind] : 0;
        return own ? own : stock_sprite(r->image < FIRST ? r->image : 0, kind);
    }
    return bounded ? stock_sprite(m < 0 ? 0 : FIRST - 1, kind) : 0;
}
#endif
