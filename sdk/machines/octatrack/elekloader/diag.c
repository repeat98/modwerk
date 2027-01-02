/* SPDX-License-Identifier: GPL-3.0-or-later
 * The unit's diagnostics log (owner, 15 October 2026): what it did while no site watched, kept in battery RAM so
 * the power cycle a freeze needs keeps it. ep0.c's LOG request reads it; the site uploads it only with the member's
 * diagnostics consent (src/community/octatrack-diagnostics-contract.ts). Numbers and stock codes only: no names,
 * samples or audio.
 *
 * Loads: every five minutes, the CPU's and each DSP core's mean and peak (status.c's meters) and how long it played.
 * Incidents (diag.h): each start; the CPU at 90 % or more for a second; the UI tick standing still for five seconds
 * while audio frames run (a freeze, seen from the frame interrupt), with how long it lasted; the frame guard skipping
 * a module's render (machine_registry.c); a crash or a DSP stall recorded since the last start (crash.c, dsp.c). An incident keeps what the unit was doing. */
#include <stdint.h>
#include "diag.h"
#ifdef MODWERK_DEV
void modwerk_cost_stamp(unsigned k); /* diag.c: the development profile of the base's hooks */
#define MW_STAMP(k) modwerk_cost_stamp(k)
#else
#define MW_STAMP(k) ((void)0)
#endif

extern volatile uint32_t modwerk_status[];      /* status.c: CPU, core 0 mean, peak, core 1 mean, peak (per mille) */
extern volatile uint32_t modwerk_runtime_ticks; /* runtime.c: counts the UI tick */
extern volatile uint32_t dl_frames;
void modwerk_track_machines(volatile uint8_t *out); /* machine_registry.c */
extern volatile uint32_t mw_frame_sheds, mw_frame_shed_tracks; /* machine_registry.c: the frame guard's skips */
extern volatile uint32_t mw_cpu_refusals, mw_cpu_refusal_tracks; /* ... and its CPU budget's refusals */
extern volatile uint8_t mw_cpu_track_refusals[8];                 /* ... per track, so a record names its own */
extern volatile uint32_t mw_frame_brakes;                         /* ... and its brake: module machines silenced */
extern volatile uint32_t mw_frame_hushes;                         /* status.c: patterns begun with them silenced */
extern volatile uint32_t mw_frame_skips;                          /* ... and the late entries held, each a DSP frame skipped */
extern volatile uint32_t mw_late_over;                            /* ... and the entries later than the wait can hold */
extern volatile uint16_t mw_late_ring[8];                         /* ... and the last entries' lateness */
extern volatile uint32_t mw_late_count;
extern volatile uint32_t mw_late_after_long, mw_late_low;        /* ... and of the held ones, after a long frame, and barely late */
extern volatile uint32_t mw_cpu_line_refusals, mw_cpu_pick_label, mw_cpu_pick_why; /* which check refused last, and what */
extern volatile uint32_t mw_cpu_pick_fig[3];                    /* ... and the figures it judged */
extern volatile uint32_t mw_hush_why;                           /* status.c: the last hush's tracks and why */
extern volatile uint32_t mw_usb_reoffers, mw_usb_reoffer_regs;   /* ep0.c: the attach watchdog (usb_attach.h) */
extern const uint8_t modwerk_base_digest[32];       /* the base's identity (build_core.py) */

#ifdef MODWERK_HOST /* test_diag.c models the unit's memory */
extern volatile struct diag_log modwerk_test_log;
extern volatile uint32_t modwerk_test_crash[DIAG_CRASH_BYTES / 4u], modwerk_test_stall[DIAG_STALL_BYTES / 4u], modwerk_test_playing, modwerk_test_tempo24,
    modwerk_test_screen, modwerk_test_timer;
extern volatile struct diag_trace modwerk_test_trace;
#define TRACE (&modwerk_test_trace)
extern volatile struct diag_lates modwerk_test_lates;
#define LATES (&modwerk_test_lates)
extern volatile struct diag_freeze_pc modwerk_test_freeze_pc;
#define FREEZE_PC (&modwerk_test_freeze_pc)
extern volatile struct diag_usb_gone modwerk_test_usb_gone;
#define USB_GONE (&modwerk_test_usb_gone)
extern volatile uint16_t modwerk_test_interrupted[4u + DIAG_FREEZE_STACK_BYTES / 2u + 2u]; /* the frame interrupt's exception frame (format and vector, SR, PC), then the interrupted stack */
extern volatile uint8_t modwerk_test_freeze_stack[DIAG_FREEZE_STACK_BYTES];
#define FREEZE_STACK modwerk_test_freeze_stack
#define INTERRUPTED modwerk_test_interrupted
extern volatile uint32_t modwerk_test_tcb;
#define CURRENT_TCB modwerk_test_tcb
extern volatile uint8_t modwerk_test_running[16];
#define LOG (&modwerk_test_log)
#define CRASH modwerk_test_crash
#define STALL modwerk_test_stall
#define PLAYING (modwerk_test_playing == 1u)
#define TEMPO24 modwerk_test_tempo24
#define SCREEN modwerk_test_screen
#define RUNNING(i) (modwerk_test_running[i])
#define DTCN3 modwerk_test_timer
extern uint32_t modwerk_test_modules[16]; /* the installed module ids, 0 past the end */
static unsigned installed(uint32_t *ids, unsigned most) { unsigned n = 0; for (unsigned i = 0; i < 16u && n < most; ++i) if (modwerk_test_modules[i]) ids[n++] = modwerk_test_modules[i]; return n; }
/* The battery copy of the current bank and stock's checks of it (test_diag.c models them). */
extern uint8_t modwerk_test_cs1_parts[8][16], modwerk_test_cs1_patterns[16][16], modwerk_test_ui[0x16], modwerk_test_ui_saved[0x16];
int32_t modwerk_test_settings_check(unsigned which);
int32_t modwerk_test_validate(uint8_t *record);
int32_t modwerk_test_stock_restore(void);
#define SETTINGS_CHECK(i) modwerk_test_settings_check(i)
#define CS1_PART(p, working) (modwerk_test_cs1_parts[2u * (p) + (working)])
#define CS1_PATTERN(k) (modwerk_test_cs1_patterns[k])
#define VALIDATE_PART(at) modwerk_test_validate(at)
#define VALIDATE_PATTERN(at) modwerk_test_validate(at)
#define STOCK_RESTORE() modwerk_test_stock_restore()
#define UI_STATE modwerk_test_ui
#define UI_SAVED modwerk_test_ui_saved
extern uint32_t modwerk_test_bounds;
uint8_t *modwerk_test_code(uint32_t at);
#define BOUNDS modwerk_test_bounds
#define CODE(at) modwerk_test_code(at)
#define FLUSH(at) ((void)0)
#define INVALIDATE() ((void)0)
#else
/* Battery RAM nothing else uses: stock references nothing in 0x100f859c-0x100fff00, PLAY MODES and PLOCKS end at
 * 0x100f8f06 and fxmap.c's map starts at 0x100fe000. */
