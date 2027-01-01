# Track Swing

An Analog Rytm MKII mod by Sebastian Nickels (@sn1c). Version 0.4.3, for OS 1.74 with core-ar2 0.7. Tested in rytm-emu against stock OS 1.74, and by the author on an Analog Rytm MKII (OS 1.74).

## Overview

Stock swing is one amount for the whole pattern. Track Swing gives each of the 12 tracks its own amount, so the hats can shuffle harder than the kick, or one track can play straight while the rest swing.

Which trigs swing does not change: a track's swing trigs are the ones stock swings. Only how far they move comes from the track's own value, with stock's own timing math. A track left at PTN follows the pattern's SWING, so existing patterns play exactly as before.

## Controls

Both are in stock's swing popup (FUNC + BANK G), which shows SWING with two columns.

| Control | Action |
| --- | --- |
| LEVEL/DATA | PATTERN: the pattern's swing, 50-80%, as stock. Tracks on PTN follow it. |
| Knob A | TRACK: the selected track's swing in this pattern. Fully left is PTN (follow the pattern), then 50% to 80% in steps of 1%. Default PTN. |
| Pads | Pick the track whose value TRACK shows and knob A sets, as in stock. |

Values are kept with the pattern and saved with the project.

## Usage

Open the swing popup, press the pad of the track to change and turn knob A. Turn it fully left to return the track to the pattern's swing.

### Quick tutorial

1. Hold FUNC and press BANK G: the swing popup shows PATTERN and TRACK side by side.
2. Press a track's pad, then turn knob A to the right: TRACK leaves PTN and sets that track's own swing, 50% to 80%.
3. Play the pattern: that track's swing trigs move by its own amount, every other track by the pattern's.
4. Turn knob A fully left to PTN: the track follows the pattern's swing again.

## How it works

Stock reads the pattern's swing byte in two places when a swing trig fires (its delay, and the next trig's for a slide) and twice more when live recording picks a step. Track Swing replaces those four reads: each takes the track's own value when it has one, else stock's byte, and the arithmetic around them is stock's. The popup's draw gets one more detour, so the two columns are drawn inside stock's popup wherever it shows, under another menu too.

The value is 5 bits per pattern track in core-ar2's mod storage: 0 is PTN, 1-31 are 50-80%.

## Compatibility and limitations

- OS 1.74 only.
- SysEx pattern dumps (for example Transfer backups) have no room for the track values: they are not sent, and a received dump sets every track to PTN. Project saves keep them.
- A project saved with Track Swing and opened without it plays the pattern's swing on every track. Patterns saved without it load as PTN.
- Beside Live Rec Retrig Fix: its Retrig Grid places pad retrigs on the pattern's swing, not a track's own, so a pad roll on a track with its own swing follows the pattern's grid. Recorded hits and sequenced trigs use the track's value.
- Not tested on the unit: performance macros on swung steps, and live recording with micro timing.

## Tests and measurements

In rytm-emu, against stock OS 1.74 at the same settings: per-track timing at 57-80%, retrigs, trig conditions, micro timing, slides, parameter locks, mutes and unmuting while playing, scenes, pattern changes, track speeds and scale modes, clear, undo and paste, live recording from pads and MIDI notes, project save and load, power-off, and the OS upgrade to and from stock. Every timing case matches stock to within 0.04 ms; one of 23 MIDI live-record points lands one micro step apart, from the emulator's input timing jitter. On the author's Analog Rytm MKII: setting tracks in the popup, playback by ear, and saving. See [TESTING.md](TESTING.md).

## Screens and audio

![The swing popup: PATTERN 57%, TRACK PTN for BD](media/swing-popup.png)

FUNC + BANK G opens the popup; BD follows the pattern's 57%.

![TRACK 66% for BD](media/track-66.png)

Knob A sets BD's own swing to 66%; PATTERN stays 57%.

![SD selected: TRACK PTN](media/sd-ptn.png)

Press SD's pad: SD still follows the pattern.

Captured in rytm-emu ([capture record](media/capture.json)); no audio recording.

## Authorship and licences

Original work by Sebastian Nickels, GPL-2.0-only ([LICENSE](LICENSE)). The view walk that finds the popup follows Sidechain Shaper's, by chevyone (GPL-2.0-or-later). It runs on elekloader's core-ar2 by irpina (GPL-2.0-or-later). The firmware locations were found by disassembly of the owner-supplied OS 1.74 and measured in rytm-emu (trigcondition, MIT). No firmware bytes are included.
