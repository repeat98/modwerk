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
| UT01, normal screen | 6d0c1369, 157084 bytes | 18578 blocks, none missing | Dry playback, 180 s paired |

Each playback started from the same stopped A02 pattern at 120 BPM. USB AUDIO/MIDI, macOS, shared hub, six live packages including standalone LOOP. The driver verified controller identity, RAM boot CRC and the enabled and live module hashes before testing. The short dry controls used six identity and load pairs with USB audio closed. In the recorded comparisons, paired reads followed each identity reply immediately with a load read. Alternating reads left at least 530 ms after each response.

All 3,701 monitored reads received a matching reply. The three UW03 runs returned 634, 319 and 2,114 replies. UT01 returned 634 with the usual SRC screen visible. Double STOP was acknowledged and counters advanced after each run. Enabled and live package hashes matched throughout. The driver did not edit the project or write the installed firmware.

No transaction errors were found for the device in the macOS kernel log during these four windows. The 54,730,752 stereo frames at 48 kHz all matched the phase-aligned repeating pattern within two 16-bit counts per channel. This check is specific to the steady test pattern. It cannot judge the sound of other material or the analogue outputs.

## Limits

This is a focused check on one unit. It does not establish a cause inside the controller, hub or host. The unmodified transfer remains in use when the ring is busy. Test with other MIDI traffic, stock comparison, USB MIDI, Overbridge, connection changes while healthy and the full hour of changing patterns before release. Project saves and reloads, a flashed candidate, cold starts and the musician's listening check were outside this test. See [the release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md).
