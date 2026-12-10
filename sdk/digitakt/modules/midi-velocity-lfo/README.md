# MIDI Velocity LFO

A Digitakt mk1 MIDI effect prototype by **grav**, version **0.1.0-experimental**, for OS **1.54**.

## Overview

The effect prototype adds **VEL REL** and **VEL ABS** to a MIDI track's LFO destinations. It uses the instrument's existing LFO waveform, depth and timing, not a second oscillator or sequencer clock.

**Private first-hardware candidate, not a qualified public release.** MV04 boots in the reviewed emulator, renders both destinations, passes basic varying-wave MIDI output checks, preserves both choices through project save/reload and a fresh emulator boot, and falls back to NONE when that project is opened in stock OS 1.54. No physical unit has run it. The complete LFO matrix, runtime companions, timing and physical persistence remain unqualified. There is no public package or catalogue listing.

## Controls

| Destination | Meaning |
| --- | --- |
| VEL REL | Scale each resolved trig velocity. A neutral LFO leaves it unchanged; a full negative excursion approaches zero percent, a full positive excursion reaches 200 percent, clamped to 1–127. |
| VEL ABS | Replace trig velocity with the LFO result, centred on 64. One depth-scaled LFO unit is one velocity unit, clamped to 1–127. |

SPD, MULT, FADE, WAVE, PHAS, MODE and DEP remain the stock MIDI LFO controls. Absolute mode intentionally ignores the original trig velocity; relative mode preserves its dynamics. Selecting another destination must bypass the effect. The default destination remains stock's.

The selector appends the two choices after CC8 Value, using destination slots 41/42 and UI-only ids 164/165. The existing destination word is saved unchanged. A guarded MIDI record-reader adapter preserves those two new slots instead of remapping them through the closed stock table. The private stock-writer/reader probe checks complete decoded records. MV04 also passes native project save/reload, fresh-boot reload and stock-removal rehearsal in the emulator; physical qualification remains pending. No SysEx command is implemented or claimed; incoming SysEx is not consumed.

## Usage

### Panel tutorial (emulator verified, not hardware qualified)

1. Hold TRK and press trig 9–16 to select MIDI track A–H. On the TRIG page, set **H — LFO.T to ON** so notes can re-arm the stock MIDI LFO after Stop/Play. Then press LFO.
2. Push encoder D to open DEST. Turn D to VEL REL or VEL ABS, after CC8 Value, and push D again to close. The compact box shows VEL above REL or ABS.
3. At neutral depth, relative mode preserves trig velocity and absolute mode outputs 64. Set the stock waveform, speed and depth to shape the result. Velocity locks, every trigger mode and physical persistence still need qualification.

**Depth changes the level but nothing moves over time?** Check **TRIG → H → LFO.T**, not just MODE on the LFO page. In the captured OS 1.54 session, LFO.T OFF left the stock output held after Stop even with MODE = FRE and an advancing phase. Enabling LFO.T through the normal controls restored varying note velocities without changing the LFO-page settings or firmware. This was reproduced in the combined emulator build; physical behavior remains unqualified.

The private MV04 image is for the developer's first controlled flash-and-listen test only, following its supplied backup and DIN-recovery checklist. It is not a public installation recommendation; older MV01–MV03 images are rejected.

## Compatibility and limitations

- OS 1.54 only. No dependency on MIDI Expression or any other module.
- The note path patches the six-byte preparation site **0x400e1998**, before stock buffer append. Six additional guarded sites adapt MIDI destination lookup, reverse lookup, list eligibility, row-label callback creation, compact-label registration and the MIDI project-record reader. None overlaps checked-out module/dependency or base-registry sites. The MIDI LFO entry and note append entry owned by MIDI Expression are untouched.
- It reads the current MIDI track's existing depth-scaled LFO result in the MIDI task. There is no channel-to-track lookup, polling, MIDI driver call, extra message, deferred queue or independent clock.
- The proposed transform acts on sequenced note-ons at that site, including the already resolved velocity. Note-offs use a separate untouched path. Live MIDI input paths, retrig dispatch, chords, swing, transport and locks still require execution tests; their behavior has not been established by the arithmetic tests.
- Other destinations bypass exactly. Zero-velocity note-ons, invalid tracks and invalid velocity inputs are unchanged. Valid sounding notes are clamped to 1–127.
- Existing downstream processing remains in place. In a combined build, MIDI Expression's velocity sensitivity would run after this stage. That order is inferred from patch locations, not verified on hardware.
- All MIDI channels and the stock port routing remain stock's. No new MIDI message is emitted or consumed, so this module adds no feedback route or output queue. Added execution latency and worst-case cost are not measured.
- Site non-overlap is a static property only; it does not prove runtime compatibility. MV04 project save/reload, fresh-boot reload and stock removal pass in the emulator. Pattern changes, copying, clearing and physical reboot remain untested.

## Tests and measurements

Run from the checkout root:

```sh
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_optional_tools.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_velocity.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_site_ownership.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_note_bridge.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_selector_bridge.py
```

The two bridge suites need Unicorn and ColdFire GCC/binutils; they skip explicitly if absent and execute authored code against synthetic memory/OS stubs. The local-only `probe_selector.py` also checks the actual stock list builder, choice stepping, lookup preservation, string construction/destruction and compact-label text-call setup using a bounded synthetic allocator. No stock bytes or tables are committed. Those fragment probes are not booted-UI or live-LFO evidence. Separate MV02 full-image tests observed the real selector and compact-label path, 18 basic sequenced notes, and 78 notes in a readback-driven varying-wave run, all matching the arithmetic model and emulated MIDI output with balanced note-offs. The native source package contains 812 bytes in its sole `.run` section and no `.fast` allocation; stack, stock heap use, hardware timing and audible output are not measured. See [TESTING.md](TESTING.md).

## Authorship and licences

Original implementation by **grav**, under **GPL-3.0-or-later**, with the complete licence in [LICENSE](LICENSE). Built using Modwerk's documented module interface and local OS 1.54 analysis. Firmware bytes, stock code and tables, dumps and complete images are not included.

## Screens and audio

MV02 and MV04 emulator screens have been reviewed privately, including both MV04 compact labels after a fresh saved-project boot and the stock-removal fallback. Public, source-matched capture provenance remains pending. The thumbnail is an original conceptual signal diagram, not a screen or measured output. No audio or hardware qualification is claimed.
