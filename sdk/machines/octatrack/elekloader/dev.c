/* SPDX-License-Identifier: GPL-3.0-or-later
 * Development bases only (build_core.py --dev): drive and watch the unit over
 * the vendor interface, so a bug can be reproduced without anyone at it.
 * Never in a base users install.
 *
 *   KEY    0xC1, bRequest 5, wValue = code | pressed << 8, wLength 1:
 *          the key as the panel reports it (boot.c); replies 1.
 *   STATE  0xC1, bRequest 6, wValue 0, wLength 2: {stopped, recording}.
 *   PANEL  0xC1, bRequest 8, wValue = first | second << 8, wLength 1: an
 *          encoder turn {0x30 | encoder 0..6, signed delta} or the fader
 *          {0x40, 0..255} as the panel sends it; replies 1.
 *   LOADER 0xC1, bRequest 9, wValue 0, wLength 60 (bases built with
 *          --dsp-loader): 15 big-endian words of the DSP loader's state.
 *   REPORT 0xC1, bRequest 11, wValue 0, wLength 4 x DSP_REPORT_WORDS (--dsp-loader):
 *          modwerk_dsp_report's big-endian words (dsp.c).
 *   PROBE  0xC1, bRequest 12, wValue = core 0/1, wLength 1 (--dsp-loader):
 *          modwerk_dsp_probe(core), one no-op packet; replies its result.
 *   METER  0xC1, bRequest 13, wValue = core 0/1, wLength 1 (--dsp-loader): read the
 *          load meter's last window back (REPORT shows it); replies 1 when started.
 *   MEM    0xC1, bRequest 15, wValue = an address's high half, wLength 1: kept for MEM;
 *          bRequest 16, wValue = its low half, wLength 1-511 but never a multiple of 64: that
 *          many bytes from there, for the host to decode the UI (device.mjs ui). Read-only, and
 *          only RAM the base knows is RAM: the OS image and base, stock's variables, the
 *          0x80000000 block and battery RAM. Anything else is not answered.
 *   ADOPT  0xC1, bRequest 43, wValue 1 or 0, wLength 1: from the next start on, this
 *          base restores the card's set another base wrote, and writes no set (1), or not (0).
 *
 * Replies are never a whole number of 64-byte packets (vendor.h). */
#include "boot.h"
#include "usb_base.h"
#include "loader.h"
#ifdef MODWERK_DSP_LOADER
#include "transfer.h"
#include "selection.h"
#include "allocator.h"
#include "runtime.h"
#include "fxids.h"
fx_set modwerk_dsp_used(void);
int modwerk_dsp_probe(unsigned core);
int modwerk_dsp_meter_read(unsigned core, unsigned first, unsigned words);
extern volatile uint32_t modwerk_dsp_missing;
#endif


static uint32_t mem_high;
static int ram(uint32_t at, uint32_t n)
{
    static const uint32_t spans[4][2] = {{0x40000400u, 0x40d00000u}, {0x46000000u, 0x47000000u},
                                         {0x80000000u, 0x80010000u}, {0x100f0000u, 0x10100000u}};
    for (unsigned i = 0; i < 4u; ++i) if (at >= spans[i][0] && at + n <= spans[i][1] && at + n > at) return 1;
    return 0;
}
#ifdef MODWERK_DSP_LOADER
/* n words into the reply as their bytes: the ColdFire is big-endian, so these are the words big-endian. One copy
 * for every reply keeps the development twin inside its flash slot. */
#if __BYTE_ORDER__ != __ORDER_BIG_ENDIAN__
#error "the replies copy words as they lie in memory"
#endif
static __attribute__((noinline)) uint32_t words(uint8_t *out, const uint32_t *w, unsigned n)
{
    const uint8_t *b = (const uint8_t *)w;
    for (unsigned i = 0; i < 4u * n; ++i) out[i] = b[i];
    return 4u * n;
}
#endif
/* From ep0.c's unknown-request tail, for requests the transport stalls: a
 * reply length with *reply set, or 0 when the request is not one of these. */
