# Bus Comp

Version 0.1.0-experimental · by @Andrey-Sidorkin · tested on the author's MKII on the official base 0.8.12 (28 December 2026) and kept there since, on the author's own build of base 0.8.11.

## Overview

BUS COMP is a stereo-linked bus compressor for the master track or any track's FX1 or FX2. It glues a mix together: a threshold in dBFS, four ratios, release times as notes at the project tempo, and a detector high-pass (SCHP) so the kick and bass don't make the whole mix pump. Around the compressor sit parallel MIX, a soft saturator (SAT) and LCMP, a small bass compressor that evens out the low end on its own. A bar on page 1 shows the gain reduction the compressor applies.

## Controls

| Page | Knob | Range and default | What it does |
|---|---|---|---|
| 1 | THRS | −40 … 0 dBFS, default −10 | Threshold at the effect's input. At 0 hardly anything is compressed; turn it down until the loud parts are held |
| 1 | MKUP | −5 … +15 dB, default 0 | Make-up gain after the compressor |
| 1 | ATK | 0.1, 0.3, 1, 3, 10, 30, 100 ms; default 10 | Attack, a 7-position switch |
| 1 | REL | 1/32, 1/16, 1/8, 1/4, 1/2, 1BAR, AUTO; default AUTO | Release as a note at the project tempo, so the compressor lets go in time with the music. AUTO lets go quickly after short peaks and more slowly after long ones |
| 2 | RAT | 1.5, 2, 4, 10; default 4 | Ratio above the threshold (1.5:1 to 10:1) |
| 2 | SCHP | OFF, 60, 150, 250, 500 Hz; default OFF | Detector high-pass: the bass below it does not trigger the compressor, but is turned down and made up together with the rest |
| 2 | MIX | 0–127, default 127 | Parallel mix: 0 = the dry track exactly, 127 = the compressed track only |
| 2 | SAT | 0–127, default 0 | Soft saturation after the compressor, above about 150 Hz only, so the low end stays clean; its level is made up for each side, so turning it up neither makes the track quieter nor moves the stereo image. 0 = off |
| 2 | LCMP | OFF, ON; default OFF | Bass compressor for the low band, up to about an octave above SCHP: it pulls loud bass notes down quickly (at most 3 dB) and gives the level back slowly, so the bass gets more even and keeps its loudness. Needs SCHP on |

Page 1's right-hand column shows the gain reduction: a bar that grows down from 0 dB, with marks at 6, 12 and 18 dB, and the reading above it (0.0 to 9.9, then whole dB). It shows what the compressor itself applies, before MKUP, SAT and MIX. A dotted outline means the bar gets no reading (see below).

## Usage

On an audio track (T8 when it is the master), hold FUNC and press FX1 or FX2, turn LEVEL to BUS COMP and press YES. The FX key then shows THRS, MKUP, ATK and REL; hold FUNC and press it for RAT, SCHP, MIX, SAT and LCMP.

## Quick tutorial

1. Put BUS COMP on the master track's FX1 (T8): hold FUNC and press FX1, turn LEVEL to BUS COMP and press YES. Play a full pattern. Leave RAT at 4 and REL at AUTO.
2. Turn THRS down until the loudest hits are held and the bar moves, then bring the level back with MKUP. Set SCHP to 150 so the kick stops pushing the mix down, and try REL 1/8 or 1/4 for a compression that breathes with the tempo.
3. Turn LCMP ON to even out the bass under SCHP, and add a little SAT for warmth. For parallel compression, lower MIX. MIX 0 is the dry track exactly; selecting NONE removes the effect.

## Compatibility and limitations

- Stereo-linked: one gain for both channels, driven by (L + R) / 2, so the image does not shift. A sound on one side only is therefore compressed less than the same sound in the middle, and one whose sides cancel (left the inverse of right) not at all; MKUP still lifts both.
- No buffer and nothing outside its own state block: it runs beside any other module and the stock effects. The effect id is assigned by the Modwerk base at install.
- The release follows the project tempo, read every block; the module keeps no clock of its own.
- MKUP has 21 values, not 128, so an LFO reaches both ends quickly: DEP 127 spends most of its time at −5 or +15 dB. For a tremolo use a small DEP, about 10, with MKUP in the middle. THRS has 41 values: use a DEP of about 20 or less. Both glide between the whole dB, under a scene and the crossfader too. ATK and REL step from one value to the next.
- LCMP does nothing while SCHP is OFF: the signal passes exactly. With LCMP on, a steady bass drone comes out about 1 dB louder (the slow make-up is sized for a moving bass line), so on a bass that peaks near 0 dBFS lower MKUP a little.
- LCMP works around the bass's own running level and holds it through a break. When a part is more than 12 dB quieter, LCMP waits 2 seconds, then finds the new level at 1 dB a second; until then it does not even out that part.
- BUS COMP needs base 0.8.11 or later. RAT is drawn with stock's 3-4 position switch, which bases 0.8.7 to 0.8.10 do not accept: they leave the effect out of the FX lists.
- The gain-reduction bar uses the base's DSP stream. Each slot playing BUS COMP takes one of the instrument's eight stream lanes, shared with every other effect that streams. With all eight taken the base shows STREAM FULL and does not let you pick BUS COMP in one more slot: the slot keeps its old effect until you free a lane. A Part that brings BUS COMP back gets its lane back with it, when one is free; with none free the slot plays, and its outline stays dotted.
- The bar hides while a window is open over the page (the PART menu, PART EDIT): those windows cover part of its column, and it never draws over a window. It returns when the window closes.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

An original design by Andrey-Sidorkin, written for Modwerk under the licence in LICENSE. It copies no other compressor's code or measurements.

## Screens and audio

Captured on the author's MKII, 28 December 2026 ([record](media/capture.json)):

![FX1 SETUP with BUS COMP chosen, and the second page](media/bus-comp-fx1-setup.png)

FUNC + FX1: the effect list with BUS COMP chosen, and RAT, SCHP, MIX, SAT and LCMP.

![Page 1 with the defaults, stopped](media/bus-comp-fx1-default.png)

FX1: THRS, MKUP, ATK and REL. The bar on the right reads 0.0 while nothing is compressed.

![Page 1 while playing, 11 dB of gain reduction](media/bus-comp-fx1-page.png)

Playing with THRS at −40: 11 dB of gain reduction.

There is no audio example.

## Develop

- Hear it: `npm run module:dev -- bus-comp --cycles 250 --cycles-kind executed` builds it and tries it on your unit over USB. module:dev does not ask for the base's stream, so the bar stays dotted there: wrap the package with `python3 -B sdk/runtime/loader/abi9.py bus-comp.mwrm -o bus-comp-stream.mwrm --requires programs` and try that file with `npm run device -- try` to see it.
- Check it: `npm run module:doctor -- bus-comp`, and `python3 -B sdk/octatrack/modules/bus-comp/verify.py` (with numpy) for the offline gates: curves, LCMP, saturation, silence and the 15 + 1 frame split.
