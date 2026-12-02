/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The stock resources the bounded USB MIDI reply path may touch, and nothing else. Every name below maps to one
 * fact in docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md. None is bound to firmware yet: there is no
 * fw-bindings.s entry, no guarded site and no base.json source for usb-tx.c. The host harness
 * (tests/usb-tx-test.c) supplies fakes. Stock's serializer 0x40004734, waiting allocator 0x400057b8, chunk sender
 * 0x40121d2a and port route 0x40121adc are deliberately absent: tests/run-usb-tx-test.sh refuses an adapter object
 * that references any symbol outside this list. */
#ifndef DT2_USB_TX_STOCK_H
#define DT2_USB_TX_STOCK_H

#include <stdint.h>

/* MIDI mutex 0x47db406c: native bounded try-acquire 0x40001680 (nonzero when taken), release 0x40004678. */
int dt2_stock_midi_mutex_try(void);
void dt2_stock_midi_mutex_release(void);

/* Nonzero while the native USB parser (state byte 0x44d2e8c0) or stock's SysEx transmitter (0x409659c8) is mid-SysEx.
 * The idle encodings of both bytes are still to be established. */
int dt2_stock_usb_parser_mid_sysex(void);
int dt2_stock_midi_tx_mid_sysex(void);

/* Interrupt exclusion covering reset and competing allocation. Returns the previous level for restore. */
uint32_t dt2_stock_irq_mask(void);
void dt2_stock_irq_restore(uint32_t level);

/* USB MIDI IN, native logical endpoint index 5: queue head 0x800000c0, software head/tail 0x800000f0/0x800000f4,
 * hardware mask 0x00020000 in PRIME 0xfc0b01b0 and STAT 0xfc0b01b8. One call reads all of it under the mask. */
struct dt2_usb_ep_state {
    uint32_t sw_head, sw_tail;
    uint8_t prime, stat, overlay_active, enabled, flushing;
};
void dt2_stock_ep_read(struct dt2_usb_ep_state *out);

/* Ordinary descriptor pool: 32 entries, 64-byte stride, 0x80000200..0x80000a00, free head 0x40965b1c. */
#define DT2_USB_POOL_START 0x80000200u
#define DT2_USB_POOL_END 0x80000a00u
#define DT2_USB_DESC_STRIDE 64u
uintptr_t dt2_stock_pool_free_head(void);
uintptr_t dt2_stock_pool_next(uintptr_t desc);
int dt2_stock_desc_active(uintptr_t desc);

/* Try allocator 0x40005764. Entered only after the head and its active bit were checked under the mask. */
uintptr_t dt2_stock_desc_try_alloc(void);
/* Make the loaned descriptor a single terminal transfer (field layout still to be established). */
void dt2_stock_desc_init_terminal(uintptr_t desc);
/* Endpoint submit 0x40005a86 for endpoint index 5. 0 is success; any other result quarantines the loan. Native submit
 * writes buf to descriptor +0x30 and hands completion only (count, buf): never an epoch. */
int dt2_stock_ep_submit(uintptr_t desc, const void *buf, uint32_t len);

#endif