#define LOG ((volatile struct diag_log *)0x100fc000u)
typedef char diag_fits_battery_ram[0x100fc000u + sizeof(struct diag_log) <= 0x100fe000u ? 1 : -1];
#define CRASH ((const volatile uint32_t *)0x100ff800u) /* crash.c: "MWCR", count, frame, pc */
#define STALL ((const volatile uint32_t *)0x100ff900u) /* dsp.c: "MWST", count, reason */
#define TRACE ((volatile struct diag_trace *)0x100ffb30u) /* after modset.c's boot guard (battery-ram.json) */
typedef char diag_trace_fits_battery_ram[0x100ffb30u + sizeof(struct diag_trace) <= 0x100fff00u ? 1 : -1];
#define LATES ((volatile struct diag_lates *)0x100f9710u) /* after status.c's MWER (battery-ram.json) */
typedef char diag_lates_fit[sizeof(struct diag_lates) == 24u ? 1 : -1];
#define FREEZE_PC ((volatile struct diag_freeze_pc *)0x100f9728u) /* after MWLR (battery-ram.json) */
typedef char diag_freeze_pc_fits[sizeof(struct diag_freeze_pc) == 48u ? 1 : -1];
#define USB_GONE ((volatile struct diag_usb_gone *)0x100f9758u) /* after MWFZ (battery-ram.json) */
#define FREEZE_STACK ((volatile uint8_t *)0x100f91c8u) /* MWFS, after MWP1 (battery-ram.json) */
typedef char diag_usb_gone_fits[0x100f9758u + sizeof(struct diag_usb_gone) <= 0x100f9800u ? 1 : -1];
/* The exception frame of the interrupt modwerk_diag_frame runs in: the eDMA frame transfer's (level 6, stock's handler
 * 0x40004840 saves 16 bytes, then its step 7 is dsp_hooks.s's dl_state7, which saves 44 and keeps the stack pointer in
 * modwerk_diag_frame_sp before it calls dl_frame: build_core.py's DSP_EDITS), so the frame (format and vector, SR, PC)
 * is 60 bytes above it. */
volatile uint32_t modwerk_diag_frame_sp;
#define INTERRUPTED ((const volatile uint16_t *)(uintptr_t)(modwerk_diag_frame_sp + 60u))
#define CURRENT_TCB (*(volatile uint32_t *)0x800068fcu) /* the kernel's current task (octabam's KERNEL.md) */
#define PLAYING (*(volatile uint32_t *)0x800065b8u == 1u) /* dsp.c's PLAYING */
#define TEMPO24 (*(volatile uint32_t *)0x80001814u)        /* the tempo times 24, as Recorder Loop Fix reads it */
#define SCREEN (*(volatile uint32_t *)0x460d165cu)         /* stock's list of input layers, the top one (status.c) */
#define RUNNING(i) (((const volatile uint8_t *)0x80000ec4u)[i]) /* fxmap.c: FX1 T1-T8, then FX2 */
#define DTCN3 (*(volatile uint32_t *)0xfc07c00cu)
unsigned modwerk_runtime_list(uint8_t *out, unsigned first, unsigned most); /* loader.c: ep0.c's INVENTORY entries, 24 bytes each, the id at +4 */
static unsigned installed(uint32_t *ids, unsigned most)
{
    uint8_t list[4u + 24u * 14u];
    unsigned got = (modwerk_runtime_list(list, 0, most < 14u ? most : 14u) - 4u) / 24u;
    for (unsigned i = 0; i < got; ++i) ids[i] = (uint32_t)list[8u + 24u * i] << 24 | (uint32_t)list[9u + 24u * i] << 16 | (uint32_t)list[10u + 24u * i] << 8 | list[11u + 24u * i];
    return got;
}
/* The power-up's battery restore (0x40025770) and what it runs, in its order: three checks of the project's settings
 * and arrangements in battery RAM, the Part validator (0x40002318, the base's mw_validate) on each saved Part and its
 * working copy, and the pattern validator on each of the bank's 16 patterns. Each fixes in place and returns how many
 * values it fixed. The UI state (current track, bank, Part, pattern) is main's copy of 0x100b14cc, taken before. */
static int32_t settings_check(unsigned i)
{
    return i == 0 ? ((int32_t (*)(void))0x4000fda8u)() : i == 1 ? ((int32_t (*)(void))0x4000fec8u)() : ((int32_t (*)(void))0x4001065cu)();
}
#define SETTINGS_CHECK(i) settings_check(i)
#define CS1_PART(p, working) ((uint8_t *)(uintptr_t)(((working) ? 0x100a4eceu : 0x100ab196u) + 0x18b2u * (p)))
#define CS1_PATTERN(k) ((uint8_t *)(uintptr_t)(0x1001614eu + 0x8ed8u * (k)))
#define VALIDATE_PART(at) (((int32_t (*)(uint8_t *))0x40002318u)(at))
#define VALIDATE_PATTERN(at) (((int32_t (*)(uint8_t *))0x4009a670u)(at))
#define STOCK_RESTORE() (((int32_t (*)(void))0x40025770u)())
#define UI_STATE ((volatile uint8_t *)0x80000000u)
#define UI_SAVED ((const volatile uint8_t *)0x100b14ccu)
void modwerk_machine_flush_data(uint32_t address, uint32_t length); /* runtime.c */
void modwerk_machine_invalidate_code(void);
#define BOUNDS (*(const volatile uint32_t *)0x100f91e8u) /* modset.c's bounds() */
#define CODE(at) ((volatile uint8_t *)(uintptr_t)((at) + 0x08000000u)) /* uncached, as runtime.c's modwerk_machine_code */
#define FLUSH(at) modwerk_machine_flush_data(at, 1u)
#define INVALIDATE() modwerk_machine_invalidate_code()
#endif

