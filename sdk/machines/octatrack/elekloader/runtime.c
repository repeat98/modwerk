/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Octatrack's glue for the machine-neutral runtime loader
 * (sdk/runtime/loader), and trampolines from core-ot's hook bus to the
 * live modules' hooks. Development only.
 *
 * Module code and data run from the uncached alias, so no stale or dirty
 * data-cache line reaches them; instruction fetches there are still cached
 * (stock sets no instruction ACR and IDCM is cacheable), so the loader
 * invalidates the instruction and branch caches after writing code. A base built
 * with --cached-modules (build_core.py) runs them from the pool's cached alias
 * instead, and pushes the data-cache lines of new code before it invalidates
 * (loader.c, fxpage.c).
 *
 * Patches to stock code: only the RAM copy of the stock OS image below the
 * copy of the bootloader inside it that the OS can write to flash. Past that
 * copy come the DSP payloads, whose RAM holds the current bank once the
 * project loads (the bank pointer reads 0x400e21e0 in the emulator). With
 * interrupts masked, the loader checks every other task's live stack and
 * saved registers (the kernel's tasks, Octabam docs/firmware/KERNEL.md) for
 * an address inside a site before it writes. */
#include "runtime.h"
#ifdef MODWERK_DEV
void modwerk_cost_stamp(unsigned k); /* diag.c: the development profile of the base's hooks */
#define MW_STAMP(k) modwerk_cost_stamp(k)
#else
#define MW_STAMP(k) ((void)0)
#endif

#define STOCK_FROM 0x40000400u      /* the OS image in RAM */
#define BASE_FROM 0x40a955e0u       /* the base in RAM (boot.s RESERVE_LO) */
#define BOOTLOADER_FROM 0x400de1e0u /* what the OS re-flashes the bootloader from; bank data follows it */

/* Each slot holding `gone` takes `now`. */
void modwerk_machine_retarget(volatile uint32_t *slot, unsigned n, uint32_t gone, uint32_t now)
{
    for (unsigned k = 0; k < n; ++k) if (slot[k] == gone) slot[k] = now;
}
/* Stock binds a track in the frame builder (0x4000aad0, the DSP frame interrupt): on a trig that asks for it, it
 * copies the renderer of the track's machine type (0x400d6434[type]) into the track's next-renderer slot
 * (0x400d61f0[track], at 0x4000c004), and each frame copies that into the current-renderer slot (0x400d61d0[track],
 * 0x4000d514) and calls both (0x4000d43c, 0x4000d52c). Both slots hold renderers only: a start routine is called from
 * its table (0x400d6454[type], 0x4000d47e) and never copied. A module's site on a renderer entry leaves its routine
 * in the slots of tracks bound while it was live: when the entry goes back to stock, so do those slots, in the same
 * masked span, or the frame keeps calling a module that left (beta run 2, finding 30: FM Synth's sy_render, until an
 * install copied another module over it). */
#define MACHINE_TYPES 0x400d6434u /* the 8-entry renderer table */
#define MACHINE_SLOTS 0x400d61d0u /* 8 current renderers, then 8 next renderers (0x400d61f0) */
void modwerk_machine_types_restored(volatile uint32_t *slots, uint32_t address, uint32_t length, const uint8_t *patched,
                                    const uint8_t *stock)
{
    for (uint32_t at = (address + 3u) & ~3u; at + 4u <= address + length; at += 4u) {
        if (at < MACHINE_TYPES || at >= MACHINE_TYPES + 32u) continue; /* the renderer entries; starts are never copied */
        const uint8_t *g = patched + (at - address), *w = stock + (at - address);
        uint32_t gone = (uint32_t)g[0] << 24 | (uint32_t)g[1] << 16 | (uint32_t)g[2] << 8 | g[3];
        uint32_t now = (uint32_t)w[0] << 24 | (uint32_t)w[1] << 16 | (uint32_t)w[2] << 8 | w[3];
        if (gone != now) modwerk_machine_retarget(slots, 16u, gone, now);
    }
}
#ifndef MODWERK_HOST
void modwerk_machine_site_restored(uint32_t address, uint32_t length, const uint8_t *patched, const uint8_t *stock)
{
    modwerk_machine_types_restored((volatile uint32_t *)MACHINE_SLOTS, address, length, patched, stock);
}
#endif

/* The transport long at 0x800065b8 (OS 1.40C) is 0 stopped and rewound, 1 running and 2 stopped with the position
 * kept (octabam's docs/firmware/STEM_REC.md, Sam Banks: seven sites clear it, five write 1, one writes 2), and each
 * track's running byte (0x80006500, 16 tracks) follows it. On the owner's MKII (23 November 2026) the panel's STOP
 * wrote 0 at once, and 2 came from PLAY while playing (pause) and from every MIDI STOP, with all sixteen track bytes
 * 2: a host that stops the unit leaves it there until a panel STOP. Both are stopped: brake release, the ceiling's
 * re-time, the CPU guard, the predicted brake, the module switch and the loader's own gate all mean "not running".
 * An unknown value counts as running, the cautious side for an install. Readings:
 * docs/verification/2026-11-23-octatrack-transport-word.md. */
int modwerk_machine_transport_stopped(uint32_t word, const volatile uint8_t *tracks)
{
    if (word != 0u && word != 2u) return 0;
    for (unsigned i = 0; i < 16u; ++i) if (tracks[i] != 0u && tracks[i] != 2u) return 0;
    return 1;
}
/* Stock's track recorders keep two 84-byte state rows per track (bank A rows 0-7, bank B rows 8-15; the state byte,
 * 0x80004f1e onwards, 0 idle, 1 pending, 2 recording), and bit t of 0x80004f18 selects the bank track t records into
 * now. A recorder started again while it records switches to its other bank, and STOP clears only that one: the bank
 * it left keeps its 2 until the track records again, with no recording behind it (stock in the emulator,
 * sdk/drafts/beat-slicer/boot_recorder.py: no PCM or map store follows; the sample editor and Amiga read the rows this
 * way). Reading every row as "nonzero records" left a unit that had once retriggered a recorder refusing every sync
 * with "Stop playback or finish recording" while it was stopped, until a power cycle (#2211). So a track records
 * while the row it records into is not idle, or its other row holds anything but idle or that retained 2 (a start
 * still pending, or a value never seen). The reason, with the track (0-7) in the high nibble; 0 none. */
unsigned modwerk_machine_recorder_busy(const volatile uint8_t *rows, uint32_t banks)
{
    for (unsigned t = 0; t < 8u; ++t) {
        unsigned selected = banks >> t & 1u;
        uint8_t active = rows[84u * (t + 8u * selected)], other = rows[84u * (t + 8u * (1u - selected))];
        if (active) return MACHINE_BUSY_RECORDING | t << 4;
        if (other != 0u && other != 2u) return MACHINE_BUSY_RECORDER | t << 4;
    }
    return 0;
}
/* Why the unit is not stopped (0: it is): a recorder (above), the transport long, or the track byte (high nibble 0-15)
 * that is neither rewound nor paused. */
unsigned modwerk_machine_busy_reason(const volatile uint8_t *rows, uint32_t banks, uint32_t word, const volatile uint8_t *tracks)
{
    unsigned recorder = modwerk_machine_recorder_busy(rows, banks);
    if (recorder) return recorder;
    if (word != 0u && word != 2u) return MACHINE_BUSY_TRANSPORT;
    for (unsigned i = 0; i < 16u; ++i) if (tracks[i] != 0u && tracks[i] != 2u) return MACHINE_BUSY_TRACK | i << 4;
    return 0;
}

/* Code/data references may retain either alias of the same physical DRAM. */
uint32_t modwerk_machine_reference(uint32_t value)
{
    return value >= STOCK_FROM && value < 0x47f00000u ? value + 0x08000000u : value;
}
/* Do the six bytes before a return address end in a call: JSR abs.l or BSR.L (6 bytes), JSR with one extension word or
 * BSR.W (4), JSR (An) or BSR.B (2)? BSR.B 0x00 and 0xff are the first bytes of the longer forms. */
int modwerk_machine_after_call(const volatile uint8_t *code)
{
    unsigned six = (unsigned)code[0] << 8 | code[1], four = (unsigned)code[2] << 8 | code[3], two = (unsigned)code[4] << 8 | code[5];
    return six == 0x4eb9u || six == 0x61ffu ||
           (four >= 0x4ea8u && four <= 0x4ebbu && four != 0x4eb9u) || four == 0x6100u ||
           (two >= 0x4e90u && two <= 0x4e97u) || ((two & 0xff00u) == 0x6100u && two != 0x6100u && two != 0x61ffu);
}

#ifdef MODWERK_HOST
int modwerk_test_stopped = 1;
int modwerk_machine_stopped(void) { return modwerk_test_stopped; }
unsigned modwerk_machine_busy(void) { return modwerk_test_stopped ? 0u : (unsigned)MACHINE_BUSY_TRANSPORT; }
int modwerk_test_usb_disk;
int modwerk_machine_usb_disk(void) { return modwerk_test_usb_disk; }
void *modwerk_machine_uncached(void *p) { return p; }
void modwerk_machine_invalidate_code(void) {}
uint8_t *modwerk_machine_code(uint32_t address) { (void)address; return 0; }
void modwerk_machine_flush_data(uint32_t address, uint32_t length) { (void)address; (void)length; }
uint32_t modwerk_machine_mask(void) { return 0; }
void modwerk_machine_unmask(uint32_t sr) { (void)sr; }
uint32_t modwerk_machine_lock(void) { return 0; }
void modwerk_machine_unlock(uint32_t sr) { (void)sr; }
unsigned modwerk_machine_paused(struct runtime_span *span, unsigned max, const struct runtime_context *context)
{ (void)span; (void)context; return max + 1u; }
int modwerk_machine_return_address(uint32_t value) { (void)value; return 0; }
#else
/* Each frame interrupt's entry counts here (machine_registry.c mw_frame_enter): the controller write lease's trust
 * within one frame interrupt (controller_write_lease.c). A base without that entry keeps 0: no trust. */
volatile uint32_t modwerk_machine_frames;
#define U8(a) (*(volatile uint8_t *)(a))
#define U32(a) (*(volatile uint32_t *)(a))
/* The logger's flush check (sdk/runtime/logging/stock_140c.c), minus its card and engine-task conditions: no recorder
 * recording, and the transport and every track stopped, rewound or paused (the logger itself still waits for a rewind). */
static unsigned machine_busy(void)
{
    return modwerk_machine_busy_reason((const volatile uint8_t *)0x80004f1eu, U32(0x80004f18u), U32(0x800065b8u),
                                       (const volatile uint8_t *)0x80006500u);
}
int modwerk_machine_stopped(void) { return !machine_busy(); }
int modwerk_runtime_volatile_busy(void); /* loader.c */
unsigned modwerk_machine_busy(void) { return modwerk_runtime_volatile_busy() ? MACHINE_BUSY_JOURNAL : machine_busy(); }
/* Stock's USB DISK MODE is open (its flag, 1 while it is): stock holds the DSP frames still there and starts them
 * again with the project it loads on the way out. dsp.c's stall watchdog stays out: its recovery, run inside the
 * mode, left the frames stopped after it until a power cycle (finding 72; an MKII, 10 November 2026). */
int modwerk_machine_usb_disk(void) { return U32(0x460e76a0u) != 0; }
void *modwerk_machine_uncached(void *p) { return (void *)((uintptr_t)p + 0x08000000u); }
/* Every stock CACR write uses 0xa40ce000 (boot write guarded by usb_base.py),
 * which already sets BCINVA; bit 8 adds ICINVA. The data cache is untouched. */
void modwerk_machine_invalidate_code(void) { __asm__ __volatile__("movec %0,%%cacr\n\tnop" :: "d"(0xa40ce100u) : "memory"); }
uint8_t *modwerk_machine_code(uint32_t address) { return (uint8_t *)(uintptr_t)(address + 0x08000000u); }
#ifdef MODWERK_CACHED_MODULES
/* build_core.py --cached-modules: module code runs from the cached alias, so whatever the data cache holds of an
 * extent must reach memory before the instruction cache fetches it (loader.c, fxpage.c). CPUSHL names a line by its
 * set and way (An[1:0] the way), not by its address: push every way of each set the range maps to. That pushes and,
 * with CACR's DPI clear as stock leaves it, invalidates the range's lines and any others in those sets. Every line
 * of the range, by its own address: a shortcut that pushed 0x2000 bytes of sets "once for the whole cache" left half
 * of a 17 KB extent (VECTOR) dirty on the owner's MKII (beta finding 60: memory still held the BSS zeros at the
 * module's ui_tick entry while the data cache held its code), so this cache has more sets than address bits 12:4
 * name. The NOP waits for the pushes to reach memory. */
void modwerk_machine_flush_data(uint32_t address, uint32_t length)
{
    uint32_t from = address & ~15u, to = address + length;
    for (uint32_t line = from; line < to; line += 16u)
        for (uint32_t way = 0; way < 4u; ++way) __asm__ __volatile__("cpushl %%dc,(%0)" :: "a"(line | way) : "memory");
    __asm__ __volatile__("nop" ::: "memory");
}
#else
/* CPUSHL pushes a dirty 16-byte line and, with CACR's DPI clear as stock
 * leaves it, invalidates it, so no cached copy overwrites the patch later. */
void modwerk_machine_flush_data(uint32_t address, uint32_t length)
{
    for (uint32_t line = address & ~15u; line < address + length; line += 16u)
        __asm__ __volatile__("cpushl %%dc,(%0)" :: "a"(line) : "memory");
}
#endif
/* How long interrupts stay masked here, outermost spans only, in counts of the frame timer DTCN3 (132 MHz; a frame,
 * 16 samples, is about 48,000). Core 0's audio DMA outlives one such span: its interrupt restarts it twice before it stops,
 * about 2 ms without a finished frame. A span near 300 us makes the DSP miss a frame's edge: the bank number repeats and
 * stock sends the page it is still building (in the emulator; whether that is what stops a unit is open). */
#define DTCN3 (*(volatile uint32_t *)0xfc07c00cu)
volatile uint32_t modwerk_masked_max, modwerk_masked_last, modwerk_masked_spans;
static uint32_t masked_at;
uint32_t modwerk_machine_mask(void)
{
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    if ((sr & 0x0700u) != 0x0700u) masked_at = DTCN3;
    return sr;
}
void modwerk_machine_unmask(uint32_t sr)
{
    if ((sr & 0x0700u) != 0x0700u) {
        uint32_t d = DTCN3 - masked_at;
        modwerk_masked_last = d, modwerk_masked_spans = modwerk_masked_spans + 1;
        if (d > modwerk_masked_max) modwerk_masked_max = d;
    }
    __asm__ __volatile__("move.w %0,%%sr" :: "d"(sr) : "memory");
}
/* Level 4 (KERNEL.md's ICR table): the time slice (1), the storage timer (2), ATA DMA (3) and USB (4) wait; the DSP
 * frame (5) and the eDMA frame transfer (6) run, so the frames go on whatever the loader does. Never lowers. */
uint32_t modwerk_machine_lock(void)
{
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0" : "=d"(sr) :: "memory");
    if ((sr & 0x0700u) < 0x0400u) __asm__ __volatile__("move.w %0,%%sr" :: "d"((sr & ~0x0700u) | 0x0400u) : "memory");
    return sr;
}
void modwerk_machine_unlock(uint32_t sr) { __asm__ __volatile__("move.w %0,%%sr" :: "d"(sr) : "memory"); }

/* TCB, lowest stack address, stack size (KERNEL.md). Main's stack is the boot
 * stack below 0x46c7becc; only the space above its TCB is assumed. */
static const struct { uint32_t tcb, stack, size; } tasks[] = {
    {0x46c7fb0cu, 0x46c7ea20u, 0x1000u}, {0x460bcc2cu, 0x460bc42cu, 0x800u}, {0x460d4f80u, 0x460d4780u, 0x800u},
    {0x460d59d4u, 0x460d51d4u, 0x800u}, {0x460fab80u, 0x460fabd4u, 0x2000u}, {0x460ffd44u, 0x460fdd44u, 0x2000u},
    {0x460e0e38u, 0x460dee38u, 0x2000u}, {0x460ddde4u, 0x460d9de4u, 0x4000u}, {0x46105508u, 0x4610555cu, 0x2000u},
    {0x46c7bed8u, 0x460d6de4u, 0x2000u}, {0x46c7ae84u, 0x46c7aed8u, 0xff4u},
};
#define TASKS (sizeof tasks / sizeof tasks[0])
#define CURRENT_TCB 0x800068fcu
#define READY_LISTS 0x800068dcu /* eight heads; higher index, higher priority */
static int known(uint32_t tcb)
{
    for (unsigned i = 0; i < TASKS; ++i) if (tasks[i].tcb == tcb) return 1;
    return 0;
}
/* A ready task outside the measured table would go unchecked: refuse instead. */
static int ready_tasks_known(void)
{
    for (unsigned prio = 0; prio < 8; ++prio) {
        uint32_t head = U32(READY_LISTS + 4u * prio), t = head;
        for (unsigned n = 0; t; ++n) {
            if (n > TASKS || !known(t)) return 0;
            t = U32(t);
            if (t == head) break;
        }
    }
    return 1;
}
unsigned modwerk_machine_paused(struct runtime_span *span, unsigned max, const struct runtime_context *context)
{
    uint32_t current = U32(CURRENT_TCB);
    unsigned n = 0;
    if (!context || !known(current) || !ready_tasks_known() || max < 2u * TASKS) return max + 1u;
    span[n++] = (struct runtime_span){(const uint8_t *)context->registers, (const uint8_t *)(context->registers + 16)};
    for (unsigned i = 0; i < TASKS; ++i) {
        uint32_t top = tasks[i].stack + tasks[i].size, saved = tasks[i].tcb == current ? context->registers[15] : U32(tasks[i].tcb + 0x48u);
        if (saved < tasks[i].stack || saved > top) return max + 1u;
        span[n++] = (struct runtime_span){(const uint8_t *)(uintptr_t)saved, (const uint8_t *)(uintptr_t)top};
        if (tasks[i].tcb != current) /* saved d0-d7/a0-a7 */
            span[n++] = (struct runtime_span){(const uint8_t *)(uintptr_t)(tasks[i].tcb + 0x0cu), (const uint8_t *)(uintptr_t)(tasks[i].tcb + 0x4cu)};
    }
    return n;
}
/* Stock's code, or the base's own (its image ends where its BSS, which holds the module pool, starts). Every task runs
 * both from their cached addresses. The core's link names __bss_start; a test's link without it knows stock's code only. */
extern const uint8_t __bss_start[] __attribute__((weak));
int modwerk_machine_return_address(uint32_t value)
{
    if (value & 1u || !((value >= STOCK_FROM + 6u && value < BOOTLOADER_FROM) ||
                        (value >= BASE_FROM + 6u && value < (uint32_t)(uintptr_t)__bss_start))) return 0;
    return modwerk_machine_after_call(modwerk_machine_code(value - 6u));
}
/* The running task's measured stack (the table above): 1 and its bounds, 0 when the task is unknown. */
int modwerk_machine_stack(uintptr_t *lo, uintptr_t *hi)
{
    uint32_t current = U32(CURRENT_TCB);
    for (unsigned i = 0; i < TASKS; ++i)
        if (tasks[i].tcb == current) { *lo = tasks[i].stack, *hi = tasks[i].stack + tasks[i].size; return 1; }
    return 0;
}
#endif

#ifndef MODWERK_DSP_LOADER
/* This base has no DSP loader (dsp.c, build_core.py --dsp-loader): no module brings DSP code. */
int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to) { (void)from; return to->count ? RUNTIME_MALFORMED : RUNTIME_OK; }
void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to) { (void)from; (void)to; }
#endif

