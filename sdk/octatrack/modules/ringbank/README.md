# RINGBANK

Version 0.1.0-experimental · @ilia-murzinov · four Chamberlin ring peaks from octabam `modules/resonator`.

## Overview

FX1 or FX2: four parallel bandpass rings on the input. Page 1 holds PIT1–PIT4,
DECY and MIX. Hold FUNC and press the same FX for GN1–GN4, SCAL and LIM. SCAL 8
is tame; SCAL 127 is the former maximum. Optional LIM is a block limiter after the
mix.

On Modwerk this module is **RINGBANK** (`ringbank`). **Resonator** is a different
catalog entry: eight partials, chord types, Colundi, and up to four voices.

## Controls

| page | name | range | default | what it does |
|---|---|---|---|---|
| 1 | PIT1–PIT4 | 0–127 | 32–80 | band centre pitches (~40 Hz–4 kHz) |
| 1 | DECY | 0–127 | 127 | high rings longer |
| 1 | MIX | 0–127 | 127 | dry/wet; 0 is dry |
| 2 | GN1–GN4 | 0–127 | 64 | band levels |
| 2 | SCAL | 0–127 | 1 | smooth gain; 127 equals former SCAL 70 |
| 2 | LIM | 0–127 | 0 | peak limiter after MIX |

## Usage

1. On an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to RINGBANK and press YES.
2. Page 1: set PIT1–PIT4 apart on resonant material; try DECY low vs high.
3. FUNC+FX: GN1–GN4, SCAL, and LIM. Keep SCAL moderate; raise LIM to tame peaks.
4. Bypass with MIX at 0 or choose NONE in FX SETUP.

## Quick tutorial

1. On a playing audio track, hold FUNC and press FX1 or FX2, turn LEVEL to RINGBANK, press YES.
2. Page 1: set PIT1–PIT4 apart on resonant material; try DECY low vs high.
3. FUNC+FX: GN1–GN4, SCAL, and LIM. Keep SCAL moderate; raise LIM to tame peaks.
4. Bypass with MIX at 0 or choose NONE in FX SETUP.

## Compatibility and limitations

- FX2 preference id **0x20** (decimal 32). **Vibrato** keeps **0x0b**; both may appear in one module set.
- Old stock projects saved with id `0x0b` may still label the slot DARK REV (unchanged stock numbering).
- SCAL 127 can clip inside the ring bank before LIM can limit output (same as octabam).
- Informal MKII USB trial; not device:qualify.

## Tests and measurements

See [TESTING.md](TESTING.md). `verify.py` is a standalone dsp_asm gate with LIM subst.

## Authorship and licences

DSP from `sambanks/octabam` `modules/resonator` at `fb2e276616b2cebef5a38e9b0281566166b82b2c` (MIT). Modwerk id `ringbank`, LIM subst, smooth SCAL. See [LICENSE](LICENSE).

## Screens and audio

Screenshots are from the MKII LCD over USB (dev twin `46a4d71d…`, shipped package `8ee6b57e…`); see `media/capture.json`. No audio preview yet.

![FX2 SETUP: RINGBANK in the chooser](media/ot-setup-chooser.png)

![FX2: PIT, DECY and MIX](media/ot-controls.png)

![FX2 SETUP: GN, SCAL and LIM](media/ot-setup-gains.png)