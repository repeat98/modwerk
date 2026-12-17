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

## Remaining checks

Restore USB communication, verify the controller and inventory again, and isolate the interruption before repeating a capture. Repeat the [full release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) on the actual candidate, including the worst workload, USB modes, Overbridge, listening, save and reload, recovery and power cycling. No developer listening report or release approval was recorded here.
