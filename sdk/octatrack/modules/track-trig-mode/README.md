# Track Trig Mode

Version 0.1.1-experimental · by Hteah · ported from octabam · 0.1.1 has not run on a unit as this Modwerk package yet; 0.1.0 ran on the owner's MKII (test procedure steps 6 to 11, 7 and 8 December 2026).

## Overview

Each audio track keeps its own trig mode: TRACKS, CHROMATIC, SLOTS, SLICES, QUICK MUTE or DELAY CONTROL. Pick one on a track and change track: the trig keys switch to that track's own mode. The modes are saved with the project and come back after a power cycle.

## Controls

None of its own. The stock FUNC + UP / DOWN trig-mode pick is what sets a track's mode.

## Usage

- Hold FUNC and press UP / DOWN to pick a trig mode as usual. The pick is kept for the track you are on.
- Change track: the trig keys switch to that track's own mode.
- All six modes are kept per track. QUICK MUTE or DELAY CONTROL picked on one track does not follow you to the next; come back and it is there again.
- A track you never picked a mode on takes whatever mode is showing.
- When a project loads, and at power-up, the current track's own mode shows.

## Quick tutorial

1. On T1 hold FUNC and press DOWN until SLOTS shows. On T2 pick SLICES the same way.
2. Press T1, then T2: the trig keys switch between SLOTS and SLICES.
3. Pick QUICK MUTE on T1, change to T2: T2 shows its own SLICES. Back on T1, QUICK MUTE is there again.
4. SAVE PROJECT, power-cycle, and the modes are still there. To go back to stock, remove the module: the saved line is a comment stock skips.

## Compatibility and limitations

- Audio tracks only: MIDI trig modes are untouched.
- The project stores the modes as one comment line in `[SETTINGS]`: `#TRIG_MODES=12300456` (T1..T8: 0 none, 1 CHROMATIC, 2 SLOTS, 3 SLICES, 4 TRACKS, 5 QUICK MUTE, 6 DELAY CONTROL). Stock skips `#` lines, so the project still loads on the stock OS.
- Projects saved with 0.1.0 read back the same. A project saved with 0.1.1 and opened with 0.1.0 loses the modes from the first track on TRACKS, QUICK MUTE or DELAY CONTROL onwards.
- The modes live in 8 bytes of battery RAM (0x100f85e8, listed in `sdk/machines/octatrack/battery-ram.json`).
- Changes to stock flows: FUNC + UP / DOWN and the track keys keep their stock meaning; only the trig mode a track change shows differs, and only for tracks that have a mode of their own. Removing the module brings back the stock single trig mode.
- Play Modes reads the trig mode word to tell TRACKS mode. Since 0.1.1 a track change can put that word on TRACKS, as picking TRACKS by hand does on stock. The two together are not tested.
- It reads and writes the project file through the base's hooks, so Scale Quantizer and FM Synth should keep their own lines beside it (not tested yet).

## What changed in 0.1.1

Until 0.1.0 only CHROMATIC, SLOTS and SLICES were kept per track, and TRACKS, QUICK MUTE and DELAY CONTROL were global. That surprised people (#2842): with track 1 on TRACKS and track 2 on SLOTS, going back to track 1 showed track 1's older CHROMATIC. The change is Hteah's, from [Hteah/ot-mods](https://github.com/Hteah/ot-mods) at 7935568, carried into this port by hand; octabam at ad1523f2 (`upstream/`) still has the three-mode version.

## What Modwerk changed

The code is Hteah's. The port changes how it reaches the instrument:

- The project-file detours became the base's `ev_project_write`, `ev_project_load` and `ev_project_line` take hooks. The line reader claims only its own `#TRIG_MODES=` line; the writer and the load reset act in their claim and pass on, so other modules' lines and stock's still run. They subscribe at order 30, before FM Synth's (40) and Scale Quantizer's (50) takers, which take every call. The line is now written among the settings lines rather than right before `[/SETTINGS]`.
- The detour after the load's bank read became `ev_bank_load` / `ev_bank_loaded`, acting only for the read called from the project load and power-up, as before.
- octabam's SCALE QUANTIZER compatibility shim is gone: the hooks above let both modules read their own lines.
- FUNC + UP / DOWN and the track select stay module-local detours, guarded by address, length and SHA-256.

## Tests and measurements

0.1.1: on the submitter's MKI (a development twin of base 0.8.13, RAM boot) steps 6 to 10 of the test procedure passed on 29 December 2026, and step 11 by hand the day before: TRACKS, QUICK MUTE and DELAY CONTROL kept per track, the #2842 steps, the first FUNC + UP / DOWN after a track change, MIDI mode and back. Installed on the flashed base 0.8.13, five tracks' modes were kept through SAVE PROJECT, a power cycle and a project reload (Hteah, 28 December 2026). One of three scripted runs flagged a single DSP peak that did not repeat. Not run: TRACKS through a power cycle, a project saved with 0.1.0, beside Play Modes. CPU price 0 % of a frame; the MIDI flood record is an emulator run. 0.1.0: on the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 7 December 2026, and step 11 by hand on 8 December: each track kept its own mode across track changes. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

Track Trig Mode is by Hteah, from [Hteah/ot-mods](https://github.com/Hteah/ot-mods), MIT, Copyright (c) 2026 Hteah ([LICENSE](LICENSE)). 8thmyth prepared it for octabam and wrote its test remix and emulator gate. It is ported from octabam ([sambanks/octabam](https://github.com/sambanks/octabam), MIT) at ad1523f2; the original files are kept unchanged in [upstream/](upstream/). The port to the Modwerk base is by Modwerk, under the same MIT licence.

## Screens and audio

Captured from an MKI's LCD over USB on 28 December 2026, on 0.1.1 (media/capture.json): stock's trig mode list, track 1 on QUICK MUTE, track 2 on SLOTS and track 1 on QUICK MUTE again.

![Octatrack trig mode list over track 1: SLOTS, SLICES and QUICK MUTE, QUICK MUTE selected.](media/track-trig-mode-list.png)

Hold FUNC and press DOWN on an audio track: stock's trig mode list opens. The mode you pick, QUICK MUTE here, stays with that track.

![Octatrack pattern screen on track 1 with the QUICK MUTE strip.](media/track-trig-mode-t1-quick-mute.png)

Track 1 set to QUICK MUTE: the trig keys mute and unmute tracks.

![Octatrack pattern screen on track 2 with the SLOTS 1-16 strip.](media/track-trig-mode-t2-slots.png)

Select track 2: its own mode, SLOTS, comes back.

![Octatrack pattern screen on track 1 with the QUICK MUTE strip again.](media/track-trig-mode-t1-again.png)

Back on track 1, QUICK MUTE again: since 0.1.1 every track keeps any of the six modes.

## Develop

- Try it: `npm run module:dev -- track-trig-mode`.
- Check it: `npm run module:doctor -- --draft track-trig-mode` and `python3 sdk/drafts/track-trig-mode/verify.py`.
