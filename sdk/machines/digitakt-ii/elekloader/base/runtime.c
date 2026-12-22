/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Digitakt II's glue for the machine-neutral runtime loader (sdk/runtime/loader), OS 1.17, and the
 * trampolines from the core's hook bus to the live modules' hooks. Development only. The Digitone II's
 * (sdk/machines/digitone-ii/elekloader/base/runtime.c on base/digitone-ii-next) with OS 1.17's facts: the kernel's
 * task records, current task, ready lists, playing flag and code end as btzz5w8w5d-star read them from OS 1.17 and on a
 * unit (#2641, RB01 4 Dec 2026); the kernel (task_create 0x400012c8, TCB layout) is the Digitone II's.
 *
 * Module code and data run from the uncached alias (DDR + 0x08000000: ACR0 0x4007e020 caches 0x40000000-0x47ffffff
 * only, stock's boot value at 0x4000055e), so no stale or dirty data-cache line reaches them; the loader invalidates
 * the instruction and branch caches after it writes code. The pool is DDR stock neither clears nor uses
 * (RUNTIME_POOL_AT, base.json): stock clears 0x40312000-0x47e28470 at start and keeps DMA lists at 0x47e30000.
 *
 * Patches to stock code: only the OS's code in RAM, never its vectors, the tables after it or the base's own sites
 * (held-sites.h). The OS never writes that RAM to flash (an update flashes the upload buffer). With interrupts masked,
 * the loader checks every other task's live stack and saved registers (the kernel's task records, the table below)
 * for an address inside a site before it writes. */
#include "loader.h"
#include "context.h"

#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define ALIAS 0x08000000u
#define CODE_FROM 0x40000400u   /* the OS image in RAM; below it the vectors */
#define CODE_TO 0x401e9bc0u     /* the end of its code (0x401e9b7e returns at 0x401e9bbc); tables and data follow */
#define PLAYING 0x43164f94u     /* 0 stopped (also RECORD armed), else playing or recording: read on a unit */

void *modwerk_machine_uncached(void *p) { return (void *)((uintptr_t)p + ALIAS); }
uint8_t *modwerk_machine_code(uint32_t address) { return (uint8_t *)(uintptr_t)(address + ALIAS); }
uint32_t modwerk_machine_reference(uint32_t value) { return value >= 0x48000000u && value < 0x50000000u ? value - ALIAS : value; }

/* Stock's boot value is 0xa50ce100, which also sets DCINVA: written now it would drop every dirty data-cache line.
 * Without it, the same configuration with ICINVA and BCINVA, the Octatrack's value. */
void modwerk_machine_invalidate_code(void) { __asm__ __volatile__("movec %0,%%cacr\n\tnop" :: "d"(0xa40ce100u) : "memory"); }

/* CPUSHL names a line by its set and way (An[1:0] the way): push every way of each set the range maps to. With
 * CACR's DPI clear, as stock leaves it, that pushes and invalidates them. The NOP waits for the pushes. */
void modwerk_machine_flush_data(uint32_t address, uint32_t length)
{
    for (uint32_t line = address & ~15u; line < address + length; line += 16u)
        for (uint32_t way = 0; way < 4u; ++way) __asm__ __volatile__("cpushl %%dc,(%0)" :: "a"(line | way) : "memory");
    __asm__ __volatile__("nop" ::: "memory");
}

uint32_t modwerk_machine_mask(void)
{
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    return sr;
}
void modwerk_machine_unmask(uint32_t sr) { __asm__ __volatile__("move.w %0,%%sr" :: "d"(sr) : "memory"); }

/* Level 4: the time slice (PIT0, level 1), USB and the UART wait; the frame interrupt (vector 191, level 5), the
 * kernel timers (5, 6) and DMA (6) run, so the sound goes on whatever the loader does. Never lowers. */
uint32_t modwerk_machine_lock(void)
{
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0" : "=d"(sr) :: "memory");
    if ((sr & 0x0700u) < 0x0400u) __asm__ __volatile__("move.w %0,%%sr" :: "d"((sr & ~0x0700u) | 0x0400u) : "memory");
    return sr;
}
void modwerk_machine_unlock(uint32_t sr) { __asm__ __volatile__("move.w %0,%%sr" :: "d"(sr) : "memory"); }

/* The sequencer does not play. Recording needs it to play; step entry while stopped runs no module hook. */
int modwerk_machine_stopped(void) { return U32(PLAYING) == 0u; }

#include "held-sites.h"
int modwerk_machine_patchable(uint32_t address, uint32_t length)
{
    if (!(address >= CODE_FROM && address < CODE_TO && length <= CODE_TO - address))
        return 0;
    for (unsigned i = 0; i < MW_HELD_SITES; ++i)
        if (address < mw_held_sites[i][1] && mw_held_sites[i][0] < address + length)
            return 0;
    return 1;
}

/* Every task stock creates: TCB, lowest stack address, stack size (priority and the task_create call in the comment),
 * from each call (#2641). A TCB whose list head (+8) is 0 was never created. A TCB keeps d0-d7/a0-a7 at +0x0c and its
 * saved sp at +0x48. */
static const struct { uint32_t tcb, stack, size; } tasks[] = {
    {0x4096369cu, 0x409636f0u, 0x1000u},  /* 9, 0x40001148 */
    {0x40964dbcu, 0x40964e10u, 0x800u},   /* 10, 0x40002c22 */
    {0x40966ee8u, 0x4096775cu, 0x28000u}, /* 6, 0x40033280 */
    {0x4039be58u, 0x4039beacu, 0x4000u},  /* 2, 0x400cc7ce */
    {0x42944aacu, 0x42944b00u, 0x4000u},  /* 1, 0x400cc8fc */
    {0x42940a58u, 0x42940aacu, 0x4000u},  /* 0, 0x400cce68 */
    {0x4314d558u, 0x43149558u, 0x4000u},  /* 7, 0x400d149e: stack below its TCB */
    {0x43172de4u, 0x43172e38u, 0x4000u},  /* 2, 0x400f0d9c through 0x400f08d8 */
    {0x43176e38u, 0x43176e8cu, 0x4000u},  /* 3, 0x400f0eb4 through 0x400f08d8 */
    {0x44e0cf78u, 0x44e0cfccu, 0x8000u},  /* 7, 0x40120a68 */
    {0x44e15c34u, 0x44e15c88u, 0x8000u},  /* 3, 0x40120e68 */
    {0x47de1e28u, 0x44e3bc74u, 0x4000u},  /* 8, 0x4012d4b0 */
    {0x44e46564u, 0x44e465b8u, 0x4000u},  /* 6, 0x40133896 */
    {0x44e4aeecu, 0x44e4b448u, 0x8000u},  /* 4, 0x40135334: three records TCB_STRIDE apart, kept in address order */
    {0x44e4af60u, 0x44e54448u, 0x8000u},  /* 4, 0x401352a0 */
    {0x44e4afd4u, 0x44e5d448u, 0x8000u},  /* 5, 0x40135218 */
    {0x405a0ef0u, 0x405ad15cu, 0x4000u},  /* 5, 0x40153c56 (0x405a0f44 is the queue created just before it) */
};
#define TASKS (sizeof tasks / sizeof tasks[0])
#define CURRENT_TCB 0x47db3f64u
#define READY_LISTS 0x47db3f24u /* sixteen heads, one a priority */
#define PRIORITIES 16u
#define TCB_REGISTERS 0x0cu
#define TCB_SP 0x48u
/* 17 tasks need a stack and a register span each, the current task its entry snapshot instead: 34, and the loader
 * takes RUNTIME_PAUSED (32). So neighbours share a span: registers of records TCB_STRIDE apart (the three at
 * 0x44e4aeec) and a stack that ends at its own record (0x4314d558) with that record's registers. Every scanned word
 * counts as a possible reference (the loader keeps memory or refuses), so more words can only refuse more. With all
 * 17 tasks: 31 spans, 32 when the current task is one of those four. */
#define TCB_STRIDE 0x74u
#define CREATED(i) (U32(tasks[i].tcb + 8u) != 0u)
static int known(uint32_t tcb)
{
    for (unsigned i = 0; i < TASKS; ++i) if (tasks[i].tcb == tcb && CREATED(i)) return 1;
    return 0;
}
/* A ready task outside the table would go unchecked: refuse instead. */
static int ready_tasks_known(void)
{
    for (unsigned prio = 0; prio < PRIORITIES; ++prio) {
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
    uint32_t current = U32(CURRENT_TCB), last = 0;
    unsigned n = 0, stack_at[TASKS];
    if (!context || !max || !known(current) || !ready_tasks_known()) return max + 1u;
    span[n++] = (struct runtime_span){(const uint8_t *)context->registers, (const uint8_t *)(context->registers + 16)};
    for (unsigned i = 0; i < TASKS; ++i) {
        if (!CREATED(i)) continue;
        uint32_t top = tasks[i].stack + tasks[i].size;
        uint32_t saved = tasks[i].tcb == current ? context->registers[15] : U32(tasks[i].tcb + TCB_SP);
        if (saved < tasks[i].stack || saved > top || n >= max) return max + 1u;
        stack_at[i] = n;
        span[n++] = (struct runtime_span){(const uint8_t *)(uintptr_t)saved, (const uint8_t *)(uintptr_t)top};
    }
    for (unsigned i = 0; i < TASKS; ++i) {
        if (!CREATED(i)) continue;
        uint32_t tcb = tasks[i].tcb;
        const uint8_t *from = (const uint8_t *)(uintptr_t)(tcb + TCB_REGISTERS), *to = (const uint8_t *)(uintptr_t)(tcb + TCB_SP + 4u);
        if (tasks[i].stack + tasks[i].size == tcb) {        /* the stack runs up to its own record */
            span[stack_at[i]].to = to;
            continue;
        }
        if (last && tcb == last + TCB_STRIDE && span[n - 1].to == (const uint8_t *)(uintptr_t)(last + TCB_SP + 4u)) {
            span[n - 1].to = to;                            /* the next record: one span */
            last = tcb;
            continue;
        }
        if (tcb == current) continue;                       /* its registers are the entry snapshot */
        if (n >= max) return max + 1u;
        span[n++] = (struct runtime_span){from, to};
        last = tcb;
    }
    return n;
}
int modwerk_machine_stack(uintptr_t *lo, uintptr_t *hi)
{
    uint32_t current = U32(CURRENT_TCB);
    for (unsigned i = 0; i < TASKS; ++i)
        if (tasks[i].tcb == current) { *lo = tasks[i].stack, *hi = tasks[i].stack + tasks[i].size; return 1; }
    return 0;
}

/* This base has no DSP loader: no module brings DSP code. */
int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to) { (void)from; return to->count ? RUNTIME_MALFORMED : RUNTIME_OK; }
void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to) { (void)from; (void)to; }

