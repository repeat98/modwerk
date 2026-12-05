/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Every stock resource the bounded USB MIDI reply path touches, as OS 1.17 facts (USB-TX.md, "Bindings"). The target
 * implementation is usb-tx-os117.c; the host harness (tests/usb-tx-test.c) supplies fakes. Stock's serializer
 * 0x40004734, waiting allocator 0x400057b8, chunk sender 0x40121d2a, port route 0x40121adc and cancellation helper
 * 0x40005878 are deliberately absent: tests/run-usb-tx-test.sh refuses an adapter object that references anything else.
 * Nothing here is linked into the base yet. */
#ifndef DT2_USB_TX_STOCK_H
#define DT2_USB_TX_STOCK_H

#include <stdint.h>

/* MIDI mutex 0x47db406c: bounded try-acquire 0x40001680 (1 when taken; never waits, never recursive) and release
 * wrapper 0x40004678 (may hand over to a waiter and switch task: call it outside the mask). */
int dt2_stock_midi_mutex_try(void);
void dt2_stock_midi_mutex_release(void);

/* Stock's transmitter SysEx word 0x409659c8 is 0xF0 while its own SysEx is open (serializer 0x40004734). */
int dt2_stock_midi_tx_mid_sysex(void);

/* Level-7 exclusion (move.w #0x2700,sr), as stock's own critical sections. Returns the previous SR. */
uint32_t dt2_stock_irq_mask(void);
void dt2_stock_irq_restore(uint32_t sr);

/* USB MIDI IN, logical endpoint index 5 (endpoint 1 IN). Read together under the mask. */
struct dt2_usb_ep_state {
    uint32_t configured;    /* 0x409659d8 == 1: stock saw the host poll IN (0x400042ba); cleared for a non-reading host */
    uint32_t ctrl;          /* ENDPTCTRL1 0xfc0b01c4: TXE bit 23, TXS (stall) bit 16; 0 after a bus reset */
    uint32_t flushing;      /* bit 5 of 0x47db4194: the one condition under which submit 0x40005a86 returns -1 */
    uint32_t prime, stat;   /* ENDPTPRIME 0xfc0b01b0 and ENDPTSTAT 0xfc0b01b8, bit 17 */
    uint32_t overlay_token; /* queue head 0x800000c0 + 0x0c: bit 7 active */
    uintptr_t sw_head, sw_tail; /* queue head + 0x30 / + 0x34: stock's software list of queued descriptors */
};
void dt2_stock_ep_read(struct dt2_usb_ep_state *out);
#define DT2_USB_CTRL_TXE (1u << 23)
#define DT2_USB_CTRL_TXS (1u << 16)

/* Ordinary descriptor pool (0x40005560): 32 descriptors of 64 bytes outside ACR0's cached range, free head 0x40965b1c,
 * free link at +0x34, active = bit 7 of byte +7. */
#define DT2_USB_POOL_START 0x80000200u
#define DT2_USB_POOL_END 0x80000a00u
#define DT2_USB_DESC_STRIDE 64u
uintptr_t dt2_stock_pool_free_head(void);
uintptr_t dt2_stock_pool_next(uintptr_t desc);
int dt2_stock_desc_active(uintptr_t desc);
/* Software field +0x24 of a descriptor: the completion callback submit was given (cleared by the allocator). */
uintptr_t dt2_stock_desc_callback(uintptr_t desc);

/* Try allocator 0x40005764: pops the free head under its own mask, then spins outside it while that descriptor is
 * active. Entered only after the head and its active bit were checked under our mask. Sets +0x38 to the native
 * release 0x4000568c and clears +0x24, +0x28 and +0x34. */
uintptr_t dt2_stock_desc_try_alloc(void);

/* One terminal descriptor, as stock's transfer helper 0x400045d6 builds it: +0x00 next 0xdead0001 (terminate),
 * +0x04 token len << 16 | 0x8000 (IOC) | 0x80 (active), +0x08 buffer page 0, +0x20 length, +0x24 completion
 * cb(transferred, buf), +0x28 error cb(len, buf). */
typedef void dt2_usb_complete_fn(uint32_t transferred, const void *buf);
typedef void dt2_usb_error_fn(uint32_t len, const void *buf);
void dt2_stock_desc_init(uintptr_t desc, const void *buf, uint32_t len, dt2_usb_complete_fn *done,
    dt2_usb_error_fn *error);

/* Submit 0x40005a86 to endpoint index 5. On an idle endpoint it takes the empty-queue path: overlay +0x08/+0x0c,
 * software head and tail, ENDPTPRIME. Returns -1 only while the endpoint's flush flag is set, before touching anything. */
int dt2_stock_ep_submit(uintptr_t desc);

/* Push one 16-byte data-cache line to memory (cpushl dc,(An)), as stock does before USB DMA reads cached data. */
void dt2_cache_push_line(const void *line);
#define DT2_CACHE_LINE 16u

#endif
