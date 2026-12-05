# Shred

Version 0.1.0-experimental · by @GnocchiBalboa · experimental: tested on the author's unit (see TESTING.md).

## Overview

A kick shaper for FX1 or FX2 of a kick track: it turns a plain bass drum into a hard techno or hardcore kick. Three EQ bells shape the kick before a drive: a boost on the fundamental, a cut beside it that tightens the boom, and a third, higher bell for the bite. The drive squares the kick off into a hard clip. A high-cut then closes over the distortion, and each trig of the track opens it and lets it close again, so every kick starts bright and ends round.

HDCR adds the hardtekk attack: for a moment after each trig the lows stay out of the drive, so the first milliseconds of the kick are a distorted mid tone before the body comes in. It also raises the third bell.

Its frequencies, widths, drive and filter follow the stock EQUALIZER and FILTER, measured on a unit, so the numbers behave like the stock knobs you know. SHRED works in mono: it sums the two sides and writes the same signal to both.

## Controls

Main page (press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | FRQ1 | 0-127 | 36 | Bell 1, a +24 dB boost on the kick's fundamental: 29 to 81 Hz (the stock EQ's FRQ 26 to 42). 36 is about 39 Hz. |
| B | FRQ2 | 0-127 | 36 | Bell 2, a -24 dB cut: 29 to 81 Hz. Set it a little above or below FRQ1 to tighten the boom. 36 is about 39 Hz. |
| C | FRQ3 | 0-127 | 64 | Bell 3, a +16 dB boost (up to +23 dB with HDCR) higher up: 260 Hz to 6.8 kHz (the stock EQ's FRQ 60 to 110). The kick's bite. |
| D | ENV | 0-127 | 108 | How far each trig opens the high-cut: 0 not at all, 127 all the way, wherever CUT stands. |
| E | DCY | 0-127 | 60 | How fast the high-cut closes again after each trig: about 2 ms at 0 to 2 s at 127. |
| F | HDCR | 0-127 | 0 | The hardtekk attack. For this long after each trig (0 off, up to 73 ms at 127) the lows under 312 Hz stay out of the drive, then come back over about 1.5 ms. Bell 3 rises with it from +16 dB at 0 to +23 dB at 127, fast at first: +19.5 dB by 16, +21.3 dB by 32. |

Setup page (hold FUNC and press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | Q1 | 0-127 | 85 | Bell 1's width, as the stock EQ's Q1: higher is narrower. |
| B | Q2 | 0-127 | 127 | Bell 2's width, as the stock EQ's Q2. |
| C | Q3 | 0-127 | 85 | Bell 3's width. |
| D | DIST | 0-127 | 85 | The drive, as the stock FILTER's DIST: no gain up to 32, then +0.37 dB a step (+19.6 dB at 85, about +35 dB at 127), into a hard clip. 0 does not clip at all. |
| E | CUT | 0-127 | 59 | Where the high-cut rests between trigs, as the stock FILTER's WIDTH with BASE 0: 59 is about 240 Hz, 127 lets everything through. It cuts 12 dB an octave, as the stock FILTER at Q 0. |

Every knob can be parameter-locked and modulated by an LFO. When an EQ knob moves, its bell follows within a millisecond; the high-cut follows its envelope smoothly, without clicks.

## Usage

1. Select the kick's audio track with its TRACK key.
2. Hold FUNC and press FX1 (or FX2) to open that slot's SETUP, turn LEVEL to SHRED and press YES.
3. Press FX1 for FRQ1, FRQ2, FRQ3, ENV, DCY and HDCR. Hold FUNC and press FX1 again for Q1, Q2, Q3, DIST and CUT.

On MKI, FUNC is labelled FUNCTION. The envelope and HDCR start on the trigs of the track SHRED sits on.

## Quick tutorial

1. Put a plain kick sample on a track with a trig on every beat, select the track, hold FUNC and press FX1, turn LEVEL to SHRED and press YES. Play: the defaults already make it a hard, distorted kick that opens on every trig.
2. Press FX1 and turn FRQ1 and FRQ2 slowly: the boom moves and tightens. Turn FRQ3 for more or less bite.
3. Turn HDCR to about 30: each kick now starts with a short distorted click before its body. Turn DCY to hear the high-cut close faster or slower after each kick.
4. Hold FUNC and press FX1, then turn DIST down to 0 for a clean, EQ'd kick and back up for the distortion. To compare with the dry kick, choose another effect in the slot's SETUP.

## Compatibility and limitations

- Runs on FX1 or FX2 of any track and on both DSP cores; it needs no buffer.
- Refused beside Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- A project that selects SHRED on a set without it falls back as described in the base's missing-module rules.
- Mono: the left and right inputs are summed and the same signal goes to both sides. Put it before anything that should stay stereo.
- The envelope and HDCR follow only the trigs of the track SHRED sits on. A track without trigs (a thru machine, say) never opens the high-cut: CUT alone sets it.
- It reads the trig from the track's frame record, a place found in the emulator and confirmed on an MKI with the Modwerk base (TESTING.md). Not tested on an MKII. When the base offers its step clock, SHRED will read the trig from there.
- Cost: at most about 201 executed DSP instructions a sample in dsp_host (a trig splitting a block, every knob moving, HDCR running), 0.64x stock SPRING REV's worst (314). Measured on the unit: TESTING.md.
- The bells have fixed gains (+24, -24 and +16 to +23 dB): SHRED is a shaper for kicks, not a general EQ. On full-range material it boosts the lows hard.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @GnocchiBalboa under the MIT licence in [LICENSE](LICENSE). The EQ, drive and filter laws were measured from the stock effects' sound on a unit (shred_ref.py); none of their code or tables is used. The filters are standard state-variable filters (the topology-preserving form) with 48-bit integrators.

## Screens and audio

Captured from the LCD of an MKI over USB on 5 December 2026; provenance and hashes are in [media/capture.json](media/capture.json). No audio recording yet.

![EFFECT 1 SETUP: SHRED marked in the effect list, beside Q1, Q2, Q3, DIST and CUT](media/shred-setup.png)

FUNC + FX1: choose SHRED with LEVEL and press YES. The same page holds the bells' widths, DIST and CUT.

![The FX1 page: FRQ1, FRQ2, FRQ3, ENV, DCY and HDCR](media/shred-main.png)

FX1: the bells' frequencies, the high-cut's envelope and HDCR.

## Develop

- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`.
- Cost: `python3 -B perf.py` prints the figures in evidence/performance.json.
- The laws: `python3 -B shred_ref.py` writes shred_table.py from the measured stock curves.
- Hear it: `npm run module:dev -- shred` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft shred`.
