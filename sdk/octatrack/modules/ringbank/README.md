# RINGBANK

Version **0.1.0-experimental** · @ilia-murzinov · four Chamberlin bandpass rings from octabam `modules/resonator`.

This release is **experimental**. Behaviour matches the octabam port on MKII trials, but the catalog entry, FX2 id **0x20**, and site docs are still settling. Try it on a copy of a Part or a dev twin before you rely on it in a finished set.

## Overview

RINGBANK is a ring **filter bank**, not a single resonator. Each hit feeds four high-Q bandpass peaks in parallel. You tune where they ring (PIT1–PIT4), how long they hang (DECY), and how loud the wet layer sits (MIX). On FX SETUP, GN1–GN4 balance the bands, **SCAL** opens gain without jumping straight to the old “maximum” curve, and **LIM** can pull the mixed peaks down after the bank.

Think drum hits, plucks, noisy loops, and resonant tails: short material wakes four singing bands; long DECY lets them decay like struck metal or glass.

## RINGBANK and catalog Resonator

The DSP lineage is octabam `modules/resonator`, so the name overlaps with **[Resonator](https://modwerk.app/module/resonator/)** in the Modwerk catalog. That module is a different effect by a different author.

| | **RINGBANK** (this module) | **Resonator** (catalog) |
|---|---|---|
| Engine | Four fixed bandpass peaks you detune | Eight partials shared by one to four voices |
| Pitch | **PIT1–PIT4**: four independent band centres | **PTCH** root, **CHRD** chords, **SCALE** in a key |
| Colour | High-Q rings on what you feed the track | **TYPE** bodies (string, bar, bell, drum, …), **TONE** filter |
| Setup page | **GN1–GN4**, smooth **SCAL**, peak **LIM** | **COLUN** Colundi snap, **VOIC**, **TYPE**, **SCALE** |

Use **RINGBANK** when you want four spectral peaks from hits, plucks, or noisy loops. Use **Resonator** when you want chord stacks, Colundi tuning, or body-shaped modes. Both can sit in the same module set on different FX slots.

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

1. On an audio track, hold **FUNC** and press **FX1** or **FX2**, turn **LEVEL** to **RINGBANK** and press **YES**.
2. Press the same **FX** for page 1. Spread **PIT1–PIT4** on material with body or noise; try **DECY** low for tight rings, high for long tails.
3. Hold **FUNC** and press the same **FX** for **GN1–GN4**, **SCAL**, and **LIM**. Keep **SCAL** modest at first; raise **LIM** if the bank gets hot before **MIX**.
4. Bypass with **MIX** at 0 or choose **NONE** in FX SETUP.

## Ring a hit into four bands

1. On a playing audio track, hold FUNC and press FX2, turn LEVEL to RINGBANK and press YES.
2. Press FX2: spread PIT1–PIT4 on a drum or noise hit; raise DECY to let the bands sing longer.
3. Turn MIX down to taste, then FUNC+FX2 for GN1–GN4 and SCAL. Add LIM if the wet layer clips.
4. Pick NONE in FX SETUP or set MIX to 0 to go dry.

## Compatibility and limitations

- FX2 preference id **0x20**. **Vibrato** keeps **0x0b**; both may appear in one module set.
- Old stock projects saved with id **0x0b** may still label the slot DARK REV.
- **SCAL** at 127 can clip inside the bank before **LIM** sees the sum (same as octabam).
- First catalog release: tested on MKII over USB; see [TESTING.md](TESTING.md).

## Tests and measurements

See [TESTING.md](TESTING.md). `verify.py` is a standalone dsp_asm gate with LIM subst.

## Authorship and licences

DSP from `sambanks/octabam` `modules/resonator` at `fb2e276616b2cebef5a38e9b0281566166b82b2c` (MIT). Modwerk id `ringbank`, LIM subst, smooth SCAL. See [LICENSE](LICENSE).

## Screens and audio

MKII captures over USB (package `8ee6b57e…`); provenance in `media/capture.json`. A dedicated FX SETUP frame for GN/SCAL/LIM is still to capture. No audio preview yet.

![FX2 SETUP with RINGBANK in the effect list](media/ot-setup-chooser.png)

![FX2 performance page: PIT1–PIT4, DECY and MIX](media/ot-controls.png)