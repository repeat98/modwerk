# Swirl77

A stereo phaser with a shared sweep that narrows as you turn up RATE.

## Overview

A pair of moving notches gives held chords a vowel sound. At slow speeds the sweep reaches further. Both channels move together but keep separate filter memories, so a stereo delay stays wide.

**Start with LEVEL below 50. COLOR UP adds resonance and can make peaks much louder.**

## Usage

Use the three knobs below the screen.

### Quick tutorial

1. Add Swirl77 to a spare slot in the Delay group on the original MS-70CDR.
2. Hold a chord at RATE 35 with COLOR set to DOWN and LEVEL at 41.
3. Switch COLOR to UP, then raise RATE towards 80 to hear the sweep narrow.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | RATE | 50 | 20, 50 and 80 approximate 9, 12 and 3 o’clock. Higher speeds narrow the sweep. Range 0–100. |
| 1 | COLOR | DOWN | UP adds feedback, changes the sweep depth and slows the cycle at a given RATE. |
| 1 | LEVEL | 50 | Linear output trim from mute to twice nominal gain. Range 0–100. |

## Compatibility and limitations

The sweep follows published measurements of a 1977 Issue J phaser. It runs freely without tempo sync. The effect takes one Delay slot and reserves 41 DSP units out of 225 on stock 2.10 or 300 on MIDISTOMP 2.0.5. The effect used 4.9% CPU alone and 5.6% in the four-effect patch at RATE 35, COLOR DOWN, LEVEL 41.

Back up the pedal before installing. Select the effect in the library, sync the set over USB and restart the pedal. The hardware test used MIDISTOMP 2.0.5. See [the test record](TESTING.md) for what ran, including the limits of the four-effect patch.

## Tests and measurements

The USB readback matched the release file. The pedal ran it alone and in a saved four-effect patch. The author played all four and reported that they sounded good. The [test record](TESTING.md) identifies the exact release and its measured load.

## Authorship and licences

Jannik Aßfalg wrote the effect and drew the panel and diagram under MIT. The compiled file includes Berbasoft’s Ziddle C runtime under 0BSD. See [the licences](LICENSE), [source and design references](https://github.com/repeat98/ZoomMultistompZDL/tree/a62d55959235adcf1ff0f410c907f3fbb909cab1/src/custom/swirl77) and [release 0.10](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/swirl77-0.10).

## Screens and audio

![Swirl77 panel with RATE, COLOR, LEVEL](media/swirl77-screen.png)

In the Delay group, hold a chord and switch COLOR to UP for a deeper sweep. The static panel comes from the effect file. The pedal draws the dials over it.
