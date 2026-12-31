/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of diag.c: a new log ignores earlier crashes, each start is counted and reports what crashed or stalled
 * since; five minutes of meters make one load record; the CPU at 90 % for a second makes one HOT incident with the
 * unit's context, at most one in ten minutes; five seconds without a UI tick while frames run make a FREEZE, added
 * with its length once the tick moves again, or with length 0 at the next start, each followed by a FREEZE_PC with
 * what the frame interrupt interrupted at 5, 6, 7 and 8 s of it; the frame guard's skips make one
 * SHED, at most one in ten minutes; a boot's first USB re-offer makes one USB incident; LOG pages are 244 bytes. */
#include "diag.c"
#include <stdio.h>

static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
volatile struct diag_log modwerk_test_log;
volatile struct diag_trace modwerk_test_trace;
volatile struct diag_lates modwerk_test_lates;
volatile struct diag_freeze_pc modwerk_test_freeze_pc;
volatile uint16_t modwerk_test_interrupted[4u + DIAG_FREEZE_STACK_BYTES / 2u + 2u];
volatile uint8_t modwerk_test_freeze_stack[DIAG_FREEZE_STACK_BYTES];
volatile uint32_t modwerk_test_tcb;
volatile uint16_t mw_late_ring[8];
volatile uint32_t mw_late_count;
volatile uint32_t mw_frame_last; /* machine_registry.c */
volatile uint32_t modwerk_test_crash[DIAG_CRASH_BYTES / 4u], modwerk_test_stall[DIAG_STALL_BYTES / 4u], modwerk_test_playing, modwerk_test_tempo24,
    modwerk_test_screen, modwerk_test_timer;
uint32_t modwerk_test_modules[16];
const uint8_t modwerk_base_digest[32] = {0x32, 0x0f, 0xc4, 0x54, 9};
volatile uint8_t modwerk_test_running[16];
volatile uint32_t modwerk_status[5], modwerk_runtime_ticks, dl_frames;
void modwerk_track_machines(volatile uint8_t *out) { for (unsigned i = 0; i < 24u; ++i) out[i] = (uint8_t)(i + 1u); }
volatile uint32_t mw_frame_sheds, mw_frame_shed_tracks, mw_frame_brakes, mw_frame_skips, mw_frame_hushes, mw_late_over; /* the frame guard */
volatile uint32_t mw_cpu_refusals, mw_cpu_refusal_tracks; /* ... and its CPU budget */
volatile uint32_t mw_cpu_line_refusals, mw_cpu_pick_label, mw_cpu_pick_why, mw_late_after_long, mw_late_low, mw_cpu_pick_fig[3], mw_hush_why;
volatile uint8_t mw_cpu_track_refusals[8];
volatile uint32_t mw_usb_reoffers, mw_usb_reoffer_regs; /* ep0.c's attach watchdog */
/* ep0.c's USB_GONE reads: the host's frame number, whether a host is expected, the reconnect's state, one sample. */
volatile struct diag_usb_gone modwerk_test_usb_gone;
volatile uint32_t mw_ep0_runs, mw_uf_calls;
static uint32_t frindex, usb_rs = 1u;
static int expected;
static unsigned uf_now;
uint32_t modwerk_usb_frindex(void) { return frindex; }
int modwerk_usb_host_expected(void) { return expected; }
unsigned modwerk_usb_reconnect_state(void) { return uf_now; }
void modwerk_usb_sample(volatile struct diag_usb_sample *s)
{
    s->otgsc = 0x00000f20u, s->portsc = 0x18000885u, s->usbcmd = 0x00080000u | usb_rs, s->deviceaddr = 4u << 25, s->frindex = frindex;
    s->uf_timer = 1100u, s->wd_off = 0, s->wd_detached = 0, s->uf_state = (uint8_t)uf_now, s->uf_off_ticks = 0, s->uf_flags = 1u;
    s->wd_tries = 0, s->flags = 0x12u, s->uf_reconnects = 9u;
}

/* The battery copy of the current bank: a record's byte above 15 is a value stock's checks fix (to 15, one each); the
 * first settings check does the same for the saved UI state's bank byte. The restore refuses while any is left. */
uint8_t modwerk_test_cs1_parts[8][16], modwerk_test_cs1_patterns[16][16], modwerk_test_ui[0x16], modwerk_test_ui_saved[0x16];
static unsigned restores, restored_bank;
/* The stock bytes Trig Mute, RLEN PLEN (0x40 each) and LFO Sidechain (8) widen, and what they held while stock's restore ran. */
uint32_t modwerk_test_bounds;
static uint8_t code[4] = {0x40u, 0x40u, 0x40u, 8u};
static uint32_t code_at_restore;
uint8_t *modwerk_test_code(uint32_t at) { return &code[at == 0x4009a859u ? 0 : at == 0x40002c73u ? 1 : at == 0x40002c79u ? 2 : 3]; }
static uint32_t code_now(void) { return (uint32_t)code[0] << 24 | (uint32_t)code[1] << 16 | (uint32_t)code[2] << 8 | code[3]; }
int32_t modwerk_test_settings_check(unsigned which)
{
    if (which || modwerk_test_ui_saved[2] <= 15u) return 0;
    modwerk_test_ui_saved[2] = 15u;
    return 1;
}
int32_t modwerk_test_validate(uint8_t *record)
{
    int32_t fixes = 0;
    for (unsigned i = 0; i < 16u; ++i) if (record[i] > 15u) record[i] = 15u, ++fixes;
    return fixes;
}
static int clean(void)
{
    for (unsigned r = 0; r < 8u; ++r) for (unsigned i = 0; i < 16u; ++i) if (modwerk_test_cs1_parts[r][i] > 15u) return 0;
    for (unsigned r = 0; r < 16u; ++r) for (unsigned i = 0; i < 16u; ++i) if (modwerk_test_cs1_patterns[r][i] > 15u) return 0;
    return modwerk_test_ui_saved[2] <= 15u;
}
int32_t modwerk_test_stock_restore(void)
{
    ++restores, code_at_restore = code_now();
    if (!clean()) return -1;
    restored_bank = modwerk_test_ui[2]; /* stock puts the bank back where main's copy of the UI state says */
    return 0;
}
static void power_up(void) { for (unsigned i = 0; i < sizeof restore; ++i) ((uint8_t *)&restore)[i] = 0; restores = 0, restored_bank = 99u; }

