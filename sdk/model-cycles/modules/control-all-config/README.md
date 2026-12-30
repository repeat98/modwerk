# Control All Config

A Model:Cycles mod by @durchgemacht. Version 0.1.0-experimental, for OS 1.13 on Modwerk's Model:Cycles base.

## Overview

Choose which tracks follow Control All. Hold TRACK and press TRIG 1-6.

Hold TRACK and turn a knob, and all six tracks change: that is Control All. With this module you take single tracks out
of it. Hold TRACK and press TRIG 1-6 to take a track out or put it back. While you hold TRACK, TRIG 1-6 light for the
tracks that follow.

It works for knob turns, LFO settings, PUNCH, GATE and the machine choice. The active track always follows. When you
switch the unit on, all six tracks follow again.

## Controls

| Control | What it does |
| --- | --- |
| Hold TRACK, press TRIG 1-6 | Takes track 1-6 out of Control All, or puts it back |
| TRIG 1-6 lights while you hold TRACK | Lit: the track follows. Dark: it is out |

With FUNC or PATTERN held as well, TRIG 1-6 do what they do without the module.

## Usage

Change the sound of the drums together and leave the bass and the chords as they are.

### Quick tutorial

1. Hold TRACK and press TRIG 5 and TRIG 6. Their lights go out.
2. Hold TRACK and turn DECAY. Tracks 5 and 6 keep their value.
3. Hold TRACK and press TRIG 5 and TRIG 6 again to put them back.

## Compatibility and limitations

- Built for OS 1.13 only, on Modwerk's Model:Cycles base (6ecdd4b9 or later).
- Takes TRACK + TRIG 1-6 (`key:TRACK+TRIG1` … `key:TRACK+TRIG6`) through the base's `ev_key` and lights them through
  `ev_key_leds`; TRACK + TRIG 7-16 stay free. It patches five stock sites, the five loops in which the OS applies
  Control All, and claims no table of the base.
- The choice is not saved: when you switch the unit on, all six tracks follow.
- The active track always follows, even when its TRIG is dark.
- Volume and pan (hold TRACK, turn LEVEL/DATA) still change on all six tracks.

## Tests and measurements

Tested on a Model:Cycles and in digiemu; see [TESTING.md](TESTING.md). Code 528 bytes, state 4 bytes, in the base's
shared DDR area. Nothing runs in the audio path.

## Authorship and licences

By durchgemacht and Claude, under the GPL-3.0-or-later ([LICENSE](LICENSE)). The module names OS 1.13 routines by address
only; each stock site is an address, a length and a SHA-256 guard. The base and its hooks are Modwerk's.

## Screens and audio

The module has no page and no sound of its own. TRIG 1-6 show which tracks follow while you hold TRACK.
The display is the same as without the module.

![Hold TRACK and turn SWEEP: the display shows Perc Sweep](media/control-all-sweep.png)
