# Syntakt base

The development base for official OS 1.42 reserves **64 KiB of MAIN DDR** at
`0x46000000–0x46010000` (end exclusive). The boot copier moves the linked image
into that window before stock clears MAIN BSS. The linker charges resident
code, data and BSS against the same 64 KiB.

The stock aggregate could grow to 30,720,256 bytes with 64 five-second
samples and overwrite the resident base. Following [Synfact 2.0.1][synfact],
the base reads the 64 slot headers and constructs each 2 KiB page on demand.
The existing sender and AUDIO parser see the same slot counts, PCM and page
indices. MAIN uses one resident page and up to 2,560 bytes of temporary heap
scratch, freed after the final mailbox copy. Missing or oversized slots
contribute zero frames. Failed PCM reads send silence for the affected span.

Build from your own official OS 1.42 with the shared machine command:

```sh
npm run machine:base -- syntakt --dev --stock /path/Syntakt_OS1.42.syx --out /private/new-build-dir
```

The new directory must be outside Git. It receives the base SysEx, the
verification report and a development `.elemod` with guarded site declarations.
The shared test image command can relink that package, with the same checks:

```sh
node scripts/link-image.mjs --stock /path/Syntakt_OS1.42.syx --version MWB1 --out /private/test.syx --elemod /private/new-build-dir/modwerk-base-syntakt-dev-<id>.elemod
```

The source build uses the ColdFire GCC toolchain (`MODWERK_CROSS` defaults to
`m68k-elf-`). Add `--verify-stream` with Python and Unicorn installed to
exercise the boot copier, native sender and AUDIO parser, including the
full 64-slot case. The output directory holds the local SysEx and its
verification report. The [MWB1 report](../../../docs/verification/2026-11-30-syntakt-base-ram-on-unit.md) records the first unit run.

```sh
node scripts/verify-syntakt-base.mjs --firmware /path/Syntakt_OS1.42.syx --out .local/syntakt-base --verify-stream
```

[synfact]: https://github.com/GSM1980/synfact-dev/blob/b6406a52b19f5b438bf6dc18d3480503c55585c7/docs/STOCK-SAMPLE-CORE-OVERLAP.md

## MWT1 module probe

Build the private loader and +Drive probe from the same official OS 1.42 file:

```sh
node scripts/verify-syntakt-base.mjs --firmware /path/Syntakt_OS1.42.syx --out /private/syntakt-mwt1 --module-probe --verify-stream --elemod
```

