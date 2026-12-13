/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 obbiie (Mikemo)
 *
 * SLICE MEM. In SLICES trig mode the slice you play is remembered per track.
 * A trig you then place in GRID RECORDING gets that slice as its STRT lock,
 * unless the step already has one, so a STRT you turn while holding the trig
 * always wins.
 *
 * Ported from the elekloader mod (SLICEMEM1, 7 Nov 2026; obbiie-slicemem 1.1).
 * The logic is unchanged: core's ev_key / ev_tick became the base's
 * module_key / module_tick, which the base raises from the same core events.
 * No stock site is patched.
 *
 *   module_key   a trig key going down, before stock acts on it: in SLICES
 *                mode the slice played is remembered; in GRID RECORDING the
 *                track's trigs are snapshotted. A trig key pressed to pick
 *                a bank or a pattern (BANK or PATTERN held, or the two picks
 *                after BANK) is neither. Never takes the key.
 *   module_tick  once every trig key is up again: each trig that is new
 *                since the snapshot, on the same bank, pattern and track,
 *                with no STRT lock, gets the remembered
 *                slice's STRT. Written as stock's lock writer writes it: the
 *                bank blob, its battery-backed copy, the edited marks, then
 *                stock's after-edit routine.
 *
 *   ot_settings  SLICE MEM: OFF / ON in PROJ > MODWERK > SETTINGS. OFF (the
 *                default) leaves every key and tick to stock.
 *
 * The remembered slices are RAM only (the loader zeroes .bss and copies .data
 * at install): they start empty after a power cycle or a reinstall. The base
 * keeps the OFF / ON choice.
 *
 * Firmware addresses are OS 1.40C. SM_HOST builds the same file for the host
 * gate (verify.py), with memory reads and writes mapped by sm_mem().
 */
#include <stdint.h>

#ifdef SM_HOST
volatile uint8_t *sm_mem(uint32_t addr, uint32_t len);
void sm_edit_done(void);
#define M8(a)   (*(volatile uint8_t *)sm_mem((a), 1))
#define M16(a)  (*(volatile uint16_t *)sm_mem((a), 2))
#define M32(a)  (*(volatile uint32_t *)sm_mem((a), 4))
#define MPTR(a) (sm_mem((a), 1))
#define FW_EDIT_DONE() sm_edit_done()
#else
#define M8(a)   (*(volatile uint8_t *)(uintptr_t)(a))
#define M16(a)  (*(volatile uint16_t *)(uintptr_t)(a))
#define M32(a)  (*(volatile uint32_t *)(uintptr_t)(a))
#define MPTR(a) ((volatile uint8_t *)(uintptr_t)(a))
#define FW_EDIT_DONE() ((void (*)(void))0x40027e00u)()   /* stock's call after a lock/trig edit */
#endif

/* ==== firmware state (OS 1.40C) ============================================ */
#define UI_TRACK       M8(0x100b14ccu)    /* 0-7: the audio track the panel is on */
#define BANK_RAM       M32(0x46c82456u)   /* the current bank's blob */
#define TRIG_MODE      M32(0x460d16f0u)   /* 3 = SLICES */
#define SLICE_PAGE     M32(0x460d16f4u)   /* SLICES page 0-3: slice = page * 16 + key */
#define GRID_REC       M32(0x460d1736u)   /* nonzero: GRID RECORDING */
#define MIDI_MODE      M32(0x80000012u)   /* nonzero: MIDI tracks on the panel */
#define MODAL          M32(0x460d1aecu)   /* nonzero: a popup is open */
#define HELD_TRIGS     M16(0x460d174au)   /* one bit per held trig key */
#define UI_PATTERN     M8(0x100b14d0u)    /* the pattern the panel edits */
#define CUR_BANK       M8(0x800065bdu)    /* the current bank, 0-15 (the queued one is 0x800065bf) */
#define PROJECT_EDITED M32(0x100f8598u)   /* set by stock's lock writer */
#define CS1_PATTERNS   0x1001614eu        /* battery-backed copy of the current bank's patterns */
#define BANK_EDITED    0x9b332u           /* bank blob + this: 1 = edited */

#define PATTERN_SIZE   0x8ed8u
#define TRACK_SIZE     0x91au
#define TRK_LOCKS      0x59u              /* track + 0x59 + step * 32 + flat parameter */
#define FLAT_STRT      1u

#define SLICES_MODE    3u
#define TRIG_KEYS      16
#define KEY_PATTERN    0x2e               /* panel codes, as the base passes them to module_key */
#define KEY_BANK       0x2f
#define PICK_TICKS     240                /* stock's bank window waits four seconds: 60 ticks a second */
#define STRT_FROM_SLICE(s) ((uint8_t)((s) * 2))   /* stock's SLICES handler 0x4004f8dc: add.l d2,d2 */

/* ==== 64-step masks as two words (no 64-bit arithmetic: no libgcc) ========= */
typedef struct { uint32_t lo, hi; } m64;          /* lo: steps 0-31, hi: steps 32-63 */

static uint32_t be32(uint32_t a)
{
    return ((uint32_t)M8(a) << 24) | ((uint32_t)M8(a + 1) << 16) | ((uint32_t)M8(a + 2) << 8) | M8(a + 3);
}

static m64 ld64(uint32_t a)                       /* big-endian: step s is bit s */
{
    m64 m = { be32(a + 4), be32(a) };
    return m;
}

static int has(m64 m, unsigned s)
{
    return s < 32 ? (int)((m.lo >> s) & 1u) : (int)((m.hi >> (s - 32)) & 1u);
}

static uint32_t track_at(uint32_t bank, unsigned pattern, unsigned track)
{
    return bank + (pattern & 15u) * PATTERN_SIZE + track * TRACK_SIZE;
}

