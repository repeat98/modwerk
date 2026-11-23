# Control All Config

A Model:Cycles mod by @durchgemacht. Version 0.1.0-experimental, for OS 1.13 on Modwerk's Model:Cycles base.

## Overview

Holding TRACK and turning a knob changes that parameter on all six tracks (Control All). Control All Config lets you
choose which tracks it reaches: hold TRACK and press TRIG 1-6 to take a track out or put it back. While TRACK is held,
TRIG 1-6 light for the tracks that follow and stay dark for the ones you took out.

Control All then skips the tracks you took out everywhere the OS applies it to all six tracks: a turned knob, a value
set on every track (such as LFO depth), the LFO destination, TRACK + PUNCH/GATE and the machine choice. The active
track always follows, so the knob never seems dead. Nothing changes until you press TRACK + TRIG; after a power cycle
every track follows again.

It is the Modwerk module of the standalone Control All Config 1.0, with the same behaviour. The keys and LEDs now go
through the base's shared hooks (`ev_key`, `ev_key_leds`) instead of patching the track selection's own entries, so
later modules can use TRACK + other keys beside it.

## Controls

| Control | What it does |
| --- | --- |
| TRACK + TRIG 1-6 | Takes track 1-6 out of Control All, or puts it back |
| TRIG 1-6 LEDs while TRACK is held | Lit: the track follows Control All. Dark: it is left out |

The gesture counts where the OS opens its track selection: TRACK held without FUNC and without PATTERN. With FUNC or
PATTERN held as well, TRIG keys do what they do in stock.

## Usage

### Quick tutorial

1. Hold TRACK. TRIG 1-6 light: all six tracks follow Control All.
2. Still holding TRACK, press TRIG 5 and TRIG 6. Their LEDs go dark.
3. Still holding TRACK, turn DECAY. Tracks 1-4 change; 5 and 6 keep their value.
4. Hold TRACK and press TRIG 5 again to put track 5 back.

## Compatibility and limitations

- Built for OS 1.13 only, on Modwerk's Model:Cycles base: core-mc 0.3 with `ev_key_leds`.
- Takes TRACK + TRIG 1-6 (`key:TRACK+TRIG1` … `key:TRACK+TRIG6`); TRACK + TRIG 7-16 stay free. Patches five stock
  sites, the five Control All loops, which only this module uses.
- The choice is kept in RAM only: after a power cycle every track follows again.
- The active track always follows, even when its TRIG is dark.
- TRACK + LEVEL/DATA (volume and pan on every track) are not covered, as in Control All Config 1.0.

## Tests and measurements

Tested on a Model:Cycles and in digiemu; see [TESTING.md](TESTING.md). Code 528 bytes, state 4 bytes, in the base's
shared DDR area. Nothing runs in the audio path.

## Authorship and licences

By durchgemacht and Claude, under the MIT licence ([LICENSE](LICENSE)), as the standalone Control All Config. The
module names OS 1.13 routines by address only; each stock site is an address, a length and a SHA-256 guard. The base
and its hooks are drumkilla's core-mc (GPL-2.0-or-later) and Modwerk's.

## Screens and audio

The module draws nothing and plays nothing: it shows its state on TRIG 1-6 while TRACK is held.
