# VOID

Version **0.1.1-experimental** · @ilia-murzinov · noise scrape from octabam `modules/void`.

This release is **experimental**. Stage 1 USB evidence is on MKII; Keep, power-cycle and listening taste are Stage 2.

## Overview

VOID is a per-track **noise scrape**: white noise shaped by HPF/COLR, soft-clipped and fed back, amplitude-modulated by an audio-rate LFO or this track's level, then blended with the dry path on BAL. WID opens a second noise for stereo grit. BAL 0 is exact dry.

This Modwerk listing keeps SRC = LFO / TRCK. Upstream AB/CD input, EXT blend and Mute Modes OTFX mute restore need a later base feature and are not in this package.

## Controls

| page | name | range | default | what it does |
|---|---|---|---|---|
| 1 | BAL | 0–127 | 0 | dry↔noise (0 = exact dry) |
| 1 | RATE / REL | 0–127 | 72 | LFO rate, or release when SRC is TRCK |
| 1 | COLR | 0–127 | 64 | noise low-pass; 127 open |
| 1 | HPF | 0–127 | 0 | noise high-pass; 0 bypass |
| 1 | DRV | 0–127 | 0 | soft-clip on noise only |
| 1 | FDBK | 0–127 | 0 | one-sample AC feedback on noise |
| 2 | MODE | 1 / 2 / 3 | 1 | LFO shape or track-envelope curve |
| 2 | ATK | 0–127 | 0 | attack when SRC is TRCK |
| 2 | WID | 0–127 | 0 | mono→stereo noise |
| 2 | SRC | LFO / TRCK | LFO | AM source |

## Usage

1. On an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to VOID, press YES.
2. Press the FX key. Raise BAL and RATE to hear LFO-shaped noise; shape with COLR/HPF.
3. Hold FUNC and press the same FX for SETUP: MODE, ATK, WID, SRC.
4. Set SRC to TRCK so the track level opens the noise. BAL 0 returns to dry, or pick NONE.

## Scrape a track with noise

1. On an audio track, hold FUNC and press FX2, turn LEVEL to VOID and press YES.
2. Press FX2: raise BAL and RATE for LFO scrape; shape with COLR and HPF; add DRV or FDBK on the noise only.
3. FUNC+FX2 for MODE, ATK, WID and SRC. SRC TRCK follows the track level.
4. BAL 0 or NONE in FX SETUP returns to dry.

## Compatibility and limitations

- Effect id `0x21`. Stock 1.40C has no effect on that id. Same page bytes under DARK REV read as DARK's knobs.
- Buffer-free insert on FX1 or FX2. No package stock-DSP hook.
- Known issue: AB/CD physical input and EXT are not in this Modwerk build yet.
- Known issue: with Mute Modes OTFX, a muted track carrying VOID may still scrape; stock mute alone cuts it.
- Up to **three** VOID inserts per DSP core on the unit (fourth refused ~+18% DSP). Static maths still fit four.
- Stage 1+2 USB on MKII (package `333dd706…`): Keep, power cycle and listening passed 2026-12-02. See [TESTING.md](TESTING.md).

## Tests and measurements

See [TESTING.md](TESTING.md). `verify.py` is a standalone dsp_asm LFO/TRCK gate. CPU price 0; frame curve first 4.6 / each 0.9 on medium A01 (`evidence/cpu-price.json`, `evidence/frame-cost.json`).

## Authorship and licences

ilia-murzinov, MIT (`LICENSE`). Ported from [sambanks/octabam](https://github.com/sambanks/octabam) `modules/void` at `8302560f` (PR 1324). Upstream README: `upstream/modules/void/README.md`.

## Screens and audio

MKII captures over USB during Stage 1 trial (package `333dd706…`); provenance in `media/capture.json`. No audio preview file yet.

![FX2 SETUP with VOID highlighted](media/ot-chooser.png)

![FX2 main page: BAL, RATE, COLR, HPF, DRV, FDBK](media/ot-page1.png)

![FX2 SETUP: MODE, ATK, WID, SRC](media/ot-setup.png)

## Develop

- Hear it: `npm run module:dev -- void` (needs a Modwerk base with USB).
- Check it: `npm run module:doctor -- void`.
- Render gate: `python3 modules/void/verify.py` from the staged octabam tree after `module:doctor` or `module:dev` has staged the module.