uint32_t modwerk_dev_request(const uint8_t *s, const uint8_t **reply, uint8_t *out);
uint32_t modwerk_dev_request(const uint8_t *s, const uint8_t **reply, uint8_t *out)
{
    uint32_t want = s[6] | (uint32_t)s[7] << 8, value = s[2] | (uint32_t)s[3] << 8, n = 1;
    if (s[0] != 0xc1 || s[4] != MODWERK_VENDOR_INTERFACE || s[5]) return 0;
    /* Outside the switch: stream_probe.py's dev_c adds its requests before this line. */
    if (s[1] == 15 && want == 1) {
        mem_high = value;
        goto one;
    }
    switch (s[1]) { /* each answers only its own wLength and wValue, else stalls (return 0) */
    case 5:
        if (want != 1 || s[2] >= 64u || s[3] > 1u) break;
#ifdef MODWERK_DSP_LOADER
        out[0] = (uint8_t)modwerk_remote_key(s[2], s[3]); /* rung at a tick, between two physical reports (dsp.c, #1110) */
        goto sent;
#else
        modwerk_post_key(s[2], s[3]);
        goto one;
#endif
    case 17: /* CRASH TEST: an illegal instruction on the next tick (crash.c) */
        if (want != 1 || value) break;
        extern volatile uint32_t modwerk_crash_test;
        modwerk_crash_test = 1;
        goto one;
    case 28: /* FREEZE TEST: diag.c holds the UI tick s[2] seconds (1-10) */
        if (want != 1 || value - 1u >= 10u) break;
        extern volatile uint32_t modwerk_diag_test_freeze;
        modwerk_diag_test_freeze = value;
        goto one;
    case 18: /* STALL RECORD TEST: dsp.c's record, reason 0, nothing recovered */
        if (want != 1 || value) break;
        void modwerk_dsp_stall_record(unsigned reason);
        modwerk_dsp_stall_record(0);
        goto one;
    case 40: /* GUARD TEST: modset.c's boot guard as a crash in the restore leaves it, blaming its first package (1) or none (0) */
        if (want != 1 || value > 1u) break;
        void modwerk_modset_guard_test(unsigned blame);
        modwerk_modset_guard_test(value);
        goto one;
    case 43: /* ADOPT TEST: from the next start on (1) or not (0), modset.c restores the card's set another base wrote, and
              * writes none */
        if (want != 1 || value > 1u) break;
        void modwerk_modset_adopt_test(unsigned on);
        modwerk_modset_adopt_test(value);
        goto one;
    case 19: /* PEEK STORM on (1) or off (0): build_core.py's transfer.c edit */
        if (want != 1 || value > 1u) break;
        extern volatile uint32_t dl_storm;
        dl_storm = value;
        goto one;
    case 20: /* MASK TEST: dsp.c's next tick masks interrupts for s[2] | s[3] << 8 microseconds */
        if (want != 1) break;
        extern volatile uint32_t modwerk_dsp_mask_test;
        modwerk_dsp_mask_test = value;
        goto one;
    case 22: /* HOLD TEST: ep0.c holds host frames s[2] seconds (0-9), as after a boot */
        if (want != 1 || value > 9u) break;
        extern volatile uint32_t modwerk_ep0_hold_until;
        modwerk_ep0_hold_until = modwerk_runtime_ticks + 60u * value;
        goto one;
    case 16: /* MEM: want bytes from the address 15 kept the high half of */
        if (!want || want >= 512u || !(want % 64u)) break;
        uint32_t at = mem_high << 16 | value;
        if (!ram(at, want)) break;
        for (uint32_t i = 0; i < want; ++i) out[i] = ((const volatile uint8_t *)(uintptr_t)at)[i];
        n = want;
        goto sent;
    case 6: /* STATE */
        if (want != 2 || value) break;
        out[0] = (uint8_t)modwerk_machine_stopped();
        out[1] = (uint8_t)modwerk_boot_recording();
        n = 2;
        goto sent;
    case 8: /* PANEL */
        if (want != 1 || !((s[2] >= 0x30u && s[2] <= 0x36u && s[3]) || s[2] == 0x40u)) break;
#ifdef MODWERK_DSP_LOADER
        out[0] = (uint8_t)modwerk_remote_bytes(s[2], s[3]);
        goto sent;
#else
        modwerk_panel_bytes(s[2], s[3]);
        goto one;
#endif
#ifdef MODWERK_DSP_LOADER
    case 9: { /* LOADER: frames, accepted/rejected per core, errors, requests, the cores' job
               * status (0 pending, 1 complete, -1 failure, -2 idle), pools, refusals, missing. */
        if (want != 60 || value) break;
        uint32_t w[15] = {dl_frames, dl_accepted[0], dl_accepted[1], dl_rejected[0], dl_rejected[1], dl_errors,
                          dl_request_probe, dl_request_stage, (uint32_t)dl_job_status(0), (uint32_t)dl_job_status(1),
                          dl_pool_words[0], dl_pool_words[1], dl_selection_refused, modwerk_dsp_missing, modwerk_dsp_used().w[0]};
        n = words(out, w, 15);
        goto sent;
    }
    case 12: /* PROBE */
        if (want != 1 || value > 1u) break;
        out[0] = (uint8_t)modwerk_dsp_probe(value);
        goto sent;
    case 24: { /* MEMORY MAP: the module pool, each core's code arena, buffer blocks, then 32 packages a page (wValue the
                * page; past the last the request stalls, so a host reads on until then). Page 0 is the layout from before
                * pages. MODWERK_FX_WORDS is under 256, so s[3] is 0. */
        if (want != 276u || value >= MODWERK_FX_WORDS) break;
        extern struct dl_package dl_catalog[MODWERK_FX_IDS];
        extern const uint16_t modwerk_dsp_arena[2];
        int dl_placed(unsigned c, unsigned p);
        uint32_t dl_buffers_in_use(void);
        uint32_t largest, w[5];
        w[1] = modwerk_runtime_free(&largest), w[2] = largest, w[4] = dl_buffers_in_use();
        w[0] = 0x4d574d50u; /* "MWMP" */
        w[3] = (uint32_t)modwerk_dsp_arena[0] << 16 | modwerk_dsp_arena[1];
        words(out, w, 5);
        for (unsigned c = 0; c < 2u; ++c) /* per package: where its code starts (0xffff none) and its words */
            for (unsigned i = 0; i < 32u; ++i) {
                unsigned p = 32u * value + i;
                int placed = p < MODWERK_FX_IDS ? dl_placed(c, p) : -1;
                uint32_t e = placed < 0 ? 0xffff0000u : (uint32_t)(uint16_t)placed << 16 | dl_catalog[p].words;
                words(out + 20u + 4u * (32u * c + i), &e, 1);
            }
        n = 276;
        goto sent;
    }
    case 25: { /* COMPACT: start packing the code (1), or read: step, counts */
        if (want != 8 || value > 1u) break;
        extern volatile uint32_t modwerk_dsp_compact_step, modwerk_dsp_compact_counts;
        int modwerk_dsp_compact(void);
        uint32_t w[2];
        w[0] = value ? (uint32_t)modwerk_dsp_compact() : modwerk_dsp_compact_step;
        w[1] = modwerk_dsp_compact_counts;
        n = words(out, w, 2);
        goto sent;
    }
    case 29: { /* GUARD: the frame guard (machine_registry.c); wValue its share in per mille of a frame (0 keeps it):
                * since the last read the longest frame interrupt, the latest start, the time in it (/256) and its frames;
                * the skips, their tracks; the share */
        if (want != 28u) break;
        extern volatile uint32_t mw_frame_max, mw_frame_late_max, mw_frame_busy, mw_frame_count, mw_frame_sheds,
            mw_frame_shed_tracks, mw_frame_share;
        if (value) mw_frame_share = 47891u / 100u * value / 10u;
        uint32_t v[7] = {mw_frame_max, mw_frame_late_max, mw_frame_busy, mw_frame_count, mw_frame_sheds, mw_frame_shed_tracks,
                         mw_frame_share};
        mw_frame_max = mw_frame_late_max = mw_frame_busy = mw_frame_count = 0;
        n = words(out, v, 7);
        goto sent;
    }
    case 42: { /* LATE: the late-entry wait (machine_registry.c); wValue 1 turns it off, 2 on (0 keeps it): since the last
                * read the latest entry, the entries in the window, the waits, the longest; whether on. 190 to 363 moves
                * the time a held entry is let go, µs; 363 is the next frame's grid time */
        if (want != 20u || (value > 2u && value - 190u > 173u)) break;
        extern volatile uint32_t mw_late_to;
        if (value > 2u) mw_late_to = value == 363u ? 47891u + 66u : value * 132u;
        extern volatile uint32_t mw_late_max, mw_late_hits, mw_late_waits, mw_late_wait_max, mw_late_wait_on;
        if (value - 1u < 2u) mw_late_wait_on = value - 1u;
        uint32_t v[5] = {mw_late_max, mw_late_hits, mw_late_waits, mw_late_wait_max, mw_late_wait_on};
        mw_late_max = mw_late_hits = mw_late_waits = mw_late_wait_max = 0;
        n = words(out, v, 5);
        goto sent;
    }
    case 49: /* STRETCH TEST: makes the next s[3] (1 or 2) frame-interrupt entries s[2] µs late (machine_registry.c) */
        if (want != 1 || !s[2] || s[3] - 1u >= 2u) break;
        extern volatile uint32_t mw_frame_stretch;
        mw_frame_stretch = value;
        goto one;
    case 30: { /* CPU: the CPU budget (machine_registry.c); wValue its allowance in percent of a frame (0 keeps it): the
                * allowance, what the Part books, the tracks refused; then since the last read each guarded render's
                * longest time (track's first pass, then second) */
        if (want != 76u) break;
        extern volatile uint32_t mw_cpu_allowance, mw_cpu_booked, mw_frame_cost_max[16];
        extern volatile uint8_t mw_cpu_refused;
        if (s[2]) mw_cpu_allowance = s[2];
        uint32_t v[19] = {mw_cpu_allowance, mw_cpu_booked, mw_cpu_refused};
        for (unsigned k = 0; k < 16u; ++k) v[3u + k] = mw_frame_cost_max[k], mw_frame_cost_max[k] = 0;
        n = words(out, v, 19);
        goto sent;
    }
    case 23: { /* GAP: the longest time between two frames since the last read, DTCN3 counts */
        if (want != 4 || value) break;
        extern volatile uint32_t dl_frame_gap;
        uint32_t gap = dl_frame_gap;
        dl_frame_gap = 0;
        n = words(out, &gap, 1);
        goto sent;
    }
#ifdef MODWERK_DSP_XWATCH
    case 26: /* XWATCH (probe X bases): wValue core | 0x100 starts reading the X watch's words on that core (1 started,
              * 0 busy: ask again); wValue core reads them back: the core read, bits read (96 done), changed, first, its
              * value, passes. */
        if (s[2] > 1u || s[3] > 1u || want != (s[3] ? 1u : 24u)) break;
        extern volatile int32_t modwerk_dsp_xwatch_core;
        extern volatile uint32_t modwerk_dsp_xwatch_bits, modwerk_dsp_xwatch[4];
        int modwerk_dsp_xwatch_read(unsigned core);
        if (s[3]) out[0] = (uint8_t)modwerk_dsp_xwatch_read(s[2]);
        else {
            uint32_t w[6] = {(uint32_t)modwerk_dsp_xwatch_core, modwerk_dsp_xwatch_bits, modwerk_dsp_xwatch[0], modwerk_dsp_xwatch[1],
                             modwerk_dsp_xwatch[2], modwerk_dsp_xwatch[3]};
            n = words(out, w, 6);
        }
        goto sent;
#endif
    case 13: /* METER */
        if (want != 1 || value > 1u) break;
        out[0] = (uint8_t)modwerk_dsp_meter_read(value, 0, 5);
        goto sent;
    case 11: { /* REPORT */
        if (want != 4u * DSP_REPORT_WORDS || value) break;
        uint32_t w[DSP_REPORT_WORDS];
        modwerk_dsp_report(w);
        n = words(out, w, DSP_REPORT_WORDS);
        goto sent;
    }
#endif
    }
    return 0;
one:
    out[0] = 1;
sent:
    *reply = out;
    return n;
}