#define FREEZE_FRAMES 13781u /* five seconds of frames (44,100 / 16 a second): longer than a project load */
#define WINDOW 600u          /* half-seconds in a load record: five minutes */
#define HOT 900u             /* per mille */
#define HOT_GAP 36000u       /* ticks between two HOT incidents: ten minutes, so they leave room for the rest */
#define SETTLED 3600u        /* no HOT in the first minute: the project load at the start runs the CPU near 95 % */
#define SAMPLE_FRAMES 2756u  /* a second of frames: FREEZE_PC's samples, one at 5, 6, 7 and 8 s of a freeze */
/* The eDMA frame transfer's vectors, channels 0, 1 and 7 (KERNEL.md), the one handler modwerk_diag_frame runs in. */
#define FRAME_VECTOR(v) ((v) == 0x48u || (v) == 0x49u || (v) == 0x4fu)

static volatile uint8_t keys[16];
static volatile uint32_t key_count;
static volatile uint32_t started, ticks;
static uint32_t n, cpu_sum, cpu_peak, d0_sum, d0_peak, d1_sum, d1_peak, played, hot_run, hot_count, hot_at, sheds, shed_at, cpu_refusals, cpu_at, brakes, reoffers, frame_skips, late_overs, skip_at, hushes, hush_at, start_skips, start_overs, start_long, start_low, refused_seen, refused_at;
static volatile uint32_t frame_gap, tick_gap; /* the frame interrupt's window maxima: DTCN3 counts between frames, frames without a tick */
static volatile uint16_t trace[DIAG_TRACE_FRAMES][2]; /* the last frames (diag.h's struct diag_trace), in ordinary memory */
static volatile uint32_t traced;
extern volatile uint32_t mw_frame_last; /* machine_registry.c: how long the frame interrupt last ran */

/* What the unit is doing; read from the tick or the frame interrupt, nothing locked: a snapshot. */
static void context(volatile struct diag_incident *r, unsigned kind)
{
    r->kind = (uint16_t)kind;
    r->cpu = (uint16_t)modwerk_status[0], r->dsp0 = (uint16_t)modwerk_status[1], r->dsp1 = (uint16_t)modwerk_status[3];
    modwerk_track_machines(r->machine);
    for (unsigned i = 0; i < 16u; ++i) r->fx[i] = RUNNING(i);
    uint32_t k = key_count;
    for (unsigned i = 0; i < 16u; ++i) r->keys[i] = k + i >= 16u ? keys[(k + i) % 16u] : 0xffu;
    r->screen = SCREEN, r->tempo24 = TEMPO24, r->playing = PLAYING;
}
/* A crash or stall found at the start: its moment is gone, so no context. */
static void bare(volatile struct diag_incident *r, unsigned kind)
{
    for (unsigned i = 0; i < sizeof *r; ++i) ((volatile uint8_t *)r)[i] = 0;
    r->kind = (uint16_t)kind;
    for (unsigned i = 0; i < 16u; ++i) r->keys[i] = 0xffu;
}
/* The next incident: its seq is 0 while it is written and set last, so a reader never takes half of one. */
static volatile struct diag_incident *slot(volatile struct diag_log *l)
{
    volatile struct diag_incident *r = &l->incident[l->incidents % DIAG_INCIDENTS];
    r->seq = 0;
    return r;
}
static void push(volatile struct diag_log *l, volatile struct diag_incident *r)
{
    l->seq = l->seq + 1u;
    r->seq = l->seq;
    l->incidents = l->incidents + 1u;
}
static void add(volatile struct diag_log *l, unsigned kind, uint32_t a, int with_context)
{
    volatile struct diag_incident *r = slot(l);
    if (with_context) context(r, kind); else bare(r, kind);
    r->boot = l->boot, r->second = ticks / 60u, r->a = a;
    push(l, r);
}
/* What a CPU and a LATE record cannot say (diag.h's DETAIL): one for the tick's records. */
static uint32_t most(uint32_t v) { return v < 0xffffu ? v : 0xffffu; }
static void put16(volatile uint8_t *at, uint32_t v) { at[0] = (uint8_t)(most(v) >> 8), at[1] = (uint8_t)most(v); }
static void add_detail(volatile struct diag_log *l, int with_cpu)
{
    volatile struct diag_incident *r = slot(l);
    uint32_t line = mw_cpu_line_refusals, all = mw_cpu_refusals;
    bare(r, DIAG_DETAIL);
    if (with_cpu) { /* the last refusal's figures and when it came: the CPU record can be ten minutes later (HOT_GAP) */
        put16(&r->machine[2], mw_cpu_pick_fig[0] >> 16), put16(&r->machine[4], mw_cpu_pick_fig[0] & 0xffffu);
        put16(&r->machine[6], mw_cpu_pick_fig[1] >> 16), put16(&r->machine[8], mw_cpu_pick_fig[1] & 0xffffu);
        r->machine[10] = (uint8_t)mw_cpu_pick_fig[2], put16(&r->machine[12], refused_at);
    }
    r->boot = l->boot, r->second = ticks / 60u, r->a = most(all > line ? all - line : 0u) << 16 | most(line);
    r->screen = mw_cpu_pick_label, r->tempo24 = mw_cpu_pick_why;
    r->cpu = (uint16_t)most(mw_late_after_long - start_long), r->dsp0 = (uint16_t)most(mw_late_low - start_low), r->dsp1 = (uint16_t)most(start_skips);
    r->machine[0] = (uint8_t)(most(start_overs) >> 8), r->machine[1] = (uint8_t)most(start_overs);
    push(l, r);
}
/* The frame interrupt's freeze, into the incidents (it keeps its own boot and second). */
static void add_freeze(volatile struct diag_log *l)
{
    volatile struct diag_incident *r = slot(l);
    const volatile uint8_t *from = (const volatile uint8_t *)&l->freeze;
    for (unsigned i = sizeof r->seq; i < sizeof *r; ++i) ((volatile uint8_t *)r)[i] = from[i];
    push(l, r);
}
/* Right after its FREEZE: where the frame interrupt found the processor during it (diag.h's FREEZE_PC). */
static void add_freeze_pc(volatile struct diag_log *l)
{
    volatile struct diag_freeze_pc *z = FREEZE_PC;
    if (z->magic != DIAG_FREEZE_PC_MAGIC || z->boot != l->freeze.boot) return;
    z->magic = 0;
    volatile struct diag_incident *r = slot(l);
    bare(r, DIAG_FREEZE_PC);
    r->boot = z->boot, r->second = l->freeze.second, r->a = z->pc[0], r->screen = z->pc[1], r->tempo24 = z->pc[2];
    r->cpu = z->sr[0], r->dsp0 = z->sr[1], r->dsp1 = z->sr[2];
    volatile uint8_t *b = r->machine;
    for (unsigned i = 0; i < 16u; ++i) b[i] = (uint8_t)(z->tcb[i / 4u] >> (24u - 8u * (i % 4u)));
    for (unsigned i = 0; i < 4u; ++i) b[16u + i] = (uint8_t)(z->pc[3] >> (24u - 8u * i));
    b[20] = (uint8_t)(z->sr[3] >> 8), b[21] = (uint8_t)z->sr[3];
    for (unsigned i = 0; i < 16u; ++i) r->fx[i] = FREEZE_STACK[i], r->keys[i] = FREEZE_STACK[16u + i];
    push(l, r);
}
static uint8_t byte_of(uint32_t n) { return (uint8_t)(n < 255u ? n : 255u); }
static void put32(volatile uint8_t *b, uint32_t v) { b[0] = (uint8_t)(v >> 24), b[1] = (uint8_t)(v >> 16), b[2] = (uint8_t)(v >> 8), b[3] = (uint8_t)v; }
/* The frame interrupt's USB_GONE record (diag.h), with its own boot and second: the first sample whole, the others
 * in short. */
