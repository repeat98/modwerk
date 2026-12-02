# Bounded USB MIDI reply path (#2524): host harness

`usb-tx.c` is the transmit adapter from the [bounded-transmit investigation](../../../../../docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md): try-lock, idle endpoint only, one descriptor loan through stock's try allocator, one immutable reply buffer, and quarantine whenever ownership cannot be proven. It is **not linked into the base**: it has no `base.json` source, no `fw-bindings.s` entry, no guarded site and no `ev_tick` caller. Native transmit stays gated (`runtimeReady=false`).

`usb-tx-stock.h` lists every stock resource the adapter may use, each tied to an address from the investigation. Stock's serializer, waiting allocator, chunk sender and port route are deliberately absent. `tests/run-usb-tx-test.sh` refuses an adapter object that references any other symbol. It then runs 34 scenarios against a fake stock:

- **Refusals return at once:** a held mutex, either SysEx state, each endpoint condition (software head, tail, PRIME, STAT, overlay, disabled, flushing) and each pool condition (empty, misaligned, outside, active head, malformed next, active or short reserve, last descriptor). The try allocator is never entered with an active or malformed head.
- **Accepted path:** one allocation, one terminal-descriptor initialization and one submit, all under one mask. The order is lock, mask, submit, restore, unlock: the mutex is released outside the mask. At most 13 stock calls are made under the mask, with no loop beyond the reserve.
- **Reply lengths:** every length from 2 to 385 bytes. USB-MIDI packetization is checked byte by byte, the buffer stays within one 4 KiB page, and over-long or malformed messages are refused before the lock.
- **Lifetime:**
  - One loan at a time, with FIFO order and the buffer immutable while in flight.
  - Completion returns the adapter to idle.
  - A double or foreign callback is counted as stale.
  - Quarantine after a wrong completion count, a cancellation, a failed submit, an unexpected descriptor, or a reset without completion. A late pre-reset callback cannot reopen sending.
  - During a mode-change drain, the callback comes before the heads clear, so the adapter stays refused until they do.
- **Fuzz:** 200,000 random stock states and callback orders. The mask and mutex stay balanced, there is never more than one loan, and the buffer never changes while it is held.

The scenarios also pass under UBSan. Nine deliberate adapter bugs were each caught by the harness or the symbol check. On ColdFire, `m68k-elf-gcc` 16.2.0 `-mcpu=54455 -Os` gives 770 bytes of code and 1,024 bytes of `.bss`, referencing only the declared stock names.

## Still open before native GO

- **GO 1, against real bindings.** Every `dt2_stock_*` binding still needs exact OS 1.17 addresses and guards. Still to establish: the idle encodings of the two SysEx state bytes, the descriptor's terminal-field layout, the success and error callback signatures, and the USB-MIDI cable on each USB profile.
- **GO 2, CPU callback retirement after reset.** This is unproven, so the adapter's safe stop is permanent quarantine, not reconnect support. DMA coherence of `tx_buf` (uncached alias, cache maintenance) is not established either.
- **GO 3, critical-section worst case.** It must be measured on a unit against the audio deadline. Host call counts are not timing.
- **GO 4, exact-build unit tests.** As listed in the investigation.
