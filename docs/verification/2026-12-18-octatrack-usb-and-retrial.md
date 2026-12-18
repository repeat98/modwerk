# Octatrack USB and effect trials, 18 December 2026

The candidate keeps long MIDI bursts in order, exposes USB Audio's terminals first and restores a dry effect slot on a second trial in host tests. No physical Octatrack or USB host has run the candidate. The owner needs to run the full base procedure before release.

## Builds

OS 1.40C. The reference is the published 0.8.7 release. The candidate is a private development build of `9f0024f0c` with the stream channel, packaged USB Audio and development commands. It omits sample editing and the base-bound controller rows. No release package or hosted base changed.

| Build | Configuration SHA-256 | MAIN SHA-256 | Packed image SHA-256 |
| --- | --- | --- | --- |
| 0.8.7 | `34f819c183bcb9deb68e3e77f3b2529ccee413d7df051969bc8808ec9e8d4d6c` | `7bb2efad74da568f56f66d361fc83e78781a84e845795b51641341d06e60ef8a` | `96b6a12fb5f7b63a6d9b56e0f61455f01196452aad8bf4b4d8b629f501dcda91` |
| Development | `7b953420c4c08ce3edbd3cfc55da5cd46948ec6050ac093738a0096317ba5dd8` | `2af111f2bdc990eac0881c3f5905e34629bb5aff56476d15eb440bd68c0d6bfe` | `b27a294b9c4f6888acbc246a8f80b633c69995c6f43b9d2ed56adc652f7faef0` |

The private package SHA-256 is `a72ddddc3402d58f11b1deedd97978ffb73f87d4dbf13774f9357221896051c1`. Its 356 sites linked without overlap. The packed image is 842,316 bytes. The release build needs its own size check.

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

## Procedure

Run `npm run test:procedure -- --base --package <private base.elemod> --no-unit --emulator <ot_emu> --twin <development folder>` for the offline stage. Steps 6–12 and release qualification remain with the owner on the exact candidate. The emulator alone cannot establish USB timing, audio quality or persistence.
