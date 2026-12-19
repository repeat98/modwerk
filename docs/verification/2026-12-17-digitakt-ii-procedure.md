# Digitakt II procedure check, 17 December 2026

The shared runner reached a real Digitakt II over USB and verified Undo for a display module. LOOP passed a separate emulator rehearsal and a short read-only hardware check. **Release qualification is open.** USB MIDI stopped answering during a separate optional audio capture. The cause is unknown.

## Builds and observations

OS 1.17, development base 0.3.1 linked with LOOP LP12 from local source `bda70c425`. Image SHA-256 `0dc73a33330bb540582b49056a77cad29c8655b8ef76868669e46225140cf3d9`, controller `4e5ca12e`, 161,840 bytes. The local image was reproduced byte for byte. The USB identity verifies the controller. No sound-chip readback.

| Case | Observation |
| --- | --- |
| Installed LP12, standalone USB adapter | The three-mode selector matched the corresponding emulator pixels. A six-second observation yielded 11 readings. All five enabled modules, their hash prefixes and saved generation 173 matched afterward. No trig or playback claim. |
| Published Track Names, shared procedure | Version 0.1.3-experimental, USB SHA-256 `606796440e8757fd255012d0bcdbb6acc1739b5388a13ab78b50b5f402376c39`. Step 1, step 3 and steps 6–10 passed. The probe and the 12-second soak each ran a temporary trial and Undo. The soak returned 19 readings. The original five modules matched afterward. |
| DSP | Peak since boot of 340,190 cycles, leaving 326,477 in the observed setup. No maximum-load pattern or load ladder. |
| Separate stereo capture | The LP12 selector matched before opening the dedicated 48 kHz stereo input. The USB identity request after opening the stream timed out before the planned trig. No note was sent. The incomplete take is excluded. No runtime trial was active. |
| LP12 base procedure | The SDK checks passed on the supported Rust toolchain. A fresh Digikit cold boot and local panel driver selected LOOP, matched the full SRC display and produced 231,744 stereo frames with activity on both channels and no missing blocks. Step 6 failed when the unit did not answer over MIDI. Steps 7–10 did not run in that procedure. |
| Private site build comparison | With the local LOOP package added to a test catalogue, the page and command-line linker matched for both the base alone and the composed image. This does not install a runtime machine package. |

At 13:37:03 CET macOS opened the USB stream. At 13:37:04 the kernel reported transaction errors for the Digitakt II. The interval included endpoints 0x00, 0x01, 0x81 and 0x83. The link still failed after the recorder closed. Compare the [earlier USB interruptions](2026-12-12-digitakt-ii-endurance.md#usb-interruptions). These observations cannot distinguish the host, cable or instrument.

## USB isolation after recovery

**17 December, macOS 26.6.2.** On this Mac both earlier failures affected
the Digitakt II on one USB 2.1 hub. The first logged transaction error
was on the control endpoint, followed within about one millisecond by
MIDI IN (0x81). The Scarlett 18i8 on the same hub had no matching
transaction errors. Core Audio showed an active Scarlett stream at the
start of both failures and both successful checks with it connected.
The host log alone cannot locate the original fault.

| Earlier input stream | First control error after Core Audio started | Observation |
| --- | ---: | --- |
| LP12 at 13:37 CET | 1.068 s | Identity timed out before the trig. 0.939 s of silent input |
| LP12 at 14:14 | None | 23.296 s of audio with MIDI. The Scarlett started during the final two seconds |
| LP13 at 15:11 | 6.073 s | A02, six sounding tracks. Last load reply and entry into STOP handling both near 4.015 s. No confirmed STOP delivery. 5.973 s of input. The owner reported playback stopped and the panel froze |

LP13 was the RAM trial in [the LOOP record](https://github.com/repeat98/modwerk/blob/6709113dbe61de6457afd9da1a8ff9d9b9437cdd/sdk/digitakt-ii/modules/elastic/TESTING.md#scratch-patterns-and-usb).
The application used a monotonic timer starting just after opening the stream.
The roughly two-second gap between entering STOP handling and the first kernel
error is consistent with the MIDI timeout. The trace did not preserve the
initial exception. The host can report a USB error while closing a stream.

### Matched idle checks

The owner restarted the Digitakt II and reported a working panel.
The unit answered as installed LP12 above. Two MIDI-only checks returned
62 of 62 replies each with advancing load windows. No playback commands,
kit changes, trial, save or recording. The input callback counted and
discarded 48 kHz stereo frames in blocks of 2,048. Same cable and port
throughout this comparison.

The first 12 s pilot with the Scarlett off ran without USB errors, but
the unit counted 17 more Modwerk requests than the test sent. The Status
page polls identity and load every two seconds while visible. Seven polls
and one inventory refresh for five modules could account for 17 requests.
We could not identify the sender. Excluded the pilot from the comparison.

With the Status page hidden, the owner left the Scarlett off for the first
pair and turned it on for the second. Both times we ran the input alone,
then the same input with 18 pairs of identity and load requests beginning
after 1.05 s. Each run checked MIDI before opening and after closing.

| Scarlett | MIDI requests during input | Seconds open | Input frames | Additional requests | USB transaction errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Off | 0 | 12.002 | 573,440 | 0 | 0 |
| Off | 36 | 12.011 | 573,440 | 0 | 0 |
| On | 0 | 12.005 | 573,440 | 0 | 0 |
| On | 36 | 12.001 | 573,440 | 0 | 0 |

All four runs returned LP12, five live modules and saved generation 173.
No input warning, lost reply or reported request drop. Maximum round trip
35.37 ms. These checks cover only short, stopped streams. The hub, cable,
instrument and host are still possible factors. There was no direct port
or second hub to compare. The new host timing trace was tested separately
using simulated MIDI and audio. No audio files were made for the five
idle checks.

## Remaining checks

Repeat the short idle pair on a separate controller when available. Change
one variable per comparison. Capture the host timeline before attempting
another playback run. The [full release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md)
remains open, including USB modes, Overbridge, listening, save and reload,
busy patterns, recovery and power cycling. No release approval.