/* The core's hooks, in the UI task, in position order: the first key or encoder hook that returns nonzero takes the
 * event. Reads each position once: memory a hook still runs in is not reclaimed while this task holds an address
 * inside it. */
#ifdef MODWERK_MACHINE_PACKAGES
#include "machine-packages.h"
#endif
static uintptr_t hook(unsigned position, enum runtime_event e)
{
    const struct runtime_module *m = modwerk_runtime_module(position);
#ifdef MODWERK_MACHINE_PACKAGES
    if (m && !dt2_player_enabled(m->id)) return 0;
#endif
    return m ? m->hook[e] : 0;
}
/* ev_tick: f(ctrl) at 30 Hz. */
void mw_runtime_arrivals(void);
void mw_runtime_tick(void *ctrl)
{
    (void)ctrl;
    mw_runtime_arrivals();                              /* runtime-rows.c: a package's saved data, before its tick */
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
#ifdef MODWERK_MACHINE_PACKAGES
        const struct runtime_module *m = modwerk_runtime_module(i);
        if (m && dt2_player_tick(m, ctrl)) continue;
#endif
        uintptr_t f = hook(i, RUNTIME_TICK);
        if (f) ((void (*)(struct modwerk_runtime_api *))f)(&modwerk_runtime_api);
    }
    modwerk_runtime_ticks = modwerk_runtime_ticks + 1;
}
/* ev_draw: f(bmp, ctrl) over every composed frame. A module gets the frame's Bitmap object: the Digitakt II's own,
 * and stock's view controller after it, so a module's ev_draw handler runs unchanged from a package (build_package.py). */
