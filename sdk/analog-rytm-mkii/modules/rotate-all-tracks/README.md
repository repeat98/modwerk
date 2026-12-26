# Rotate All Tracks

An Analog Rytm MKII mod by @bgeorge77. Version 0.1.0-experimental, for OS 1.74 on the Modwerk base (core-ar2 0.7). No mod storage: it saves nothing of its own. What has been tested where is in [TESTING.md](TESTING.md).

## Overview

A live recording can come out as a good groove that sits a step early or late. Stock's FUNC + LEFT and RIGHT in GRID RECORDING move one track by a step, so putting it right means doing that on every track. This mod does all twelve tracks and the FX track with one press, with stock's own routine.

## Controls

In GRID RECORDING:

| Keys | What it does |
| --- | --- |
| FUNC + UP | Rotates every track one step later |
| FUNC + DOWN | Rotates every track one step earlier |
| FUNC + LEFT or RIGHT | Rotates the active track only, as in stock |

The screen says `ROTATE ALL TRACKS` each time. The opposite key takes it back. Outside GRID RECORDING nothing is moved.

## Usage

Trigs take everything on their step along: parameter locks, conditions, retrigs, micro timing, trig mutes, accents and slides. Swing trigs stay on their steps, as with stock's keys.

### Quick tutorial

1. Press RECORD for GRID RECORDING, with a pattern that has trigs on a few tracks.
2. Hold FUNC and press UP. The screen says ROTATE ALL TRACKS, and every trig sits one step later. Press other pads with TRK held to see that all the tracks moved.
3. Hold FUNC and press DOWN. Everything is back where it was.
4. Press PLAY and do it again while the pattern plays: all tracks move together.

A track rotates within its own length, so what falls off its end comes back on its first step. Tracks of different lengths each wrap at their own end.

## How it works

One word of the OS changes: the key routine of the sequencer's main view (`0x401cc934`). In GRID RECORDING, FUNC + UP or DOWN runs stock's track shift (`0x400c1d7a`), the one behind FUNC + LEFT and RIGHT, once for each of the thirteen tracks. Every other key goes on to stock. It runs when the key is pressed and adds nothing to the audio path.

Two details differ from pressing stock's keys on each track:

- **Euclidean tracks:** TRO turns by a step too, so the pulses move with the rest. Stock's keys move the trigs and locks under them and leave the pulses.
- **FX track:** the retrig settings of a step without a retrig stay on that step. Stock plays nothing from them.

## Changes to stock flows

FUNC + UP and FUNC + DOWN do nothing on the main screen in GRID RECORDING on stock OS 1.74, so no stock gesture is replaced. Checked in rytm-emu, and left to stock:

- A held TRIG: UP and DOWN open its retrig menu.
- CHROMATIC mode, where FUNC + UP and DOWN move the pads by an octave. Press CHRO to leave it first.
- STEP RECORDING, LIVE RECORDING and recording off.
- The windows and menus that use UP and DOWN, such as ACCENT, SWING, SCALE and the lists.

## Compatibility and limitations

OS 1.74 only. No other library module changes `0x401cc934` or takes these keys on the main screen. Improved Machine Browser and Improved SMPL use FUNC + UP and DOWN in their lists, which take the keys first.

- A track at another speed moves by one of its own steps, so its place in time changes by more or less than the others'.
- While the pattern plays, rotating later repeats one step once and rotating earlier skips one.
- A key kept down repeats, about 13 steps a second, as stock's FUNC + LEFT and RIGHT do. During a long hold the loading icon can show beside the kit name while the unit saves the pattern in the background.
- There is no separate undo: the opposite key takes it back.
- Not tested: SONG mode, external clock, and rotating while a pad is held in recording.

## Tests and measurements

Memory: 1,328 bytes of the shared mod area. Load: none in the audio path. [TESTING.md](TESTING.md) has the tests and what is still open.

## Screens and audio

![The main screen in GRID RECORDING with the ROTATE ALL TRACKS message](media/rotate-banner.png)

Captured in rytm-emu ([capture record](media/capture.json)). It moves trigs and makes no sound of its own, so there is no audio preview.

## Authorship and licences

Idea and design by @bgeorge77. Original work, GPL-3.0-or-later. Addresses of the stock OS are cited, never its bytes. The captures show Elektron's interface: see [media/LICENSE.md](media/LICENSE.md).
