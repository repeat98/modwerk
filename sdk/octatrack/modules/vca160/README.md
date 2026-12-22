# VCA160

Version 0.1.0-experimental · by MaMarko (braikomarko-hub) · a draft, run on the owner's MKII (test procedure steps 6 to 11, 8 December 2026), not yet listened to.

## Overview

A per-track compressor modelled on a 1976 VCA compressor/limiter with a true-RMS detector. Set a threshold and a ratio and play: attack and release follow the music, because the detector has a single time constant (34.7 ms, a release of 125 dB a second) instead of ATTACK and RELEASE knobs. KEY takes the detector from any track, so a kick on one track can duck a bass on another in two knobs.

Stereo-linked: one detector on (L² + R²)/2, one gain on both channels.

## Controls

| page | name | range, default | what it does |
|---|---|---|---|
| 1 | THRS | 0–127, 96 | threshold: −50 dBFS (0) to 0 dBFS (127), RMS |
| 1 | RATI | 0–127, 50 | ratio: 0 = 1:1, 50 = 2:1, 75 = 4:1, 100 = 120:1; 101–127 carry on to −1:1, where louder in comes out quieter |
| 1 | OUT | −20 to +20 dB, 0 | output gain |
| 1 | KEY | OFF, T1–T8 | the detector's source: OFF = this track, T1–T8 = that track's level through the base's key bus |
| 1 | MIX | 0–127, 127 | dry to compressed: 127 is the compressor alone, 0 an exact passthrough |
| 2 | KNEE | HARD / OVER | HARD starts at the threshold; OVER eases in over 10 dB |

A tone 10 dB over the threshold comes out 5.0 dB over at 2:1, 2.6 dB at 4:1, 0.1 dB at 120:1 and 10 dB under at −1:1.

## Usage

1. Select an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to VCA160 and press YES.
2. Press FX1 or FX2 for THRS, RATI, OUT, KEY and MIX; hold FUNC and press it again for KNEE.
3. MIX 0, or NONE in FX SETUP, returns to the dry track.

## Quick tutorial

1. Put VCA160 on a drum or bass track and leave RATI at 50 (2:1).
2. Lower THRS until the loud hits come down, then raise OUT until the level matches with the effect bypassed.
3. For a duck, put it on the bass, set KEY to the kick's track, RATI to 100 and lower THRS until the bass dips on every kick.
4. Turn MIX down for parallel compression; MIX 0 is the track untouched.

## Compatibility and limitations

- **KEY needs the Modwerk base's key bus** (USB only). At listing its package entry gets `requiresFeatures: ["keybus"]` and RINGMOD SC's read claims (`y:0:r:0x7e00:0x200`, `y:1:r:0x7e00:0x200`, `y:0:r:0x33dfe:0x202`, `y:1:r:0x3bdfe:0x202`), so the base runs the bus while VCA160 is in use. The draft's dev package (`npm run module:dev`) does not carry that, so until then KEY works only beside another key-bus reader in use, and otherwise acts as OFF. A card image has no key bus.
- The key is taken before the key track's own effects: exact when that track is dispatched before this one on the same DSP core (T1–T4, T5–T8), 16 samples late when after, 32 samples late across the cores.
- KEY uses the key's mean square over the whole block (16 frames), as octabam's did; it reads only, so it runs beside Sidechain Compressor and RINGMOD SC.
- Declared conflict with Analog BD, like the other custom DSP effects (its companion list).
- The 10 dB width of the OVER knee is a choice: the original unit's soft-knee curves are not published.
- No stock site, hook or event: a plain insert.

## Tests and measurements

On the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). See [TESTING.md](TESTING.md). `verify.py` holds the DSP code to its model bit for bit in `dsp_host`. Upstream, as reported by its author and not Modwerk evidence: as dB666 in his own octabam images on his MKI, side-chain ducking by ear over hours of live use (October and November 2026), with octabam's KEYBUS rather than the base's key bus.

## Authorship and licences

VCA160 is **MaMarko's** (Marko Brajković, GitHub braikomarko-hub): his idea, his listening and his tests on his own unit, where it ran as **dB666** in his images before it came to octabam. In octabam the code was written with Claude (Anthropic). It comes here from [sambanks/octabam](https://github.com/sambanks/octabam) `modules/vca160` at `ad1523f2`, under octabam's MIT licence (© 2026 Sam Banks), which `LICENSE` keeps in full. `upstream/` holds the original files unchanged (README, manifest, DSP source, reference model and gate), recorded with their hashes in `import-record.json`.

What Modwerk changed:

- **KEY reads the Modwerk base's key bus.** Octabam read KEYBUS, an octabam module that published every track's block mean square. Modwerk's base owns the key bus instead (the tap is Sidechain Compressor's, Zac-Kyoti, made a base feature), so VCA160 now sums the key's 32 words itself, exactly as KEYBUS did; the model is unchanged. The bus reader follows RINGMOD SC's, by Nathaniel Pavel (npp1993, MIT); the port is Jannik Aßfalg's.
- **Octabam's infrastructure is gone:** the BRAIN store and `brain.lock`, `requires KEYBUS`, the template and `generate_asm.py` (`vca160.asm` is committed as generated), and the fixed id `0x1b`, which is now only preferred: the base gives the effect its own id.
- `verify.py` runs upstream's gates on Modwerk's shared harness (`sdk/octatrack/tools/dsp_gate.py`), with the key planted as the base's bus.

The model takes specifications, part values and published laws of the original unit only; no text, artwork or logo of it is reproduced, and nothing here is affiliated with or endorsed by its maker.

## Screens and audio

Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with VCA160 selected at the bottom.](media/vca160-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to VCA160 and press YES. Its SETUP page holds KNEE.

![Octatrack FX2 page of VCA160 on track 2, pattern C02: THRS, RATI, OUT, KEY and MIX at their defaults.](media/vca160-fx2-page.png)

Press FX2 for its page. THRS (A) sets the threshold, RATI (B) the ratio, OUT (C) the level, KEY (D) what the detector hears and MIX (E) dry and wet.

![Octatrack FX1 SETUP: the effect list with VCA160 selected at the bottom.](media/vca160-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to VCA160, YES.

## Develop

- Hear it: `npm run module:dev -- vca160` builds it and tries it on your unit over USB.
- Check it: `npm run module:doctor -- --draft vca160`, then `python3 -B verify.py`.
- Read the traps in `sdk/octabam/AGENTS.md` before changing the DSP code.
