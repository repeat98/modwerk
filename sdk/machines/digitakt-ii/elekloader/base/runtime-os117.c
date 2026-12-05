/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Digitakt II's machine bindings for the runtime loader (sdk/runtime/loader/loader.h), OS 1.17 (#2525).
 * NOT LINKED: no base.json source names this file; it waits for the shared glue (#2443). Every value below was read
 * from the OS 1.17 code (addresses only, no stock bytes); the alias and the playing flag were also read on a unit
 * (RB01, 4 Dec 2026). A binding whose fact is not established yet fails closed.
 *
 * Established from the code (static):
 * - Boot cache setup (0x40000554): CACR 0xa50ce100, ACR0 0x4007e020 (0x40000000-0x47ffffff cached copyback), the
 *   Digitone II's values. So the same invalidate value (without DCINVA) and the same CPUSHL walk apply.
 * - Kernel: task_create 0x400012c8(tcb, entry, priority, stack, size), the Digitone II's address and layout. It links
 *   the TCB into ready list 0x47db3f24 + 4 * priority (16 lists) and sets the saved sp at TCB + 0x48. The switch at
 *   0x40000410 saves d0-d7/a0-a7 at TCB + 0x0c and keeps the current TCB at 0x47db3f64.
 * - Tasks: 15 direct task_create calls with constant arguments, and two through 0x400f08d8 (a wrapper whose callers
 *   0x400f0d9c and 0x400f0eb4 pass constants). 17 in all.
 * - Code: the OS image loads at 0x40000400 (vectors below). The last routine any absolute call reaches,
 *   0x401e9b7e, returns at 0x401e9bbc; from 0x401e9bc0 come tables (no return instruction in the next 2 KiB, and the
 *   USB endpoint tables at 0x401e9e0c that USB-TX.md reads as data).
 * - Interrupt levels: every ICR write in stock is a constant. The time slice and every task switch is PIT0 (vector 205)
 *   at level 1: the kernel's yield and wake set its force bit. USB transactions are 4, the frame interrupt (vector
 *   191) and a kernel timer 5, a kernel timer and a USB service 6. So the lock raises to 4, as on the Digitone II:
 *   no task switch, audio runs on.
 * Read on a unit (RB01 development image, 4 Dec 2026, #2641):
 * - Uncached alias: DDR + 0x08000000, as on the Digitone II. A cached store read through the alias showed the old
 *   value until CPUSHL and the new one after it (3/3).
 * - Playing flag: 0x43164f94 is 0 stopped, also with RECORD armed, and 1 playing, also while recording; a pattern
 *   change does not move it; no other value seen. Any value but 0 counts as playing.
 * - Levels seen: USB completion callbacks at 4, the SysEx router and UI tick at 0, matching the code.
 * Still to read on a unit: the ICR bytes themselves (planned read-only run RB02). */
#include "loader.h"
#include "context.h"

#ifndef U32
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#endif
#define ALIAS 0x08000000u        /* uncached view of DDR: read on a unit (RB01) */
#define PLAYING 0x43164f94u      /* 0 stopped, else playing or recording: read on a unit (RB01) */
#define CURRENT_TCB 0x47db3f64u
#define READY_LISTS 0x47db3f24u  /* sixteen heads, one a priority */
#define PRIORITIES 16u
#define TCB_REGISTERS 0x0cu      /* d0-d7/a0-a7 */
#define TCB_SP 0x48u
#define CODE_FROM 0x40000400u    /* the OS image in RAM; below it the vectors */
#define CODE_TO 0x401e9bc0u      /* the end of its code; tables and data follow */

void *modwerk_machine_uncached(void *p) { return (void *)((uintptr_t)p + ALIAS); }
uint8_t *modwerk_machine_code(uint32_t address) { return (uint8_t *)(uintptr_t)(address + ALIAS); }
uint32_t modwerk_machine_reference(uint32_t value)
{
    return value >= 0x48000000u && value < 0x50000000u ? value - ALIAS : value;
}

/* Stock's boot CACR without DCINVA (which would drop every dirty data-cache line), with ICINVA and BCINVA. */
void modwerk_machine_invalidate_code(void) { __asm__ __volatile__("movec %0,%%cacr\n\tnop" :: "d"(0xa40ce100u) : "memory"); }

/* CPUSHL names a line by set and way (An[1:0]): push every way of each set the range maps to. */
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

/* Level 4: at least 1 stops task switches (time slice, level 1), below 5 keeps the frame interrupt. Never lowers it. */
uint32_t modwerk_machine_lock(void)
{
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0" : "=d"(sr) :: "memory");
    if ((sr & 0x0700u) < 0x0400u) __asm__ __volatile__("move.w %0,%%sr" :: "d"((sr & ~0x0700u) | 0x0400u) : "memory");
    return sr;
}
void modwerk_machine_unlock(uint32_t sr) { modwerk_machine_unmask(sr); }

/* Stopped only while the playing flag reads 0 (RB01): playing and recording both set it. */
int modwerk_machine_stopped(void) { return U32(PLAYING) == 0u; }

/* Stock code only, in RAM: the OS never writes that copy to flash (an update flashes the upload buffer). */
int modwerk_machine_patchable(uint32_t address, uint32_t length)
{
    return address >= CODE_FROM && address < CODE_TO && length <= CODE_TO - address;
}

/* Every task stock creates: TCB, lowest stack address, stack size (priority in the comment), from each call. */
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
    {0x405a0ef0u, 0x405a0f44u, 0x4000u},  /* 5, 0x40153c56 */
};
#define TASKS (sizeof tasks / sizeof tasks[0])
/* Each created task needs a stack and a register span, the current task its entry snapshot instead: 2 * TASKS = 34
 * spans, and the shared loader takes RUNTIME_PAUSED (32). So two kinds of neighbours share a span, both by a few
 * words of the kernel's own task records: registers of records TCB_STRIDE apart (the three at 0x44e4aeec), the current
 * task's stale ones included when that costs no span, and a stack that ends at its own record (0x4314d558) with that
 * record's registers. The loader treats every scanned word as a possible reference (it keeps memory or refuses), so
 * more words can only refuse more. With all 17 tasks: 31 spans, 32 when the current task is one of those four. */
#define TCB_STRIDE 0x74u
#define CREATED(i) (U32(tasks[i].tcb + 8u) != 0u) /* task_create sets the list head at +8 */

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

/* No DSP code from modules: the sound chip (SHARC) is not claimed. */
int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to)
{
    (void)from;
    return to->count ? RUNTIME_MALFORMED : RUNTIME_OK;
}
void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to) { (void)from; (void)to; }
