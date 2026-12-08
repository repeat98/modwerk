# Bounded USB MIDI reply path (#2524)

`usb-tx.c` is the transmit adapter from the [bounded-transmit investigation](../../../../../docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md): try-lock, idle endpoint only, one descriptor loan through stock's try allocator, one immutable reply buffer pushed out of the data cache, and quarantine wherever stock leaves the recorded model. `usb-tx-os117.c` implements its bindings for OS 1.17 from addresses and offsets alone.

**Nothing here is linked into the release base.** No `base.json` source names these files and native transmit stays off (`runtimeReady=false`). On 4 December a private measurement build linked the adapter behind a development link (IDENT and ECHO only) and ran on a Digitakt II; that link is not part of this pull request.

## Review answers (#2571)

| Question | Answer | Evidence |
| --- | --- | --- |
| Is the cached buffer DMA-safe? | **Yes on the measured loads.** Keep the cached buffer with its line pushes | Stock maps `0x40000000–0x47ffffff` copyback, so a missed push would hand USB stale bytes. 90 byte-exact ECHOs on a unit, 48 of them with a fresh pattern each (39 to 311 bytes), stopped and playing, in all three USB modes and after a replug. Not yet observed: a loan outstanding across a bus reset |
| Do callbacks only run in the USB interrupt? | **No.** The quarantine stays | **C** Stock's periodic worker task drains endpoints: `0x40006d98` registers `0x4000713e` through `0x40002aa4`, the task at `0x40002a46` runs that list, and `0x400071b2` calls the drain `0x400059aa` with no mask. The drain calls back before it clears the heads |
| Do the allocator and submit keep the caller's level? | **Yes.** | **C** The allocator saves SR in `d0` at `0x40005764` and restores it at `0x4000577a`; submit saves it in `d3` at `0x40005af4` and restores it at `0x40005bd0`; its refusal at `0x40005aa0` returns before the mask. Largest measured sender section on a unit: 8.44 µs (141 samples) |

What the adapter does with these answers:

- **Native policy (ColdFire).** Every callback masks interrupts and rechecks the loan. A loan retires only when its descriptor is released, back on the free head with our callback, inactive, and the endpoint is idle with empty software heads. Anything else (reset, drain from the worker task, reuse, callback before release) quarantines the buffer until a reboot. A completion that lands between the sender's state read and its mask is rechecked under the mask.
- **Model recovery** (`-DDT2_TX_MODEL_RECOVERY`) keeps the automatic retire-and-recover policy for host fault injection only; it refuses to compile for ColdFire.
- **Task context.** The sender must run in a task, since the MIDI mutex belongs to the task that takes it. OS 1.17 creates the UI task `0x40966ee8` (entry `0x400337ba`, priority 6, 160 KiB stack at `0x4096775c`), which reaches the tick routine through `0x4003398a`. A linked sender checks that task, its stack range and level 0 before it sends.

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
- **C** Bus reset `0x40006dba` waits for PRIME to clear, flushes every endpoint and waits, clears ENDPTCTRL1–3, rebuilds both pools (clearing every `+0x24`), and clears every software head. It calls nothing back.

**Cache and DMA**

- **C** `CACR = 0xa50ce100` (data cache on, default mode inhibited) and `ACR0 = 0x4007e020` (`0x40000000–0x47ffffff` copyback). The descriptor pool at `0x80000200` is outside ACR0.
- **C** Stock writes its MIDI IN packets straight into a 32-byte ring at `0x4fe3c000`, outside ACR0 and so uncached, and passes that address to DMA. **S** Each transfer is one 4-byte packet (the short-message path passes length 4).
- **C** Elsewhere stock writes cached data and pushes it line by line with `cpushl dc` before a DMA engine reads it.
- **S** The adapter's choice: a cached, 512-aligned `.bss` buffer, written only while idle, pushed line by line outside the mask before submit, and never written while in flight. This needs no alias and no allocation in stock's uncached range.
- **Unit** The USB controller reads the pushed `0x47f0de00` buffer as the CPU wrote it (see Review answers). The fallback, a buffer in an uncached region the base owns, is not needed for the measured loads.

## Host harness, including the historical recovery model

`tests/run-usb-tx-test.sh` compiles the adapter, refuses any undefined symbol outside `usb-tx-stock.h`, and runs every scenario against a fake stock that follows the orders above. When `m68k-elf-gcc` is installed it also builds the adapter and the OS 1.17 bindings for ColdFire and checks that the bindings reference no symbol at all.

- **Refusals return at once:** a held mutex, stock's open SysEx, each endpoint condition (head, tail, PRIME, STAT, overlay, not configured, configured with another value, TXE clear, stalled, flushing) and each pool condition (empty, misaligned, outside, active head, malformed next, active or short reserve, last descriptor). The try allocator is never entered with an active head.
- **Accepted path:** order lock, mask, submit, restore, unlock. Every cache line of the transfer is pushed after the lock and outside the mask. There is no loop over stock data beyond the reserve. The descriptor carries our buffer, length and both callbacks.
- **Reply lengths 2 to 385 bytes:** packetization checked byte by byte, one 4 KiB page, over-long or malformed messages refused before the lock.
- **Lifetime:** FIFO, immutable buffer in flight, short transfer, a host that stops reading, cancellation, a callback before its release, a reset that drops the loan, the ABA reuse after a reset, a pre-reset callback arriving after the next loan, completion before the loan check, double callbacks, mode-change drain and foreign callbacks.
- **Fuzz:** 200,000 random steps mixing stock states, completions, drains, resets, cancellations, stock's own transfers and stale and late callbacks. About 21,600 replies sent, 19,500 completed, 2,000 drained, 41 lost to resets and 85 released after a callback came first, with no quarantine. Masks, the mutex, cache pushes, the single loan, one ending per loan and buffer immutability are checked at every step.

