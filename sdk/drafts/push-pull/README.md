# Push Pull

Version 0.1.0-experimental · by @Andrey-Sidorkin · a draft, rendered offline, not yet run on a unit.

## Overview

A passive program EQ for any track's FX1 or FX2. Each side boosts and cuts at once, the way the classic passive program equalizers do: LBA lifts a low shelf and digs a dip a few octaves above it together, so a kick or bass gets weight without mud on one knob. The high side adds a peak with a shelf cut above it, TUBE a soft colour on the lows and mids, and DELTA lets you hear only what changed.

## Controls

Page 1:

- **CPS** (20, 30, 60, 100, 150 Hz; default 60): the low corner. The dip sits about three octaves above.
- **LBA** (0–127, default 0): low boost and cut together. Flat at 0, about +6.5 dB at 64 and +11.5 dB with a −5 dB dip above it at 127, evenly in dB along the knob.
- **KPS** (3, 4, 5, 8, 10, 12, 16 kHz; default 10): the high peak. The shelf cut above it follows.
- **HQ** (0–127, default 64): the high peak's width, sharp at 0, broad at 127.
- **HBA** (0–127, default 0): high boost with a shelf cut above it at half the amount. Flat at 0, a +11 dB peak at 127 (+18 dB with HQ sharp, +8 dB with it broad), evenly in dB along the knob.

Page 2:

- **TUBE** (0–127, default 0): a soft tube curve on the part below 3 kHz, after the EQ. Off at 0, well driven at 127 with the low end still whole. The highs pass beside it.
- **OUT** (−64…+63, default 0): output level (OUT/64)², silence at −64, 0 dB at 0, +12 dB at +63.
- **DELTA** (OFF, ON; default OFF): ON plays only what PUSH PULL adds or takes away (wet minus dry).

## Usage

Hold FUNC and press FX1 (or FX2) on an audio track, turn LEVEL to PUSH PULL and press YES. Press FX1 (or FX2) for its knobs; press it again for page 2.

## Quick tutorial

1. Put PUSH PULL on a kick or bass track, leave CPS at 60 and turn LBA to about 60: the low end grows and tightens.
2. Lower OUT until the level matches the dry track, then turn DELTA ON to hear just the boost and the dip.
3. Turn DELTA OFF, set KPS to 10 and HBA to about 40 for air on top; turn TUBE up to taste. LBA, HBA and TUBE at 0 and OUT at 0 bring back the dry sound.

## Compatibility and limitations

- Installs beside every other module and the base (`modules:compat`). Over USB the base gives it its effect id; there is no free id left for a card build.
- CPS and KPS switch their frequency at once, so changing them while audio plays can click softly. The other knobs glide.
- TUBE runs without oversampling, to keep the DSP cost near stock SPRING REV. It curves only the part below 3 kHz, so aliasing stays low; a loud tone near 9 kHz folds back at about −51 dBc at TUBE 127.
- Big boosts at OUT 0 can reach full scale: lower OUT as you raise LBA or HBA.
- No latency: DELTA and the dry path are aligned sample for sample.
- DELTA plays everything PUSH PULL changes, not only the added bass: the dip's cut in the low mids, and the phase shift any analogue-style EQ puts around its corners, are heard too (at CPS 60 and LBA 64 the difference at 1 kHz is only 8 dB below the one at 60 Hz).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original Modwerk code by Andrey-Sidorkin, under the licence in LICENSE. The curves are fitted to frequency responses measured through software equalizers of this kind; only the fitted numbers are kept, and no plugin code, presets or graphics are used.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- push-pull` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `python3 verify.py` (the DSP bit for bit against reference.py), then `npm run module:doctor -- --draft push-pull`.
