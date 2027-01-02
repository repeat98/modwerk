/* SPDX-License-Identifier: MIT */
/* BUS as a track machine: one row of the base's machine chooser (ot_machines), T7 only, and its two pages.
 *
 * The sends are T7's AMP slots, which the DSP reads by itself with locks, LFOs and scenes applied (NOTES.md), so
 * only small things run per frame: the silent source, a muted track's send, and T2's and T3's sends after STOP. The
 * sound is post.asm's, once the base carries it. */
#include <stdint.h>
#include "bus_part.h"
#include "../../machines/octatrack/include/modwerk_events.h"
#include "../../machines/octatrack/include/modwerk_page.h"

#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define AT(a) ((volatile uint8_t *)(uintptr_t)(a))
#define BANK 0x46c82456u
#define BANK_INDEX 0x100b14ceu
#define PART_INDEX 0x100b14cfu
#define PART_OFF 0x8ed80u
#define PART_STRIDE 0x18b2u
#define SAVED_OFF 0x9504au                   /* the four saved Parts */
#define PART_COPY 0x100a4eceu               /* the battery-backed Parts */
#define FLEX_DEFAULTS 0x400d320cu           /* stock's 12 */
#define FLEX_PAGE 0x400d3176u
#define AMP_PAGE 0x400d3950u
#define RELEASED 0x8000184au                /* one bit a track: its voice is in release */
#define MUTES 0x80000008u                   /* bits 0-7 solo, 8-15 mute, 16-23 cue */
#define CUE_CFG 0x80000037u                 /* a byte: 0 NORMAL, 1 STUDIO */
#define CUE_MUTES 0x8000009cu               /* CUE MUTES TRACK */
#define PING 0x800000e0u                    /* which of its two records this frame fills */
#define RECORD(ping) (0x80000110u + 512u * (ping) + 64u * BUS_TRACK)
#define PAGE_ENTRY 0x38u                    /* stock's page tables point this far into a descriptor */
#define LOAD_TRACK ((void (*)(unsigned, unsigned, unsigned))0x40001f18u) /* Part to live values: bank, Part, track */
#define SILENT ((int (*)(unsigned, unsigned, unsigned, unsigned))0x400047f0u)

static volatile uint8_t *current_part(void) { return AT(U32(BANK) + PART_OFF + (U8(PART_INDEX) & 3u) * PART_STRIDE); }
static volatile uint8_t *copy_of(volatile uint8_t *part) { return AT(PART_COPY + ((uint32_t)(uintptr_t)part - U32(BANK) - PART_OFF)); }
static void reload(volatile uint8_t *part, unsigned track)
{
    if (part == current_part()) LOAD_TRACK(U8(BANK_INDEX), U8(PART_INDEX) & 3u, track);
}

/* ---- becoming and leaving BUS -------------------------------------------------------------------------- */

unsigned bus_track_admit(const volatile uint8_t *part, unsigned track) { (void)part; return track == BUS_TRACK; }

static void give_back(volatile uint8_t *part, unsigned track)
{
    if (bus_give_back(part, copy_of(part), track, AT(FLEX_DEFAULTS))) reload(part, track);
}
unsigned bus_track_assign(volatile uint8_t *part, unsigned track, unsigned on)
{
    if (!on) give_back(part, track);
    else if (!bus_owns(part, track)) {
        /* the type byte is the caller's to store; T7 may come from any machine */
        bus_take(part, copy_of(part), track, AT(FLEX_DEFAULTS));
        reload(part, track);
    }
    return 1; /* FLEX underneath */
}
/* Another module's machine takes the track: the base calls this and not assign(…, 0). */
void bus_track_leave(unsigned track) { give_back(current_part(), track); }

/* Stock's Part check (project load, battery restore) writes 127 over AMP F, whatever it held: on BUS that is T6's send,
 * wide open. Keep it across the check. A check this does not see: bus_track_tick. */
int bus_track_validate(uint8_t *part, int (*next)(uint8_t *part))
{
    unsigned bus = bus_owns(part, BUS_TRACK), at = PART_AMP(BUS_TRACK) + BUS_SENDS - 1u;
    uint8_t t6 = part[at];
    int result = next(part);
    if (bus) part[at] = t6 & 0x7fu;
    return result;
}

/* ---- the pages ----------------------------------------------------------------------------------------- */

static uint8_t src_page[MODWERK_PAGE_BYTES], amp_page[MODWERK_PAGE_BYTES];
static uint8_t built;
static void name(uint8_t *desc, const char *abbr, const char *full)
{
    unsigned i;
    for (i = 0; i < 5u; ++i) desc[PAGE_ENTRY + 4u + i] = (uint8_t)*abbr, abbr += *abbr != 0;
    for (i = 0; i < 13u; ++i) desc[PAGE_ENTRY + 9u + i] = (uint8_t)*full, full += *full != 0;
}
static void build(void)
{
    static const char sends[BUS_SENDS][3] = { "T1", "T2", "T3", "T4", "T5", "T6" };
    if (built) return;
    for (unsigned i = 0; i < MODWERK_PAGE_BYTES; ++i) src_page[i] = AT(FLEX_PAGE)[i], amp_page[i] = AT(AMP_PAGE)[i];
    name(amp_page, "SEND", "BUS SENDS");
    for (unsigned s = 0; s < BUS_SENDS; ++s) modwerk_page_control(amp_page, s, sends[s], 0, 128, 0);
    modwerk_page_put32(amp_page, 0x1c6u, 0x111111u);  /* six knobs; AMP SETUP's slots do nothing on BUS */
    modwerk_page_put32(amp_page, 0x1c2u, 0);
    /* SRC and SRC SETUP show nothing. Their slots hold T7's AMP values: a page reset must land on stock AMP values. */
    name(src_page, "BUS", "SRC BUS");
    for (unsigned i = 0; i < BUS_SENDS; ++i) src_page[0x96u + bus_keep_slot(i)] = AT(AMP_PAGE)[0x96u + i];
    modwerk_page_put32(src_page, 0x1c6u, 0);
    modwerk_page_put32(src_page, 0x1c2u, 0);
    built = 1;
}
static uint32_t entry(uint8_t *desc) { build(); return (uint32_t)(uintptr_t)(desc + PAGE_ENTRY); }
uint32_t bus_track_page(const volatile uint8_t *slot) { (void)slot; return entry(src_page); }
uint32_t bus_track_setup_page(uint32_t stock) { (void)stock; return entry(src_page); }
unsigned bus_track_setup_knob(unsigned index, int delta) { (void)index, (void)delta; return 1; }