static void add_usb_gone(volatile struct diag_log *l)
{
    volatile struct diag_usb_gone *g = USB_GONE;
    g->state = 3u;
    volatile struct diag_incident *r = slot(l);
    bare(r, DIAG_USB_GONE);
    const volatile struct diag_usb_sample *s = &g->sample[0];
    r->boot = g->boot, r->second = g->second, r->a = s->otgsc, r->screen = s->portsc, r->tempo24 = s->usbcmd;
    r->cpu = s->uf_timer, r->dsp0 = s->wd_detached, r->dsp1 = s->wd_off;
    volatile uint8_t *b = r->machine; /* machine, fx and keys: one run of 56 bytes */
    put32(b, s->deviceaddr), put32(b + 4, s->frindex);
    b[8] = s->uf_state, b[9] = s->uf_off_ticks, b[10] = s->uf_flags, b[11] = s->wd_tries, b[12] = s->flags;
    b[13] = (uint8_t)g->stopped, b[14] = byte_of(g->ticks), b[15] = byte_of(g->ep0), b[16] = byte_of(g->uf), b[17] = s->uf_reconnects;
    b[18] = b[19] = 0;
    for (unsigned k = 1; k < DIAG_USB_GONE_SAMPLES; ++k) {
        volatile uint8_t *c = b + 20u + 12u * (k - 1u);
        s = &g->sample[k];
        put32(c, s->otgsc), put32(c + 4, s->portsc);
        c[8] = (uint8_t)s->usbcmd, c[9] = s->uf_state, c[10] = s->flags, c[11] = s->wd_tries;
    }
    push(l, r);
}
/* The power-up's battery restore of the current bank (status.s mw_boot_restore, in place of main's init call of stock's
 * 0x40025770 at 0x4001fb78, before any tick). Stock refuses the whole bank when any of its checks has a single value to
 * fix: the bank is then never copied in nor applied, every Part and pattern of it reads as stock's empty defaults, and
 * the next background save writes that empty bank over its working file on the card, while the project's saved copy
 * still holds the song (OCTATRACK_HARDWARE_TRAPS.md, "The boot validates the bank before any module is back"). Testers
 * lost their song that way at every start after a save (25 November 2026, #2201): a value stock's checks fix, kept in
 * the saved copy, came back with each RELOAD. Here every check runs first, in stock's order, and fixes what it finds,
 * as a file load of the same bank would (the same validators, keeping their fixes); then stock's restore finds nothing
 * to refuse and puts the bank back. Only a battery copy with more than RESTORE_TRUSTED fixes, more like one the battery
 * lost than one value out of range, is refused as stock refuses it. diag.h's RESTORE records what was fixed. */
#define RESTORE_TRUSTED 64u
static struct { uint32_t fixes, settings, parts, patterns, first; int32_t result; } restore; /* .bss, cleared at boot */
static uint32_t fixed(int32_t n) { return n > 0 ? (uint32_t)n : 0; }
static uint16_t sixteen(uint32_t n) { return (uint16_t)(n < 65535u ? n : 65535u); }
/* A muted trig's condition 65-127 (Trig Mute), RLEN 65 (RLEN PLEN), LFO TRIG 8-15 (LFO Sidechain: the count the
 * Part check reads, 8 to 16) and LFO MULT 7-9 (Slow LFO: the audio and MIDI counts, 7 to 10) are values stock's checks fix; each module
 * widens its check while installed. When the card's set holds one (modset.c's bounds()), the restore runs with that
 * check widened as the module widens it, and modwerk_boot_narrow() puts stock's bytes back when modset.c's restore() is
 * about to install the set: no module is installed yet. Until then the checks stay widened, because stock reads the other 15
 * banks from the card in between, through the same checks, and they lost these values (muted trigs and MULT on an MKII, 1 January 2027). */
