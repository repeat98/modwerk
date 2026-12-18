# Digitakt II USB status during playback

## Scope

A Digitakt II on OS 1.17 intermittently stopped answering during stereo USB recording and status reads. Earlier captures lost an identity reply and the audio changed from a half-second pattern to a repeated quarter second. The panel observer indicated that the send call had returned while the pending count matched a whole identity. That narrows where to investigate. A pending count alone cannot identify the contents of the queue, the cause, or which side of USB stopped first.

The USB machine preview now divides the full 125-byte identity at a MIDI triple boundary when the transmit ring is empty. The two parts pack into 84 USB bytes each. The ring guard still checks the entire response before either part leaves. The existing sender, single SysEx envelope, other replies and nonempty-ring behavior are unchanged. This introduces no controller register writes, new device commands or retry loop.

## Checks

The new host test failed on the previous sender and passed with the change. It covers sequence wrap, the existing identity format, other replies, a busy ring and the refusal thresholds. A separate capture-only sender simulation compared the reassembled bytes at every aligned ring offset for all 128 sequences. It cannot model a physical USB controller.

Both private development images came from the cumulative base with the USB machine preview enabled. Each device image rebuilt identically from the local OS. The controller changed and the sound chip stayed the same. The regular installer was left alone. Software checks ran through the base procedure. The paired emulator and unit runs below were separate from the automated host steps.

| RAM image | Controller | Emulator | Unit checks |
| --- | --- | --- | --- |
| UW03, diagnostic screen | 3b276735, 157272 bytes | 23028 blocks, none missing | Dry playback, 180 s paired, 180 s alternating, 600 s paired |
| UT01, normal screen | 6d0c1369, 157084 bytes | 18578 blocks, none missing | Dry playback, 180 s paired, 1020 s paired |

Each playback started from the same stopped A02 pattern at 120 BPM. USB AUDIO/MIDI, macOS, shared hub, six live packages including standalone LOOP. The driver verified controller identity, RAM boot CRC and the enabled and live module hashes before testing. The short dry controls used six identity and load pairs with USB audio closed. In the recorded comparisons, paired reads followed each identity reply immediately with a load read. Alternating reads left at least 530 ms after each response.

## Hardware results

All 7,299 monitored status reads received matching replies. The three UW03 runs returned 634, 319 and 2,114 replies. With the usual SRC screen visible, UT01 returned 634 in the first take and 3,598 in the second. Both STOP presses were acknowledged and counters advanced after each run. Enabled and live package hashes matched throughout. The driver did not edit the project or write the installed firmware.

The UT01 comparison covered 20 minutes in two takes, three minutes followed by 17 minutes. It revisited the earlier unanswered identity sequence 33 times. In 2,114 of 2,116 pairs, the load request followed the identity reply within 1 ms. The slowest reply in the second take arrived after 80.484 ms. The driver detected two extra requests during preflight and stopped that attempt before PLAY. A quiet interval and a fresh preflight preceded the second recording.

The macOS kernel log showed no device transaction errors during these five windows. All 103,694,336 stereo frames at 48 kHz matched the phase-aligned repeating pattern within two 16-bit counts per channel. The same comparison detected the original failure at the previously measured frame. The generic scanner flagged sharp hits in both UT01 recordings and no dropouts. The hits matched the repeating reference within that tolerance. This comparison is specific to A02 and cannot judge other material or the analogue outputs.

## Release rehearsal

The private 0.4.0 candidate from 97e3d0b01 rebuilt identically with controller 3d09c70b, 150328 bytes. Only the controller section changed from the preceding private candidate. The standalone LOOP package also rebuilt identically. The paired emulator verified an empty set, installed LOOP, verified its live hash, removed it and verified the empty set again. It reported 26,974 blocks with none missing. The release image has not run on the instrument.

## Limits

This check on one unit does not establish a cause inside the controller, hub or host. The unmodified transfer remains in use when the ring is busy. The comparison with the published base identified sound-chip and shared loader changes, so the [full release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) still applies. Other MIDI traffic, stock comparison, USB MIDI, Overbridge, connection changes while healthy, changing patterns, the load limit, project recall, cold starts and the musician's listening check were outside this USB comparison.
