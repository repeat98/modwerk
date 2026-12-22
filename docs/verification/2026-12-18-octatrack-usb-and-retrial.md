# Octatrack USB and effect trials, 18 December 2026

The candidate keeps long MIDI bursts in order, exposes USB Audio's terminals first and restores a dry effect slot on a second trial in host tests. No physical Octatrack or USB host has run the candidate. The owner needs to run the full base procedure before release.

The [USB Disk follow-up](#usb-disk-follow-up) supersedes the first beta build. **Hold release. Undo did not restore the 77-module set to its empty starting state in two emulator trials.** Earlier results below belong to their original builds.

## Builds

OS 1.40C. The reference is the published 0.8.7 release. The first development build is `9f0024f0c`. Both development builds include the stream channel, packaged USB Audio and development commands. They omit sample editing and the base-bound controller rows. The 0.8.8 candidate in `822940db1` includes the release configuration. It is still a draft.

| Build | Configuration SHA-256 | MAIN SHA-256 | Packed image SHA-256 |
| --- | --- | --- | --- |
| 0.8.7 | `34f819c183bcb9deb68e3e77f3b2529ccee413d7df051969bc8808ec9e8d4d6c` | `7bb2efad74da568f56f66d361fc83e78781a84e845795b51641341d06e60ef8a` | `96b6a12fb5f7b63a6d9b56e0f61455f01196452aad8bf4b4d8b629f501dcda91` |
| Development | `7b953420c4c08ce3edbd3cfc55da5cd46948ec6050ac093738a0096317ba5dd8` | `2af111f2bdc990eac0881c3f5905e34629bb5aff56476d15eb440bd68c0d6bfe` | `b27a294b9c4f6888acbc246a8f80b633c69995c6f43b9d2ed56adc652f7faef0` |
| 0.8.8 development twin | `747d503e4fb6f265bc1ae51003d2070b3ea2f090fdcb65fd24ff94868f89380a` | `d5b4e4897e81197ec38da57655038915a49828720f755741ba8d805cbd162371` | `5cec93bf3f714a1be0f51ea126933a9ecdd77c6f1d8c38c99ddf8f1fc563990f` |
| 0.8.8 beta candidate | `fb6dca3e03ac01a50c9cbf2c66b3cf4315fc56d343f1ab6495c04a8ed525d9d2` | `0dadf51b5d740a552b065f353a431387b251530ded15c45d72598218a0166c24` | `2b7d89a23eb779e928c31a5ff453f4bce56e8f11acd195253a1b928a4275d4f9` |

The first private package SHA-256 is `a72ddddc3402d58f11b1deedd97978ffb73f87d4dbf13774f9357221896051c1`. Its 356 sites linked without overlap. The packed image is 842,316 bytes. The 0.8.8 development twin package is `42705fb9dc70a1c77acc2e74f62ced39d1a691635353c8e0d60e9d05e2702b57`.

The candidate package is `b9052bf0635f2834ba4c7f3063181488418bb6d3585d6bdf3543dba967fe44fd`. The browser builder and native builder produced identical files, including the 16-byte header. The bootloader copy matched. All five base-dependent packages rebuilt byte for byte in the isolated compiler. Only Recorder Loop Fix needed different bytes from the previous release. The other four needed their base identity updated.

```text
Octatrack base 0.8.8: 850,852 of 851,712 container bytes, 860 free; +704 since 0.8.7 (largest layout off; MAIN 1,365,238 of 1,572,864)
```

## Changes and evidence

- [#1284](https://github.com/repeat98/modwerk/issues/1284). The base assembles one bounded EP2 receive path with a single completion snapshot. A completion arriving after the snapshot remains pending. The transmit queue reserves one slot for the encoder and up to 15 waiting slots of 255 bytes. A send that exceeds the remaining capacity is dropped whole and counted. A short message stays together. A long SysEx starts in a fresh slot. The two imported assembly files stay unchanged.
- [#2607](https://github.com/repeat98/modwerk/issues/2607). [Linux 6.1 keeps the first control interface](https://github.com/torvalds/linux/blob/v6.1/sound/usb/card.c#L804-L810). The original configuration presented interface 2 with no terminal 18. The off-bus slot writer now puts the entire UAC2 association before MIDI. USB Audio still answers at 4/5/6 and MIDI stays at 2/3. Each [association stays contiguous](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/usb-interface-association-descriptor). The package builder still extracts the original suffix. Even comments in the generated SDK header are part of the published USB Audio recipe's input hash.
- [#2550](https://github.com/repeat98/modwerk/issues/2550). Undo cleared the live handle while the working Part still named it. The host regression failed three times before the change. The base now remembers which module Undo took off each slot. On a fresh install it restores only an empty compatible slot that the active working Part still gives that effect. The normal manager handles binding. The Part and stored parameters stay untouched.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| MIDI burst, wrap and overflow | Splitting a short message can change its data | ColdFire sender and receiver in Unicorn, four bursts of 900 notes, overflow and reset | Pass |
| SysEx event boundaries | Short final events can be lost | Private 1.40C encoder and simulated USB registers, ten lengths from 254 to 3,825 bytes and 900 notes | Pass, payloads matched byte for byte |
| Late OUT, simultaneous IN and OUT | A second acknowledgement could lose the next packet | Inject 128 notes just after the read, leave EP3 bits pending, verify the re-prime | Pass |
| Profile changes and Undo | An overlapping move could damage an interface or leave stale descriptors | Sanitized C host run, all six layouts, input off, AB, CD and ABCD, both speeds and both descriptor types | Pass, 96 configurations and 24 exact MIDI-only restores |
| Linked USB Audio | Development slots could differ from runtime slots | Check the first control's terminal and clock links in all 24 linked slots | Pass |
| Repeat an effect trial | Stale slot state could override a new choice | Host switch and map, three Undo/reinstall cycles, both FX slots, replacement, NONE, inactive and saved Parts | Pass |
| Real hosts and MIDI timing | Scheduling and interface enumeration depend on the host | Long dumps, incoming notes with audio streaming, DIN clock, DISK MODE, unplug and reconnect, Linux with the old driver, Windows and macOS | Not run, no Octatrack |
| Playback and persistence | A visible effect may still be silent or drop frames | Repeat [the trial](../OCTATRACK_MODULE_EDGE_CASES.md) on an MKI and MKII, listen to MAIN and CUE, check Part changes, large set, soak, price, Undo and restore | Not run, no Octatrack |

## Input-off channel count

For [#2890](https://github.com/repeat98/modwerk/issues/2890), run the host slot writer from `test_usb_audio_order.py` without Undo between changes. Read both the input terminal and AudioStreaming channel count on interface 5. TRACKS → MAIN → TRACKS → MAIN → TRACKS POST → MAIN gave 16 → 2 → 16 → 2 → 16 → 2 at high speed. At full speed all six read 2. Both configuration descriptor types agreed. Windows 11 enumeration, VB Audio Matrix and a live disconnect remain untested.

## Procedure

Run `npm run test:procedure -- --base --package src/engine/assets/octatrack-base.elemod --no-unit --emulator <ot_emu> --twin <development folder>` with a matching twin. Use the private package for a development-only run.

The first development run passed steps 1–4 with 1,222 SDK cases executed and 68 skipped, including 11 for missing tools. Step 5 read the base identity, then timed out waiting for the HELLO acknowledgement. A separate attempt with the unchanged 0.8.7 twin `04ff9c35` hit the same timeout. The emulator results leave the USB trial and effect sound unverified.

For the 0.8.8 candidate at `d1ec70675293`, the same steps 1–4 passed with 1,227 SDK cases executed and 68 skipped. Step 5 identified twin `747d503e` and timed out on the first HELLO. A retry with a disposable card also timed out. A separate attempt mounting the project timed out during emulator boot. The release dry run reproduced the candidate file digest and size of 850,868 bytes without uploading it.

Steps 6–12 and release qualification remain with the owner on the exact candidate. The emulator alone cannot establish USB timing, audio quality or persistence.

## USB Disk follow-up

The earlier reset check left a gap. A host can issue SET_CONFIGURATION(1) twice with no bus reset in between. In the emulator, leave a TEST UNIT READY status unread on EP1 IN, repeat that request, then send another tagged command. Both 0.8.7 and the first beta returned the previous tag (`0x100b` in place of `0x100c`) from slot 15. Both passed the bus-reset control. The first beta also retained slot 4 on a repeat. Selecting 0 then 1 cleared slot 4 but left slot 15 active. This reproduces a stale reply under a deliberately injected sequence. No host capture connects it to a freeze on a unit.

The existing configuration hook now calls the same bounded EP1 IN cleanup as bus reset, preserving the caller's registers. It leaves EP1 OUT alone. The new Unicorn case in `sdk/tests/test_usb_midi_transport.py` checks the call order, scratch registers, stack and MIDI completion acknowledgement. The host test in `test_recipe.py` exercises the slot cleanup itself.

| OS 1.40C build | Configuration SHA-256 | MAIN SHA-256 | Packed image SHA-256 |
| --- | --- | --- | --- |
| 0.8.8 beta | `5a1e5ee5e232446ab216e719654bc958dabfe7c56cfb0103eac25a8e00a5a699` | `6fce95248b191c8417b2814a28cee72ff6f90ce5168c7518cd883911aa1b0bcd` | `8d2ef77e3deadb88fd6e5ef497d719d6186d28eab3455768fa4511c659cc7090` |
| Development twin | `bb5660bca3d52403d5ff75fef28e3783026c0c85d8a1d8ae2c70f297929da4a4` | `39739a4e82dbb8af1b71b2e4f263e0b76daa4ae42b4405f0337da3e0c129cc96` | `c96f9d1844871b0aa5325e8be709627d5eacda8f8a5918586285959fc3a22766` |

The beta package SHA-256 is `3dfc5fc4e5d06ab8f5d51deeee7efcd74b3ba560d590c34045df56bf87a4e952`. Native and browser builds matched, including the bootloader. The container uses 850,784 of 851,712 bytes, leaving 928 free. The local publication dry run produced the same digest and 850,800 bytes with the header. Nothing was uploaded.

On the beta MAIN, repeat three ways with a fresh emulator for each path. Select 1 again, select 0 then 1, or reset the bus and enumerate. In each path all slots 4–15 cleared and the next 24 status tags per slot matched. All 40 seeded mixed rounds per path passed with TEST UNIT READY, INQUIRY and REQUEST SENSE. Only the reset control entered the full Modwerk reset handler. The workload builds on xynta's [reset report](https://github.com/sambanks/octabam/issues/1307) and [Octabam's configuration work](https://github.com/sambanks/octabam/pull/1356).

I ran the tagged regression again with both older builds. Both passed the fast cleanup contract and then failed on the first new reply in slot 4 (received 12, expected 13). A passing helper test alone cannot qualify a new caller. On the fixed beta the three paths passed. Five base-bound packages rebuilt identically. All 35 browser build and release checks and 40 focused SDK tests passed, including the register test under Unicorn.

The private MKII emulator used Octabam `d8264fd8` with the Modwerk idle and phase adapters. Its executable SHA-256 was `04285f4a08997088243c5b3aa5fd826c7a9364f2a9704c3e0816b1350b79a8fe`. In three 120 ms DSP lockstep windows, idle, after MIDI Start and after Stop, it measured 330, 331 and 330 complete frames respectively. Skip, shed and late-over counters did not advance. MAIN and CUE were silent throughout. This exercises the instrumentation only.

### Procedure on the replacement build

The first attempt used Rust 1.86 and stopped in the unrelated Selache build. With Rust 1.98.1, steps 1–4 passed. The SDK ran 1,227 cases and skipped 69. Its Python skipped the new Unicorn case, which passed in the separate 40-test run. Compatibility covered 85 modules and all 3,570 pairs. Eleven cycle records were current with no under-reporting. Step 5 read twin `bb5660bc` and timed out waiting for the first HELLO acknowledgement. Steps 6–12 did not run.

The status command alone also timed out on a fresh boot with no other emulator running. The CLI experiment in [#3040](https://github.com/repeat98/modwerk/pull/3040) is separate. The following diagnostic used its session tools at `ed07138d7` with the release MAIN, a fresh copy of the empty TEMPLATE card and 150 s private timeouts. Neither this diagnostic nor the USB Disk regression qualifies step 5.

The 854,932-byte trial set had SHA-256 `f3576490c776211d6686616010d77fc9802720d65deac09eef45380a1e525efb`. Both runs started at generation 0 with no saved or live modules. The full set verified, entered trial at generation 1 and still had all 77 modules after 30 seconds. On the first run the emulator acknowledged SET_CONFIGURATION(1) during the trial. The control omitted that request. Neither reached generation 2 before the rollback retry deadline. Both ended in `needs-recovery` with the active digest unknown. No Keep or flash.

The control counted 76, 75 and 74 live modules after the first three rollback requests and 43 after request 367 at 150.25 s. A repeated configuration request is therefore unnecessary for this failure. The [set loader](../../sdk/runtime/loader/loader.c) restores one row per call in reverse order. A recovery reply between rows is expected. Failing to restore the initial state by the deadline is the problem. Inspect the remaining journal and paused tasks before attributing the result to any module. Retest on matched emulator builds and require the starting inventory, digest and card counts after Undo.

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| An unread EP1 IN reply | A new command can receive an old tag | All 12 slots on each of three paths in the emulator | Pass |
| Concurrent MIDI work | A call from the USB interrupt can clobber state | Unicorn scratch registers, stack, wrap, SysEx, late OUT and reset | Pass |
| Normal emulator upload | The device session may stop before testing any package | Standard procedure, matching development twin | Fail at HELLO |
| Active trial and Undo | An interrupted set change could leave the wrong modules active | All 77 modules on a fresh card, with and without a repeated configuration request | Fail, rollback missed the deadline on both runs |
| Unplug or host silence during transfer | A partial trial must roll back | Timed disconnect, expiry and remount on a real host | Not run, needs hardware |
| Full pool or DSP load | A refusal must leave the entire previous set live | Exercise both cores, refusal, reload and rollback on a unit | Not run, needs hardware |

Hardware remains untested. On the exact candidate, capture the host requests during reconnect and resume, verify disk remounts and check MIDI, audio and an active trial before and after each transition. Use a disposable card with no writes in flight.