void mw_runtime_draw(void *bmp, void *ctrl)
{
#ifdef MODWERK_MACHINE_PACKAGES
    dt2_player_views();
#endif
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        uintptr_t f = hook(i, RUNTIME_DRAW);
        if (f) ((void (*)(unsigned char *, void *))f)((unsigned char *)bmp, ctrl);
    }
}
/* ev_key, ev_enc: f(brain, event); the key or encoder at event + 12, and at + 16 a key's flags (1 press, 0x10
 * release) or a turn's delta in the encoder's raw counts, as the Digitakt II's mods read it (euclidean-scale): the
 * UI loop has made it a plain int32 by then. A module's module_enc gets those counts. Both also get stock's own two
 * arguments after them, so a module's ev_key or ev_enc handler runs unchanged from a package (build_package.py). */
int mw_runtime_key(void *brain, char *event)
{
    int code = *(int32_t *)(event + 12), pressed = *(int32_t *)(event + 16) & 1;
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        uintptr_t f = hook(i, RUNTIME_KEY);
        if (f && ((int (*)(int, int, void *, char *))f)(code, pressed, brain, event)) return 1;
    }
    return 0;
}
int mw_runtime_enc(void *brain, char *event)
{
    int encoder = *(int32_t *)(event + 12), delta = *(int32_t *)(event + 16);
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        uintptr_t f = hook(i, RUNTIME_ENC);
        if (f && ((int (*)(int, int, void *, char *))f)(encoder, delta, brain, event)) return 1;
    }
    return 0;
}