The historical recovery model drives the broad fault/fuzz scenarios above; it is not the native policy. The
native runner additionally executes `usb-tx-native-policy.c`: 120 event orders at eight lengths (960 traces,
4,800 event boundaries), requiring terminal quarantine after pending-loan reset/drain/cancel and no buffer
rewrite across reconnect or late callbacks, followed by 200 clean completion/error cycles. These are host
stock fakes, not measurements of DMA coherency, USB token ordering, interrupt timing or reset on a unit.

Both policies also pass under UBSan and ASan (`CFLAGS='-fsanitize=address,undefined'`). `tests/usb-tx-mutations.py` holds 18 mutation controls, each removing one guard (cache push, each admission condition, both lost-loan checks, the release proof, the reserve, the unlock order, the SysEx check, the allocator identity check, the submit result, the short and drain retirements, packetizing before the lock, the active check, the recheck under the mask). Each must fail a named assertion. `scripts/dt2-link-preflight.test.mjs` runs the harness and the mutations in `npm run check`.

On ColdFire (`m68k-elf-gcc` 16.2.0, `-mcpu=54455 -Os`) the adapter, its timing counters and its bindings are 1,614 bytes of code and 1,024 bytes of `.bss`.

## Critical section (GO 3)

Static count, accepted path, from the mask to its restore, with the bindings inlined: about 175 adapter instructions (the reserve walk is about 96 of them), plus 23 in the try allocator (no spin) and about 45 in submit's empty-queue path. That is roughly 245 instructions. About 35 of them touch the uncached descriptor pool, the queue head or controller registers. The busy-loan check takes about 30 instructions under its own mask.

- **S** That is shorter than stock's own worst case under the same mask: submit's append path can retry its ATDTW tripwire up to 1,000 times with interrupts masked.
- **Unit** On ColdFire the adapter brackets the section with DMA timer 0. The measurement build saw at most 1,114 ticks over 141 sends, 8.44 µs at 131.998 ticks/µs (calibrated against FRINDEX), interrupts at either edge included. The audio deadline it competes with is still unmeasured.

**Measurement protocol** (for the session that owns the unit, only with the owner's authorization, on a RAM trial):

1. Build a measurement variant whose only extra code reads the DMA timer 0 counter (`0xfc07000c`, which stock reads as a free-running stamp) just before `dt2_stock_irq_mask` and just after `dt2_stock_irq_restore`, and keeps the maximum and a 16-bucket histogram in `.bss`.
2. Calibrate the counter against FRINDEX (`0xfc0b014c`, 125 µs per microframe) over at least one second.
3. Drive sends at the highest rate the caller allows while the unit plays a dense pattern with all tracks, while stock sends SysEx and clock over USB, and with the host connected, disconnected and not reading.
4. Read the counters over the link, report the worst case in microseconds next to the audio block period of the same build, and record the build hash. Pass only if the worst case is a small fraction of the block period. Otherwise stop and coordinate a shared native API.

## Exact-build tests still owed (GO 4)

The 4 December measurement build covered all three USB modes, idle mode changes, a replug, stopped and playing, and ECHOs of 39 to 311 bytes from macOS. Still owed:

- disconnected and non-reading hosts (drain and recovery once the host polls again)
- stock SysEx in flight, MIDI notes and clock at the same time, DIN rejection
- all three USB modes, bus reset and reconnect (lost-loan recovery)
- a host stall (SET_FEATURE halt) and its clear
- replies of 4, 60, 64, 128 and 384 bytes received intact on macOS, Windows and Linux. Stock's transfers on this endpoint appear to be single packets, so a multi-packet transfer with zero-length termination off is **H**.
- a bus reset with a reply still in flight, observed on the bus (the quarantine path)

## Shared link

Lukas's DN2 link answers from `send(uint8_t *end)`, acting on at most `PER_TICK` commands each tick (4 on DN2), and receives through `mw_link_rx(msg, len, source)`. This adapter fits under that `send()`: it takes one complete SysEx reply and either sends it or says busy without waiting. A busy result keeps the request in the caller's ring for the next tick, so nothing extra is queued here. The wire format, the identity digest and which code owns the shared client remain with the shared-link owner (#2442, #2443).

## Receive (`usb-rx.c`, `usb-rx-os117.s`)

The receive half is the binding only, so the shared link (#2442) plugs in unchanged. `usb-rx-os117.s` takes stock's SysEx router at `0x4011ffda` (guard "SysEx router candidate"), the same entry that carried IDENT and ECHO on a unit in the private LKD1 and QU41 builds. `dt2_rx_admit` hands `F0 7D 'MWL'` from USB to `mw_link_rx(msg, len, source)`, the Digitone II's receive seam, and stock skips it. Anything else, including link headers from any other source, goes on to stock and is counted.

- **Source tags:** 2 is USB MIDI, seen on a unit in USB MIDI mode and Audio/MIDI mode (PID 0x102b, 4 December, #2641). Overbridge and DIN have not been seen, so they are not served yet. `sources_refused` records their tags on the next run.
- **Checks:** `run-usb-rx-test.sh` runs the host scenarios. It also requires the shim's two replayed instructions to hash to the router guard (no stock bytes), and both objects to reach only `mw_link_rx` and the resume address.
- **Still owed:** a linked build on a unit with the other two USB modes and DIN, and the link's own storage and dispatch from #2442.