int modwerk_machine_patchable(uint32_t address, uint32_t length)
{
    return address >= STOCK_FROM && address < BOOTLOADER_FROM && length <= BOOTLOADER_FROM - address;
}

/* Stock draws a page only on its own events, so a module that changes how stock draws one (Output Matrix's LEV box)
 * shows only at the next key that redraws it. The restore after a boot comes about three seconds after the first
 * draw: on the owner's MKII (16 October 2026) the LEV box kept stock's split bars until CUE was pressed. So once the
 * live modules differ from those the screen was last redrawn with, after a restore, an install, a removal, a Keep or
 * an Undo alike, this tick redraws the track screen as CUE does (0x4004e978: 0x4004d948(-1), which marks the display
 * for the UI loop's flush). Here, in the UI task, where stock's key handlers draw; never on the engine task that
 * installs, nor in an interrupt: the drawer writes the screen's plane and its globals, which only the UI task does.
 * The live set is read only when the loader's owner epoch moved and is even (no change under way), and kept as a
 * 32-bit mix of each live position's module, id and position (0 with none, as at the first draw).
 * The controller board asks for the same redraw when it writes a stock effect's page or puts it back
 * (controller_board.c): since effects load at the pick (#796), Sidechain's KEY page lands on COMPRESSOR while FX1
 * SETUP is already drawn from the stock page (#882). That drawer leaves an open FX SETUP window alone, so once the
 * shared popup slot (0x460d175c) is that window, open, in SETUP's geometry, its own draw callback runs too, as
 * octabam's PLOCKS P2 refreshes it (plk_refresh_setup).
 * The header (the bottom-left SRC label and the track's numbers) is stock's 0x4004d780, which the track screen's drawer
 * does not call: a track select and SRC SETUP's commit (0x4005a900) do. A restored module machine's track kept stock's
 * "SRC > FLEX" (a module machine is FLEX underneath) until the track was tapped (Nathaniel's MKII, 28 October 2026,
 * Analog BD on T1 after a cold boot), so the header is drawn again here too. */
