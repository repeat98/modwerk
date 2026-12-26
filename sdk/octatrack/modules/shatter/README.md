# Shatter

Version 0.1.1-experimental · by @ilia-murzinov

0.1.1 is the sound of 0.1.0 for less DSP time. It has not run on a unit yet; the unit results in [TESTING.md](TESTING.md) are of 0.1.0.

## Overview

SHATTER is a sound destruction effect for Octatrack MKI and MKII on OS 1.40C. It folds, clips and crushes the track signal, then feeds part of the result back through a tone shelf. HARD and SOFT select clipping curves. CHAOS flips feedback polarity as it runs. MIX blends dry and processed sound. LIM limits the mixed peak.

## Controls

Open the FX2 control page for the first six controls. Open FX2 SETUP to select SHATTER and reach the second page.

| Page | Encoder | LCD label | Range | Default | What it does |
| --- | --- | --- | --- | --- | --- |
| FX2 | A | DRV | 0–127 | 0 | Drives the signal before the dirt stages. Output compensation follows the chain. |
| FX2 | B | FOLD | 0–127 | 0 | Folds the waveform. 0 is off; higher values fold more. |
| FX2 | C | CLIP | 0–127 | 0 | Sets the clip threshold. 0 is open; 127 is a brick wall. |
| FX2 | D | CRSH | 0–127 | 0 | Combines bit-depth and sample-rate reduction. |
| FX2 | E | FDBK | 0–127 | 0 | Feeds the dirt stages back into the signal. CHAOS flips its polarity. |
| FX2 | F | MIX | 0–127 | 127 | Blends dry and processed sound. 0 is exact dry when LIM is off. |
| FX2 SETUP | A | MODE | HARD / SOFT / CHAOS | HARD | Selects hard clipping, soft clipping or changing feedback polarity. |
| FX2 SETUP | B | TONE | 0–127 | 64 | Sets the feedback-loop tone shelf. Lower values are darker. |
| FX2 SETUP | C | RATE | 0–127 | 64 | Sets the CHAOS polarity-flip rate. Ignored in HARD and SOFT. |
| FX2 SETUP | D | LIM | 0–127 | 0 | Sets the stereo-linked peak limiter after MIX. 0 is off. |

## Usage

Select an audio track. Hold [FUNC] and press [FX2] to open FX2 SETUP. Turn LEVEL to SHATTER and press [YES]. Press [FX2] for DRV, FOLD, CLIP, CRSH, FDBK and MIX. Return to FX2 SETUP to adjust MODE, TONE, RATE and LIM.

## Quick tutorial

1. Select an audio track and choose SHATTER in FX2 SETUP.
2. Raise FOLD or CRSH to add strong harmonics or stepped, reduced-rate sound.
3. Raise FDBK and choose CHAOS for a changing feedback texture. Turn MIX to 0 for dry sound, or select NONE in FX2 SETUP to remove SHATTER.

## Compatibility and limitations

SHATTER targets Octatrack MKI and MKII with OS 1.40C. It uses FX2 and appears below the stock effects in FX2 SETUP. The current base refused SHATTER and Analog BD in one USB set. Card placement has not been tested. Folding, clipping and crush intentionally create strong harmonics and aliasing at extreme settings. High feedback can leave a tail after the input stops.

## Tests and measurements

See [TESTING.md](TESTING.md) for native and Modwerk checks, package identity and the hardware report. The native source is pinned to sambanks/octabam at `0e2ea1dabfafe11aa4ced362cc6f2e0e41890405`. 0.1.1 needs 301 instead of 435 cycles a sample in our chip model (worst case, a trig inside the block) and 485 instead of 624 program words. In the DSP emulator it is 0.1.0 sample for sample (`identity.py`, part of `verify.py`). Not tested on a unit.

Try it on your unit: `npm run module:dev -- shatter --cycles 201 --cycles-kind executed --state 38`.

For 0.1.0, host DSP tests, performance analysis and scripted MKII unit tests passed on its catalog package. The submitter reports that listening, the requested manual checks, Keep, Part reload and a power cycle passed. No post-cycle USB read was available.

## Authorship and licences

Ilia Murzinov is the original SHATTER module author named in the native manifest. This Modwerk port uses code from [sambanks/octabam](https://github.com/sambanks/octabam/tree/0e2ea1dabfafe11aa4ced362cc6f2e0e41890405). The full upstream MIT licence and copyright notice are kept in [LICENSE](LICENSE) and [upstream/LICENSE](upstream/LICENSE). The import record lists every copied file.

## Screens and audio

The following captures show the actual Octatrack MKII LCD over USB. The submitter reports an earlier audio recording, which is not included here.

![SHATTER selected in FX2 SETUP. MODE, TONE, RATE and LIM are shown on the right.](media/setup.png)

![SHATTER controls page showing DRV, FOLD, CLIP, CRSH, FDBK and MIX.](media/controls.png)
