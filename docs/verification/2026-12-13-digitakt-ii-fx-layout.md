# Digitakt II development FX layout 4, 13 December 2026

## What ran

Verberation ran on the owner's Digitakt II with OS 1.17, development image VR02, before the cumulative draft's SRC grouping change. A control record places it in the shared list. Only a separate USB trial loads the sound code. The unit restored five saved modules on restart. The trial added a sixth. Undo left the saved inventory identical at generation 171.

| Build | Identity |
|---|---|
| VR02 development base | 79b96b58482a3bb81076c354cccd81cc2fd03daa8f36f317c5ace92d56f8bd68 |
| VR02 private image | 397c59f3abc0b742fe89508600c7c2f425b0c8ef783722bcb85e4bb42f972d68 |
| VR02 controller | 8891122f over 153,060 bytes |
| VRBN 0.1.0-experimental | f1653ce89d9053ea50d7eeba10e1d828cb7935cc8cfbc44e1fdfe8a5e1f65565 |
| Cumulative VR03, offline only | fcd9733182caeb6c3b675bc23a4ca1db483582fb0d917903fc10bfafb75f0480, controller c0af7c0e |

The final packet indicated slot 15 and 7,360 bytes. The controller returned 0x80000000 with both masks clear. Tried each type, track 16 and each send individually on A01. The PLATE tail measured 13.46 dB above the stock track from 500 to 1,000 ms on one USB stereo hit. Whole DSP peaks were 45.07% with stock routing, 53.35% with PLATE inserted and 46.49% with PLATE on the Reverb send. Short windows only. No Keep or project save.

## Checks

The FX package, layout and dispatcher suites passed 66 checks with one skip. All four Python FX package tests passed. A standalone host check exercised admission, a payload over 8 KiB, packet contents, acknowledgement and removal. The release base with the slot work alone reproduced the published 17ba7bc2. With the SRC change the release build produced the same 9e34f3de as that draft alone. The cumulative development build linked locally with the VRBN descriptor and reproduced the exact USB package. No binding was changed.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Delayed engine | The fifteenth bit could alias a failure | Host test of both status layouts and 230 packets with the final acknowledgement withheld | Pass |
| Slots sharing memory | Reverb writes could reach another track or capture | Checked memory bounds, preserved entry points and rejected oversized payload | Pass |
| Existing installed set | The receiver layout changed | VR02 restored the same five saved modules on restart and after Undo | Pass on VR02 |
| Extra audio machines | Grouping can put a machine on the MIDI side | Earlier panel emulator and host tests with Elastic | Pass in emulator. Not run on a unit |
| Combined candidate | The controller changed after the USB run | Rebuild with the SRC changes plus slot 15 | Not run on hardware. Requires a separate approved OS update |
| Long playback and reboot with the new effect | Short runs can miss delayed failures | Requires an approved persistent test and a longer session | Not run in the temporary trial |

## Procedure on VR02

Ran `npm run test:procedure -- --base digitakt-ii --no-unit --no-emulator --package VR02.syx` against the working changes at 82fb2fea21bf. Software checks and the image identity passed in 734 seconds. The procedure has no Digitakt II combination runner, DSP model, emulator rehearsal or automatic unit steps. The USB checks above ran separately.

A later timed panel trial stalled in macOS MIDIPortDispose. The DT2 dropped the RAM package. The FX page showed VRBN MISSING until Default was reselected. A fresh USB session verified the original five modules, generation 171, with no pending or failed transfers. Reuse an open MIDI pair for long trial heartbeats.

Long playback, stored assignments across restart and the cumulative controller still require a hardware run before promotion.

## Panel trial follow-up

With the original VR02 development image, two track 1 trials ended early during the owner's panel use. The owner reported hearing the effect and liking the sound. Continuous panel priority blocked even a read-only HELLO. When the trial rolled back, the owner could no longer find VERBRATION in the list. The unit returned to the five saved modules. Track 1 was returned to Default.

The development-only change allows an empty HELLO during a live trial. The host test keeps panel priority active for three disconnect intervals, rejects other commands and malformed frames, and verifies rollback to the previous set when polls stop. All 38 heartbeat and link host cases passed. The release build still produced 9e34f3de.

The new offline candidate VR04 has controller f381de20 over 153,448 bytes, base SHA-256 `2788135cd4c63994e4d65594f14238bec01173929428494d7fc3246cbe22d5e0` and image SHA-256 `0a3c96f9ba0c598acbebcd9acbbdcc8bd18b0aee0867e2d57c6038b8212d6c9e`. No flash or hardware test of this candidate. Retest long panel edits, unplug rollback and the SRC grouping on the combined base before promotion.
