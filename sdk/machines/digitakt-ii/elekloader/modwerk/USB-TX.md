# Bounded USB MIDI reply path (#2524)

`usb-tx.c` is the transmit adapter from the [bounded-transmit investigation](../../../../../docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md): try-lock, idle endpoint only, one descriptor loan through stock's try allocator, one immutable reply buffer pushed out of the data cache, and quarantine wherever stock leaves the recorded model. `usb-tx-os117.c` implements its bindings for OS 1.17 from addresses and offsets alone.

**Nothing here is linked into the base.** No `base.json` source names these files, `fw-bindings.s` has no entry for them, no guarded site calls them and nothing in `ev_tick` sends. Native transmit stays gated (`runtimeReady=false`) until the GO conditions below are met on a unit.

## Status

| GO condition | State |
| --- | --- |
| 1. Synthetic fault harness for the actual adapter | **Met on the host**, against the OS 1.17 orders below. 41 scenarios, 200,000-step fuzz, 17 of 17 deliberate adapter bugs caught |
| 2. Lifetime, reset and late callbacks | **Design closed by static evidence; unproven on hardware.** Reset recovery no longer needs a hook or a quarantine. Two hardware questions remain (DMA view, multi-packet transfer) |
| 3. Measured critical section against the audio deadline | **Open.** Static count only; measurement protocol below |
| 4. Exact-build unit tests | **Open.** Needs a linked trial build, the unit owner and the owner's authorization |

## Bindings (OS 1.17, MAIN SHA-256 `a1e7b657…d964`)

Each line is labelled **C** (confirmed in the stock code), **S** (strong inference from it), **U** (unverified) or **H** (only a unit can settle it).

**Exclusion and SysEx state**

- **C** MIDI mutex `0x47db406c`, layout `{owner, waiters, tail}`. Try-acquire `0x40001680(mutex *)` masks to `0x2700`, takes an unowned mutex for the current task and returns 1, otherwise 0. It never waits and is not recursive.
- **C** Release wrapper `0x40004678` calls `0x400016d2(0x47db406c)`, which hands over to a waiter and may switch task. It must run outside the mask, in the task that acquired.
- **C** Stock's transmitter SysEx word `0x409659c8` is `0xF0` while its own SysEx is open and 0 otherwise.
- **S** The USB parser's last status byte (`0x44d2e8c0`) concerns incoming data only. The earlier binding to it is dropped: receiving a SysEx does not block sending.
- **C** Stock sends only when `0x409659d8 == 1` and ENDPTCTRL1 `0xfc0b01c4` is nonzero.
- **S** Stock's USB-MIDI IN packets carry cable 0.

**Endpoint and queue head (endpoint 1 IN, index 5)**

- **C** Queue-head table `0x401e9e0c[5] = 0xc0`, so the queue head is `0x800000c0`. Overlay next `+0x08`, overlay token `+0x0c` (bit 7 active), software head `+0x30`, software tail `+0x34`. Prime table `0x401e9e30[5] = 1 << 17`.
- **C** Setup `0x400043e2` writes capabilities `0x20400000` to the queue head: 64-byte maximum packet, zero-length termination off.
- **C** `0x409659d8` becomes 1 only after the poller `0x400042ba` sees ENDPTNAK bit 17 (the host polls IN). If the head descriptor is older than 400 microframes, the poller clears it and flushes the endpoint (`0x4000596c`: flag bit 5 of `0x47db4194`, ENDPTFLUSH).
- **C** The SET/CLEAR_FEATURE handler sets ENDPTCTRL1 bit 16 (TXS, stall). Admission requires TXE (bit 23) set and TXS clear.

**Descriptor pool and allocator**

- **C** Pool initializer `0x40005560`: 32 descriptors of 64 bytes from `0x80000200`, cleared, free link at `+0x34`, free head `0x40965b1c`, semaphore `0x40965b08`. The other pool (`0x80000a00`, head `0x40965b34`) belongs to a different allocator and is never touched.
- **C** Try allocator `0x40005764()` pops the free head under its own mask and returns it in `d0` (0 when empty). It then spins **outside** its mask while byte `+7` bit 7 is set, and finally clears `+0x24`, `+0x28` and `+0x34` and sets `+0x38` to the native release `0x4000568c`. The adapter enters it only after checking under its own mask that the head is inactive, so the spin cannot start.
- **C** Release `0x4000568c` pushes the descriptor onto the free head under the mask, then posts the semaphore.
- **C** Descriptor layout, as the transfer helper `0x400045d6` builds it: `+0x00` next `0xdead0001` (bit 0 terminates), `+0x04` token `len << 16 | 0x8000 | 0x80`, `+0x08` buffer page 0, `+0x20` length, `+0x24` completion callback, `+0x28` error callback, `+0x2c` FRINDEX stamp and `+0x30` buffer copy (both written by submit).