volatile uint8_t modwerk_runtime_redraw_wanted;
#ifdef MODWERK_HOST
unsigned modwerk_test_redraws, modwerk_test_headers;
#define REDRAW() (++modwerk_test_redraws, ++modwerk_test_headers)
#else
static void REDRAW(void)
{
    ((void (*)(int))0x4004d948u)(-1);
    ((void (*)(void))0x4004d780u)(); /* the header: SRC's machine name, as a track select draws it */
    uint32_t page = U32(0x460d1684u), setup = page == 3u ? 0x400bc25au : 0x400bc484u, w; /* FX1, FX2 SETUP */
    if (U32(0x80000012u) || (page != 3u && page != 4u)) return; /* a MIDI track, or another page */
    w = U32(setup + 8u);
    if (w && w == U32(0x460d175cu) && (U32(w + 32u) & 0x20u) && U32(w + 8u) == 7u && !U32(w + 12u) &&
        U32(w + 24u) == 0xf4u && U32(w + 40u) == 0x40u && U32(setup + 44u))
        ((void (*)(void))U32(setup + 44u))();
}
#endif
/* events.json's skip for ev_project_new: USB DISK MODE is open, or the UI tick saw it open in the last two seconds
 * (whether stock's flag is still set when it runs its new-project step at the mode's end was never measured). */
