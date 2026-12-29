# Tuned Comb

A stereo comb filter whose note stays in tune, for any audio track, on FX1 or FX2, by Bryan T (@bryantysinger). Version 0.1.1-experimental: the same comb for about a third less DSP. Both 0.1.0 and 0.1.1 ran on the owner's MKII on the Modwerk base; nobody has listened to either there.

## Overview

TUNED COMB is a feedback comb with a one-pole lowpass in its loop, on stock COMB FILTER's page. On the stock comb, closing LP pulls the note flat, by up to a semitone and more in settings that still ring, and FB moves it too. TUNED COMB solves its loop length each time a knob moves so the loop rings at the note PTCH and FINE name, whatever LP and FB do. A parameter lock or an LFO on LP never needs a matching tuning lock.

FB is a decay time, the same at every note: about 0.05 s next to 64 and up to 30 s at either end, 64 being no feedback. Below 64 the polarity flips and the note sounds an octave down, as on the stock comb. The loop takes its input through a DC blocker, so a source's DC never builds up in a long ring. MIX blends the comb with the dry track; 0 passes it untouched.

## Controls

| Page | Knob | Range, default | What it does |
|---|---|---|---|
| Main | PTCH | A#0–A8, C3 | The note, with stock COMB FILTER's names; in tune to half a cent at any LP and FB |
| Main | FINE | 0–127, 64 | Fine tune, (FINE − 64)/64 semitones: one semitone either way, 64 in tune |
| Main | LP | 0–127, 127 | The lowpass in the loop: 81 Hz at 0, an octave every 16 steps, open at 127. Darkens and shortens the ring without changing the note |
| Main | FB | 0–127, 96 | The decay time, 0.05 s next to 64 to 30 s at either end; below 64 the note drops an octave. The longest decays are shorter on high notes (about 26 s at C3, 6.6 s at C5, 1.6 s at C7) |
| Main | MIX | 0–127, 0 | Dry/wet: 0 is the dry track, bit for bit, 127 the comb alone. Glides |

FINE, LP and FB follow an LFO smoothly between steps. The knobs turn as on the stock comb, FUNCTION included.

## Usage

Select an audio track, hold FUNC and press FX1 (or FX2) for its SETUP page, turn LEVEL to TUNED COMB and press YES. Press FX1 (or FX2) for PTCH, FINE, LP and FB above MIX. MIX starts at 0, so turn it up to hear the comb.

## Quick tutorial: a tuned ring

1. Select a track playing drums or a sustained sound, hold FUNC and press FX1, turn LEVEL to TUNED COMB and press YES; press FX1 for its page and turn MIX (F) to 127 to hear the comb alone.
2. Set the note with PTCH (A); 26 is C3. Turn FB (D) toward 127 for a longer ring, then close LP (C): the ring darkens and shortens but stays on the note.
3. Turn FB below 64 for the hollow ring an octave down. Turn MIX to 0 for the dry track, or pick NONE in SETUP to remove the effect.

FX2 works the same way: FUNC + FX2 for its SETUP page.

## Compatibility and limitations

- An insert on its own effect id, so no stock effect is replaced. It patches nothing in the stock OS and claims no keys or screens.
- **No FUNC stops yet:** in octabam, holding FUNCTION while turning a knob steps through stops (octaves, quarter tones, octave-spaced LP, set decay times). Those are ColdFire knob handlers, and a Modwerk USB package's page cannot carry one yet, so here FUNCTION + turn does what it does on the stock comb.
- Runs on FX1 or FX2 of any audio track, on both DSP cores. Its two delay lines take 3,072 words: all of an FX1 slot's buffer, or the first 3,072 of an FX2 slot's.
- On FX2, bases before 0.8.12 refuse it on a fourth track of a DSP core (T4 or T8 when T1-T3 or T5-T7 already have it), as they do other FX2 effects that read their slot's buffer. Base 0.8.12 has a buffer for all four; with Sidechain Compressor installed, 0.1.1 needs base 0.8.13 for that.
- **Modwerk differs from octabam here:** octabam's SLOTS build setting chose between an FX1-only build (an FX2 instance a dry pass, so it could sit beside octabam's bus servers) and FX1+FX2. Modwerk has no bus servers and its base places an effect on either slot, so this port is the FX1+FX2 build, always.
- Heavier than the stock comb on the DSP: at most 215 executed instructions a sample in dsp_host, about twice stock COMB FILTER and two thirds of SPRING REV (0.1.0: 333). On the owner's MKII (base 0.8.6) 0.1.0 added nothing measurable to the frame interrupt, at rest or on one slot, and it was admitted on a busy pattern (TESTING.md).
- After a trig, a knob move can land up to 16 samples (0.36 ms) later than in 0.1.0, and up to 32 (0.73 ms) with LP below 127 while knobs or LFOs keep moving. The comb itself comes in about 2 ms after the effect starts; the dry track passes from the first sample.
- A project that selects TUNED COMB on a unit without it falls back to no effect on that slot.