**Submit and callbacks**

- **C** Submit `0x40005a86(ep, chain)` returns -1 only when the endpoint's flush flag is set, before touching anything; otherwise 0. It walks the chain until next bit 0 (so the terminal value matters), stamps each descriptor and sets IOC when a callback is present. On an empty queue (`+0x34 == 0`) it writes the overlay and both software heads, then ENDPTPRIME. It is about 45 instructions on that path, about 11 of them under its own mask.
- **C** ISR completion (`0x40007032..0x400070c2`): for each descriptor from the software head, stop while active; under the mask release it and advance the head; after restoring the mask, call `+0x24(len - remaining, buf)`. Error statuses take the same callback.
- **C** Drain `0x400059aa(ep)` (teardown and flush-complete): releases each descriptor, then calls `+0x24(len - remaining, buf)` for status 0 or `+0x28(len, buf)` otherwise, and clears the software heads last.
- **C** Cancellation `0x40005878` calls `+0x28(len, buf)` **before** clearing the status and releasing. **S** Its five callers act only on stock's own descriptors.
- **S** Every callback for this endpoint, and the reset handler, run in the USB interrupt (`0x40006ff4`; configure and deconfigure are reached from the control handler `0x40005ff6`, which only the ISR calls). A task never observes a completion, drain or reset half done.
- **C** Bus reset `0x40006dba` waits for PRIME to clear, flushes every endpoint and waits, clears ENDPTCTRL1–3, rebuilds both pools (clearing every `+0x24`), and clears every software head. It calls nothing back.

**Cache and DMA**

- **C** `CACR = 0xa50ce100` (data cache on, default mode inhibited) and `ACR0 = 0x4007e020` (`0x40000000–0x47ffffff` copyback). The descriptor pool at `0x80000200` is outside ACR0.
- **C** Stock writes its MIDI IN packets straight into a 32-byte ring at `0x4fe3c000`, outside ACR0 and so uncached, and passes that address to DMA. **S** Each transfer is one 4-byte packet (the short-message path passes length 4).
- **C** Elsewhere stock writes cached data and pushes it line by line with `cpushl dc` before a DMA engine reads it.
- **S** The adapter's choice: a cached, 512-aligned `.bss` buffer, written only while idle, pushed line by line outside the mask before submit, and never written while in flight. This needs no alias and no allocation in stock's uncached range.
- **H** Whether the USB controller reads `0x40xxxxxx` addresses as the same SDRAM the CPU sees. Stock only ever hands it `0x4f…` addresses. The fallback is a buffer in an uncached region the base owns.

## What the evidence changed in the adapter

- **No reset hook, no epoch, no reset quarantine.** A reset rebuilds the pool and clears the heads without a callback. Under the mask, a loan is gone when our descriptor is no longer the software head, or no longer carries our completion callback (the allocator clears `+0x24`, so stock reusing the same descriptor — the ABA case — is caught). The adapter then returns to idle and counts the reply as lost. The buffer is free because reset waited for the controller.
- **Drain retires instead of quarantining.** A host that stops reading triggers stock's flush and drain, which release our descriptor before the error callback. The old adapter would have disabled sending for good after the first unplugged editor.
- **Callbacks prove the release.** A callback retires the loan only when our descriptor is on the free head, which is what release-then-callback leaves. The cancellation order (callback first) and any unknown order quarantine instead.
- **Short transfers retire and are counted.** The ISR reports `len - remaining` after releasing, and error statuses share that callback.
- **The adapter fills the descriptor itself**, in stock's layout, so no stock initializer is bound. The token is written last.
- **Admission is stricter:** host polling (`configured == 1`), TXE set, TXS clear, no flush, no PRIME or STAT bit, inactive overlay, empty software head and tail.
- **The receive parser binding is gone.**

## Harness

`tests/run-usb-tx-test.sh` compiles the adapter, refuses any undefined symbol outside `usb-tx-stock.h`, and runs every scenario against a fake stock that follows the orders above. When `m68k-elf-gcc` is installed it also builds the adapter and the OS 1.17 bindings for ColdFire and checks that the bindings reference no symbol at all.