static const struct { uint32_t at; uint8_t flip, bit; } widened[] = {{0x4009a859u, 0x40u ^ 0x7fu, 1u}, {0x40002c73u, 0x40u ^ 0x41u, 2u},
                                                                   {0x40002c79u, 0x40u ^ 0x41u, 2u}, {0x400d38b7u, 8u ^ 16u, 4u},
                                                                   {0x400d38b3u, 7u ^ 10u, 8u}, {0x400d421fu, 7u ^ 10u, 8u}}; /* trig-mute's, rlen-plen's, lfo-sidechain's and slow-lfo's pokes */
static void widen(uint32_t b)
{
    for (unsigned k = 0; k < sizeof widened / sizeof *widened; ++k)
        if (b & widened[k].bit) FLUSH(widened[k].at), *CODE(widened[k].at) ^= widened[k].flip;
    INVALIDATE();
}
static uint32_t kept; /* the bits still widened after the power-up's restore */
void modwerk_boot_narrow(void) { if (kept) widen(kept), kept = 0; }
int32_t modwerk_boot_restore(void)
{
    uint32_t settings = 0, parts = 0, patterns = 0, first = 0, n, b = BOUNDS;
    if (b >> 8 != 0x4d5742u) b = 0; /* "MWB" */
    widen(b);
    for (unsigned i = 0; i < 3u; ++i)
        if ((n = fixed(SETTINGS_CHECK(i)))) { settings += n; if (!first) first = i + 1u; }
    for (unsigned p = 0; p < 4u; ++p) /* stock's order: each saved Part, then its working copy */
        for (unsigned working = 0; working < 2u; ++working)
            if ((n = fixed(VALIDATE_PART(CS1_PART(p, working))))) { parts += n; if (!first) first = 0x100u + 2u * p + working; }
    for (unsigned k = 0; k < 16u; ++k)
        if ((n = fixed(VALIDATE_PATTERN(CS1_PATTERN(k))))) { patterns += n; if (!first) first = 0x200u + k; }
    uint32_t fixes = settings + parts + patterns;
    if (settings) /* main took the UI state before the checks ran: take it again, fixed, as the restore reads the bank there */
        for (unsigned i = 0; i < 0x16u; ++i) UI_STATE[i] = UI_SAVED[i];
    int32_t result = fixes > RESTORE_TRUSTED ? -1 : STOCK_RESTORE();
    kept = b & 0xffu;
    restore.fixes = fixes, restore.settings = settings, restore.parts = parts, restore.patterns = patterns, restore.first = first;
    restore.result = result;
    return result;
}
static void start(volatile struct diag_log *l)
{
    uint32_t crashes = CRASH[0] == 0x4d574352u ? CRASH[1] : 0, stalls = STALL[0] == 0x4d575354u ? STALL[1] : 0;
    if (l->magic != DIAG_MAGIC || l->version != DIAG_VERSION) { /* a new log: earlier crashes and stalls aren't its */
        for (unsigned i = 0; i < sizeof *l; ++i) ((volatile uint8_t *)l)[i] = 0;
        l->nonce = DTCN3 ^ dl_frames * 2654435761u;
        l->crash_seen = crashes, l->stall_seen = stalls;
        l->version = DIAG_VERSION, l->magic = DIAG_MAGIC;
    }
    if (l->freeze_state) add_freeze(l), add_freeze_pc(l), l->freeze_state = 0; /* the last session froze; a = 0 if it never came back */
    volatile struct diag_usb_gone *g = USB_GONE; /* the last session's host left and its tick never added the record */
    if (g->magic == DIAG_USB_GONE_MAGIC && (g->state == 1u || g->state == 2u) && g->boot == l->boot) add_usb_gone(l);
    l->boot = l->boot + 1u;
    add(l, DIAG_START, crashes << 16 | (stalls & 0xffffu), 1);
    add(l, DIAG_BASE, (uint32_t)modwerk_base_digest[0] << 24 | (uint32_t)modwerk_base_digest[1] << 16 | (uint32_t)modwerk_base_digest[2] << 8 | modwerk_base_digest[3], 0);
    if (crashes != l->crash_seen) add(l, DIAG_CRASH, CRASH[3], 0);
    if (stalls != l->stall_seen) add(l, DIAG_STALL, STALL[2], 0);
    l->crash_seen = crashes, l->stall_seen = stalls;
    if (restore.fixes || restore.result) { /* the power-up's restore had something to fix (diag.h RESTORE) */
        volatile struct diag_incident *r = slot(l);
        bare(r, DIAG_RESTORE);
        r->boot = l->boot, r->second = 0, r->a = restore.fixes;
        r->cpu = sixteen(restore.settings), r->dsp0 = sixteen(restore.parts), r->dsp1 = sixteen(restore.patterns);
        r->screen = restore.first, r->tempo24 = (uint32_t)restore.result;
        push(l, r);
    }
}

#ifdef MODWERK_DEV
/* The hooks' cost (diag.h): each stamp closes the span the one before it opened. */
volatile uint32_t modwerk_cost[28];
static uint32_t cost_at[28];
void modwerk_cost_stamp(unsigned k)
{
    uint32_t now = DTCN3;
    cost_at[k] = now;
    if (k >= 2u && k <= 9u) modwerk_cost[k - 1u] += now - cost_at[k - 1u];
    if (k == 9u) modwerk_cost[0] += now - cost_at[1], ++modwerk_cost[15];
    if (k == 13u) modwerk_cost[12] += now - cost_at[12], ++modwerk_cost[13];
    if (k == 15u) modwerk_cost[14] += now - cost_at[14];
    if (k == 16u) modwerk_cost[16] += now - cost_at[4];   /* dl_selection_tick */
    if (k == 17u) modwerk_cost[17] += now - cost_at[16];  /* dl_residency_tick */
    if (k == 20u) modwerk_cost[20] += now - cost_at[12];  /* boot_draw */
    if (k == 21u) modwerk_cost[21] += now - cost_at[20];  /* the bus between boot_draw and runtime_draw */
    if (k == 22u) modwerk_cost[22] += now - cost_at[21];  /* runtime_draw */
    if (k == 13u) modwerk_cost[23] += now - cost_at[22];  /* status_draw */
    if (k == 25u) modwerk_cost[24] += now - cost_at[24];  /* mg_tick, the MIDI generators' (midi_generators.c) */
    if (k == 27u) {                                       /* a generator's knob turn with its regeneration */
        uint32_t d = now - cost_at[26];
        if (d > modwerk_cost[25]) modwerk_cost[25] = d;
        ++modwerk_cost[26]; modwerk_cost[27] += d;
    }
}
/* dev.c's FREEZE TEST: the UI tick stands still this many seconds (the timer runs at 132 MHz), audio and USB go on.
 * From the second tick on, as when diag_tick ran it; called before diag_tick, since inlined there it grew the tick by
 * about 500 bytes. */
