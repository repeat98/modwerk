# Push Pull

Version 0.1.0-experimental · by @Andrey-Sidorkin · developed and tried on the author's MKII; TESTING.md says which build ran where.

## Overview

A passive program EQ for any track's FX1 or FX2. Each side boosts and cuts at once, the way the classic passive program equalizers do: LBA lifts a low shelf and digs a dip a few octaves above it together, so a kick or bass gets weight without mud on one knob. The high side adds a peak with a shelf cut above it, TUBE a soft colour on the lows and mids, and DELTA lets you hear only what changed.

## Controls

Page 1:

- **CPS** (20, 30, 60, 100, 150 Hz; default 60): the low corner. The dip sits about three octaves above.
- **LBA** (0–127, default 0): low boost and cut together. Flat at 0, about +6 dB at 64 and +10 to +11.5 dB with a −5 dB dip above it at 127, evenly in dB along the knob.
- **KPS** (a seven-position switch: 3, 4, 5, 8, 10, 12, 16 kHz; default 10): the high peak. The shelf cut above it follows.
- **HQ** (0–127, default 64): the high peak's width, sharp at 0, broad at 127.
- **HBA** (0–127, default 0): high boost with a gentle shelf cut above it. Flat at 0, a peak of about +12 dB at 127 (+18 to +20 dB with HQ sharp, +8 to +9 dB with it broad), evenly in dB along the knob.

SETUP page (press FX1 or FX2 twice quickly, or hold FUNC and press it):

- **TUBE** (0–127, default 0): tube colour. It adds a 2nd and a little 3rd harmonic to the part below 3 kHz, beside the signal, so the bass keeps its weight; off at 0, at 127 a loud bass's 2nd harmonic sits about 11 dB under it. The highs pass untouched.
- **OUT** (−64…+63, default 0): output level (OUT/64)², silence at −64, 0 dB at 0, +12 dB at +63.
- **DELTA** (OFF, ON; default OFF): ON plays only what PUSH PULL adds or takes away (wet minus dry).

## Usage

Hold FUNC and press FX1 (or FX2) on an audio track, turn LEVEL to PUSH PULL and press YES. Press FX1 (or FX2) for CPS, LBA, KPS, HQ and HBA; press it twice quickly (or hold FUNC and press it) for TUBE, OUT and DELTA on its SETUP page.

![FX1 SETUP list with PUSH PULL selected](media/push-pull-chooser.png)
![FX2 page: CPS, LBA, KPS, HQ, HBA](media/push-pull-page.png)
![FX2 SETUP page: TUBE, OUT, DELTA](media/push-pull-setup.png)

## Quick tutorial

1. Put PUSH PULL on a kick or bass track, leave CPS at 60 and turn LBA to about 60: the low end grows and tightens.
2. Lower OUT until the level matches the dry track, then turn DELTA ON to hear just the boost and the dip.
3. Turn DELTA OFF, set KPS to 10 and HBA to about 40 for air on top; turn TUBE up to taste. LBA, HBA and TUBE at 0 and OUT at 0 bring back the dry sound.

## Compatibility and limitations

- Needs Modwerk base 0.8.11 or later. Bases 0.8.7 to 0.8.10 install it but leave it out of the FX lists.
- Shares no patch, key or screen with any other module or the base (`modules:compat`). Beside Analog BD: not tested. Over USB the base gives it its effect id; there is no free id left for a card build.
- **Beside Sidechain Compressor:** PUSH PULL takes a big piece of the DSP memory. If a project opens on a Part with it and several more effects on T5–T8, SIDECHAIN PAUSED / DSP MEMORY can appear: the sidechain stops and COMPRESSOR loses its KEY and MON. What brought it back on the author's MKII: with the sequencer stopped, stay about a minute on a pattern of a Part without PUSH PULL, then go back. It can return after a power cycle.
- Every knob glides to its new value within a few milliseconds, so locks, scenes and Part changes do not click. DELTA switches at once.
- TUBE runs without oversampling, to keep the DSP cost near stock SPRING REV. It adds the 2nd and 3rd harmonics of the part below 3 kHz. They hardly fold back, until a hot bass with LBA up drives it past full scale: there it clips and adds higher harmonics too. Turn the track down before it for a cleaner tone.
- Big boosts at OUT 0 can reach full scale: lower OUT as you raise LBA or HBA.
- No latency: DELTA and the dry path are aligned sample for sample.
- DELTA plays everything PUSH PULL changes, not only the added bass: the dip's cut in the low mids, and the phase shift any analogue-style EQ puts around its corners, are heard too (at CPS 60 and LBA 64 the difference at 1 kHz is only 8 dB below the one at 60 Hz).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original Modwerk code by Andrey-Sidorkin, under the licence in LICENSE. The curves are fitted to frequency responses measured through software equalizers of this kind; only the fitted numbers are kept, and no plugin code, presets or graphics are used.

## Screens and audio

The screens are above, under Usage. No audio examples yet.

## Develop

- Hear it: `npm run module:dev -- push-pull` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `python3 verify.py` (the DSP bit for bit against reference.py), then `npm run module:doctor -- push-pull`.
