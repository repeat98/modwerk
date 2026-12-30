# Fall910

Pitch the repeats up or down, set a fixed delay, or bend notes with modulation or your playing dynamics.

## Overview

Every trip around the loop shifts the previous echo. A ten-bit delay line and a moving splice give the repeats a grainy edge. Man sets a ratio, Delay fixes the time, A-F alternates pitch and Env bends harder on louder notes.

**Start with low monitoring volume and FDBK at 44. High feedback can sustain a loud tone. A-F is a pitch effect and cannot prevent acoustic feedback.**

## Usage

Use the page buttons to move between the three sets of knobs.

### Quick tutorial

1. Add Fall910 to a spare slot in the Delay group on the original MS-70CDR.
2. Set FDBK to 44 and RTN to 32. Play a short note at RATIO 0.97, then try 1.12.
3. On page three choose Delay and shorten TIME. For a pitch bend, switch to Env and vary your attack.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | RATIO | 0.97 | Playback rate from 0.50 to 2.00 in steps of 0.01. Stored as 0–150 with 47 at 0.97. |
| 1 | FDBK | 48 | Sends the return back into the compressor. Zero gives one pass. Range 0–100. |
| 1 | RTN | 65 | Adds the echo to the dry signal without changing feedback. Range 0–100. |
| 2 | DELAY | 60ms | Adds 0, 30 or 60 ms to the pitch circuit. The first echo at unison lands around 24, 55 or 84 ms. |
| 2 | FINE | 0 | Adds −50 to +50 units of 0.0001. The combined ratio stays within 0.50–2.00. Stored as 0–100 with 50 at zero. |
| 2 | DRIVE | 40 | Raises the send level into the compander and converter and trims the output to compensate. 40 is unity gain into the circuit. Range 0–100. |
| 3 | MODE | Man | Man uses RATIO and FINE. Delay uses TIME. A-F alternates pitch by AMT. Env uses AMT to set sensitivity. |
| 3 | TIME | 105 | Delay Only has 16 nominal times from 0 to 112.5 ms in 7.5 ms steps. The clock makes the measured steps about 7.64 ms. |
| 3 | AMT | 50 | Sets A-F depth from zero to about ±15%, or Env sensitivity from low to high. Range 0–100. |

## Compatibility and limitations

The H910 inspired the pitch circuit. High feedback can sustain sound, including on patches from the 0.10 prototype. Start fresh at FDBK 44. The effect takes one Delay slot and reserves 85 DSP units out of 225 on stock 2.10 or 300 on MIDISTOMP 2.0.5. The effect used 10.1% CPU alone and 11.3% in the four-effect patch at Man, RATIO 0.97, FDBK 44, RTN 32.

Back up the pedal before installing. Select the effect in the library, sync the set over USB and restart the pedal. The hardware test used MIDISTOMP 2.0.5. See [the test record](TESTING.md) for what ran, including the limits of the four-effect patch.

## Tests and measurements

The USB readback matched the release file. The pedal ran it alone and in a saved four-effect patch. The author played all four and reported that they sounded good. The [test record](TESTING.md) identifies the exact release and its measured load.

## Authorship and licences

Jannik Aßfalg wrote the effect and drew the panel and diagram under MIT. The compiled file includes Berbasoft’s Ziddle C runtime under 0BSD. See [the licences](LICENSE), [source and design references](https://github.com/repeat98/ZoomMultistompZDL/tree/f0a4e7e5794b4e229da77f2899d70a83408347fd/src/custom/fall910) and [release 0.20](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/fall910-0.20).

## Screens and audio

![Fall910 panel with RATIO, FDBK, RTN](media/fall910-screen.png)

In the Delay group, set RATIO below 1.00 and FDBK to 44 for falling echoes. The static panel comes from the effect file. The pedal draws the dials over it.
