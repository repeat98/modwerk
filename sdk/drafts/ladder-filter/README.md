# Ladder Filter

Version 0.1.0-experimental · by @repeat98 · a draft, not tested on a unit yet.

## Overview

One resonant filter for FX1 or FX2 of any audio track, on the DSP. MODE picks how it filters: **LADR** is a four-pole transistor-ladder low-pass (24 dB an octave) whose resonance runs through a soft clipper and sings close to self-oscillation; **LP12**, **BP12** and **HP12** are a two-pole state-variable low-, band- and high-pass (12 dB an octave). The cutoff moves with FREQ, with the track's own level (ENV, either direction) and with a triangle LFO at the project's tempo. DRIV pushes the track into the filter's soft clipper, and MIX blends the dry track back in.

At its defaults it is an exact passthrough: the track comes out bit for bit as it went in. Move any of FREQ, RES, DRIV, ENV or LFO and the filter fades in over a few milliseconds.

## Controls

| Page | Knob | Range, default | What it does |
|---|---|---|---|
| Main | FREQ | 0–127, 127 | Cutoff, 20 Hz at 0 to 16 kHz at 127, about 1/12 octave a detent: 64 is about 800 Hz |
| Main | RES | 0–127, 0 | Resonance. LADR rings close to self-oscillation at 127; the 12 dB modes reach a Q of about 20 |
| Main | DRIV | 0–127, 0 | Drive into the soft clipper, 0 to +24 dB. The output comes down by up to 3 dB as it rises (from DRIV 39 on), so heavy drive stays under full scale |
| Main | ENV | −64…+63, 0 | The track's level on the cutoff: right of centre opens it, left closes it, up to 8 octaves at full scale. Instant attack, about 100 ms release |
| Main | LFO | 0–127, 0 | Triangle LFO depth on the cutoff, up to 4 octaves either way |
| Main | MIX | 0–127, 127 | Dry/filtered blend: 0 is the dry track exactly, 127 fully filtered. Glides over about 3 ms |
| SETUP | MODE | LADR, LP12, BP12, HP12; LADR | How it filters. A change restarts the filter and fades it in from the dry track |
| SETUP | RATE | 1/16, 1/8, 1/4, 1/2, 1BAR, 2BAR, 4BAR, 8BAR; 1BAR | The LFO's cycle at the project tempo |

FREQ, RES, DRIV, ENV and LFO are worked out once a DSP call (16 samples) and ramp across it, so knob turns, locks and the Octatrack's own LFOs move smoothly.

## Usage

Select an audio track, hold FUNC and press FX1 (or FX2) for its SETUP page, turn LEVEL to LADDER FILT and press YES. MODE (knob A) and RATE (knob B) are on that SETUP page; press FX1 (or FX2) for FREQ, RES, DRIV, ENV, LFO and MIX on knobs A–F. It runs on FX1 or FX2, and on several tracks at once.

## Quick tutorial: a squelchy sweep, then an auto-wah

1. On a track playing a drum loop or a bass line, hold FUNC and press FX1, turn LEVEL to LADDER FILT and press YES. Nothing changes yet: the defaults pass the track through.
2. Press FX1. Turn FREQ (A) down to about 60 and RES (B) up to about 100: the ladder closes over the track and rings at the cutoff. Sweep FREQ to hear it.
3. Turn ENV (D) right to about +40: each loud hit now opens the filter and it closes again after. Turn ENV left of centre instead and the hits close it.
4. Turn LFO (E) to 60, then hold FUNC and press FX1 and set RATE (B) to 1/4: the cutoff sweeps in quarter notes at the project's tempo. Set MODE (A) to BP12 for a thinner, vocal sweep.
5. To get back to the dry track, turn MIX to 0, or set the knobs back to their defaults, or pick NONE in FX1 SETUP.

## Timing

The LFO follows the project's tempo word (tempo24 in the track's record): a tempo change is followed at once. It runs free at that tempo: PLAY does not restart its phase, and it does not follow track speed or swing. Those need the base's step clock (issue #2491), which DSP effects cannot read yet; see the pull request's "Needs from the base". The envelope follows the audio, not the sequencer.

## Compatibility and limitations

- An insert on its own effect id, so no stock effect is replaced. It patches nothing in the stock OS and claims no keys or screens. No buffer: its state is 70 words of its own r7 block.
- Runs on FX1 or FX2 of any audio track, on both DSP cores. Which slot it is on is read from its state block's address, to find the tempo word (r6 + $19 on FX1, r6 + $13 on FX2); FX1's tempo word is read where the track's record puts it, not yet seen on a unit.
- Analog BD currently requires stock DSP effects, so Ladder Filter is declared incompatible with it like the other custom DSP effects.
- DRIV aliases: there is no oversampling, so a loud high note driven hard folds back. At DRIV 0 only a loud tone above about 7 kHz does, faintly (TESTING.md, Sound quality).
- At high RES the resonant peak can reach full scale and clip; that is the ladder's character, not a fault.
- After half a second of digital silence in, the filter states are cleared: a self-oscillating ladder stops when the track goes silent, and no fixed-point residue keeps humming.
- A project that selects LADDER FILT on a unit without it falls back to no effect on that slot.
- Not tested on a unit yet.

## Tests and measurements

See [TESTING.md](TESTING.md). In short: `verify.py` holds `engine.asm` to `reference.py` bit for bit in dsp_host; at most 241.5 executed DSP instructions a sample, 0.77x stock SPRING REV's worst.

## Authorship and licences

Design, DSP code and gates by Jannik Aßfalg (repeat98), written with Claude, under the MIT licence in LICENSE.

Idea: Sam Banks's SPECTRUM in upstream octabam (MIT), a filter pedal with an envelope and an LFO on the cutoff. Its code, tables, settings and data were not used; this is Modwerk's own implementation on the Modwerk base.

The filters are textbook designs: the transistor-ladder layout with its one-sample feedback delay after Stilson and Smith's analysis of the analog ladder for digital implementation (ICMC 1996), and the trapezoidal state-variable filter after Zavalishin, "The Art of VA Filter Design" (2012), and Simper, "Linear Trapezoidal Integrated State Variable Filter" (2013).

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- ladder-filter` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft ladder-filter`.
- `python3 -B test_reference.py` (seconds, no tools), then `python3 -B verify.py` (dsp_host, about five seconds) and `python3 -B perf.py` (about a minute).