volatile uint32_t modwerk_diag_test_freeze;
static void test_freeze(void)
{
    if (!started) return;
    uint32_t seconds = modwerk_diag_test_freeze, from = DTCN3;
    modwerk_diag_test_freeze = 0;
    while (seconds && DTCN3 - from < seconds * 132000000u) {}
}
#else
static void test_freeze(void) {}
#endif

static void diag_tick(void);
/* dsp.c wrote stall record `count` earlier in this tick (the same sys task): the trace into battery RAM, oldest frame
 * first. Frames have stopped by then, or it is a snapshot. */
static uint32_t stalls;
static uint32_t stall_count(void) { return STALL[0] == 0x4d575354u ? STALL[1] : 0; }
static void keep_trace(uint32_t count)
{
    volatile struct diag_trace *t = TRACE;
    t->magic = 0;
    for (uint32_t i = 0, from = traced; i < DIAG_TRACE_FRAMES; ++i)
        t->frame[i][0] = trace[(from + i) % DIAG_TRACE_FRAMES][0], t->frame[i][1] = trace[(from + i) % DIAG_TRACE_FRAMES][1];
    t->count = count, t->magic = DIAG_TRACE_MAGIC;
    volatile struct diag_lates *e = LATES;
    e->magic = 0;
    for (uint32_t i = 0, from = mw_late_count; i < 8u; ++i) e->late[i] = mw_late_ring[(from + i) & 7u];
    e->count = count, e->magic = DIAG_LATES_MAGIC;
}
void modwerk_diag_tick(void)
{
    MW_STAMP(8); test_freeze(); diag_tick(); MW_STAMP(9);
}
static void diag_tick(void)
{
    volatile struct diag_log *l = LOG;
    /* Late entries counted before this first tick make no incident: logged at second 0 they held back the session's
     * first real one for HOT_GAP. Up to base 0.8.10 those were mostly entries on time (tens to 172 on units), misread
     * by the guard's clock at the first interrupt (machine_registry.c's entry_seen). The counts stay since boot. */
    if (!started) { start(l); stalls = stall_count(); brakes = mw_frame_brakes, refused_seen = mw_cpu_refusals; frame_skips = start_skips = mw_frame_skips, late_overs = start_overs = mw_late_over; start_long = mw_late_after_long, start_low = mw_late_low; started = 1; return; }
    ticks = ticks + 1u;
    uint32_t stalled = stall_count(); /* a stall record since the last tick: keep the frames before it */
    if (stalled != stalls) { if (stalled) keep_trace(stalled); stalls = stalled; }
    if (l->freeze_state == 2u) add_freeze(l), add_freeze_pc(l), l->freeze_state = 0;
    uint32_t skipped = mw_frame_sheds; /* the frame guard skipped a render: at most one incident in HOT_GAP */
    if (skipped != sheds && (!shed_at || ticks - shed_at >= HOT_GAP))
        add(l, DIAG_SHED, (mw_frame_shed_tracks & 0xffu) << 24 | (skipped & 0xffffffu), 1), shed_at = ticks, sheds = skipped;
    unsigned detail = 0, cpu_detail = 0;
    uint32_t refusals = mw_cpu_refusals; /* the CPU budget refused a machine: the tracks and the count, as the skips */
    if (refusals != refused_seen) refused_seen = refusals, refused_at = ticks / 60u; /* when the last one came */
    if (refusals != cpu_refusals && (!cpu_at || ticks - cpu_at >= HOT_GAP)) {
        /* Which tracks since the last CPU record, so the record's `machine` says whose price it was: their counters
         * moved. Written only by machine_registry.c's cpu_refuse and status.c's frame admission, never here, so the tick
         * that charges may be another task's. */
        static uint8_t seen[8];
        uint32_t recent = 0;
        for (unsigned t = 0; t < 8u; ++t) if (mw_cpu_track_refusals[t] != seen[t]) seen[t] = mw_cpu_track_refusals[t], recent |= 1u << t;
        add(l, DIAG_CPU, (mw_cpu_refusal_tracks & 0xffu) << 24 | recent << 16 | (refusals < 0xffffu ? refusals : 0xffffu), 1), cpu_at = ticks, cpu_refusals = refusals, detail = cpu_detail = 1;
    }
    uint32_t braked = mw_frame_brakes; /* the brake caught the frame interrupt falling behind: each time, with the tracks shed */
    if (braked != brakes) add(l, DIAG_BRAKE, (mw_frame_shed_tracks & 0xffu) << 24 | (braked & 0xffffffu), 1), brakes = braked;
    uint32_t hushed = mw_frame_hushes; /* a pattern predicted past the ceiling began with them silenced: flagged, once in HOT_GAP */
    if (hushed != hushes && (!hush_at || ticks - hush_at >= HOT_GAP)) /* with the last one's tracks and why (diag.h) */
        add(l, DIAG_BRAKE, (mw_hush_why & 0xff070000u) | 1u << 23 | (hushed & 0xffffu), 1), hush_at = ticks, hushes = hushed;
    /* A late entry held, which skips a DSP frame (a click), or one later than the wait can hold (diag.h's LATE): at most
     * one incident in HOT_GAP. */
    uint32_t held = mw_frame_skips, over = mw_late_over;
    if ((held != frame_skips || over != late_overs) && (!skip_at || ticks - skip_at >= HOT_GAP))
        add(l, DIAG_LATE, (over < 255u ? over : 255u) << 24 | (held < 0xffffffu ? held : 0xffffffu), 1), skip_at = ticks, frame_skips = held, late_overs = over, detail = 1;
    if (detail) add_detail(l, (int)cpu_detail);
    uint32_t reoffered = mw_usb_reoffers; /* the host never enumerated the unit and it offered itself again: each time, the controller then */
    if (reoffered != reoffers) { if (!reoffers) add(l, DIAG_USB, mw_usb_reoffer_regs, 1); reoffers = reoffered; } /* a boot's first: five with no host would crowd the log */
    volatile struct diag_usb_gone *g = USB_GONE; /* the host's frames stopped while one was expected: once its samples are in */
    if (g->magic == DIAG_USB_GONE_MAGIC && g->state == 2u && g->boot == l->boot) add_usb_gone(l);
    if (ticks % 30u) return; /* twice a second, as status.c's meter */
    uint32_t cpu = modwerk_status[0], d0p = modwerk_status[2], d1p = modwerk_status[4];
    ++n, cpu_sum += cpu, d0_sum += modwerk_status[1], d1_sum += modwerk_status[3], played += PLAYING;
    if (cpu > cpu_peak) cpu_peak = cpu;
    if (d0p > d0_peak) d0_peak = d0p;
    if (d1p > d1_peak) d1_peak = d1p;
    if (cpu < HOT || ticks < SETTLED) hot_run = 0;
    else {
        ++hot_count;
        if (++hot_run == 2u && (!hot_at || ticks - hot_at >= HOT_GAP)) add(l, DIAG_HOT, hot_count, 1), hot_at = ticks;
    }
    if (n < WINDOW) return;
    volatile struct diag_load *d = &l->load[l->loads % DIAG_LOADS];
    d->seq = 0;
    d->boot = l->boot, d->minute = ticks / 3600u;
    d->cpu_mean = (uint16_t)(cpu_sum / n), d->cpu_peak = (uint16_t)cpu_peak;
    d->dsp0_mean = (uint16_t)(d0_sum / n), d->dsp0_peak = (uint16_t)d0_peak;
    d->dsp1_mean = (uint16_t)(d1_sum / n), d->dsp1_peak = (uint16_t)d1_peak;
    d->samples = (uint16_t)n, d->playing = (uint16_t)played;
    uint32_t gap = frame_gap / 132u, still = tick_gap; /* µs; frames */
    d->frame_gap = (uint16_t)(gap < 65535u ? gap : 65535u), d->tick_gap = (uint16_t)(still < 65535u ? still : 65535u);
    frame_gap = tick_gap = 0;
    l->seq = l->seq + 1u;
    d->seq = l->seq;
    l->loads = l->loads + 1u;
    n = cpu_sum = cpu_peak = d0_sum = d0_peak = d1_sum = d1_peak = played = hot_count = 0;
}
/* modset.c, engine task: the installed set after a restore from the card and after each Keep, as ids. */
static uint32_t refused_module, refused_code, refused_used, refused_largest, refused_check;
void modwerk_diag_refused(uint32_t module, uint32_t refusal, uint32_t used, uint32_t largest, uint32_t check)
{
    refused_module = module, refused_code = refusal, refused_used = used, refused_largest = largest, refused_check = check;
}
/* Bytes in the pool's 16-byte units, 20 bits: the low 16 in the record's field, the top 4 in a nibble of dsp1 (a 2 MiB
 * pool is 98,304 units), which is 0 below 1 MiB, so a record reads as on the bases before. */