static volatile struct diag_incident *last(void) { return &LOG->incident[(LOG->incidents - 1u) % DIAG_INCIDENTS]; }
static volatile struct diag_incident *before_last(void) { return &LOG->incident[(LOG->incidents - 2u) % DIAG_INCIDENTS]; }
static void restart(void) { started = 0, ticks = 0, n = cpu_sum = cpu_peak = played = hot_run = hot_count = hot_at = 0; modwerk_diag_tick(); }
/* One UI tick, as the base runs it: runtime.c's count, then the subscribers. */
static void tick(void) { modwerk_runtime_ticks = modwerk_runtime_ticks + 1u; modwerk_diag_tick(); }
/* n audio frames with a UI tick every 46th, ep0_tick running in it (its reconnect tick does not). */
static void frames(unsigned n) { for (unsigned f = 0; f < n; ++f) { modwerk_diag_frame(); if (f % 46u == 45u) mw_ep0_runs = mw_ep0_runs + 1u, tick(); } }

int main(void)
{
    modwerk_test_crash[0] = 0x4d574352u, modwerk_test_crash[1] = 2, modwerk_test_crash[3] = 0x40012345u;
    for (unsigned i = 0; i < sizeof modwerk_test_log; ++i) ((volatile uint8_t *)&modwerk_test_log)[i] = 0xa5;
    restart();
    CHECK(LOG->magic == DIAG_MAGIC && LOG->version == DIAG_VERSION && LOG->boot == 1u);
    CHECK(LOG->incidents == 2u && LOG->incident[0].kind == DIAG_START && LOG->incident[0].seq == 1u && LOG->incident[0].a == 2u << 16); /* old crashes: no CRASH */
    CHECK(last()->kind == DIAG_BASE && last()->a == 0x320fc454u && last()->keys[0] == 0xffu); /* the base, right after each start */
    CHECK(LOG->loads == 0u && LOG->freeze_state == 0u);
    /* The installed set, after a restore or a Keep: the ids as one run of bytes. */
    modwerk_test_modules[0] = 0x95cff696u, modwerk_test_modules[1] = 0xbcf0d674u;
    modwerk_diag_refused(0x773c84aau, 7u, 1572000u, 1000u, 2u); /* a restore refused Ringmod SC (in use): its record says so,
                                                                * once, with the module pool then in 16-byte units and the check */
    modwerk_diag_set();
    CHECK(LOG->incidents == 3u && last()->kind == DIAG_SET && last()->a == 2u && last()->machine[0] == 0x95u && last()->machine[3] == 0x96u);
    CHECK(last()->screen == 0x773c84aau && last()->tempo24 == 7u && !refused_module && !refused_code);
    /* 98,250 units of the 2 MiB pool used: its low 16 bits, bit 16 in dsp1's bits 8-11 beside the check */
    CHECK(last()->cpu == 32714u && last()->dsp0 == 63u && last()->dsp1 == 0x102u && !refused_used && !refused_largest && !refused_check);
    CHECK(last()->machine[4] == 0xbcu && last()->machine[7] == 0x74u && last()->machine[8] == 0u && last()->keys[0] == 0u);
    modwerk_test_modules[0] = modwerk_test_modules[1] = 0;

    /* A crash and a stall since the last start. */
    modwerk_test_crash[1] = 3, modwerk_test_stall[0] = 0x4d575354u, modwerk_test_stall[1] = 1, modwerk_test_stall[2] = 2;
    restart();
    CHECK(LOG->boot == 2u && LOG->incidents == 7u); /* START, BASE, CRASH, STALL after the first boot's three */
    CHECK(LOG->incident[3].kind == DIAG_START && LOG->incident[4].kind == DIAG_BASE && LOG->incident[5].kind == DIAG_CRASH && LOG->incident[5].a == 0x40012345u);
    CHECK(LOG->incident[6].kind == DIAG_STALL && LOG->incident[6].a == 2u && LOG->incident[6].fx[0] == 0 && LOG->incident[6].keys[0] == 0xffu);
    restart();
    CHECK(LOG->boot == 3u && LOG->incidents == 9u); /* nothing new crashed: START and BASE only */

    /* Five minutes of meters: CPU 40 % then 60 %, playing half the time. */
    for (unsigned s = 0; s < WINDOW; ++s) {
        modwerk_status[0] = s < WINDOW / 2u ? 400u : 600u, modwerk_status[1] = 100u, modwerk_status[2] = 300u;
        modwerk_status[3] = 200u, modwerk_status[4] = 250u, modwerk_test_playing = s % 2u;
        for (unsigned t = 0; t < 30u; ++t) {
            tick();
            /* frames: 2.7 a tick, 363 µs apart (47,916 counts), one of them 2 ms late; the UI stood still for 7 frames once */
            for (unsigned f = 0; f < 3u; ++f) { modwerk_test_timer += s == 100u && t == 3u && f == 1u ? 264000u : 47916u; modwerk_diag_frame(); }
            if (s == 200u && t == 7u) for (unsigned f = 0; f < 7u; ++f) { modwerk_test_timer += 47916u; modwerk_diag_frame(); }
        }
    }
    CHECK(LOG->loads == 1u && LOG->load[0].seq == LOG->seq && LOG->load[0].boot == 3u && LOG->load[0].minute == 5u);
    CHECK(LOG->load[0].cpu_mean == 500u && LOG->load[0].cpu_peak == 600u && LOG->load[0].dsp0_mean == 100u && LOG->load[0].dsp0_peak == 300u);
    CHECK(LOG->load[0].dsp1_mean == 200u && LOG->load[0].dsp1_peak == 250u && LOG->load[0].samples == WINDOW && LOG->load[0].playing == WINDOW / 2u);
    CHECK(LOG->load[0].frame_gap == 2000u && LOG->load[0].tick_gap == 10u && frame_gap <= 47916u && tick_gap <= 3u); /* the late frame; 3 + 7 frames without a tick; then the window's maxima start over */

    /* Not in the first minute after a start (the project load). */
    restart();
    modwerk_status[0] = 950u;
    unsigned at_start = LOG->incidents;
    for (unsigned t = 0; t < 3000u; ++t) tick();
    CHECK(LOG->incidents == at_start);
    modwerk_status[0] = 100u;
    for (unsigned t = 0; t < 4000u; ++t) tick();
    /* The CPU at 90 % for a second, with keys pressed before: one HOT with the context, then none for ten minutes. */
    for (int code = 0; code < 20; ++code) modwerk_diag_key(code, 1), modwerk_diag_key(code, 0);
    modwerk_test_running[0] = 33, modwerk_test_running[15] = 7, modwerk_test_screen = 0x400cbf2cu, modwerk_test_tempo24 = 120u * 24u, modwerk_test_playing = 1;
    modwerk_status[0] = 950u;
    unsigned before = LOG->incidents;
    for (unsigned t = 0; t < 60u; ++t) tick();
    CHECK(LOG->incidents == before + 1u && last()->kind == DIAG_HOT && last()->cpu == 950u && last()->a == 2u);
    CHECK(last()->fx[0] == 33u && last()->fx[15] == 7u && last()->screen == 0x400cbf2cu && last()->tempo24 == 2880u && last()->playing == 1u);
    CHECK(last()->machine[0] == 1u && last()->machine[23] == 24u && last()->keys[0] == 4u && last()->keys[15] == 19u);
    modwerk_status[0] = 100u;
    for (unsigned t = 0; t < 60u; ++t) tick();
    modwerk_status[0] = 950u;
    for (unsigned t = 0; t < 60u; ++t) tick();
    CHECK(LOG->incidents == before + 1u);

    /* The frame guard skipped renders on T2 and T6: one SHED with the tracks and the count, then none for ten
     * minutes however many more it skips. */
    modwerk_status[0] = 100u;
    before = LOG->incidents;
    mw_frame_sheds = 300u, mw_frame_shed_tracks = 1u << 1 | 1u << 5;
    tick();
    CHECK(LOG->incidents == before + 1u && last()->kind == DIAG_SHED && last()->a == (0x22u << 24 | 300u) && last()->machine[0] == 1u);
    mw_frame_sheds = 900u;
    for (unsigned t = 0; t < HOT_GAP - 1u; ++t) tick();
    CHECK(LOG->incidents == before + 1u);
    tick();
    CHECK(LOG->incidents == before + 2u && last()->kind == DIAG_SHED && (last()->a & 0xffffffu) == 900u);
    /* The brake: every time it catches the frame interrupt falling behind, with the tracks shed. */
    mw_frame_brakes = 1u;
    tick();
    CHECK(LOG->incidents == before + 3u && last()->kind == DIAG_BRAKE && last()->a == (0x22u << 24 | 1u));
    tick();
    CHECK(LOG->incidents == before + 3u);
    mw_frame_brakes = 2u;
    tick();
    CHECK(LOG->incidents == before + 4u && last()->kind == DIAG_BRAKE && (last()->a & 0xffffffu) == 2u);
    /* The attach watchdog offered the unit again (#1985): one USB incident a boot, with OTGSC and PORTSC1. */
    mw_usb_reoffer_regs = 0x0800u << 16 | 0x1000u, mw_usb_reoffers = 1u;
    tick();
    CHECK(LOG->incidents == before + 5u && last()->kind == DIAG_USB && last()->a == (0x0800u << 16 | 0x1000u));
    mw_usb_reoffers = 2u; /* a boot's later ones are not logged: five with no host would crowd the log */
    tick();
    CHECK(LOG->incidents == before + 5u);
    tick();
    CHECK(LOG->incidents == before + 5u);
    /* A late frame entry held, a skipped DSP frame: the count since boot, at most once in HOT_GAP. */
    mw_frame_skips = 3u, mw_late_after_long = 2u, mw_late_low = 70000u;
    tick();
    CHECK(LOG->incidents == before + 7u && before_last()->kind == DIAG_LATE && before_last()->a == 3u);
    /* Its DETAIL: of the held entries, two after a long frame and 65,535 at most barely late; nothing from the start. */
    CHECK(last()->kind == DIAG_DETAIL && last()->cpu == 2u && last()->dsp0 == 0xffffu && !last()->dsp1 && !last()->machine[0] && !last()->machine[1]);
    CHECK(last()->second == before_last()->second && last()->keys[0] == 0xffu && !last()->playing);
    mw_frame_skips = 9u;
    for (unsigned t = 0; t < HOT_GAP - 1u; ++t) tick();
    CHECK(LOG->incidents == before + 7u);
    tick();
    CHECK(LOG->incidents == before + 9u && before_last()->kind == DIAG_LATE && before_last()->a == 9u);
    before += 2u;
    /* An entry later than the wait can hold logs the same incident with nothing more held: the count in the top byte,
     * under the same limit. */
    mw_late_over = 1u;
    for (unsigned t = 0; t < HOT_GAP - 1u; ++t) tick();
    CHECK(LOG->incidents == before + 7u);
    tick();
    CHECK(LOG->incidents == before + 9u && before_last()->kind == DIAG_LATE && before_last()->a == (1u << 24 | 9u));
    mw_late_over = 300u;
    for (unsigned t = 0; t < HOT_GAP; ++t) tick();
    CHECK(LOG->incidents == before + 11u && before_last()->kind == DIAG_LATE && before_last()->a == (255u << 24 | 9u)); /* 255 at most */
    before += 4u;
    /* A pattern begun with module machines silenced, as predicted: a brake incident with bit 23, once in HOT_GAP. */
    mw_frame_hushes = 2u, mw_hush_why = 1u << 31 | 1u << 24 | 1u << 17 | 1u << 16 | 0x5555u; /* T1 and T8, the ladder, a stream */
    tick();
    CHECK(LOG->incidents == before + 8u && last()->kind == DIAG_BRAKE && last()->a == (0x81u << 24 | 3u << 16 | 1u << 23 | 2u)); /* nothing but its flags */
    mw_frame_hushes = 3u;
    tick();
    CHECK(LOG->incidents == before + 8u);

    /* The CPU budget refused a machine on T4: one incident with the track, the tracks since the last one and the count. */
    before = LOG->incidents;
    mw_cpu_refusals = 2u, mw_cpu_refusal_tracks = 1u << 3, mw_cpu_track_refusals[3] = 2u;
    mw_cpu_line_refusals = 0, mw_cpu_pick_label = 0x414d4947u, mw_cpu_pick_why = 1u << 16 | 3u << 8 | 4u; /* "AMIG" on T4, the Part budget */
    mw_cpu_pick_fig[0] = 340u << 16, mw_cpu_pick_fig[1] = 170u << 16 | 450u, mw_cpu_pick_fig[2] = 1u << 5; /* 34 booked + 17 over 45 */
    uint32_t refused_second = ticks / 60u;
    tick();
    CHECK(LOG->incidents == before + 2u && before_last()->kind == DIAG_CPU && before_last()->a == (0x08u << 24 | 0x08u << 16 | 2u));
    /* Its DETAIL: both were the Part budget's, and the last one's name and why. */
    CHECK(last()->kind == DIAG_DETAIL && last()->a == 2u << 16 && last()->screen == 0x414d4947u && last()->tempo24 == (1u << 16 | 3u << 8 | 4u));
    CHECK(last()->machine[2] == 340u >> 8 && last()->machine[3] == (340u & 0xffu) && !last()->machine[4] && !last()->machine[5]); /* and its figures */
    CHECK(last()->machine[6] == 0 && last()->machine[7] == 170u && last()->machine[8] == 1u && last()->machine[9] == (450u & 0xffu));
    CHECK(last()->machine[10] == 1u << 5 && (uint32_t)(last()->machine[12] << 8 | last()->machine[13]) == refused_second);
    tick();
    CHECK(LOG->incidents == before + 2u);
    /* Ten minutes on (HOT_GAP), one on T6: the record names T6 alone as its own, T4 and T6 since the start. */
    mw_cpu_refusals = 3u, mw_cpu_refusal_tracks |= 1u << 5, ++mw_cpu_track_refusals[5], cpu_at = 0;
    mw_cpu_line_refusals = 1u, mw_cpu_pick_label = 0x54415045u, mw_cpu_pick_why = 13u << 8 | 1u; /* "TAPE" on T6 FX2: the frame line, the Part is busy */
    tick();
    CHECK(LOG->incidents == before + 4u && before_last()->kind == DIAG_CPU && before_last()->a == (0x28u << 24 | 0x20u << 16 | 3u));
    CHECK(last()->kind == DIAG_DETAIL && last()->a == (2u << 16 | 1u) && last()->screen == 0x54415045u && last()->tempo24 == (13u << 8 | 1u));

    /* The UI stands still for six seconds while frames run, then moves again. The frame interrupt interrupted a task
     * (level 0) at 0x40015520 each time (channel 1's vector): one FREEZE_PC sample at 5 s; the tick moved before the one at 6 s. */
    modwerk_status[0] = 100u;
    modwerk_test_interrupted[0] = 0x4000u | 0x49u << 2, modwerk_test_interrupted[1] = 0x2000u;
    modwerk_test_interrupted[2] = 0x4001u, modwerk_test_interrupted[3] = 0x5520u, modwerk_test_tcb = 0x46c7bed8u;
    for (unsigned i = 0; i < DIAG_FREEZE_STACK_BYTES + 4u; ++i) ((volatile uint8_t *)modwerk_test_interrupted)[8u + i] = (uint8_t)(0x10u + i);
    before = LOG->incidents;
    for (unsigned f = 0; f < FREEZE_FRAMES + 2756u; ++f) modwerk_diag_frame();
    CHECK(LOG->freeze_state == 1u && LOG->freeze.kind == DIAG_FREEZE && LOG->freeze.boot == 4u && LOG->freeze.fx[0] == 33u);
    CHECK(LOG->incidents == before && FREEZE_PC->magic == DIAG_FREEZE_PC_MAGIC && FREEZE_PC->boot == 4u && FREEZE_PC->pc[1] == 0u);
    tick(), modwerk_diag_frame(); /* the UI moves; the next frame sees it */
    CHECK(LOG->freeze_state == 2u && LOG->incidents == before);
    tick();
    CHECK(LOG->freeze_state == 0u && LOG->incidents == before + 2u);
    volatile struct diag_incident *frozen = &LOG->incident[(LOG->incidents - 2u) % DIAG_INCIDENTS];
    CHECK(frozen->kind == DIAG_FREEZE && frozen->a == FREEZE_FRAMES + 2755u); /* the first frame only saw the tick move */
    CHECK(last()->kind == DIAG_FREEZE_PC && last()->seq == LOG->seq && last()->boot == 4u && last()->second == frozen->second);
    CHECK(last()->a == 0x40015520u && last()->cpu == 0x2000u && last()->screen == 0u && last()->tempo24 == 0u && last()->dsp0 == 0u);
    CHECK(last()->machine[0] == 0x46u && last()->machine[3] == 0xd8u && last()->machine[4] == 0u);
    CHECK(last()->fx[0] == 0x10u && last()->fx[15] == 0x1fu && last()->keys[0] == 0x20u && last()->keys[15] == 0x2fu); /* the stack at 5 s */
    CHECK(FREEZE_PC->magic == 0u);

    /* Frozen until a power cycle, inside an interrupt handler at level 3 for the last two samples: the next start adds the
     * freeze with length 0 and its four samples, under the session it happened in. */
    modwerk_test_interrupted[0] = 0x6000u | 0x49u << 2; /* format 6: the stack began 2 bytes past the frame */
    for (unsigned f = 0; f <= FREEZE_FRAMES + 2756u; ++f) modwerk_diag_frame();
    modwerk_test_interrupted[1] = 0x2300u, modwerk_test_interrupted[3] = 0x5526u, modwerk_test_tcb = 0x460ddde4u;
    for (unsigned f = 0; f < 2u * 2756u; ++f) modwerk_diag_frame();
    CHECK(LOG->freeze_state == 1u);
    restart();
    CHECK(LOG->boot == 5u && LOG->freeze_state == 0u);
    CHECK(LOG->incident[(LOG->incidents - 4u) % DIAG_INCIDENTS].kind == DIAG_FREEZE && LOG->incident[(LOG->incidents - 4u) % DIAG_INCIDENTS].a == 0u);
    frozen = &LOG->incident[(LOG->incidents - 3u) % DIAG_INCIDENTS];
    CHECK(frozen->kind == DIAG_FREEZE_PC && frozen->boot == 4u && frozen->a == 0x40015520u && frozen->screen == 0x40015520u && frozen->tempo24 == 0x40015526u);
    CHECK(frozen->cpu == 0x2000u && frozen->dsp0 == 0x2000u && frozen->dsp1 == 0x2300u && frozen->machine[11] == 0xe4u && frozen->machine[15] == 0xe4u);
    CHECK(frozen->machine[16] == 0x40u && frozen->machine[19] == 0x26u && frozen->machine[20] == 0x23u && frozen->machine[21] == 0u);
    CHECK(frozen->fx[0] == 0x12u && frozen->keys[15] == 0x31u);
    CHECK(LOG->incident[(LOG->incidents - 4u) % DIAG_INCIDENTS].boot == 4u && LOG->incident[(LOG->incidents - 2u) % DIAG_INCIDENTS].kind == DIAG_START && last()->kind == DIAG_BASE && last()->boot == 5u);

    /* A frame that is not the frame transfer's (the DSP frame's vector, never seen): its program counter is all ones. */
    modwerk_test_interrupted[0] = 0x4000u | 0x41u << 2;
    tick(), modwerk_diag_frame(); /* the tick moves: a new count */
    for (unsigned f = 0; f < FREEZE_FRAMES; ++f) modwerk_diag_frame();
    tick(), modwerk_diag_frame(), tick();
    CHECK(last()->kind == DIAG_FREEZE_PC && last()->a == 0xffffffffu && last()->boot == 5u);
    CHECK(last()->fx[0] == 0u && last()->keys[15] == 0u); /* not the frame transfer's frame: no stack to trust */
    modwerk_test_interrupted[0] = 0x4000u | 0x48u << 2;

    /* Frames before the first tick of a start belong to nobody. */
    started = 0;
    for (unsigned f = 0; f < FREEZE_FRAMES + 1u; ++f) modwerk_diag_frame();
    CHECK(LOG->freeze_state == 0u);
    modwerk_diag_tick();

    /* The ring wraps: the newest 32 incidents, each with a seq above the last. */
    for (unsigned i = 0; i < 40u; ++i) restart();
    CHECK(LOG->incidents > DIAG_INCIDENTS && last()->seq == LOG->seq);
    for (unsigned i = 1; i < DIAG_INCIDENTS; ++i) {
        uint32_t a = LOG->incident[(LOG->incidents - 1u - i) % DIAG_INCIDENTS].seq, b = LOG->incident[(LOG->incidents - i) % DIAG_INCIDENTS].seq;
        CHECK(a < b);
    }

    /* LOG pages: 244 bytes each, the log byte for byte, then zeros. */
    uint8_t page[DIAG_PAGE];
    CHECK(modwerk_diag_read(page, 0) == DIAG_PAGE && page[0] == ((const uint8_t *)&modwerk_test_log)[0]);
    /* After the log: crash.c's record, then dsp.c's, then zeros (diag.h). */
    modwerk_test_stall[0] = 0x4d575354u;
    unsigned at = (unsigned)sizeof(struct diag_log), stall_at = at + DIAG_CRASH_BYTES, end = (unsigned)DIAG_IMAGE_BYTES;
    const volatile uint8_t *cb = (const volatile uint8_t *)modwerk_test_crash, *sb = (const volatile uint8_t *)modwerk_test_stall; /* the host's byte order */
    CHECK(modwerk_diag_read(page, at / DIAG_PAGE) == DIAG_PAGE && page[at % DIAG_PAGE] == cb[0] && page[at % DIAG_PAGE + 3u] == cb[3] && (cb[0] == 'M' || cb[3] == 'M'));
    CHECK(modwerk_diag_read(page, stall_at / DIAG_PAGE) == DIAG_PAGE && page[stall_at % DIAG_PAGE] == sb[0] && page[stall_at % DIAG_PAGE + 3u] == sb[3]);
    /* Then the guard's skips as they stand ("MWSK", count, tracks), the entries later than the wait can hold, then zeros. */
    mw_frame_sheds = 0x01020304u, mw_frame_shed_tracks = 0x21u, mw_late_over = 0x0a0b0c0du;
    CHECK(modwerk_diag_read(page, end / DIAG_PAGE) == DIAG_PAGE && page[end % DIAG_PAGE] == 'M' && page[end % DIAG_PAGE + 3u] == 'K' &&
          page[end % DIAG_PAGE + 4u] == 1u && page[end % DIAG_PAGE + 7u] == 4u && page[end % DIAG_PAGE + 11u] == 0x21u &&
          page[end % DIAG_PAGE + 12u] == 0x0au && page[end % DIAG_PAGE + 15u] == 0x0du);
    CHECK(end % DIAG_PAGE + DIAG_SHEDS_BYTES == DIAG_PAGE); /* the last page, filled */
    { unsigned zeros = 1; modwerk_diag_read(page, end / DIAG_PAGE + 1u); for (unsigned i = 0; i < DIAG_PAGE; ++i) zeros &= !page[i]; CHECK(zeros); }
    mw_late_over = 0;
    CHECK(DIAG_PAGE % 64u != 0u);

    /* The frames before a stall: the last DIAG_TRACE_FRAMES, oldest first, the newest last; a gap and a run past the
     * field's range stay at its top; LOG pages them after the stall record. */
    for (unsigned f = 0; f < DIAG_TRACE_FRAMES + 5u; ++f) { modwerk_test_timer += 47936u + 64u * f; mw_frame_last = 6400u; modwerk_diag_frame(); }
    modwerk_test_timer += 0x1000000u, mw_frame_last = 0x800000u, modwerk_diag_frame();
    TRACE->magic = 0, tick();
    CHECK(TRACE->magic == 0); /* no new stall record: nothing kept */
    for (unsigned i = 0; i < 11u; ++i) mw_late_ring[mw_late_count & 7u] = (uint16_t)(100u + i), mw_late_count = mw_late_count + 1u;
    modwerk_test_stall[1] = 4, tick(); /* dsp.c's record, found at the next tick */
    CHECK(TRACE->magic == DIAG_TRACE_MAGIC && TRACE->count == 4u);
    CHECK(LATES->magic == DIAG_LATES_MAGIC && LATES->count == 4u && LATES->late[0] == 103u && LATES->late[7] == 110u); /* oldest first */
    CHECK(TRACE->frame[0][0] == 749u + 6u && TRACE->frame[0][1] == 100u && TRACE->frame[1][0] == 749u + 7u);
    CHECK(TRACE->frame[DIAG_TRACE_FRAMES - 2u][0] == 749u + DIAG_TRACE_FRAMES + 4u && TRACE->frame[DIAG_TRACE_FRAMES - 1u][0] == 65535u && TRACE->frame[DIAG_TRACE_FRAMES - 1u][1] == 65535u);
    unsigned trace_at = stall_at + DIAG_STALL_BYTES;
    const volatile uint8_t *tb = (const volatile uint8_t *)TRACE;
    CHECK(end == trace_at + DIAG_TRACE_BYTES && modwerk_diag_read(page, trace_at / DIAG_PAGE) == DIAG_PAGE && page[trace_at % DIAG_PAGE] == tb[0] && page[trace_at % DIAG_PAGE + 3u] == tb[3]);

    /* The power-up's battery restore (#2201). A clean battery copy: stock's restore runs once and nothing is logged. */
    restart(); /* the stall above, seen at a start */
    power_up();
    modwerk_test_ui[2] = modwerk_test_ui_saved[2] = 3u;
    before = LOG->incidents;
    CHECK(modwerk_boot_restore() == 0 && restores == 1u && restored_bank == 3u);
    restart();
    CHECK(LOG->incidents == before + 2u && last()->kind == DIAG_BASE); /* START and BASE only */
    /* One value out of range in Part 2's working copy (stock alone would refuse the whole bank and start it empty): it
     * is fixed as a file load fixes it, the bank comes back, and RESTORE names the record. */
    power_up();
    modwerk_test_cs1_parts[2u * 1u + 1u][5] = 40u;
    CHECK(modwerk_boot_restore() == 0 && restores == 1u && restored_bank == 3u && modwerk_test_cs1_parts[3][5] == 15u);
    before = LOG->incidents;
    restart();
    CHECK(LOG->incidents == before + 3u && last()->kind == DIAG_RESTORE && last()->a == 1u && last()->second == 0u);
    CHECK(last()->cpu == 0u && last()->dsp0 == 1u && last()->dsp1 == 0u && last()->screen == 0x103u && last()->tempo24 == 0u);
    /* A pattern and the saved UI state's bank: main took the UI state before the checks, so it is taken again, fixed,
     * before stock restores the bank there. */
    power_up();
    modwerk_test_cs1_patterns[9][0] = 200u, modwerk_test_ui_saved[2] = 0xeeu, modwerk_test_ui[2] = 0xeeu;
    CHECK(modwerk_boot_restore() == 0 && restores == 1u && modwerk_test_ui[2] == 15u && restored_bank == 15u);
    restart();
    CHECK(last()->kind == DIAG_RESTORE && last()->a == 2u && last()->cpu == 1u && last()->dsp1 == 1u && last()->screen == 1u);
    /* More fixes than a battery copy that kept its contents needs: refused as stock refuses it, and logged. */
    power_up();
    for (unsigned r = 0; r < 8u; ++r) for (unsigned i = 0; i < 9u; ++i) modwerk_test_cs1_parts[r][i] = 0xffu;
    CHECK(modwerk_boot_restore() == -1 && restores == 0u);
    restart();
    CHECK(last()->kind == DIAG_RESTORE && last()->a == 72u && last()->dsp0 == 72u && last()->screen == 0x100u && last()->tempo24 == 0xffffffffu);
    /* Trig Mute, RLEN PLEN and LFO Sidechain in the card's set (modset.c's "MWB" word): the restore runs with their checks widened as
     * the modules widen them, and stock's bytes are back after it; without the word, or with only some, stock's or those. */
    modwerk_test_bounds = 0x4d574203u, power_up();
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x7f414108u && code_now() == 0x40404008u);
    modwerk_test_bounds = 0x4d574201u, power_up();
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x7f404008u && code_now() == 0x40404008u);
    modwerk_test_bounds = 0x4d574202u, power_up();
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x40414108u && code_now() == 0x40404008u);
    modwerk_test_bounds = 0x4d574204u, power_up();
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x40404010u && code_now() == 0x40404010u); /* LFO TRIG stays for the bank files */
    modwerk_boot_narrow(); CHECK(code_now() == 0x40404008u); modwerk_boot_narrow(); CHECK(code_now() == 0x40404008u);
    modwerk_test_bounds = 0x4d574207u, power_up();
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x7f414110u && code_now() == 0x40404010u); /* LFO TRIG stays for the bank files */
    modwerk_boot_narrow(); CHECK(code_now() == 0x40404008u); modwerk_boot_narrow(); CHECK(code_now() == 0x40404008u);
    modwerk_test_bounds = 0x00000007u, power_up(); /* not the base's word */
    CHECK(modwerk_boot_restore() == 0 && code_at_restore == 0x40404008u && code_now() == 0x40404008u);
    modwerk_test_bounds = 0, power_up();

    /* The host's USB frames stop while one is expected (diag.h's USB_GONE): a sample at 3 s and one a second until 6 s,
     * then the tick adds the record, its first sample whole. The UI tick and ep0_tick run on; the reconnect tick doesn't. */
    restart();
    for (unsigned i = 0; i < 5u; ++i) modwerk_status[i] = 0;
    for (unsigned i = 0; i < sizeof modwerk_test_usb_gone; ++i) ((volatile uint8_t *)&modwerk_test_usb_gone)[i] = 0;
    usb_index = usb_still = usb_expected = usb_gone = 0;
    frindex = 1u, modwerk_diag_frame(); /* the frames move */
    expected = 1, usb_rs = 0u, uf_now = 2u; /* the base's own reconnect took the pull-up off */
    before = LOG->incidents;
    frames(USB_GONE_FRAMES);
    CHECK(USB_GONE->magic == DIAG_USB_GONE_MAGIC && USB_GONE->state == 1u && USB_GONE->boot == LOG->boot && LOG->incidents == before);
    CHECK(USB_GONE->stopped == 2u && USB_GONE->ticks == USB_GONE_FRAMES / 46u && USB_GONE->ep0 == USB_GONE_FRAMES / 46u && USB_GONE->uf == 0u);
    frames(3u * SAMPLE_FRAMES);
    CHECK(USB_GONE->state == 2u && USB_GONE->sample[3].usbcmd == 0x00080000u && LOG->incidents == before);
    tick();
    volatile struct diag_incident *u = last();
    CHECK(LOG->incidents == before + 1u && u->kind == DIAG_USB_GONE && u->boot == LOG->boot && USB_GONE->state == 3u);
    CHECK(u->a == 0x00000f20u && u->screen == 0x18000885u && u->tempo24 == 0x00080000u && u->cpu == 1100u && u->playing == 0u);
    CHECK(u->machine[0] == 8u && u->machine[8] == 2u && u->machine[10] == 1u && u->machine[12] == 0x12u && u->machine[13] == 2u);
    CHECK(u->machine[14] == byte_of(USB_GONE_FRAMES / 46u) && u->machine[16] == 0u && u->machine[17] == 9u);
    /* The 4, 5 and 6 s samples: OTGSC from byte 20, then USBCMD's low byte, uf_state and flags at 28-30 (fx 4-6), 40-42, 52-54. */
    CHECK(u->machine[22] == 0x0fu && u->machine[23] == 0x20u && u->fx[4] == 0u && u->fx[5] == 2u && u->fx[6] == 0x12u && u->keys[1] == 2u && u->keys[14] == 0x12u);
    frames(4u * SAMPLE_FRAMES); /* one record an episode */
    CHECK(LOG->incidents == before + 1u);
    /* Frames back after the first sample: the record keeps what it has. */
    frindex = 2u, modwerk_diag_frame();
    frames(USB_GONE_FRAMES);
    frindex = 3u, modwerk_diag_frame();
    tick();
    CHECK(LOG->incidents == before + 2u && last()->kind == DIAG_USB_GONE && last()->machine[22] == 0u && last()->machine[23] == 0u);
    /* A host nobody expected (none talked, the unit not configured): nothing. */
    expected = 0;
    frames(USB_GONE_FRAMES + 4u * SAMPLE_FRAMES);
    frindex = 4u, modwerk_diag_frame();
    tick();
    CHECK(LOG->incidents == before + 2u);
    /* At most four a boot. */
    expected = 1;
    for (unsigned e = 0; e < 3u; ++e) {
        frames(USB_GONE_FRAMES + 4u * SAMPLE_FRAMES);
        frindex = frindex + 1u, modwerk_diag_frame();
        tick();
    }
    CHECK(LOG->incidents == before + 4u);
    /* A record whose tick never came (the unit off before its samples were in): the next start adds it, before its START. */
    usb_gone = 0;
    frames(USB_GONE_FRAMES);
    CHECK(USB_GONE->state == 1u);
    uint32_t gone_boot = LOG->boot;
    before = LOG->incidents;
    restart();
    CHECK(LOG->incidents == before + 3u && LOG->incident[before % DIAG_INCIDENTS].kind == DIAG_USB_GONE && LOG->incident[before % DIAG_INCIDENTS].boot == gone_boot);
    CHECK(LOG->incident[(before + 1u) % DIAG_INCIDENTS].kind == DIAG_START && USB_GONE->state == 3u);
    expected = 0, usb_rs = 1u, uf_now = 0;

    /* Late entries before the first tick (stock's own start, 61 on a tester's unit at every power-up) make no LATE, so
     * the session's first real one is logged when it comes, not ten minutes later. */
    mw_frame_skips = 0, mw_late_over = 61u, skip_at = 0; /* a power-up clears the statics */
    restart();
    before = LOG->incidents;
    tick();
    CHECK(LOG->incidents == before);
    mw_late_over = 62u;
    tick();
    CHECK(LOG->incidents == before + 2u && before_last()->kind == DIAG_LATE && before_last()->a == 62u << 24 && before_last()->second == 0u);
    /* Its DETAIL says how many of those the first tick found, so a reader can take the start's own off. */
    CHECK(last()->kind == DIAG_DETAIL && !last()->dsp1 && !last()->machine[0] && last()->machine[1] == 61u);
    CHECK(!last()->machine[2] && !last()->machine[10] && !last()->machine[13]); /* no CPU record: no refusal's figures */
    /* ... and the brake that stock's start set off (16 waits in a row) makes no BRAKE record either: it was the start's
     * own lag (field, 0.8.x: all 192 brakes outside a hush came at second 0). */
    mw_frame_brakes = mw_frame_brakes + 1u;
    restart();
    before = LOG->incidents;
    tick(), tick();
    CHECK(LOG->incidents == before);
    mw_frame_brakes = mw_frame_brakes + 1u;
    tick();
    CHECK(LOG->incidents == before + 1u && last()->kind == DIAG_BRAKE);

    if (failures) fprintf(stderr, "%u failure(s)\n", failures);
    else puts("diag: start, crash and stall, load, HOT, freeze, restart, LOG pages, the frames before a stall, the power-up's restore and USB_GONE passed");
    return failures != 0;
}
