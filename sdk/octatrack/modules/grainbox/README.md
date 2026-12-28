# Grainbox

Version 0.1.1-experimental · by @jrs1717 · 0.1.1 ran on the Modwerk owner's MKII on 28 December 2026 without a stop, up to one on every track's FX2. Nobody has listened to it on a unit yet. 0.1.0 passed the test procedure on the author's MKII (package 808a2cdb, steps 1-11); on the earlier package 192662ab, with the same sound bit for bit, the author kept it, played it and power-cycled: "Everything power cycled fine, sounds great".

## Overview

Grainbox is a granular texture effect for an audio track's FX2 slot. It keeps the last third of a second of the track and, on a note grid at the project's tempo, plays it as grains of 10 to 130 ms with three read heads:
- **CLOUD** sprays grains from the recent audio into an immediate wash.
- **ORBIT** takes grains from a window that sweeps slowly back and forth, for hypnotic drones.
- **SPARK** fires grains together as rhythmic onsets, each a pluck that decays.

Each type has variations A to D. Every grain fades in over its first quarter and out over its last on a rounded curve, is slightly detuned, and takes its own place in the stereo field; each head takes a new grain as it comes round, so textures are click-free. Textures swell in and fade out at TAIL's pace. TONE darkens the grains, BLUR smears them into a reverb-like wash, and FDBK feeds them back so a cloud builds and evolves; at 127 it freezes the moment into an endless pad. MIX sets how far the grains replace the track, and TAIL how long a texture lingers.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | TIME | 1/64, 1/32, 1/16, 1/8, 1/4, 1/2 | 1/16 | The grid at the project's tempo. Textures start only on it and last a slice; SPARK's onsets divide it. |
| Main | B | ACT | 0-127 | 64 | How often a slice plays as grains: 0 never, 127 every slice (a continuous texture). |
| Main | C | SHAP | 0-127 | 32 | The grain's length: 10 ms at 0 to 130 ms at 127. When a head plays slower than normal grains stop growing, so there is still room to spray: about 90 ms with a half-speed head (CLOUD D, ORBIT B and C, SPARK), 54 ms with a quarter-speed one (ORBIT D, SPARK B and D at times). The grain glides to a new SHAP value over about 0.1 s, so a turn or a lock never clicks. |
| Main | D | RPT | 1-8 | 4 | CLOUD: how far back grains are sprayed, in eighths of the capture ring; the reach stops short of the ring's far end by a few grains, so at long grains the top steps sound the same. ORBIT: how wide the sweep is, in grain lengths. SPARK: onsets a slice. |
| Main | E | MIX | 0-127 | 64 | Up to 96 the track plays dry between textures and ducks under each one; from 96 to 127 the dry fades out, so 127 is the grains alone. |
| Main | F | TAIL | 0-127 | 64 | How slowly a texture swells in and how long it lingers after it ends (about 50 ms at 0, 3 s at 127); how long a SPARK pluck rings. |
| Setup | A | TYPE | CLOUD, ORBIT, SPARK | CLOUD | Which kind of texture (above). |
| Setup | B | TONE | 0-127 | 127 | The grains' brightness: a low-pass from about 200 Hz at 0 to fully open at 127, on their stereo spread too. It sits before the feedback, so with FDBK each pass gets darker. |
| Setup | C | VAR | A-D | A | CLOUD: A plain, B an octave shimmer, C one head reversed, D deep (an octave and a fifth down). ORBIT: A a fifth and an octave up, B an octave down and up, C dark (an octave and a fourth down), D random speeds. SPARK: A a major arpeggio, B octaves, C stacked fifths, D random steps. |
| Setup | D | WIDE | 0-127 | 0 | Stereo: each of CLOUD's and ORBIT's grains takes a new place within this width; SPARK's onsets ping-pong. |
| Setup | E | BLUR | 0-127 | 0 | Diffusion: smears the grains through two all-pass stages into a reverb-like wash. It sits before the feedback, so with FDBK each pass gets denser. The diffusion is mono, so the stereo spread narrows to half at 127. |
| Setup | F | FDBK | 0-127 | 0 | Feedback: up to about 90 % of the grains' level goes back into the capture ring, so a cloud builds on itself and evolves. At 127 the ring freezes: nothing new is recorded and the grains play the held moment on every slice as an endless pad, even after the track stops, until you turn it down. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to GRAINBOX at the end of the list and press YES. Press FX2 for the main page (TIME, ACT, SHAP, RPT, MIX, TAIL); hold FUNC and press FX2 for the setup page (TYPE, TONE, VAR, WIDE, BLUR, FDBK).

