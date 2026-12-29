# Tide23

Two modulated delay lines turn a single echo into a moving stereo reverb.

## Overview

In Verb, one delay line feeds the other and a common oscillator bends both clocks. A short chord opens out across the stereo field. Echo brings the repeats to the centre. The send sums the inputs to mono and the dry signal stays stereo.

**Start with RTN at 26 and REGEN at 74. Give the return room to add to your dry signal.**

## Usage

Use the page buttons to move between the three sets of knobs.

### Quick tutorial

1. Add Tide23 to a spare slot in the Delay group on the original MS-70CDR.
2. Set RANGE to 100ms and REGEN to 74, then choose Verb and lower RTN to 26.
3. Strike a chord. On page three, compare DEPTH at 0 and 35 as it fades.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | RANGE | 100ms | Picks the 50, 100, 200 or 400 ms tap family. The numbers refer to Echo at its slowest clock. |
| 1 | DELAY | 58 | Higher values speed up the clock, shorten the delay and raise pitch while the knob moves. Range 0–100. |
| 1 | REGEN | 90 | Raises the amount fed back. The last few positions give the longest tails. Range 0–100. |
| 2 | MODE | Verb | Echo gives the same repeats on both sides. Verb connects two lines in series with cross feedback. |
| 2 | TONE | 78 | Opens the return filter. Range 0–100. |
| 2 | RTN | 62 | Adds the effect to the original stereo signal. Zero leaves only dry sound. Range 0–100. |
| 3 | RATE | 26 | Sets the speed of a common triangle oscillator from about 0.1 to 10 Hz. Range 0–100. |
| 3 | DEPTH | 35 | Sets the amount of clock modulation. Zero stops the pitch movement. Range 0–100. |
| 3 | DRIVE | 50 | Sets the level into the companders with inverse trim on the return. Strong transients round off first. Range 0–100. |

## Compatibility and limitations

The clock and feedback model draws on the VRS-23 service manual. Echo uses the same return on both channels. The effect takes one Delay slot and reserves 89 DSP units out of 225 on stock 2.10 or 300 on MIDISTOMP 2.0.5. The effect used 13.0% CPU alone and 14.3% in the four-effect patch at Verb, RANGE 100ms, REGEN 74, RTN 26, DEPTH 35.

Back up the pedal before installing. Select the effect in the library, sync the set over USB and restart the pedal. The hardware test used MIDISTOMP 2.0.5. See [the test record](TESTING.md) for what ran, including the limits of the four-effect patch.

## Tests and measurements

The USB readback matched the release file. The pedal ran it alone and in a saved four-effect patch. The author played all four and reported that they sounded good. The [test record](TESTING.md) identifies the exact release and its measured load.

## Authorship and licences

Jannik Aßfalg wrote the effect and drew the panel and diagram under MIT. The compiled file includes Berbasoft’s Ziddle C runtime under 0BSD. See [the licences](LICENSE), [source and design references](https://github.com/repeat98/ZoomMultistompZDL/tree/764466fdd150522399efb48fed63560d51301867/src/custom/tide23) and [release 0.10](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/tide23-0.10).

## Screens and audio

![Tide23 panel with RANGE, DELAY, REGEN](media/tide23-screen.png)

In the Delay group, start at RANGE 100ms and turn REGEN down to 74 for a shorter tail. The static panel comes from the effect file. The pedal draws the dials over it.
