# Tuned Comb

A stereo comb filter whose note stays in tune, for any audio track, on FX1 or FX2, by Bryan T (@bryantysinger). Version 0.1.0-experimental · a port in progress, not yet tried on a unit here.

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

FINE, LP and FB follow an LFO smoothly between steps. Holding FUNCTION while turning a knob steps through stops, one a detent, instead of stock COMB's jumps to the ends:

| Knob | FUNC + turn |
|---|---|
| PTCH | an octave a detent, the note's name kept |
| FINE | −100, −50, 0, +50, +98 cents |
| LP | 81 Hz, then 125, 250 and 500 Hz, 1, 2, 4 and 8 kHz, then open |
| FB | decay times of 30, 10, 5, 2, 1 and 0.5 s on each side of 64, and 64 (none) |
| MIX | quarters |

Without FUNCTION a knob turns as stock: one unit a detent, seven with the knob pushed. PERSONALIZE's FUNCTION + ENCODER setting turns the stops off, as it does for stock.

## Usage

Select an audio track, hold FUNC and press FX1 (or FX2) for its SETUP page, turn LEVEL to TUNED COMB and press YES. Press FX1 (or FX2) for PTCH, FINE, LP and FB above MIX. MIX starts at 0, so turn it up to hear the comb.

## Quick tutorial: a tuned ring

1. On an audio track that plays drums or a short sound, hold FUNC and press FX1, turn LEVEL to TUNED COMB and press YES. (FX2 works the same way.)
2. Press FX1 for the main page and turn MIX (encoder F) to 127: the track rings at C3. Turn PTCH (encoder A) to pick the note, and FB (encoder D) towards 127 for a longer ring.
3. Turn LP (encoder C) down: the ring darkens and shortens, but the note stays where it was. Turn MIX back to 0 for the dry track, or pick NONE in FX1 SETUP to take TUNED COMB off.

## Compatibility and limitations

- An insert on its own effect id, so no stock effect is replaced. It patches nothing in the stock OS and claims no keys or screens. Its FUNC stops are knob handlers on its own page only (the P+0x12a word of each of its parameters).
- Runs on FX1 or FX2 of any audio track, on both DSP cores. It uses all 3,072 words of an FX1 slot's buffer for its two delay lines.
- **Modwerk differs from octabam here:** octabam's SLOTS build setting chose between an FX1-only build (an FX2 instance a dry pass, so it could sit beside octabam's bus servers) and FX1+FX2. Modwerk has no bus servers and its base places an effect on either slot, so this port is the FX1+FX2 build, always.
- Heavier than the stock comb: Bryan T measured about 6.5 % of a frame a slot with an LFO on LP in his octabam build, against 2.7 % for stock COMB FILTER. Its cost on the Modwerk base is not measured yet (TESTING.md).
- A project that selects TUNED COMB on a unit without it falls back to no effect on that slot.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

TUNED COMB is Bryan T's work: the design (prototyped in Faust, `comb.dsp`), the DSP56300 code, the float reference `tuned_comb_ref.py` and its tables, the FUNC-stop handlers `func_stops.s`, the declaration and the render and knob gates. He contributed it to octabam as pull request 1299 (merged 30 November 2026). This copy is octabam main at `0b8bca2d`, under octabam's MIT licence (Copyright (c) 2026 Sam Banks), whose full text is in [LICENSE](LICENSE) and `upstream/LICENSE`. Sam Banks wrote the octabam SDK, schema and harness it is written against.

Modwerk's changes, recorded file by file in the import record:

- `tuned_comb.asm`: the FX2 flag's line is a `nop` (octabam's FX1+FX2 variant, fixed).
- `manifest.py`: no SLOTS setting or settings store, no `fx1_only`, this SDK's proof fields in place of octabam's evidence records, the GitHub handle as the native author, the harness letter `N` (AIR CHORUS holds `5` here), the gates' paths.
- `verify_tuned_comb.py`: moved into the module folder, builds its own scratch image (as Modwerk's VIBRATO gate does), and checks FX2 as live on the main build in place of octabam's FX1-only promise. `verify_tuned_comb_knobs.py`: moved, unchanged otherwise.

The author's README and usage page are kept unchanged in `upstream/`.

## Screens and audio

None yet.