/* ==== the write, as stock's lock writer does it ============================= */
static void put_byte(uint32_t at, uint8_t value)
{
    M8(at) = value;
    M8(CS1_PATTERNS + (at - BANK_RAM)) = value;
}

static void mark_edited(void)
{
    M32(BANK_RAM + BANK_EDITED) = 1;
    PROJECT_EDITED = 1;
    FW_EDIT_DONE();
}

/* ==== SLICE MEMORY ========================================================== */
static int8_t  last_slice[8] = { -1, -1, -1, -1, -1, -1, -1, -1 };
static uint8_t snap_valid, snap_track, snap_pattern, snap_bank;
static m64     snap_trigs;

static void remember(int code)
{
    unsigned track = UI_TRACK & 7u;

    if (!GRID_REC) {
        if (TRIG_MODE == SLICES_MODE)
            last_slice[track] = (int8_t)((SLICE_PAGE & 3u) * 16u + (unsigned)code);
        return;
    }
    if (!snap_valid && last_slice[track] >= 0) {
        snap_trigs = ld64(track_at(BANK_RAM, UI_PATTERN, track));
        snap_track = (uint8_t)track;
        snap_pattern = (uint8_t)(UI_PATTERN & 15u);
        snap_bank = CUR_BANK;
        snap_valid = 1;
    }
}

static void apply(void)
{
    if (!snap_valid || HELD_TRIGS)
        return;
    snap_valid = 0;
    if (MIDI_MODE || !GRID_REC)
        return;
    if ((UI_TRACK & 7u) != snap_track || (UI_PATTERN & 15u) != snap_pattern || CUR_BANK != snap_bank)
        return;                           /* another bank's same pattern holds other trigs: never compare them */
    int s = last_slice[snap_track];
    if (s < 0)
        return;

    uint32_t trk = track_at(BANK_RAM, snap_pattern, snap_track);
    m64 now = ld64(trk);
    int wrote = 0;
    for (unsigned step = 0; step < 64; step++) {
        if (has(now, step) && !has(snap_trigs, step)) {
            uint32_t b = trk + TRK_LOCKS + step * 32u + FLAT_STRT;
            if (M8(b) == 0xff) {          /* no STRT lock yet: the user's own value always wins */
                put_byte(b, STRT_FROM_SLICE(s));
                wrote = 1;
            }
        }
    }
    if (wrote)
        mark_edited();
}

/* ==== ON / OFF: PROJ > MODWERK > SETTINGS (the base's ot_settings table) =====
 * The base keeps the choice through a power cycle under the label and calls
 * sm_apply with it at power-up, after every change of the installed modules,
 * and when the player takes a choice. OFF is the first choice, the one a new
 * unit starts with: installed, the module changes nothing until it is ON.
 * The record mirrors struct modwerk_setting (modwerk_events.h, ABI 1). */
struct sm_setting_record {
    uint32_t abi;
    const char *label;
    uint32_t count;
    const char *const *choices;
    void (*apply)(unsigned choice);
    uint32_t reserved;
};

static uint8_t enabled;                   /* 0 until the base applies ON */
static const char *const sm_choices[2] = { "OFF", "ON" };

static void sm_apply(unsigned choice)
{
    enabled = choice == 1u;
    if (!enabled)
        snap_valid = 0;                   /* a press seen while ON writes nothing once OFF */
}

const struct sm_setting_record sm_setting = { 1u, "SLICE MEM", 2u, sm_choices, sm_apply, 0u };

/* ==== the base's entry points (package.c names them module_key / module_tick) */
struct modwerk_runtime_api;

/* A bank or pattern pick: BANK or PATTERN held, then trig keys; or BANK pressed and
 * released, then a bank's trig and a pattern's trig within four seconds. Those trig
 * presses pick, they neither play a slice nor place a trig. */
static uint8_t pick_held;                 /* bit 0: PATTERN held, bit 1: BANK held */
static uint8_t pick_left;                 /* trig presses of a bank pick still to come */
static uint8_t pick_ticks;                /* ticks left in stock's bank window */

static int picking(int code, int pressed)
{
    if (code == KEY_PATTERN || code == KEY_BANK) {
        uint8_t bit = code == KEY_BANK ? 2u : 1u;
        if (!pressed) {
            pick_held &= (uint8_t)~bit;
        } else {
            pick_held |= bit;
            if (code == KEY_BANK) {
                pick_left = 2;
                pick_ticks = PICK_TICKS;
            }
        }
        return 1;
    }
    if (!pressed)
        return 0;
    if (code < 0 || code >= TRIG_KEYS) {  /* NO or any other key ends a bank window */
        if (!(pick_held & 2u))
            pick_left = 0;
        return 0;
    }
    if (!pick_held && !pick_left)
        return 0;
    if (pick_left)
        pick_left--;
    return 1;
}

int sm_key(int code, int pressed)
{
    if (picking(code, pressed))
        return 0;
    if (enabled && pressed && code >= 0 && code < TRIG_KEYS && !MIDI_MODE && !MODAL)
        remember(code);
    return 0;                             /* never takes the key */
}

void sm_tick(struct modwerk_runtime_api *api)
{
    (void)api;
    if (pick_ticks && !--pick_ticks)
        pick_left = 0;
    if (enabled)
        apply();
}

#ifdef SM_HOST
int sm_last_slice(unsigned track) { return last_slice[track & 7u]; }
void sm_setting_apply(unsigned choice) { sm_setting.apply(choice); }
const char *sm_setting_label(void) { return sm_setting.label; }
unsigned sm_setting_count(void) { return sm_setting.count; }
const char *sm_setting_choice(unsigned i) { return sm_setting.choices[i]; }
#endif
