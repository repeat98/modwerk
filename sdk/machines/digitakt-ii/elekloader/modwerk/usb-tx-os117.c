/* SPDX-License-Identifier: GPL-3.0-or-later */
/* OS 1.17 implementation of usb-tx-stock.h (#2524). Addresses and offsets only, each from USB-TX.md "Bindings".
 * NOT LINKED: no base.json source names this file and nothing calls the adapter. tests/run-usb-tx-test.sh only
 * cross-compiles it to prove it builds and to measure the masked path. Stock entry points use the m68k GCC ABI
 * (arguments on the stack, result in d0, d0-d1/a0-a1 scratch), as the try-acquire and submit prologues show. */
#include "usb-tx-stock.h"

#define REG32(a) (*(volatile uint32_t *)(uintptr_t)(a))

#define MIDI_MUTEX 0x47db406cu
#define MUTEX_TRY 0x40001680u          /* int try(mutex *) */
#define MIDI_MUTEX_RELEASE 0x40004678u /* void release(void): wrapper around 0x400016d2(MIDI_MUTEX) */
#define TX_SYSEX_WORD 0x409659c8u      /* 0xF0 while stock's serializer has a SysEx open, 0 otherwise */
#define MIDI_CONFIGURED 0x409659d8u    /* 1 once the host polled IN; cleared by 0x400042ba for a non-reading host */
#define EP_FLUSH_FLAGS 0x47db4194u     /* bit = endpoint index: set by 0x4000596c, cleared after the drain */
#define EP_INDEX 5u                    /* qh table 0x401e9e0c[5] = 0xc0, prime table 0x401e9e30[5] = 1 << 17 */
#define EP_BIT (1u << 17)
#define QH 0x800000c0u                 /* +0x0c overlay token, +0x30 software head, +0x34 software tail */
#define ENDPTPRIME 0xfc0b01b0u
#define ENDPTSTAT 0xfc0b01b8u
#define ENDPTCTRL1 0xfc0b01c4u
#define POOL_FREE_HEAD 0x40965b1cu
#define DESC_TRY_ALLOC 0x40005764u     /* desc *try_alloc(void) */
#define EP_SUBMIT 0x40005a86u          /* int submit(int ep, desc *chain) */

#define D_NEXT 0x00u
#define D_TOKEN 0x04u
#define D_PAGE0 0x08u
#define D_LEN 0x20u
#define D_DONE 0x24u
#define D_ERROR 0x28u
#define D_FREE_NEXT 0x34u
#define TOKEN_ACTIVE 0x80u
#define TOKEN_IOC 0x8000u
#define NEXT_TERMINATE 0xdead0001u     /* stock's terminal next pointer: bit 0 set */

int dt2_stock_midi_mutex_try(void)
{
    return ((int (*)(volatile void *))MUTEX_TRY)((volatile void *)MIDI_MUTEX);
}

void dt2_stock_midi_mutex_release(void) { ((void (*)(void))MIDI_MUTEX_RELEASE)(); }

int dt2_stock_midi_tx_mid_sysex(void) { return REG32(TX_SYSEX_WORD) != 0u; }

uint32_t dt2_stock_irq_mask(void)
{
    uint32_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) : : "memory");
    return sr;
}

void dt2_stock_irq_restore(uint32_t sr) { __asm__ volatile("move.w %0,%%sr" : : "d"(sr) : "memory"); }

void dt2_stock_ep_read(struct dt2_usb_ep_state *out)
{
    out->configured = REG32(MIDI_CONFIGURED);
    out->ctrl = REG32(ENDPTCTRL1);
    out->flushing = REG32(EP_FLUSH_FLAGS) & (1u << EP_INDEX);
    out->prime = REG32(ENDPTPRIME) & EP_BIT;
    out->stat = REG32(ENDPTSTAT) & EP_BIT;
    out->overlay_token = REG32(QH + 0x0cu);
    out->sw_head = REG32(QH + 0x30u);
    out->sw_tail = REG32(QH + 0x34u);
}

uintptr_t dt2_stock_pool_free_head(void) { return REG32(POOL_FREE_HEAD); }
uintptr_t dt2_stock_pool_next(uintptr_t d) { return REG32(d + D_FREE_NEXT); }
int dt2_stock_desc_active(uintptr_t d) { return (REG32(d + D_TOKEN) & TOKEN_ACTIVE) != 0u; }
uintptr_t dt2_stock_desc_callback(uintptr_t d) { return REG32(d + D_DONE); }

uintptr_t dt2_stock_desc_try_alloc(void) { return ((uintptr_t (*)(void))DESC_TRY_ALLOC)(); }

void dt2_stock_desc_init(uintptr_t d, const void *buf, uint32_t len, dt2_usb_complete_fn *done,
    dt2_usb_error_fn *error)
{
    REG32(d + D_NEXT) = NEXT_TERMINATE;
    REG32(d + D_PAGE0) = (uint32_t)(uintptr_t)buf;
    REG32(d + D_LEN) = len;
    REG32(d + D_DONE) = (uint32_t)(uintptr_t)done;
    REG32(d + D_ERROR) = (uint32_t)(uintptr_t)error;
    REG32(d + D_TOKEN) = len << 16 | TOKEN_IOC | TOKEN_ACTIVE; /* last: the token arms the descriptor */
}

int dt2_stock_ep_submit(uintptr_t d) { return ((int (*)(int, uintptr_t))EP_SUBMIT)((int)EP_INDEX, d); }

void dt2_cache_push_line(const void *line) { __asm__ volatile("cpushl %%dc,(%0)" : : "a"(line) : "memory"); }
