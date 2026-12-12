# Midi Mode 2 0.0.26 follow-up verification

Follow-up to Modwerk PR #1903. The draft adds independent LEVEL CC control, its visible SRC SETUP assignment and native audio-style level display; corrects TRIG1 event handling; and retains canonical name storage and shared bank-load behavior. Hundekraft, local-site synchronization and private card repair files are not part of this submission.

## What LEVEL controls

Each of the eight MIDI tracks has its own OFF or CC0–127 assignment and last value. Double-tap SRC, find LEVEL CC / OFF or CCnnn / PUSH, press LEVEL, choose a CC, and confirm with YES. NO cancels. A normal LEVEL turn on a MIDI page sends the value on that track's current channel. OFF/disabled channels send nothing. The CC can be mapped to an Ableton track/instrument volume, a MIDI mixer's level, or any other CC-controlled destination. It is live control, not a new lock/LFO lane or receiver meter.

Assignments and values are saved with the project and copied by Save to New. They are independent of the two extra encoder CC slots. Audio pages, modified gestures, stock dialogs and recording/pattern controls retain their own handling.

## Exact candidate

- Version: 0.0.26-experimental; module id f36a496d.
- Runtime package: 37,524 bytes; image: 32,532 bytes; ABI 8; 23 sites, 23 stock-copy guards, 660 relocations and 42 hook words.
- SHA-256: 8b74edc3e0b243626a08eee08e863b394daff8ffd8343198fa4945a0d8ca9b17.
- Current admission target: base 0.8.6, identity e05aee5b4101d345fbf63116e8c4dc097e03fe0c9cdc8c1625294855d4294bac, matching the exact read-only verified installed pairing. The package bytes/hash are unchanged. Historical emulator captures remain on their recorded base 0.8.3.

## Completed checks

On the clean upstream-based follow-up branch, 10 December 2026:

| Check | Result |
| --- | --- |
| LEVEL controller, selector, page/context guards, channel/range/OFF behavior, display, project storage and TRIG1 routing | 9 host tests passed |
| Canonical shortened/empty names, bank overrides, protected-template copy and invalid-name rejection | 3 host tests passed |
| Paired bank-load caller/mask context, failure preservation, recovery and successful project transitions | 8 host tests passed |
| Firmware codec SDK regression | 11 tests passed |
| Source rebuild | Exact package SHA-256 reproduced |
| Guard/ownership/package checks | Passed: stock-site hashes, base patch overlap, shared bank hooks and strict 16-byte stock-free scan |
| Actual host C loader | Passed: prepare, publish, Undo, repeat install, removal and full memory reclamation |

The host-loader fixture now defines inert placeholders for newly reserved no-site hook symbols. This fixes host linking against the current registry; its loader assertions and the firmware package are unchanged.

Retained native emulator results bind the same package hash to actual panel input and UART/framebuffer reads: SRC SETUP shows OFF/PUSH and CC074/PUSH; selector confirm/cancel and modified/native-window bypass; output values/clamps; native-rate knob movement; audio-style level drawing and idle display; pattern 2 then pattern 1 selection; and MIDI grid step-1 add/remove. DSP/frame interrupts were disabled, so these are UI/ColdFire/UART results, not physical audio or chip timing measurements. See the versioned level/trig evidence and media capture receipts.

On 10 December, the developer confirmed that 0.0.26 successfully controls LEVEL on the Octatrack, Keeps the module, restores through a power cycle, and retains normal pattern selection and step entry. These are attributed functional hardware results, not independently captured runtime identity readings. See evidence/hardware-functional-0.0.26-2026-12-10.json.

## Checklist status and release scope

All tests run above pass, and the developer's agreed functional hardware checklist is complete. There are no remaining items in that checklist and no outstanding failures in these completed checks.

This remains an upstream review draft, not a claim that every publication qualification is finished. On 11 December, USB IDENTIFY/inventory and an exact reconstructed 15-package whole-set digest independently verified the current installed 0.0.26 package on base 0.8.6. See evidence/verified-pairing-0.0.26-base-0.8.6-2026-12-11.json. This current readback is separate from the developer’s earlier functional report. Compatibility outside this observed pairing, broader companion combinations and worst-case chip timing/stack are not proved by the functional checklist. Historical measurements retain their original versions. No compatibility beyond the observed 0.8.6 pairing, automatic catalogue publication or firmware delivery is asserted here. Undo replaces module code; it does not undo completed project edits or transmitted MIDI.

## Review corrections — 11 December 2026

Declare LEVEL turns on MIDI NOTE, ARP, LFO, CONTROL 1 and CONTROL 2 as well as the existing NOTE SETUP claim. Update the current limitation and two screenshot captions to reflect the attributed 0.0.26 hardware report; retain each screenshot’s original emulator version/base. Pin the local admission requirement to the exact read-back 0.8.6 base. The candidate package SHA-256, firmware code and historical build/capture records are unchanged.
