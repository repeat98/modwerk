# Syntakt

Status: **research, core started**. The OS files are understood and rebuilt, modified builds boot (public reports), and the first Modwerk core stage, a boot probe, runs on a unit with OS 1.42 ([record](../../../docs/verification/2026-11-04-syntakt-boot-probe-on-unit.md)). No module can be built for this machine yet. Read [the research report](../../../docs/SYNTAKT_OS_RESEARCH.md) before changing anything here.

## Modwerk stack

The OS 1.42 [resident development base](../../syntakt/core/README.md) builds through `npm run machine:base` and has a [hardware record](../../../docs/verification/2026-11-30-syntakt-base-ram-on-unit.md). Shared hooks, the Modwerk USB link, the loader, base updates, the MCP device tools and the live machine page follow the [machine recipe](../../../docs/MACHINE_RECIPE.md). [GOAL.md](GOAL.md) sets out the order, where each piece stands and how contributors take one.

The [MWT1 private development probe](KEEP.md) runs Trial, Undo, Keep and Clear through the shared loader. A [unit test](../../../docs/verification/2026-12-04-syntakt-module-probe.md) confirmed both Keep and Clear across restarts. The [OS 1.42 +Drive map](KEEP.md#drive-map-for-syntakt-os-142) shows the two Modwerk saved-set slots and the adjacent stock sample area.

## Synfact base integration

GGSM (GSM1980) develops Synfact for OS 1.42. The first integration reads its loader status on a Syntakt that **already runs Synfact**. Connect one Syntakt over USB MIDI, close other transfer clients, then run:

```sh
npm run device -- status --machine syntakt
```

This opens the fixed `/mod-status` object and reports whether a bank is active, its machine count and any loader error. Newer records also give the bank contract, trial slot and rollback flag. For the same read through the developer MCP, start it with `--syntakt-midi` and call `device_status` with `{"machine":"syntakt"}`.

CLI reports on hardware cover an active seven-machine bank with experimental Synfact 2.6.1 on OS 1.42 and the expected request refusal from a second unit running stock 1.42. [Synfact report](https://github.com/repeat98/modwerk/pull/1922#issuecomment-7104012258) · [Stock report](https://github.com/repeat98/modwerk/pull/1922#issuecomment-7133768696)

The reference for this port is [Synfact core 2.4.0](https://github.com/GSM1980/synfact-dev/tree/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st). Its 64 KiB resident MAIN area holds the base. Optional banks have a MAIN allocation and can send an AUDIO engine to the second CPU. Upstream stages banks in two +Drive slots and automatically confirms a successful startup. Modwerk's trial must run in RAM until the player chooses Keep. See the [upstream bank format](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/SMZ4.md) and [storage and status record](https://github.com/GSM1980/synfact-dev/blob/48e870a19a8bcc857b3a72ee6d5a263dc7c09bcc/mods/core-st/STORAGE.md).

To check the first four Synfact UI hooks against your own official 1.42 file, add `--synfact` to the [probe build](#build). It verifies each stock SHA-256 and ColdFire instruction boundary and records the four sites in `boot-probes.json`. The output firmware runs the existing Modwerk boot probe. The tick, draw, key and encoder sites are candidates for the resident port.

The [local Modwerk base](../../syntakt/core/README.md) follows Synfact's 64 KiB MAIN reservation and its fix for full stock sample memory. The [hardware record](../../../docs/verification/2026-11-30-syntakt-base-ram-on-unit.md) covers boot, playback, memory retention and recovery. Review authorship and licence file by file before importing any of GGSM’s source. Qualify +Drive persistence on a backed-up unit under storage pressure and after stock restore before enabling writes.

## Platform

The Syntakt uses the `elemod` platform ([platform decision](../../../docs/SYNTAKT_OS_RESEARCH.md#8-platform-decision-brief)): the same `ELE3` container and SysEx transport as the Digitakt, the main OS as section 3 at 0x40000400 staged at 0x40200000, the same guarded-site linker. What differs: the appended tail lies inside the memory the OS zeroes at reset, so the core's hook is the BSS-clear entry rather than a main-initialisation call; the machine has a second ColdFire, two FPGAs and a UI MCU whose images stay byte-identical in every build.

Supported releases (file and image hashes in `sdk/syntakt/core/stock-map.json`): 1.40 (the analysed file) and 1.42. 1.40A and 1.41 are relinked builds (research report §5.1) that match no release and are refused until analysed.

## Core interface

Interface 0.1 ([sdk/syntakt/core/interface.json](../../syntakt/core/interface.json)): no events, tables, exports or claims yet. The hook sites a later interface would use are inventoried in the report, with the UI/audio/project sites still unknown.

The [USB link preflight](LINK.md) checks the SysEx receive and UI tick candidates and reproduces the OS 1.42 USB transmit waits offline.

## Memory areas and budgets

| Area | Range | Budget | Notes |
| --- | --- | --- | --- |
| Fast SRAM tail | 0x8000733c–0x80008000 | 3,268 bytes | Proven free in both releases. Zeroed at every reset; the core writes its 16-byte signature at its start. |
| Boot stub space | appended to the main OS, up to 16 KB | 2,256 bytes of image fill exist, but the stub lives in the appended tail | Inside the BSS-clear range: valid only until the clear, which the hook runs before. |
| Resident MAIN base (1.42) | 0x46000000–0x46010000 | 64 KiB | Development build. Stock samples stream to AUDIO in bounded pages so the MAIN aggregate cannot overwrite this window. |
| In-place depack margin | — | 16,679 bytes (1.42) and 84,063 bytes (1.40) on the probe builds; 96,357 and 160,989 on the stock files | The repository packer compresses section 3 better than Elektron's, which narrows the margin. Every build is checked exactly; a tail that compresses badly consumes it. |
| Container | — | 2 MB | The in-OS upgrade receive buffer; it also keeps the flash end at 0x280000, below the unit's calibration record at 0x300000. 67,760 bytes of stored growth remain on 1.42, 204,864 on 1.40. |

## Build

```sh
node scripts/verify-syntakt-core-probe.mjs --out /tmp/syntakt-probe --firmware ~/path/Syntakt_OS1.42.syx
```

Links the boot probe into the owner's stock file, checks every stock write, verifies the container and writes the `.syx` and a JSON record locally. To build the resident development base or relink its package from the command line, see [Syntakt base](../../syntakt/core/README.md). Browser and module builds are pending.

## Flash and recover

Flash with Elektron Transfer over USB (MIDI IN and OUT set to the Syntakt, drop the `.syx`, confirm on the unit). To recover a unit that does not boot: hold FUNC while powering on, press TRIG 4 (OS UPGRADE) and send the stock `.syx` from Transfer's legacy OS-upgrade page over MIDI DIN; USB does not work there. Public reports (Synthack-OS) describe this path, and it recovered a unit on OS 1.42 through a generic USB-to-MIDI cable ([record](../../../docs/verification/2026-11-04-syntakt-boot-probe-on-unit.md)). Keep the stock file and a DIN interface ready before flashing any build.

Never send a Syntakt a container that hasn't passed the builder's size check. The OS upgrade (Transfer or the startup menu) checks only checksums: it copies the image into a 2 MB RAM buffer without checking that it fits, then erases and programs the NOR from 0x80000 for as many bytes as the image says it has. The same NOR holds the unit's own analog calibration record at 0x300000, so an image longer than 0x280000 bytes would erase it, and no other unit's backup restores it. The builder caps the container at 2 MB (flash end 0x280000), and `src/engine/elektron/syntakt.test.ts` keeps the limit below 0x300000. This was traced in the receiver's code, not tried on a unit.

## Credits

The container and transport were first documented by [elektron-firmware-tool](https://github.com/mischa85/elektron-firmware-tool) (Marcel Bierling, MIT). [Synthack-OS](https://github.com/Angelo-politek/Synthack-OS) (MIT) published the 1.41 memory map, the decompression limit, the recovery path and the hardware observation that runtime page writes reach the memory above the BSS. The [digiemu Syntakt port](https://github.com/irpina/digiemu/pull/33) identified the MCF5441x, the second ColdFire and the section roles. Modwerk's research re-derived every address and guard from the owner's own files; no code from these projects is included.