The output includes the MWT1 SysEx, the pinned tick package, its optional development Elemod and a JSON report. The linked-image verifier exercises USB commands and uses simulated +Drive sectors. [Qualification record and unit test](../../machines/syntakt/KEEP.md#testing-mwt1-on-a-unit)

## MAIN events

The private OS 1.42 build uses the same MWRM Trial and Undo path as MWT1.
The [pinned Synfact hooks](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/mod.json)
identify the five stock sites. Modwerk's trampolines call the shared runtime
loader's live hooks. All callbacks run in the stock UI task with borrowed
native arguments that are valid only during the call.

The [MAIN hook registry](../../machines/syntakt/HOOKS.md) lists the MWRM indices,
prototypes, stock sites and dispatch order. Modules include
[`modwerk_events.h`](../../machines/syntakt/include/modwerk_events.h) for the C
function types and hook numbers. Run
`node sdk/machines/syntakt/events.mjs --write` after editing the registry.

`api` is a pointer to the [shared runtime API](../../runtime/loader/modwerk_module.h). The base inserts the SETTINGS row during the stock menu's construction, including during initialization before a module loads. It keeps base-resident callbacks and dispatches to the current subscribers on selection. With an empty subscriber list, the row is inert.

The [machine profile](../../machines/syntakt/machine.json) gives the MWH5
module pool, image-plus-BSS limit, upload staging capacity and runtime slot
count. The development builder reads these limits when it compiles MWH5.
The image still admits only the pinned probe by package SHA-256. The private
[MWP2 Panel Activity build](../modules/_development/panel-activity/README.md)
uses the 320-byte per-module budget from the profile and shares the MWH5 draw hook.

MWH5 delivers the bitmap first to the draw callback and requests a stock redraw
when the last tick subscriber leaves after Undo or Clear. The historical MWH4 probe forwards the controller first. Add
`--reproduce-mwh3` or `--reproduce-mwh4` to reproduce either hardware record.

```sh
node scripts/verify-syntakt-base.mjs --firmware /path/Syntakt_OS1.42.syx --out .local/mwh5 --main-hooks --verify-stream --elemod
node scripts/syntakt-module-probe.ts try-ui .local/mwh5
```

Install the private MWH5 SysEx using the [stock USB upgrade and recovery procedure](../../machines/syntakt/README.md#flash-and-recover). Before starting the probe, open SETTINGS, scroll down past SYSTEM to MODWERK, then back up. Close Transfer and stop playback for the Trial. During the 20-second window, make the screen redraw, press a key, turn an encoder, then open SETTINGS and select MODWERK. Expect all five flags to be true. `settingsBuilt` records native row insertion and `settingsSelected` records the probe's selection callback. The command undoes the Trial before reporting missing flags. After Undo, reopen SETTINGS, check that selecting MODWERK is inert, then play a pattern and check that audio is normal.

## Standalone boot probe

The [OS research](../../../docs/SYNTAKT_OS_RESEARCH.md) also produced a standalone boot probe for 1.40 and 1.42. It checks entry into Modwerk code and writes a signature into SRAM.

**Status:** boot-probe stage, interface 0.1. Not qualified on hardware. The owner's unit has not run it; the recovery path (FUNC + TRIG 4, DIN) is untested there.

## Files

| File | Content |
| --- | --- |
| [interface.json](interface.json) | The private MAIN build's event interface and the resident memory areas. |
| [probe.json](probe.json) | The boot hook per supported release: address, displaced length, SHA-256 of the stock bytes, continuation. The stack-top word is recorded as a candidate data site and is not used. |
| [stock-map.json](stock-map.json) | What the linker and the stock-write checker refuse to touch: per-release image extents, the SRAM initialisation data, the heap descriptor, the SysEx tables, the reset chain and the vector filler; the proven-free area and the two unproven SDRAM candidates; the tail budget. |
| [boot.s](boot.s) | The probe's own code. Its assembled bytes are `SYNTAKT_BOOT_STUB` in `src/engine/elektron/syntakt.ts`. |

Everything in these files is an address, a length, a hash or a note. No firmware byte, code or table of the OS is kept here.

## What the probe does

At the BSS-clear entry the stock OS has already copied its SRAM image and has not yet zeroed its BSS. The planted `jmp` enters the stub, which replays the two displaced instructions, writes a 16-byte signature (`MWSK`, version, length, 0) into the reserved SRAM tail and jumps back to stock. The signature is the only observable effect: an emulator or a debugger can read 0x8000733c after boot to see that the hook ran. The stub itself sits in the appended tail of the main OS, inside the memory the OS zeroes next, so it runs exactly once and nothing may return to it.

## Memory

| Area | Range | Size | Verdict | Use |
| --- | --- | --- | --- | --- |
| `sram-tail` | 0x8000733c–0x80008000 | 3,268 bytes | proven free in 1.40 and 1.42: no reference in either image, zero after the reset copy, no allocator or DMA ring reaches it | the core's fast data; re-zeroed at every reset |
| SDRAM for mods | none | — | not proven; see the two candidates in `stock-map.json` and §3 of the report | the linker refuses every mod with `.run`, `.bss` or `.fast` sections |

## Rules the build enforces

- The linker profile (`SYNTAKT_DEVICE`) binds the two researched releases by file and image hash, offers only `sram-tail`, and protects the image header, the reset chain (except the hook), the vector filler and, per release, the SRAM initialisation data, the heap descriptor and the SysEx tables.
- The stock-write checker (`src/engine/elektron/stock-writes.ts`) compares the linked image with stock and refuses any changed byte outside a declared, guard-verified site, overlapping or unguarded sites, sites inside protected ranges, code sites that are not whole instructions or that become PC-relative, a tail over 16 KB, and a tail without the hook that moves it before the clear.
- The container writer keeps every section but the main OS byte-identical and refuses a build whose in-place depack would overrun or whose container exceeds the 2 MB receive-buffer bound (`ELE3_DEVICES.syntakt`).
- The profile is not yet in the shared `LINK_DEVICES` table (owner review), so no builder or CI job picks it up.

## Build and check locally

```sh
node scripts/verify-syntakt-core-probe.mjs --out /tmp/syntakt-probe --firmware ~/path/Syntakt_OS1.42.syx
```

It links the probe into the owner's stock file, runs the checker, rebuilds the container and writes the `.syx` with a JSON record of hashes, layout, margins and the checker's report. The record carries no firmware bytes; the `.syx` stays on the developer's computer. Results of the owner's runs are in [docs/VERIFICATION.md](../../../docs/VERIFICATION.md).

## Open decisions (owner)

1. Register the Syntakt in the shared linker and container tables.
2. Choose and qualify an SDRAM region for mods: the SP-relocated top window (a 4-byte data patch at 0x400004f4) or a heap block taken at initialisation.
3. Accept the 2 MB container bound as the flash limit until the flash geometry is read from a unit.
4. Keep the analysed 1.40 file as a supported release beside 1.40A (surveyed at container level only, [research report §5.1](../../../docs/SYNTAKT_OS_RESEARCH.md)) or drop it.
