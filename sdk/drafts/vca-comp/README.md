# VCA Comp

Version 0.1.0-experimental · by Jannik Aßfalg · idea: MaMarko · a draft, not tried on a unit yet.

## Overview

A compressor for FX1 or FX2 of any track, in the manner of a 1970s VCA studio compressor: set a threshold and a ratio and play. One true-RMS detector drives the gain, and its single time constant makes the attack and release follow the music, so there are no ATK or REL knobs. KEY lets another track's level drive it, so a kick on one track can duck a bass on another.

## Controls

| Knob | Range, default | What it does |
|---|---|---|
| THRS | 0-127, 96 | Threshold, -50 dB at 0 to 0 dB at 127 (about 0.4 dB a step): the RMS level of what the detector hears against a full-scale square wave. A full-scale sine reads -3 dB. 96 is about -12 dB. |
| RATI | 0-127, 64 | Ratio: 1:1 at 0, 2:1 at 64, 4:1 at 96, a limiter at 127. The part of the level over the threshold that comes off is RATI/128. |
| OUT | -64…+63, 0 | Output gain, -20 dB to +20 dB (about 0.3 dB a step). Below the threshold at 0 the track passes untouched. |
| KEY | SELF, T1-T8; SELF | What the detector listens to: this track, or another track's audio from the base's key bus. While the bus is off the track keys itself (Compatibility). |
| MIX | 0-127, 127 | Dry to compressed. 0 is the input bit for bit; between is parallel compression. |
| KNEE (page 2, knob A) | HARD / SOFT, SOFT | HARD starts at the threshold. SOFT eases in over 10 dB around it. |

How it times: the detector follows the mean square with a 36 ms time constant. Once the level falls the gain recovers at about 120 dB a second; a hit far over the threshold is caught in a few milliseconds, a small rise more slowly. Both channels share one detector and one gain, so the stereo image holds. The gain is worked out once a block (16 samples) and glides there sample by sample.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX1 (or FX2) to open the effect's SETUP, turn LEVEL to VCA COMP and press YES.
3. Press FX1 for THRS, RATI, OUT (top row) and KEY, MIX (bottom row). Hold FUNC and press FX1 again for KNEE on knob A.

## Quick tutorial

1. On a drum loop, pick VCA COMP. At the defaults (THRS 96, 2:1, SOFT) the loud hits come down a little.
2. Turn THRS down to about 60 and RATI up to 100: the loop flattens and pumps. Raise OUT to bring the level back.
3. Turn MIX to about 64 for parallel compression: the hits come back on top of a dense body.
4. For ducking: put VCA COMP on a bass track, set KEY to the kick's track (with the key bus on, see below), THRS to about 70, and the bass dips on every kick.
5. Back to where you started: MIX 0 returns the track untouched.

## Compatibility and limitations

- **KEY needs the base's key bus.** The base runs the bus only while a package that reads it is in use: Sidechain Compressor or RINGMOD SC on a Part in the bank. This draft's package does not yet ask the base for the bus (`npm run module:dev` builds a plain package), so until it is listed with the bus requirement, KEY T1-T8 works only while one of those is also in use. Otherwise, and on a card image, KEY behaves as SELF. The listing adds `requiresFeatures: ["keybus"]` to its package entry, as RINGMOD SC's has.
- It reads the bus and writes nothing there, so it sits beside Sidechain Compressor and RINGMOD SC.
- Analog BD admits only stock DSP effects, so VCA Comp is declared incompatible with it, like other custom DSP effects.
- The key bus carries the key track's audio as it enters FX1. A key on the other DSP core arrives two blocks (32 samples) late, one on the same core up to a block late: inaudible for ducking.
- Cost: 76 executed DSP instructions a sample in dsp_host at its dearest setting, about a fifth of Fuzzbox's. Not measured on a unit.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Code by Jannik Aßfalg under the MIT licence in LICENSE. **Idea:** MaMarko (Marko Brajković, [braikomarko-hub](https://github.com/braikomarko-hub)), whose VCA160 for octabam modelled a classic 1970s VCA compressor; this module takes the idea and the musical behaviour only, no code, tables or data. The design uses standard techniques: an RMS detector, gain computed in the log domain, a quadratic soft knee, and log2 and 2^x polynomials fitted in `reference.py`.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- vca-comp` builds it and tries it on the unit over USB.
- Check it: `npm run module:doctor -- --draft vca-comp`, `python3 -B verify.py` (dsp_host), `python3 -B test_reference.py` (no tools).
- `engine.asm` is the DSP code, `reference.py` its model bit for bit, `verify.py` the render gate.
