# Quick Fill Trig Condition

Version 0.1.0-experimental · by Nathaniel Pavel · tested on an Octatrack MKII over USB (OS 1.40C).

## Overview

Set a FILL condition without opening MICRO TIMING and turning LEVEL. In GRID RECORDING, hold one or more trigs and press PAGE: the trigs get the FILL condition and stock's MICRO TIMING opens to show it. Press PAGE again for NOT FILL, and again to clear the condition. It is the Octatrack port of the Analog Rytm MKII module Quick Trig Conditions; ratios stay on LEVEL in MICRO TIMING.

## Controls

None. The gesture is TRIG + PAGE in GRID RECORDING.

## Usage

1. Press REC for GRID RECORDING and place a trig.
2. Hold the trig and press PAGE: MICRO TIMING opens with TRIG CONDITION Fill. The trig plays only while fill is on.
3. Keep holding and press PAGE again for NOT Fill, a third time to clear the condition.
4. Hold several trigs and press PAGE: they all take the condition that follows the lowest held step's.

## Quick tutorial

1. Press REC for GRID RECORDING and place trigs on steps 1 and 5.
2. Hold TRIG 5 and press PAGE: MICRO TIMING opens with TRIG CONDITION Fill. Play the pattern; step 5 plays only while fill is on (UP or DOWN + PAGE).
3. Hold TRIG 5 and press PAGE again for NOT Fill, a third time to clear the condition.
4. Hold several trigs and press PAGE: they all take the condition that follows the lowest held step's.

## Changes to stock flows

- With a trig held in GRID RECORDING, PAGE no longer moves to the next pattern page (stock does that on PAGE's release). Let go of the trig first.
- Everything else about PAGE is stock's: PAGE alone, FUNC + PAGE (SCALE SETUP), UP or DOWN + PAGE (fill mode), PAGE in a window that uses it, and PAGE in LIVE RECORDING or outside recording.

## Compatibility and limitations

- OS 1.40C, MKII. No stock code is patched: it reads the base's key event (`module_key`), so it installs beside every other module. It claims the gesture TRIG + PAGE.
- Any other condition on the trig (a ratio, PRE, NEI, 1ST, a percentage) is replaced by FILL, and stock has no undo for it.
- Where stock's TRIG + LEFT would not open MICRO TIMING (an audio track whose machine it skips, machine 4 in the Part; GRID RECORDING's other edit tabs), PAGE stays stock's.
- The Rytm module's TRIG + UP/DOWN ratios are not ported: on the Octatrack UP and DOWN set TRIG COUNT in MICRO TIMING.

## How it works

The module takes PAGE's press (and its release) only while a trig key is held in GRID RECORDING, with FUNC, UP and DOWN up, and only where stock's layers would give PAGE to the pattern-page handler. It writes what stock's MICRO TIMING LEVEL editor writes (the trig word's condition bits, in RAM and the battery copy, and the edited flags), lets the sequencer re-read the track, keeps the held trigs as stock's lock editor does, then calls stock's TRIG + LEFT/RIGHT handler to open or refresh MICRO TIMING. The lowest held step decides the next condition and every held step takes it, as on the Rytm.

## Screens and audio

It draws no screen of its own and makes no sound, so it has no screenshots: it opens stock's MICRO TIMING, which shows TRIG CONDITION as it set it.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by Nathaniel Pavel under the MIT licence in LICENSE. It ports his own Analog Rytm MKII module, Quick Trig Conditions.

## Develop

- `python3 -B verify.py`: the host gate. After editing `quick_fill.c`, run `python3 generate.py` to rebuild `quick_fill_core.s`.
- `npm run module:dev -- quick-fill-trig-condition` builds it and tries it on your unit over USB.
- `npm run module:doctor -- quick-fill-trig-condition` checks it.
