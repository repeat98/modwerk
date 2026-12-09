# MIDI Velocity LFO

A Digitakt mk1 MIDI effect prototype by **grav**, version **0.1.0-experimental**, for OS **1.54**.

## Overview

The effect prototype adds **VEL REL** and **VEL ABS** to a MIDI track's LFO destinations. It uses the instrument's existing LFO waveform, depth and timing, not a second oscillator or sequencer clock.

**This is an unfinished development prototype, not a playable or flash-ready release.** The note-stage arithmetic, separate note-on hook and destination-selector adapters are implemented. Private stock-fragment probes pass, but booted screen behavior, live LFO operation and physical hardware have not been qualified. There is no public package or catalogue listing.

## Controls

| Destination | Meaning |
| --- | --- |
| VEL REL | Scale each resolved trig velocity. A neutral LFO leaves it unchanged; a full negative excursion approaches zero percent, a full positive excursion reaches 200 percent, clamped to 1–127. |
| VEL ABS | Replace trig velocity with the LFO result, centred on 64. One depth-scaled LFO unit is one velocity unit, clamped to 1–127. |

SPD, MULT, FADE, WAVE, PHAS, MODE and DEP remain the stock MIDI LFO controls. Absolute mode intentionally ignores the original trig velocity; relative mode preserves its dynamics. Selecting another destination must bypass the effect. The default destination remains stock's.

The selector appends the two choices after CC8 Value, using internal destination slots 41 and 42. UI-only ids 164 and 165 are translated back to those slots; only the existing destination word is intended to be saved. Real panel selection, persistence and safe removal must be qualified before release. No SysEx command is implemented or claimed; incoming SysEx is not consumed.

## Usage

### Intended panel tutorial

These steps describe the implemented adapters, **not a verified booted panel**:

1. Select MIDI track A–H and press LFO.
2. Turn DEST and select VEL REL or VEL ABS.
3. Set a waveform, speed and depth, then play trigs with different velocity locks to compare the two modes.

Do not flash the prototype. Developers can run the firmware-free tests and private fragment probes below while full firmware qualification is prepared.

## Compatibility and limitations

- OS 1.54 only. No dependency on MIDI Expression or any other module.
- The note path patches the six-byte preparation site **0x400e1998**, before stock buffer append. Five additional guarded sites adapt MIDI destination lookup, reverse lookup, list eligibility, row-label callback creation and compact-label registration. None overlaps checked-out module/dependency or base-registry sites. The MIDI LFO entry and note append entry owned by MIDI Expression are untouched.
- It reads the current MIDI track's existing depth-scaled LFO result in the MIDI task. There is no channel-to-track lookup, polling, MIDI driver call, extra message, deferred queue or independent clock.
- The proposed transform acts on sequenced note-ons at that site, including the already resolved velocity. Note-offs use a separate untouched path. Live MIDI input paths, retrig dispatch, chords, swing, transport and locks still require execution tests; their behavior has not been established by the arithmetic tests.
- Other destinations bypass exactly. Zero-velocity note-ons, invalid tracks and invalid velocity inputs are unchanged. Valid sounding notes are clamped to 1–127.
- Existing downstream processing remains in place. In a combined build, MIDI Expression's velocity sensitivity would run after this stage. That order is inferred from patch locations, not verified on hardware.
- All MIDI channels and the stock port routing remain stock's. No new MIDI message is emitted or consumed, so this module adds no feedback route or output queue. Added execution latency and worst-case cost are not measured.
- Site non-overlap is a static property only; it does not prove runtime compatibility. Pattern changes, project save/reload, copying, clearing, module removal and physical reboot remain untested.

## Tests and measurements

Run from the checkout root:

```sh
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_velocity.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_site_ownership.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_note_bridge.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_selector_bridge.py
```

The two bridge suites need Unicorn and ColdFire GCC/binutils; they skip explicitly if absent and execute authored code against synthetic memory/OS stubs. The local-only `probe_selector.py` also checks the actual stock list builder, choice stepping, lookup preservation, string construction/destruction and compact-label text-call setup using a bounded synthetic allocator. No stock bytes or tables are committed. These probes are not a booted UI, live LFO, audible-output, timing or persistence test. See [TESTING.md](TESTING.md).

## Authorship and licences

Original implementation by **grav**, under **GPL-3.0-or-later**, with the complete licence in [LICENSE](LICENSE). Built using Modwerk's documented module interface and local OS 1.54 analysis. Firmware bytes, stock code and tables, dumps and complete images are not included.

## Screens and audio

No hardware or emulator UI capture exists yet. The scaffold's thumbnail is temporary. No audio or hardware qualification is claimed.