/* The page swap, kept to this one function: the descriptor for `track`'s AMP page, or `stock`. Nothing calls it yet.
 * The place that must ask it (0x40031e7e) is also Master Thru's (#2604), so it needs a hook the base owns. */
uint32_t bus_track_amp_page(unsigned track, uint32_t stock)
{
    return track == BUS_TRACK && bus_owns(current_part(), track) ? entry(amp_page) : stock;
}

/* ---- the row ------------------------------------------------------------------------------------------- */

/* T7's own sample never plays: stock's silent source, until the DSP engine replaces it. By now the frame's record holds
 * the six sends as the DSP will read them, locks, scenes and LFOs applied, and stock writes it afresh every frame: a
 * closed send (bus_closed) is 0 in the record only, and its knob stays. The DSP fades it. */
int bus_track_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    unsigned off = bus_closed(U32(MUTES), U8(CUE_CFG), U32(CUE_MUTES));
    volatile uint16_t *send = (volatile uint16_t *)(uintptr_t)RECORD(U32(PING) & 1u);
    for (unsigned s = 0; off && s < BUS_SENDS; ++s, off >>= 1) if (off & 1u) send[s] = 0;
    return SILENT(track, ping, start, end);
}

/* ev_mute_keep: in its modes other than OT, Mute Modes stops the voices of muted and soloed-out tracks, and with T7 soloed
 * the bus would lose every source. The tracks whose sends are open keep playing under stock's own cut instead, which
 * acts after the sends. */
unsigned bus_track_keep(void)
{
    if (!bus_owns(current_part(), BUS_TRACK)) return 0;
    return ~bus_closed(U32(MUTES), U8(CUE_CFG), U32(CUE_MUTES)) & 0x3fu;
}

/* ev_audio_frame_prepare. On STOP stock marks every voice released, and from then until the track's next trig it writes
 * HOLD 0 and RELEASE 24 over AMP B and C on every frame (0x4000d0ba), whatever plays. On BUS those are T2's and T3's
 * sends, and T7 need not have a trig at all. BUS has no voice to release, so its mark goes before stock reads it. */
void bus_track_frame(void)
{
    if ((U8(RELEASED) & (1u << BUS_TRACK)) && bus_owns(current_part(), BUS_TRACK)) U8(RELEASED) &= (uint8_t)~(1u << BUS_TRACK);
}

/* T6's send after a load. Stock's Part check opens AMP F in every Part a load brings, the saved copies too: at a start
 * before this module is back, and on RELOAD PROJECT with it running. So each bank's Parts are put right once after each
 * load (bus_keep_f). While a load runs, nothing is copied: a 127 there is stock's, not the player's. */
static volatile uint16_t seen; /* one bit a bank: put right since its last load */
static volatile uint8_t loading;
void bus_track_load(unsigned mask, uint32_t caller) { (void)caller; loading = 1; seen &= (uint16_t)~mask; } /* ev_bank_load */
unsigned bus_track_loaded(void) { loading = 0; return 0; } /* ev_bank_loaded */

/* Every UI tick, on the main side. */
void bus_track_tick(void)
{
    unsigned bank = U8(BANK_INDEX) & 15u;
    volatile uint8_t *part = current_part();
    if (loading) return;
    if (seen >> bank & 1u) {
        bus_keep_f(part, copy_of(part), BUS_TRACK, 0);
        return;
    }
    for (unsigned p = 0; p < 4u; ++p) {
        volatile uint8_t *work = AT(U32(BANK) + PART_OFF + p * PART_STRIDE), *saved = AT(U32(BANK) + SAVED_OFF + p * PART_STRIDE);
        bus_keep_f(saved, saved, BUS_TRACK, 1);
        if (bus_keep_f(work, copy_of(work), BUS_TRACK, 1)) reload(work, BUS_TRACK);
    }
    seen |= (uint16_t)(1u << bank);
}

const struct modwerk_machine_setup bus_track_machine = {
    .machine = {
        .abi = MODWERK_MACHINE_ABI,
        .sig = { 'B', 'T' }, .sig_lo = 1, .sig_hi = 1,
        .label = "BUS",
        .flags = MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE,
        .assign = bus_track_assign,
        .admit_track = bus_track_admit,
        .track_page = bus_track_page,
        .render = bus_track_render,
        .ui_tick = bus_track_tick,
        .leave = bus_track_leave,
        .validate = bus_track_validate,
    },
    .page = bus_track_setup_page,
    .knob = bus_track_setup_knob,
};
