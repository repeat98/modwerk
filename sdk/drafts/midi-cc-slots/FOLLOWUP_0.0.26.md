# Midi Mode 2 0.0.26 follow-up verification

Follow-up to Modwerk PR #1903. The draft adds independent LEVEL CC control, its visible SRC SETUP assignment and native audio-style level display; corrects TRIG1 event handling; and retains canonical name storage and shared bank-load behavior. Hundekraft, local-site synchronization and private card repair files are not part of this submission.

## What LEVEL controls

Each of the eight MIDI tracks has its own OFF or CC0–127 assignment and last value. Double-tap SRC, find LEVEL CC / OFF or CCnnn / PUSH, press LEVEL, choose a CC, and confirm with YES. NO cancels. A normal LEVEL turn on a MIDI page sends the value on that track's current channel. OFF/disabled channels send nothing. The CC can be mapped to an Ableton track/instrument volume, a MIDI mixer's level, or any other CC-controlled destination. It is live control, not a new lock/LFO lane or receiver meter.

Assignments and values are saved with the project and copied by Save to New. They are independent of the two extra encoder CC slots. Audio pages, modified gestures, stock dialogs and recording/pattern controls retain their own handling.

## Exact candidate

- Version: 0.0.26-experimental; module id f36a496d.
- Runtime package: 37,524 bytes; image: 32,532 bytes; ABI 8; 23 sites, 23 stock-copy guards, 660 relocations and 42 hook words.
- SHA-256: 8b74edc3e0b243626a08eee08e863b394daff8ffd8343198fa4945a0d8ca9b17.
- Existing target base: 0.8.3, identity 5af431bd3e42d93ce766747f4ed77505df88ce3b49e26ff7ce4dc32af7795829. This follow-up does not rebind the package to a newer base.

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

This remains an upstream review draft, not a claim that every publication qualification is finished. Current-base migration, broad companion combinations, worst-case chip timing/stack and independent device identity measurements are not proved by the functional checklist. Historical measurements retain their original versions. No newer-base compatibility, automatic catalogue publication or firmware delivery is requested here. Undo replaces module code; it does not undo completed project edits or transmitted MIDI.
