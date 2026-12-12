# HH Alloy

## Overview

HH ALLOY, a digital hi-hat for the Analog Rytm MKII (OS 1.74), by @chevyone. Version 0.1.0-experimental.

The classic 909-style hat of house music. One open hat, played from a small sample ROM: chevyone's own hit, 500 ms, mono, kept at 6 bits and read at 32 kHz, the depth and fixed hat clock of the early-80s drum machines' hat ROMs. The quantisation and the reading's images give it the grain of those machines. An envelope shapes it from a closed hat to the whole ring, the strike's first milliseconds and the colour can be pushed, and the voice's stream then goes through the track's own analog filter, AMP and OVR, as Analog BD's does. It costs about 2.3 % of the audio block while it rings (3.1 % at its dearest block), measured on a MKII.

## Controls

| A TUN | B DEC | C STK | D COL |
| --- | --- | --- | --- |
| **E** – | **F** – | **G** – | **H LEV** |

- **TUN**, Tune: the ROM's reading rate, centred at 64 (32 kHz), 3/8 of a semitone a step over ±0.625 octave. Faster is higher and shorter, slower lower and longer: at 127 the hit lasts about 324 ms, at 0 about 771 ms.
- **DEC**, Decay: the envelope over the hit's own ring. 127 leaves it open: the hit sounds as recorded, all 500 ms. Lower closes it: it holds for a twentieth of its fall (at most 20 ms), then falls 60 dB in 132 ms at 0 up to 1.5 s at 126, evenly on a log scale.
- **STK**, Strike: the hit's first 6 ms. 64 as recorded, 127 up to twice as loud, 0 down to nothing.
- **COL**, Colour: a tilt around 2 kHz. 64 as recorded, 0 darker, 127 brighter.
- **LEV**, Level: the voice's level into the filter, as every Rytm machine has.
- E, F and G have no parameter. The page still draws their dials, unlabelled; turning them does nothing.

**Velocity** plays the hit louder (127 at full, 100 at 82 %, 30 at 37 %) and with more strike (STK up 1 for every 2 of velocity over 100, down below).

**Locks and turns.** DEC, STK and the velocity are taken when the hit starts and hold for the hit: a step locked to a long DEC rings out even when the next step goes back to a short one, so closed and open hats alternate on one track. TUN and COL follow a turn or a lock while the hit rings, gliding over about 5 ms.

## Usage

The CH and OH tracks' machine lists, in the HH section (FUNC + SRC). CH and OH share one voice, as on stock, so a closed hat on CH cuts an open one on OH: the new hit starts from where the old one's level is, without a click. Only that voice runs HH ALLOY, so at most one rings at a time.

### Quick tutorial

1. Select the CH track, press FUNC + SRC, choose HH ALLOY in the HH section and press YES. Play the pad: the whole open hat.
2. Put a trig on every 16th step and turn DEC down to 20 for a closed hat.
3. Lock DEC to 127 on steps 3, 7, 11 and 15 (hold the trig, turn B): open hats between the closed ones, on one track.
4. Turn STK up for a harder stick, COL down for a darker hat, TUN down for a lower, longer one.
5. Choose HH ALLOY on the OH track too: a closed hat on CH cuts the open one on OH, as stock's hats do.

### Changes to stock flows

None: HH ALLOY is a machine of its own in the machine list. Choosing another machine, kits, sound locks and saving work as for a stock machine.

## Compatibility and limitations

- Built for OS 1.74 on the Modwerk base's digital voices (the voices variant; send-bus when the set also holds a send effect). It takes machine slot 41 and nothing else: no stock site, no key gesture.
- The CH/OH voice only: not CY or CB.
- E, F and G show unlabelled dials that do nothing: the base draws a dial for each of a machine's eight knobs, and the hidden slot 41 has a stock record for each. Showing them as stock's empty boxes needs a change in the base.
- The hit keeps its own DC offset (about 4 % of full scale): at 6 bits its quiet tail rides on it and rings to the end; taken out, the tail rounded to silence from 430 ms.
- Memory: about 18.7 KB of the shared module area (the 16 KB ROM most of it).

## Tests and measurements

Host tests of the voice (`tools/rom_test.c`); on a MKII the pinned package passes the seven cases (beside SY RAVE and SY MONO too), a project save and a power cycle, and the CPU: [TESTING.md](TESTING.md).

## Authorship and licences

Original work by chevyone, GPL-3.0-or-later ([LICENSE](LICENSE)). The hit in `src/ha_rom_table.h` is chevyone's own sound, made from a synth patch with no factory sample or recording, and released with the module under the same licence; `tools/gen_rom.py` turns the recording into the table. The build carries no Elektron code or tables and no instrument's samples.

## Screens and audio

Captured on a MKII running HA24 (the pinned package alone on a development base, RAM-booted), the screen read over USB ([capture.json](media/capture.json)):

- ![HH ALLOY in the machine list](media/machine-list.png) HH ALLOY in the HH section of the CH track's machine list (FUNC + SRC).
- ![HH ALLOY's SYNTH page](media/synth-page.png) The SYNTH page.

No audio yet.
