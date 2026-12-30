# Phaser

Version 0.1.1-experimental · by repeat98 · rendered and measured in dsp_host, not yet run on a unit. 0.1.0, whose sound it repeats bit for bit, ran on the owner's MKII (test procedure steps 6 to 11, 8 December 2026); nobody has listened to either there.

## Overview

A phaser for FX1 or FX2 of any track. It runs the track through a chain of all-pass filters and mixes the result with the dry track, so notches open in the spectrum and sweep up and down with a slow LFO: the swirling, whooshing sound of a phaser pedal.

STGS picks how many all-pass stages the chain has: 4 (two notches, the gentle classic), 6, 8 or 12 (six notches, thick and liquid). FB feeds the chain's output back into it, turning the notches' neighbours into ringing peaks; right of centre and left of centre ring at different frequencies. SYNC sets the sweep free in Hz or locks its speed to the project's tempo, one sweep in 8 bars down to 1/16.

Next to the stock PHASER it adds the stage count, a sweep locked to the tempo, feedback of both signs and a centre and depth you can set apart.

## Controls

Main page (press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | SPD | 0-127 | 40 | Sweep speed. FREE: about 0.04 Hz (one sweep in 24 s) at 0 to 7.8 Hz at 127, slow at the bottom of the knob. BEAT: one sweep (up and back) in 8 bars at 0-15, 4 bars 16-31, 2 bars 32-47, 1 bar 48-63, 1/2 64-79, 1/4 80-95, 1/8 96-111, 1/16 112-127. |
| B | DEP | 0-127 | 80 | How far the notches sweep either side of CENT, up to about 3.5 octaves each way at 127. 0 holds them still. |
| C | FB | -64..+63 | 0 | Feedback around the chain, up to 0.8 either way. Right of centre rings one set of peaks, left of centre the set between them; 0 none. |
| D | CENT | 0-127 | 64 | Where the sweep is centred, from about 80 Hz at 0 to about 10 kHz at 127 (64 is about 900 Hz), on a musical (octave) scale. |
| E | MIX | 0-127 | 127 | 0 is the dry track exactly; 127 the dry and swept signals in equal parts, the deepest notches. In between the notches are shallower. |

Setup page (hold FUNC and press FX1 or FX2):

| Knob | Name | Values | Default | What it does |
|---|---|---|---|---|
| A | STGS | 4, 6, 8, 12 | 4 | All-pass stages: 2, 3, 4 or 6 notches. A change starts the chain from silence, so it may click on a sustained sound. |
| C | SYNC | FREE, BEAT | FREE | FREE: SPD in Hz. BEAT: SPD picks a note length at the project's tempo. |

Every knob can be parameter-locked and modulated by an LFO; CENT, DEP, FB and MIX glide over about 1.5 ms so a jump does not click.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX1 or FX2 to open that slot's SETUP, turn LEVEL to Phaser 4-12 and press YES. (The stock PHASER stays in the list beside it.)
3. Press FX1 or FX2 for SPD, DEP, FB, CENT and MIX. Hold FUNC and press it again for STGS on knob A and SYNC on knob C.

On MKI, FUNC is labelled FUNCTION.

## Quick tutorial

1. Put Phaser on FX1 of a track playing a pad, a chord loop or a hi-hat pattern: select the track, hold FUNC and press FX1, turn LEVEL to Phaser 4-12 and press YES.
2. Press FX1: the notches sweep slowly. Turn SPD up for a faster swirl, DEP down for a narrower one, CENT to move it up or down the spectrum.
3. Turn FB to the right for a sharper, ringing sweep, or to the left for a hollower one.
4. Hold FUNC and press FX1, turn knob A to 12 for a thick, liquid sweep, and knob C to BEAT: SPD now picks a note length (try 48-63, one sweep a bar) and the sweep follows the tempo.
5. Turn MIX to 0 to hear the dry track again.

## Compatibility and limitations

- Runs on FX1 or FX2 of any track and on both DSP cores; it needs no buffer.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- A project that selects Phaser on a set without it falls back as described in the base's missing-module rules.
- BEAT follows the project's tempo, read from the track's record each block (under 30 BPM it reads 120, over 300 it reads 300), so a tempo change is followed at once. The sweep free-runs: it does not restart on a trig, at the pattern's start or with the transport, and it does not follow track speed or swing. Locking its phase to the steps needs a step clock the base does not have yet (Needs from the base, below).
- The tempo word sits at a different place for FX1 and FX2; the effect tells them apart by its state block's place, as Shred does. That place is measured on stock 1.40C (Shred's record), not on this module.
- With FB near either end, a loud track can reach full scale at the ringing peaks and is limited there (fx:audit: -1 dBFS tones at a peak, TESTING.md). Turn FB toward the centre or the track down.
- Both channels share one sweep, so the stereo image stays as it came in.
- Cost: at most 184 executed DSP instructions a sample (12 stages, BEAT, a trig split of one frame) in dsp_host, 0.58x stock SPRING REV's worst (314). 4 stages cost 105. 0.1.0 took 275 and 168 for the same sound.

### Needs from the base

- A step clock for DSP effects (the layout set out on issue 2491) would let BEAT restart its sweep on the pattern's steps and follow track speed. Phaser works without it; it does not use or add a hook.

## Tests and measurements

0.1.1 ran on the owner's MKII in unsaved trials (25 December 2026): its recording matches 0.1.0's, and one instance takes 2.7 points of four tracks' DSP instead of 5.2. For 0.1.0, on the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

Original code by repeat98 under the MIT licence in [LICENSE](LICENSE). The all-pass phaser is a textbook technique (first-order all-pass sections on one swept coefficient, mixed with the dry signal); no product's code, tables or names.

Idea: the FLNG and PHSR modes of Sam Banks' MODULATION in octabam. Nothing of it is used here: no code, tables, settings or data formats, only the idea of a phaser with a stage count.

## Screens and audio

Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with Phaser 4-12 selected at the bottom.](media/phaser-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to Phaser 4-12 and press YES. Its SETUP page holds STGS (A) and SYNC (C).

![Octatrack FX2 page of Phaser 4-12 on track 2, pattern C02: SPD, DEP, FB, CENT and MIX at their defaults.](media/phaser-fx2-page.png)

Press FX2 for its page. SPD (A) sets the rate, DEP (B) the depth, FB (C) the feedback, CENT (D) where the sweep is centred and MIX (E) how deep the notches go.

![Octatrack FX1 SETUP: the effect list with Phaser 4-12 selected at the bottom.](media/phaser-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to Phaser 4-12, YES.

## Develop

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit.
- Performance: `python3 -B perf.py`.
- Hear it: `npm run module:dev -- phaser` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft phaser`.