static uint32_t disk_seen; /* the tick + 1 that last saw the mode open; 0 never */
int modwerk_machine_usb_disk_recent(void);
int modwerk_machine_usb_disk_recent(void) { return modwerk_machine_usb_disk() || (disk_seen && modwerk_runtime_ticks + 1u - disk_seen < 120u); }
static uint32_t drawn_epoch, drawn_set;
static int set_changed(void)
{
    uint32_t epoch = modwerk_runtime_owner_epoch(), set = 0; /* none live: 0, as the screen was first drawn */
    if (epoch == drawn_epoch || (epoch & 1u)) return 0;
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        const struct runtime_module *m = modwerk_runtime_module(i);
        if (m) set = (set ^ (uint32_t)(uintptr_t)m ^ m->id ^ (uint32_t)i << 24) * 0x01000193u;
    }
    if (modwerk_runtime_owner_epoch() != epoch) return 0; /* changed while read: the next tick reads it again */
    drawn_epoch = epoch;
    if (set == drawn_set) return 0;
    drawn_set = set; return 1;
}
/* The UI hooks run in position order. The first key or encoder hook that takes the event ends dispatch.
 * The shared status word (modwerk_runtime_api.value, the diagnostics' value) is whatever tick wrote it last. Once the
 * live set changes it starts at 0 again, before the ticks run, so it never shows a module that left: before, a removed
 * module's value stayed until some live tick wrote the word, with none that does until a power cycle (#1314). Cleared
 * here, in the task that runs the ticks, so a removed module's tick that was paused mid-write has finished. */