static uint32_t sixteenths(uint32_t bytes) { bytes = (bytes + 15u) / 16u; return bytes < 0xfffffu ? bytes : 0xfffffu; }
void modwerk_diag_set(void)
{
    if (!started) { refused_module = refused_code = refused_used = refused_largest = refused_check = 0; return; } /* never carried into a later set's record */
    volatile struct diag_log *l = LOG;
    uint32_t ids[14];
    unsigned count = installed(ids, 14u);
    volatile struct diag_incident *r = slot(l);
    bare(r, DIAG_SET);
    r->boot = l->boot, r->second = ticks / 60u, r->a = count;
    r->screen = refused_module, r->tempo24 = refused_code; /* a set record has no context */
    if (refused_module) { /* the module pool at the refusal, and the loader's check that refused (loader.h runtime_check) */
        uint32_t used = sixteenths(refused_used), largest = sixteenths(refused_largest);
        r->cpu = (uint16_t)used, r->dsp0 = (uint16_t)largest;
        r->dsp1 = (uint16_t)((refused_check & 0xffu) | (used >> 16) << 8 | (largest >> 16) << 12);
    }
    refused_module = refused_code = refused_used = refused_largest = refused_check = 0;
    volatile uint8_t *b = r->machine; /* machine, fx and keys: one run of 56 bytes */
    for (unsigned i = 0; i < 56u; ++i) b[i] = i < 4u * count ? (uint8_t)(ids[i / 4u] >> (24u - 8u * (i % 4u))) : 0;
    push(l, r);
}

int modwerk_diag_key(int code, int pressed)
{
    if (pressed) keys[key_count % 16u] = (uint8_t)code, key_count = key_count + 1u;
    return 0;
}

/* At 5, 6, 7 and 8 s of a freeze (sample k): what the frame transfer's interrupt interrupted, and the current task. */
static void freeze_pc(volatile struct diag_log *l, unsigned k)
{
    volatile struct diag_freeze_pc *z = FREEZE_PC;
    if (!k) {
        z->magic = 0, z->boot = l->boot;
        for (unsigned i = 0; i < DIAG_FREEZE_PC_SAMPLES; ++i) z->pc[i] = 0, z->tcb[i] = 0, z->sr[i] = 0;
    }
    const volatile uint16_t *x = INTERRUPTED;
    uint32_t format = x[0];
    z->sr[k] = x[1];
    z->pc[k] = FRAME_VECTOR(format >> 2 & 0xffu) ? (uint32_t)x[2] << 16 | x[3] : 0xffffffffu;
    z->tcb[k] = CURRENT_TCB;
    if (!k) { /* the interrupted stack starts after the 8-byte frame and the pad its format counts (4-7: 0-3 bytes) */
        const volatile uint8_t *s = (const volatile uint8_t *)x + 8u + (format >> 12 & 3u);
        for (unsigned i = 0; i < DIAG_FREEZE_STACK_BYTES; ++i) FREEZE_STACK[i] = FRAME_VECTOR(format >> 2 & 0xffu) ? s[i] : 0u;
        z->magic = DIAG_FREEZE_PC_MAGIC;
    }
}

