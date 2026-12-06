# Trig Mute

Version 0.1.0-experimental · by Jannik Aßfalg (@repeat98) · a draft, not tested on a unit yet.

Idea: Hteah (ot-mods), whose TRIG MUTE module for octabam mutes single trigs as newer Elektron machines do. This is Modwerk's own implementation on the Modwerk base: no code, table or data format comes from it.

## Overview

Mute a single trig without deleting it: it keeps its locks and its condition but does not play. In GRID RECORDING on an audio track, hold one or more steps and press FUNC to mark their trigs muted; press FUNC again to unmute them.

**This draft marks trigs but does not silence them yet.** Stopping a marked trig as it plays, and blinking its LED, need two hooks the Modwerk base does not have (see Needs from the base). Until they land, a marked trig still plays.

## Controls

No knobs or settings. One gesture: TRIG + FUNC in GRID RECORDING.

## Usage

1. Select an audio track and press REC for GRID RECORDING.
2. Hold a step key and press FUNC: its trig is marked muted. An empty step held this way gets stock's new trig (placed when you pressed the step), marked muted.
3. Hold several steps and press FUNC: the lowest held step flips, and the others follow it, so they end up alike.

## Quick tutorial

1. In GRID RECORDING, place trigs on steps 1, 5, 9 and 13 of an audio track.
2. Hold step 5 and press FUNC to mark it muted; let go of both.
3. Hold step 5 again and press FUNC to unmute it.

## Compatibility and limitations

- Claims `key:TRIG+FUNC`. No other module takes it; Mute Modes, MIDI Scenes and Quick Fill Trig Condition (`key:TRIG+PAGE`) take other keys and run beside it. FUNC is taken only with a trig key of the current audio track held in GRID RECORDING, and not with UP or DOWN held or in an edit state. Everywhere else FUNC is stock's.
- **Minor change to a stock flow:** with a trig held in GRID RECORDING, pressing FUNC no longer reaches stock. Stock gives this combination no job we know of (not verified on a unit); FUNC first, then a step, stays stock's.
- Audio tracks only; MIDI tracks keep stock's FUNC.
- The marks live in the module's RAM, a 64-step mask per pattern and track of the current bank (1 KiB). A power cycle forgets them; another bank's first gesture clears them; they are not saved, copied or pasted with a pattern, and removing a trig does not clear its mark. Saving them belongs in the module's own `#` lines in `project.work` (`ev_project_write` / `ev_project_line`), next version.
- No on-screen TRIG MUTED / UNMUTED message yet.
- OS 1.40C. Nothing is written to the pattern, bank or battery RAM, so a project opened without the module is unchanged.

## Needs from the base

Two hooks the base lacks. Both sit at stock sites other modules will want too (conditions, probability, per-trig tricks), so they belong in the base, not in this module:

1. **A step trig decision hook:** a call hook where the sequencer decides whether a step's trig fires (its condition test), passing pattern, track and step; a nonzero answer drops the trig and its locks as a failed condition does, while recorder trigs still run. Trig Mute answers with `tm_muted(pattern, track, step)`. This sits beside the sites Play Modes (`ev_audio_step`, index 64 reserved) and Mute Modes (`lockflags`) already patch.
2. **A trig LED hook:** a call in stock's trig LED pass that lets a module ask whether a step's red LED should blink, the way stock blinks a locked trig.

## Tests and measurements

See [TESTING.md](TESTING.md). Host gate only.

## Authorship and licences

Code by Jannik Aßfalg under the MIT licence in [LICENSE](LICENSE). Idea: Hteah (ot-mods). The stock addresses it reads are the ones Quick Fill Trig Condition documents.

## Screens and audio

None yet: the module draws nothing.
