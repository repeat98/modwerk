# Trig Mute

Version 0.1.0-experimental · by Hteah · a draft, not tested on a Modwerk unit yet. Upstream (reported): octabam's emulator gate passed; upstream records no run on a unit.

## Overview

Mute single trigs, as on the newer Elektron boxes. In GRID RECORDING on an audio track, hold a step key and press FUNC: its trig is muted. It stays on the grid with its parameter locks and its trig condition, does not play, and its red LED blinks. Press FUNC again to unmute it.

## Controls

None. The gesture is TRIG + FUNC in GRID RECORDING.

## Usage

1. Select an audio track and press REC for GRID RECORDING.
2. Place a trig, hold its step key and press FUNC: TRIG MUTED.
3. Hold it and press FUNC again: TRIG UNMUTED. Several held steps toggle together.

- Holding an empty step and pressing FUNC places a muted trig.
- The trig's condition still shows and edits as usual in MICRO TIMING (step + LEFT or RIGHT, then LEVEL).
- Removing the trig removes the mute; a new trig starts unmuted.
- 7:8 and 8:8 trigs cannot be muted: CAN'T MUTE 7:8 8:8.
- A recorder trig on a muted step still runs: only the sample trig and its locks are muted.

## Quick tutorial

1. In GRID RECORDING place trigs on steps 1 and 5 and press PLAY.
2. Hold step 5 and press FUNC: step 5 stops playing and its LED blinks.
3. Hold step 5 and press FUNC again: it plays again.

## Changes to stock flows

- With a step held in GRID RECORDING on an audio track, FUNC mutes or unmutes instead of doing stock's FUNC, and its release does not remove the trig. Let go of the step first for stock's FUNC. Everywhere else FUNC is stock's (no step held, LIVE RECORDING, MIDI tracks, a window that takes LEFT).
- A muted trig's condition is shown and edited as its own; stock never sees a muted value there.
- Stock's pattern check after a load lets a muted trig's condition through instead of turning it into 8:8.

## Compatibility and limitations

- OS 1.40C. It claims the gesture TRIG + FUNC.
- **Your data without the module.** The mute is stored in the trig's condition value (stock uses 0 to 64; a muted trig holds its condition + 65). Without Trig Mute installed, every muted trig plays again. The next project load without it turns each muted trig into an **8:8** trig and its own condition is lost; saving then makes that permanent. Unmute the trigs you want to keep before you remove the module.
- **Power cycle: not known yet.** The base restores the kept modules after stock's power-up check of the battery copy. If that check runs the same clamp, muted trigs come back as 8:8 trigs after a power cycle. To test on a unit.
- Audio tracks only: on MIDI tracks FUNC is stock's.
- Quick Fill Trig Condition writes the same condition bits: its TRIG + PAGE on a muted trig sets FILL and unmutes it. Both can be installed together; they take different keys.
- Mute Modes mutes whole tracks; Trig Mute single trigs. They do not meet: a muted trig never reaches the track's voice.

## How it works

The key comes through the base's key event (`module_key`): the module takes FUNC only while a step is held in GRID RECORDING on an audio track and the trig-held keys are on top (LEFT goes to stock's trig handler, or the trig popup is open). It toggles each held trig's condition by 65 in the bank and its battery copy and marks the bank changed. Five stock routines have no base hook and are patched by the module, each guarded by its address, length and SHA-256: the step handler's condition test (a muted trig fails it, as a failed condition does), the condition label and edit, the lock-flash pass (the blink), and one byte of the pattern check after a load.

## Screens and audio

No screen of its own: stock's message line shows TRIG MUTED or TRIG UNMUTED, and the trig LED blinks.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Trig Mute is Hteah's module, from [Hteah/ot-mods](https://github.com/Hteah/ot-mods), under the MIT licence in LICENSE (Copyright (c) 2026 Hteah). 8thmyth prepared it for octabam and wrote its emulator gate. Modwerk imports it from octabam at `ad1523f2` (octabam's MIT licence, Copyright (c) 2026 Sam Banks, in `upstream/LICENSE`). Hteah's original files are in `upstream/`. Modwerk changed how FUNC is read and how the stock sites are declared; the module's behaviour is Hteah's.

## Develop

- `python3 -B verify.py`: the host gate (the guards against upstream's stock bytes, the unit assembles).
- `npm run module:dev -- trig-mute` builds it and tries it on your unit over USB.
- `npm run module:doctor -- --draft trig-mute` checks it.