## Quick tutorial

1. Put Grainbox on FX2 of a track playing a pad or a drum loop. At the defaults it is CLOUD A at 1/16 with 40 ms grains.
2. Turn ACT and MIX to 127 to hear only the grains, then hold FUNC and press FX2 and step TYPE through CLOUD, ORBIT and SPARK.
3. Raise SHAP for longer grains, RPT for a wider spray or sweep (or more SPARK onsets), and TAIL to let textures swell and linger.
4. On the setup page, raise BLUR to smear the grains and FDBK to let them build; turn FDBK to 127 to freeze the moment, and TONE down to darken it.
5. Turn MIX back to 64 to blend the grains with the track again.

## Compatibility and limitations

- FX2 only: the capture ring needs an FX2 slot's buffer (15,831 words, stopping short of Sidechain Compressor's key window). On FX1 it passes the track dry. With Sidechain Compressor installed, the full number of copies needs base 0.8.13.
- Textures follow the project's tempo but not yet the pattern's steps, track speed or swing: free-running tempo slices until the base has a step clock for effects ([issue #2491](https://github.com/repeat98/modwerk/issues/2491)).
- After a second of silent input no texture starts; after four seconds any texture or tail stops. The watch listens to the track's own input, so feedback cannot keep a stopped track going.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox and Midiverb do: over USB the base gives each its own id; in a card set only one of them fits.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.

## Tests and measurements

0.1.1 needs about 38 % less of the DSP than 0.1.0 in our chip model: 425 cycles a sample at worst, where 0.1.0 takes 687. In our random tests it matched 0.1.0 sample for sample in 94 of 95 runs without trigs and with FDBK under 127; the other differed by less than -90 dBFS. With trigs the grains can differ. A trig splits a block in two, and 0.1.0 then let grains grow twice as fast as the ring fills. That happened when SHAP was turned, and also with no knob turned, after a slow grain had forced the length down. The default SHAP is too short for the second case: with one trig a 16th and still knobs, SHAP 46 and below played the same samples as 0.1.0 in every TYPE and VAR, and SHAP 64 and above did not in all of them. Turning SHAP on a track that trigs clicks less for it. All of this comes from the DSP emulator.

On the Modwerk owner's MKII every knob was turned while playing. Four on T1-T4 and four on T5-T8 then played at once at the settings it starts with, with a FILTER on every FX1, and again beside Sidechain Compressor. Nothing stopped. Nobody has listened to it on a unit yet, and no saved project was opened with it. An earlier faster engine stopped the DSP of the author's unit in December 2026, and its cause was never found. It was not released. Try this version with an unsaved project first.

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in LICENSE. It starts from the author's own Loopbox engine. Inspired by granular effects in general, with no product's code, tables or names.

## Screens and audio

![FX2 SETUP page with an effect list ending in Grainbox, selected; knobs labelled CLOUD, TONE, VAR, WIDE, BLUR and FDBK.](media/ot-location.png)

Hold FUNC and press FX2: Grainbox is chosen at the end of the effect list, with TYPE (here ORBIT), TONE and VAR on the top row and WIDE, BLUR and FDBK below.

![FX2 main page titled Grainbox with knobs TIME, ACT, SHAP, RPT, MIX and TAIL.](media/ot-controls.png)

Press FX2 for the main page: TIME, ACT and SHAP on top, RPT, MIX and TAIL below.

Real LCD pictures of 0.1.1, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`. No audio preview yet.

## Develop

- Hear it: `npm run module:dev -- grainbox --cycles 425 --cycles-kind hardware --state 130 --buffer 15831 --slots fx2`.
- Check it: `npm run module:doctor -- --draft grainbox`; `python3 -B verify.py` holds the engine to `reference.py` in `dsp_host`, and `python3 -B test_reference.py` tests the model.
