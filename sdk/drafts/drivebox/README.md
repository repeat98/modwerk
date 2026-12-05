# Drivebox

Version 0.1.0-experimental · by @jrs1717 · a draft: bit for bit against its model in `dsp_host`, not yet run on a unit.

## Overview

Drivebox is a heavy distortion for an audio track's FX1 or FX2 slot, voiced four ways by MODE:
- **CRNCH:** a single stage into a hard knee. Bright, aggressive, classic hard clipping.
- **SAW:** an upper-mid push into a soft stage and a hard clip, the lows and highs lifted after: a chainsaw buzz.
- **METAL:** a tight low cut into a soft stage and a hard clip, with a full three-band EQ after: high-gain metal.
- **TUBE:** a biased soft stage, so even harmonics and a warmer edge; SAG makes loud notes squash and bloom.

TIGHT cuts the lows before the drive, GAIN pushes the stages, LOW, MID and HIGH shape the result around MIDF, PRES opens the top for bite, GATE silences the hiss between notes, and LEVL and MIX set the level and the blend with the dry track.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | GAIN | 0-127 | 64 | Drive: how hard the stages are pushed. 0 is a light crunch, 127 saturated. |
| Main | B | LOW | 0-127 | 64 | The lows after the drive: 64 the voicing's own, 0 none, 127 about +12 dB. |
| Main | C | MID | 0-127 | 64 | The mids around MIDF: 64 the voicing's own, 0 scooped out, 127 about +12 dB. |
| Main | D | HIGH | 0-127 | 64 | The highs after the drive: 64 the voicing's own, 0 none, 127 about +12 dB. |
| Main | E | LEVL | 0-127 | 64 | Output level: 64 about the dry track's, 127 about +6 dB. |
| Main | F | MIX | 0-127 | 127 | Dry/distorted blend. 127 is the distortion alone. |
| Setup | A | MODE | CRNCH, SAW, METAL, TUBE | CRNCH | The voicing (above). |
| Setup | B | MIDF | 0-127 | 64 | The mid band's centre, 200 Hz to 3 kHz. LOW and HIGH sit below and above it. |
| Setup | C | TIGHT | 0-127 | 32 | Cuts the lows before the drive, 20 Hz to 900 Hz, for a tighter, less flubby distortion. |
| Setup | D | GATE | 0-127 | 0 | Noise gate: silences the distortion's hiss between notes. 0 is off. |
| Setup | E | PRES | 0-127 | 32 | Presence: lifts the highs and opens the cabinet roll-off for more bite. |
| Setup | F | SAG | 0-127 | 0 | Squash and bloom: loud notes drive less and, on TUBE, shift the bias, like a tube amp. |

## Usage

Select an audio track, hold FUNC and press FX1 (or FX2), turn LEVEL to DRIVEBOX at the end of the list and press YES. Press FX1 for the main page (GAIN, LOW, MID, HIGH, LEVL, MIX); hold FUNC and press FX1 for the setup page (MODE, MIDF, TIGHT, GATE, PRES, SAG).

## Quick tutorial

1. Put Drivebox on FX1 of a track playing a bass line, a guitar or a synth. At the defaults it is CRNCH at GAIN 64.
2. Turn GAIN up for more drive, and LEVL to match the level of the dry track.
3. Hold FUNC and press FX1, and step MODE through SAW, METAL and TUBE.
4. On METAL, scoop MID and sweep MIDF; raise TIGHT for a tighter low end and GATE to silence the hiss between notes.
5. On TUBE, raise SAG and play harder and softer to hear it squash and bloom.

## Compatibility and limitations

- FX1 or FX2, any audio track. Buffer-free: no delay line.
- With GATE at 0, silence in gives exact silence out.
- Knob moves glide over a call (16 samples) for LEVL, MIX and the gate; GAIN and the EQ step once a call.
- A MODE change fades the effect out and swaps the voicing once it is silent, then fades back in.
- Driven hard it aliases (a bright, gritty edge on high notes), as heavy digital distortion does; the band-limit into the clipper and the two-pole cabinet soften it. TUBE with SAG high leaves a little DC on loud high notes.
- Cost: at most 377.9 executed DSP instructions a sample in dsp_host, 1.20x stock SPRING REV.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox, Grainbox and Cassettebox do. Over USB the base gives each its own id; in a card set only one of them fits.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in LICENSE. Inspired by distortion pedals and tube stages in general, with no product's code, tables, names or labels.

## Screens and audio

Captured from the author's MKII on its flashed base with Drivebox kept (package c58dbaa4):

![FX1 SETUP page with an effect list running from COMB FILTER to Euclid, Drivebox selected; knobs labelled CRNCH (MODE), MIDF, TIGHT, GATE, PRES and SAG.](media/ot-location.png)

![FX1 main page titled DRIVEBOX with knobs GAIN, LOW, MID, HIGH, LEVL and MIX.](media/ot-controls.png)

## Develop

- Hear it: `npm run module:dev -- drivebox --cycles 378 --cycles-kind executed --state 80 --buffer 0 --slots both`.
- Check it: `npm run module:doctor -- --draft drivebox`; `python3 -B verify.py` holds the engine to `reference.py` in `dsp_host`. `engine.asm` is written by `gen_engine.py` from `reference.py`: edit those, not the engine.