- **Refusals return at once:** a held mutex, stock's open SysEx, each endpoint condition (head, tail, PRIME, STAT, overlay, not configured, configured with another value, TXE clear, stalled, flushing) and each pool condition (empty, misaligned, outside, active head, malformed next, active or short reserve, last descriptor). The try allocator is never entered with an active head.
- **Accepted path:** order lock, mask, submit, restore, unlock. Every cache line of the transfer is pushed after the lock and outside the mask. There is no loop over stock data beyond the reserve. The descriptor carries our buffer, length and both callbacks.
- **Reply lengths 2 to 385 bytes:** packetization checked byte by byte, one 4 KiB page, over-long or malformed messages refused before the lock.
- **Lifetime:** FIFO, immutable buffer in flight, short transfer, a host that stops reading, cancellation, a callback before its release, a reset that drops the loan, the ABA reuse after a reset, a pre-reset callback arriving after the next loan, completion before the loan check, double callbacks, mode-change drain and foreign callbacks.
- **Fuzz:** 200,000 random steps mixing stock states, completions, drains, resets, stock's own transfers and stale callbacks. About 21,000 replies sent, 19,000 completed, 1,900 drained and 40 recovered after resets, with one late cancellation quarantine. Masks, the mutex, cache pushes, the single loan and buffer immutability are checked at every step.

All of it also passes under UBSan and ASan. The 17 mutation controls each remove one guard (cache push, each admission condition, both lost-loan checks, the release proof, the reserve, the unlock order, the SysEx check, the allocator identity check, the submit result, the short and drain retirements, packetizing before the lock, the active check). Each is caught by a scenario.

On ColdFire (`m68k-elf-gcc` 16.2.0, `-mcpu=54455 -Os`) the adapter and its bindings are 1,252 bytes of code and 1,024 bytes of `.bss`.

## Critical section (GO 3)

Static count, accepted path, from the mask to its restore, with the bindings inlined: about 175 adapter instructions (the reserve walk is about 96 of them), plus 23 in the try allocator (no spin) and about 45 in submit's empty-queue path. That is roughly 245 instructions. About 35 of them touch the uncached descriptor pool, the queue head or controller registers. The busy-loan check takes about 30 instructions under its own mask.

- **S** That is shorter than stock's own worst case under the same mask: submit's append path can retry its ATDTW tripwire up to 1,000 times with interrupts masked.
- **H** The time it takes, and the audio deadline it competes with. Instruction counts are not timing.

**Measurement protocol** (for the session that owns the unit, only with the owner's authorization, on a RAM trial):

1. Build a measurement variant whose only extra code reads the DMA timer 0 counter (`0xfc07000c`, which stock reads as a free-running stamp) just before `dt2_stock_irq_mask` and just after `dt2_stock_irq_restore`, and keeps the maximum and a 16-bucket histogram in `.bss`.
2. Calibrate the counter against FRINDEX (`0xfc0b014c`, 125 µs per microframe) over at least one second.
3. Drive sends at the highest rate the caller allows while the unit plays a dense pattern with all tracks, while stock sends SysEx and clock over USB, and with the host connected, disconnected and not reading.
4. Read the counters over the link, report the worst case in microseconds next to the audio block period of the same build, and record the build hash. Pass only if the worst case is a small fraction of the block period. Otherwise stop and coordinate a shared native API.

## Exact-build tests still owed (GO 4)

From the investigation, plus what this evidence added:

- disconnected and non-reading hosts (drain and recovery once the host polls again)
- stock SysEx in flight, MIDI notes and clock at the same time, DIN rejection
- all three USB modes, bus reset and reconnect (lost-loan recovery)
- a host stall (SET_FEATURE halt) and its clear
- replies of 4, 60, 64, 128 and 384 bytes received intact on macOS, Windows and Linux. Stock's transfers on this endpoint appear to be single packets, so a multi-packet transfer with zero-length termination off is **H**.
- whether DMA from the cached buffer arrives intact (see Cache and DMA)

## Shared link

Lukas's DN2 link answers from `send(uint8_t *end)`, acting on at most `PER_TICK` commands each tick (4 on DN2), and receives through `mw_link_rx(msg, len, source)`. This adapter fits under that `send()`: it takes one complete SysEx reply and either sends it or says busy without waiting. A busy result keeps the request in the caller's ring for the next tick, so nothing extra is queued here. The wire format, the identity digest and which code owns the shared client remain with the shared-link owner (#2442, #2443).
