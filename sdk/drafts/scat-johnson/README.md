# Scat Johnson

A seeded scatter and beat-repeat effect for FX2 of any Octatrack track. It plays seeded 16-step cycles of repeats on the track's own audio: on a 1/16-step grid at the project tempo snapped to the track's trigs, throws slices of it back: repeated for a number of steps, and per repeat pitched, reversed, filtered, gated short or taken from an older slice, as seeded cards decide.

## Controls

Main page (FX2): SEED (the pattern), DENS (how many steps start a repeat), SIZE (1/64 to 1/4 note; the ring holds about 0.36 s, so a 1/4 slice is cut short below about 167 BPM, a 1/8 below about 84 BPM), LEN (1 to 16 steps, at least two slices), GATE (how much of a repeat sounds), MIX.

Setup page (FUNC + FX2): MODE (EVEN, RAND, FILL), VARY (how far the cards stray), PTCH (bipolar: a fourth or an octave down, a fifth or an octave up, more the further out), REV, FILT (bipolar: low-pass or high-pass closing repeat by repeat), SWAP (older slices; none at SIZE 1/4).

## Beside Glitchbox

Glitchbox stutters the last moment of a track. Scat Johnson places its repeats on a seeded 16-step cycle snapped to the track's trigs, with longer slices (up to 1/4) and per-repeat cards for pitch, reverse, a filter that moves repeat by repeat and swapped-in older slices. The two can run on different tracks.

## How it works

`reference.py` is the bit-exact model, `engine.asm` the DSP56300 engine, `verify.py` the gate that holds them together in dsp_host. The ring is the FX2 slot's own 16K Y instance buffer (15,870 words, stopping short of Sidechain Compressor's key window); on FX1 the effect passes dry. The grid comes from the tempo word; a trig word in the first half of a step snaps the grid to it, later it counts as the next step. Swing and the pattern's own position wait for the base step clock (issue #2491).

## Screens and audio

**Audio preview.** [Listen](media/audio-preview.mp3). Three rhythm loops at 124 BPM, four bars each, five passes: EVEN at DENS 40, then RAND with pitched and reversed repeats on three loops, then FILL with 1/8 slices, a closing low-pass and swapped-in older slices. One common gain. It is an offline render on a computer through the module's own DSP code, not a recording of an Octatrack. The loops, settings and method are in [audio-preview.json](media/audio-preview.json); rights are in [media rights](media/LICENSE.md). **Screens.** [FX2 SETUP](media/ot-setup.png) and [the FX2 page](media/ot-controls.png), captured from the LCD in the octemu emulator (not a unit), provenance in [capture.json](media/capture.json).

## Files

`manifest.py` the module, `octamod.module.json` the listing, `CHANGELOG.json` the release notes, `TESTING.md` what ran where.
