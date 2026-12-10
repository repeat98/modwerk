# Echo Hall

Version 0.1.0 · by @GnocchiBalboa · experimental: tested on the author's unit (see TESTING.md).

## Overview

ECHO HALL is a tempo-synced delay that runs into a big, slowly drifting hall, for FX2. The echoes repeat on a note value at the project's tempo and feed the hall, so every repeat turns into space. The hall is a figure-of-eight reverb whose lines move slowly all the time, so its tail never repeats itself; BLUR speeds that movement up until the hall turns into a dense fog. DLY and REV are sends: the dry sound always stays at full level, and a tail rings out when its send comes down. Long echoes darken like a slowing tape.

## Controls

Main page (press FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | TIME | 1/16, 1/8T, 1/8, 1/8., 1/4, 1/4. | 1/4. | The echoes repeat on this note at the project's tempo. Each note takes a sixth of the knob's travel, so a MIDI controller reaches every note. A note longer than 1.29 s is halved until it fits, so it stays in time. Up to 600 ms the repeats stay bright; longer ones darken like a tape slowing down. A tempo change or a new note glides the pitch of the repeats. |
| B | FDBK | 0-127 | 50 | How much of each repeat goes round again: up to 110 the repeats die away; above it they ring on longer and longer, for minutes at 127. |
| C | DLY | 0-127 | 0 | The send into the delay. Turn it down and the repeats already in it ring out. 0 sends nothing. |
| D | BLUR | 0-127 | 0 | Speeds the hall's drift up into the audible: the hall turns dense, like fog or a swarm. 0 keeps the slow drift. |
| E | DCY | 0-127 | 50 | Hall decay, from a very short room at 0 to tens of seconds at 127. |
| F | REV | 0-127 | 0 | The send into the hall, echoes included. Turn it down and the hall rings out. |

Setup page (hold FUNC and press FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A-C | (empty) | | | |
| D | WIDE | 0-127 | 63 | Stereo width of the hall, from mono at 0 to full at 127. The echoes are mono and stay in the middle (to cut costs). |
| E | LCUT | 0-127 | 80 | Removes lows from what enters the delay and the hall, from about 30 Hz to 7 kHz. The dry sound keeps them. |
| F | DAMP | 0-127 | 15 | How quickly the hall and the repeats lose their highs. |

Every knob can be parameter-locked and modulated by an LFO. With DLY and REV at 0 the output is the input, sample for sample.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX2 to open the slot's SETUP, turn LEVEL to ECHO HALL and press YES.
3. Press FX2 for TIME, FDBK, DLY, BLUR, DCY and REV. Hold FUNC and press FX2 again for WIDE, LCUT and DAMP.

On MKI, FUNC is labelled FUNCTION.

## Quick tutorial

1. Select ECHO HALL on FX2 of a track that plays a short sound, a snare or a chord stab: hold FUNC, press FX2, turn LEVEL to ECHO HALL and press YES.
2. Press FX2 and turn DLY up to about 80: the echoes repeat on dotted quarters. Turn TIME to try other notes and FDBK for more repeats. Then turn REV up: the echoes run into the hall. Set its length with DCY.
3. Turn BLUR up slowly: the hall starts to shimmer and turns into a dense fog.
4. Turn DLY and REV back to 0: the echoes and the hall ring out, and the track plays dry again.

## Compatibility and limitations

- FX2 only: it needs the delay buffer the OS gives FX2 instances. It runs on both DSP cores.
- Refused beside Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- A project that selects ECHO HALL on a set without it falls back as described in the base's missing-module rules.
- The echoes are mono. The hall is stereo; WIDE sets its width.
- The echoes repeat at most every 1.29 s: a longer note is halved, so at slow tempos the long notes play twice as fast.
- TIME follows the project tempo, but not the track's speed or swing. The hall's drift runs free.
- The hall runs at 22.05 kHz and the delay line stores 12 bits, which gives both a slightly darker, grainy character.
- Up to three ECHO HALLs run on each DSP core (T1-4 and T5-8); a fourth is refused with NO ROOM until one is changed.
- FDBK and DCY at the top with both sends open can touch full scale for single samples; it never builds up.
- Tested on an MKI. Not tested on an MKII.
- Cost: at most about 203 executed DSP instructions a sample in dsp_host (every knob moving, a trig splitting a block), 0.65x stock SPRING REV's worst (314). Measured on the unit: TESTING.md.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @GnocchiBalboa under the MIT licence in [LICENSE](LICENSE), built from published techniques: the figure-of-eight allpass reverb (Dattorro, JAES 1997) and Schroeder allpasses. No Elektron firmware, routines or tables are used.

## Screens and audio

Captured from the LCD of an MKI over USB on 10 December 2026; provenance and hashes are in [media/capture.json](media/capture.json).

![EFFECT 2 SETUP: ECHO HALL marked at the end of the effect list, beside WIDE, LCUT and DAMP](media/echohall-setup.png)

FUNC + FX2: choose ECHO HALL with LEVEL and press YES. The same page holds WIDE, LCUT and DAMP.

![The FX2 page: TIME, FDBK, DLY, BLUR, DCY and REV](media/echohall-main.png)

FX2: the echoes (TIME, FDBK, DLY) and the hall (BLUR, DCY, REV).

## Develop

- Render gates (need Octabam's DSP tools): `python3 -B verify.py`.
- The DSP code is written by `python3 -B generate.py`; edit that, not echohall.asm.
- Hear it: `npm run module:dev -- echohall` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- echohall`.