/* The host's USB frames (diag.h's USB_GONE), from the frame interrupt: one register read a frame. FRINDEX standing
 * still for USB_STILL frames is a host gone or asleep (a full-speed host sends one every millisecond, under three
 * frames); what the base expected then decides whether its standing still for three seconds is recorded. */
#define USB_STILL 8u
#define USB_GONE_FRAMES 8268u /* three seconds of frames */
#define USB_GONE_A_BOOT 4u
static uint32_t usb_index, usb_still, usb_expected, usb_gone, usb_t0, usb_e0, usb_u0, usb_stopped;
static void usb_watch(volatile struct diag_log *l)
{
    volatile struct diag_usb_gone *g = USB_GONE;
    uint32_t index = modwerk_usb_frindex();
    if (index != usb_index) { /* the frames move: an episode is over, a short one with the samples it has */
        if (usb_expected && usb_still >= USB_GONE_FRAMES && g->state == 1u) g->state = 2u;
        usb_index = index, usb_still = 0;
        return;
    }
    if (usb_still > USB_GONE_FRAMES + (DIAG_USB_GONE_SAMPLES - 1u) * SAMPLE_FRAMES) return; /* its samples are in */
    if (++usb_still == USB_STILL) {
        usb_expected = usb_gone < USB_GONE_A_BOOT && modwerk_usb_host_expected();
        usb_t0 = modwerk_runtime_ticks, usb_e0 = mw_ep0_runs, usb_u0 = mw_uf_calls, usb_stopped = modwerk_usb_reconnect_state();
    }
    if (!usb_expected || usb_still < USB_GONE_FRAMES || (usb_still - USB_GONE_FRAMES) % SAMPLE_FRAMES) return;
    unsigned k = (usb_still - USB_GONE_FRAMES) / SAMPLE_FRAMES;
    if (!k) {
        ++usb_gone;
        g->magic = 0, g->state = 1u, g->boot = l->boot, g->second = ticks / 60u;
        g->ticks = sixteen(modwerk_runtime_ticks - usb_t0), g->ep0 = sixteen(mw_ep0_runs - usb_e0), g->uf = sixteen(mw_uf_calls - usb_u0);
        g->stopped = (uint16_t)usb_stopped;
        for (unsigned i = 0; i < sizeof g->sample; ++i) ((volatile uint8_t *)g->sample)[i] = 0;
    }
    modwerk_usb_sample(&g->sample[k]);
    if (!k) g->magic = DIAG_USB_GONE_MAGIC;
    if (k == DIAG_USB_GONE_SAMPLES - 1u) g->state = 2u;
}

/* In the frame interrupt (level 5): a few compares a frame, and once a freeze the context, well under the 200 µs
 * the frame interrupt may be held (OCTATRACK_HARDWARE_TRAPS.md). It writes only the freeze slot, FREEZE_PC and
 * USB_GONE. */
void modwerk_diag_frame(void)
{
    static uint32_t seen, still, last;
    if (!started) return;
    volatile struct diag_log *l = LOG;
    uint32_t t = modwerk_runtime_ticks, now = DTCN3;
    if (last && now - last > frame_gap) frame_gap = now - last; /* the longest gap between frames this window */
    uint32_t gap = last ? (now - last) >> 6 : 0, ran = mw_frame_last >> 6; /* two stores a frame: the trace */
    volatile uint16_t *f = trace[traced % DIAG_TRACE_FRAMES];
    f[0] = (uint16_t)(gap < 65535u ? gap : 65535u), f[1] = (uint16_t)(ran < 65535u ? ran : 65535u), traced = traced + 1u;
    last = now;
    usb_watch(l);
    if (still + 1u > tick_gap) tick_gap = still + 1u;          /* the longest run of frames without a tick */
    if (t != seen) {
        if (l->freeze_state == 1u) l->freeze.a = still, l->freeze_state = 2u;
        seen = t, still = 0;
        return;
    }
    if (++still == FREEZE_FRAMES && !l->freeze_state) {
        volatile struct diag_incident *r = &l->freeze;
        context(r, DIAG_FREEZE);
        r->seq = 0, r->boot = l->boot, r->second = ticks / 60u, r->a = 0;
        l->freeze_state = 1u;
    }
    if (l->freeze_state == 1u && still >= FREEZE_FRAMES && (still - FREEZE_FRAMES) % SAMPLE_FRAMES == 0u
        && (still - FREEZE_FRAMES) / SAMPLE_FRAMES < DIAG_FREEZE_PC_SAMPLES) freeze_pc(l, (still - FREEZE_FRAMES) / SAMPLE_FRAMES);
}

/* The log, then crash.c's and dsp.c's records and the trace (diag.h), then zeros. */
unsigned modwerk_diag_read(uint8_t *out, unsigned page)
{
    const volatile uint8_t *log = (const volatile uint8_t *)LOG, *crash = (const volatile uint8_t *)CRASH, *stall = (const volatile uint8_t *)STALL,
        *frames = (const volatile uint8_t *)TRACE;
    const uint32_t sheds[4] = {DIAG_SHEDS_MAGIC, mw_frame_sheds, mw_frame_shed_tracks, mw_late_over};
    for (unsigned i = 0, at = page * DIAG_PAGE; i < DIAG_PAGE; ++i, ++at)
        out[i] = at < sizeof(struct diag_log) ? log[at]
               : at < sizeof(struct diag_log) + DIAG_CRASH_BYTES ? crash[at - sizeof(struct diag_log)]
               : at < sizeof(struct diag_log) + DIAG_CRASH_BYTES + DIAG_STALL_BYTES ? stall[at - sizeof(struct diag_log) - DIAG_CRASH_BYTES]
               : at < DIAG_IMAGE_BYTES ? frames[at - sizeof(struct diag_log) - DIAG_CRASH_BYTES - DIAG_STALL_BYTES]
               : at < DIAG_IMAGE_BYTES + DIAG_SHEDS_BYTES ? (uint8_t)(sheds[(at - DIAG_IMAGE_BYTES) / 4u] >> (24u - 8u * ((at - DIAG_IMAGE_BYTES) % 4u))) : 0;
    return DIAG_PAGE;
}
