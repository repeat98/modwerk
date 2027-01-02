# Rename MIDI Parameters

Version 0.1.0-experimental · by @GnocchiBalboa · a draft, tried on one Octatrack MKI.

## Overview

MIDI CONTROL 1 and 2 label their knobs CC1 to CC10. This module gives each of them a name of your own, up to four characters, such as CUTF or RESO. Every MIDI track has its own ten names, and they hold for the whole project, in every bank and Part. A name belongs to the knob, not to the CC number it sends.

## Controls

| Control | Action |
| --- | --- |
| CUE + click a knob on MIDI CONTROL 1 (C-F) or 2 (A-F) | Opens the stock name editor for that knob |
| YES / NO in the editor | Keeps the name / cancels |

FUNC + click still switches a CC knob on or off. PB and AT keep their names.

## Quick tutorial

1. On a MIDI track, press FX1 for MIDI CONTROL 1.
2. Hold CUE and click knob C (CC1).
3. Enter CUTF and press YES. The knob now reads CUTF.
4. To get CC1 back, open the editor again and clear the name.

## Compatibility and limitations

- OS 1.40C on a Modwerk base, over USB.
- COPY MIDI TRACK and PASTE MIDI TRACK take the names along, and UNDO puts the old ones back. Copying only the trigs (GRID RECORDING) or a page leaves the names.
- A name is written to `ccnames.work` in the project folder as soon as you press YES; the project need not be saved. SAVE PROJECT also keeps a copy (`ccnames.strd`), and RELOAD PROJECT brings back the names of that last save. While the Octatrack uses the card itself, the name follows right after. CC NAMES NOT SAVED means the card refused it; the module tries again. Without the module the project loads as always, with the stock labels.
- The SETUP pages keep the stock names.
- The Midi Mode 2 draft patches the same label (0x4004e474) for PB and AT. Both need a shared base hook there before either is listed.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Code by GnocchiBalboa, MIT. The project-file handling is adapted from Pattern Mute by Jannik Aßfalg (MIT).

## Screens and audio

None yet.