## Tests and measurements

0.1.1 ran on the owner's MKII on 28 December 2026 (a development build of base 0.8.13, started from RAM): every knob turned while playing, and eight copies on T1 to T4 and eight on T5 to T8 at once at the settings it starts with (MIX at 0), without a stop or a skipped frame. Listening, a saved project, a power cycle and an MKI are open.

In the DSP emulator it plays 0.1.0's sound bit for bit, knobs held or moving, unless a trig splits the frame. With a split, held knobs give the same samples too, but for about one setting in 25 with LP below 127, where the loop settles up to 0.003 samples from 0.1.0's. The cycle model's dearest frame falls from 421 to 287 cycles a sample and the program from 1,336 to 1,310 words. Details: [TESTING.md](TESTING.md).

## Authorship and licences

TUNED COMB is Bryan T's work: the design (prototyped in Faust, `comb.dsp`), the DSP56300 code, the float reference `tuned_comb_ref.py` and its tables, the declaration and the render gate. He contributed it to octabam as pull request 1299 (merged 30 November 2026). This copy is octabam main at `0b8bca2d`, under octabam's MIT licence (Copyright (c) 2026 Sam Banks), whose full text is in [LICENSE](LICENSE) and `upstream/LICENSE`. Sam Banks wrote the octabam SDK, schema and harness it is written against.

Modwerk's changes, recorded file by file in the import record:

- `tuned_comb.asm`: live on both slots (octabam's FX1+FX2 variant, fixed). 0.1.1: the pitch solve runs once a frame, the start is spread over six frames, and the sample loop is shorter.
- `tuned_comb_ref.py`: 0.1.1's spread start, as an option.
- `verify_against_0_1_0.py`: Modwerk's gate, the new engine against 0.1.0's sample for sample.
- `manifest.py`: no SLOTS setting or settings store, no `fx1_only`, no FUNC-stop unit (`func_stops.s`, left out with its knob gate), this SDK's proof fields in place of octabam's evidence records, the GitHub handle as the native author, the harness letter `N` (AIR CHORUS holds `5` here), the gate's path.
- `verify_tuned_comb.py`: moved into the module folder, builds its own scratch image (as Modwerk's VIBRATO gate does), and checks FX2 as live on the main build in place of octabam's FX1-only promise. 0.1.1: its impulses wait for the start to end.

The author's README and usage page are kept unchanged in `upstream/`.

## Screens and audio

Real LCD pictures of 0.1.1, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`. They show the FX1 chooser, the FX1 page and the FX2 page. No audio preview yet.

![Octatrack FX1 SETUP: the effect list with TUNED COMB selected at the bottom.](media/tuned-comb-fx1-setup.png)

Select an audio track, hold FUNC and press FX1, turn LEVEL to TUNED COMB and press YES.

![Octatrack FX1 page of TUNED COMB on track 2: PTCH, FINE, LP, FB and MIX at their defaults.](media/tuned-comb-fx1-page.png)

Press FX1 for its page. PTCH (A) sets the note, FINE (B) tunes it by up to a semitone, LP (C) darkens the ring, FB (D) sets how long it rings and MIX (F) how much comb.

![Octatrack FX2 page of TUNED COMB on track 2: the same five knobs under FX2.](media/tuned-comb-fx2-page.png)

It runs on FX2 too: FUNC + FX2, LEVEL to TUNED COMB, YES.