void modwerk_runtime_tick(void)
{
    MW_STAMP(1);
    int changed = set_changed();
    if (changed) modwerk_runtime_api.value = 0;
    unsigned next = 0;
    uintptr_t f;
    while ((f = modwerk_runtime_next_hook(RUNTIME_TICK, &next)))
        ((void (*)(struct modwerk_runtime_api *))f)(&modwerk_runtime_api);
    if (modwerk_runtime_redraw_wanted) modwerk_runtime_redraw_wanted = 0, REDRAW();
    if (changed) REDRAW();
    if (modwerk_machine_usb_disk()) disk_seen = modwerk_runtime_ticks + 1u;
    modwerk_runtime_ticks = modwerk_runtime_ticks + 1;
}
void modwerk_runtime_draw(unsigned char *frame)
{
    MW_STAMP(21);
    unsigned next = 0;
    uintptr_t f;
    while ((f = modwerk_runtime_next_hook(RUNTIME_DRAW, &next)))
        ((void (*)(unsigned char *))f)(frame);
}
int modwerk_runtime_key(int code, int pressed)
{
    unsigned next = 0;
    uintptr_t f;
    while ((f = modwerk_runtime_next_hook(RUNTIME_KEY, &next)))
        if (((int (*)(int, int))f)(code, pressed)) return 1;
    return 0;
}
int modwerk_runtime_enc(int encoder, int delta)
{
    unsigned next = 0;
    uintptr_t f;
    while ((f = modwerk_runtime_next_hook(RUNTIME_ENC, &next)))
        if (((int (*)(int, int))f)(encoder, delta)) return 1;
    return 0;
}
