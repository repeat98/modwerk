# Scat Johnson

## Overview

Scat Johnson plays seeded cycles of repeats on the track's own audio, held in about a third of a second of it. The tempo gives a 1/16-step grid, snapped to the track's trigs, and STPS sets how many steps form a cycle. At each step MODE and DENS decide whether a repeat starts: EVEN spreads them like a Euclidean rhythm, RAND throws them, FILL leans them towards the end of the cycle. A repeat plays the last SIZE of the track again and again for LEN steps; each pass draws seeded cards that may pitch it (PTCH), reverse it (REV), close a filter on it (FILT), shorten its gate (GATE, VARY) or swap in an older slice (SWAP). SEED picks the pattern, so the same seed always plays the same, and MIX blends the repeats with the dry track. STOP ends a repeat, and PLAY starts the cycle from its first step every time. Swing and the pattern's own step position wait for the base step clock.

- Slices of 1/64 to 1/4 note, repeated for 1 to 16 steps: bigger, more musical pieces than a stutter
- Three placement styles, each with a choice of STPS or SWAP; SEED gives 128 patterns per setting
- Seeded cards per repeat: octave, fifth and fourth pitch shifts, reversals, a filter that closes rung by rung, shorter gates, older slices
- The grid follows the tempo and snaps to the track's trigs. DENS 0 or MIX 0 leaves the track untouched
- Light: about 160 DSP instructions a sample at worst, well under SPRING REV

## An independent cycle

On a fresh instance, hold FUNC and press FX2. A selects E.STP (even), R.STP (random) or F.STP (fill). Turn F to set STPS. Try R.STP at 15 steps against a 16-step track. The same choices return one step earlier on each pass. LEN on the main page still sets how long one repeat lasts. VARY still shapes the individual passes. An active repeat can extend across the cycle boundary.

STPS starts at 16. Turn F from 1 to 64. Parts from 0.2.0 keep their saved cycle until you edit it, including 0 for 16 and values over 64. The original modes EVEN, RAND and FILL still run for 16 steps with SWAP on F. A saved Part with one of those modes keeps its original sound. Switching between mode groups reuses the value of F, so check that knob when switching.

## Reading the repeat map

Press FX2. Read left to right, 16 steps to a row. A tall bar marks the start of a repeat, a dash a step with no new repeat. Brackets and a counter follow the current step. Turn a knob to see its value.

The map uses the Part settings. SIZE, LEN and VARY can keep a repeat going into the next cycle. When that happens, the map leaves the occupied steps clear. Silence, locks, scenes and trig timing can change what you hear. Hold a scene or a trig in grid recording to use the normal dials.

## Controls

Main page (FX2): SEED (the pattern), DENS (how many steps start a repeat), SIZE (1/64 to 1/4 note; the ring holds about 0.36 s, so a 1/4 slice is cut short below about 167 BPM, a 1/8 below about 84 BPM), LEN (1 to 16 steps, at least two slices), GATE (how much of a repeat sounds), MIX.

Setup page (FUNC + FX2): MODE (E.STP, R.STP, F.STP or EVEN, RAND, FILL), VARY (how far the cards stray), PTCH (bipolar: a fourth or an octave down, a fifth or an octave up, more the further out), REV, FILT (bipolar: low-pass or high-pass closing repeat by repeat), STPS (cycle length) or SWAP (older slices in the original modes, none at SIZE 1/4).

## Usage

Select a track, hold FUNC and press FX2, turn LEVEL to SCAT JOHNSON and press YES. Press FX2 for SEED, DENS, SIZE, LEN, GATE and MIX; hold FUNC and press it again for MODE, VARY, PTCH, REV, FILT and STPS or SWAP.

Start with MODE EVEN, DENS 32, SIZE 1/16, LEN 1 and MIX 127 on a drum loop, then turn SEED until a pattern fits and raise DENS, PTCH and REV for more.

## Quick tutorial

1. Choose SCAT JOHNSON in FX2 SETUP on a track with drums. In E.STP mode turn F to set a 15-step repeat cycle against a 16-step track.
2. Press FX2 to see where repeats start. Turn SEED to move the bars. Try a longer LEN to hear one repeat cover more steps.
3. Hold FUNC and press FX2, turn PTCH right of centre for repeats a fifth or an octave up, raise REV for reversed ones and turn FILT left for a low-pass that closes repeat by repeat.
4. Turn MIX to 0 to hear the track alone again, or DENS to 0 to stop new repeats: either leaves the track untouched.

## Beside Glitchbox

Glitchbox stutters the last moment of a track. Scat Johnson places its repeats on a seeded cycle snapped to the track's trigs, with longer slices (up to 1/4) and per-repeat cards for pitch, reverse, a filter that moves repeat by repeat and swapped-in older slices. The two can run on different tracks.

## Compatibility and limitations

Octatrack OS 1.40C, FX2. Not offered together with: analog-bassdrum.

- FX2 only: the capture ring needs an FX2 slot's buffer (15,870 words). On FX1 it passes the track dry.
- Mono capture: the repeats are the track's mono sum on both sides.
- Repeats follow the project tempo between trigs. Each track trig realigns the grid, including its microtiming. Track speed, swing between trigs and absolute pattern position await the base step clock in #2491.
- The earlier timing tests ran on an MKII. Project recall, a power cycle with 0.3.0 installed and the MKI remain untested.
- Analog BD currently requires stock DSP effects; Scat Johnson is declared incompatible with it like other custom DSP effects.
- A 1/4 slice is cut to the ring's 0.36 s below about 167 BPM, a 1/8 below about 84 BPM; the rest of each repeat is silent.
- The repeat cycle starts at the first hit after PLAY (or as the transport runs, on a track that does not trig at once), not at the pattern's own step: a pattern longer than 16 steps, or a track that trigs late, shifts it against the pattern, until the base gives effects the sequencer's step. PLAY learns of the transport through the base's stream channel, which needs the current Modwerk base. Its eight lanes are shared by every effect that streams, one per slot: a pick past them is refused with STREAM FULL, and a slot a Part load brings in with no lane left runs with the cycle restarting after 4 s of silence instead, as in 0.1.1.

## Tests and measurements

The 0.2.0 update ran on an Octatrack MKII. T1 kept its 15-step cycle while T5 ran 39 steps. One instance added 0.3 percentage points to the average frame interrupt and 3.2 points on its DSP on the test pattern. The cost test admitted four instances. Save and restart behaviour with this update remains unverified. See [the test report](TESTING.md).

On an MKII at 134 BPM, 0.1.4 stopped the repeats creeping forward by about 7 ms a minute. A kick sample with a quiet lead-in can still sound late. On a loop with one trig, use that trig’s microtiming to line up the repeat with the kick attack. The right offset depends on the sample.

verify.py is bit-exact against reference.py in dsp_host: every MODE, SIZE and LEN, three tempos, every knob swept while events play, a tempo change, a trig split and a trig word every frame, an LFO's fraction bits, garbage state, two seeds, an FX1-sized slot passing dry; silence in gives silence out, DENS 0 and MIX 0 leave the track bit for bit, every MODE falls silent within 6 s after the input stops; the read head stays within one ring length of its anchor (#2756); the first hit after 4 s of silence is step 0 at every phase of the grid; with the stream, STOP and PLAY with and without trigs match the model, and the output after PLAY is the same wherever the cycle stood at STOP; with a trig every step, swung or not, every repeat starts with its gate closed. The frame interrupt averaged 38.5% with stock effects, 38.5% with the module installed and idle, and 39% with it on T1 FX2. The longest frames with one to four instances took 84.3%, 85.1%, 85.8%, 85.8% of a frame. Both the empty and medium patterns admitted it with no dropped renders or stalls. Prices and curve in [evidence/cpu-price.json](evidence/cpu-price.json) and [evidence/frame-cost.json](evidence/frame-cost.json). What ran where is in [TESTING.md](TESTING.md).

## Authorship and licences

The FX2 display adapts the author’s Dub Johnson layout and uses the display conventions documented by Grain. Scat runs independently. Original code by @repeat98 under the MIT licence in [LICENSE](LICENSE). Beat-repeat and scatter effects are a general idea; no product's code, tables, samples or names. Media rights are in [media/LICENSE.md](media/LICENSE.md).

## How it works

`reference.py` is the bit-exact model, `engine.asm` the DSP56300 engine, `verify.py` the gate that holds them together in dsp_host. The ring is the FX2 slot's own 16K Y instance buffer (15,870 words, stopping short of Sidechain Compressor's key window); on FX1 the effect passes dry. The DSP reads bit 15 of the FX2 trig word at `r6+$12` on the call after the split. A trig in the first half of a step snaps the grid to it. Later it counts as the next step. Between trigs the DSP derives each tick from stock tempo24. It carries the fractional sample into the next tick, so long loops keep time even when a step contains a fraction of a sample. PLAY, a trig or a change of tempo or subdivision clears that fraction. The transport comes from the base's stream channel: `stream.s` contributes an `ot_dsp_effects` record (runtime.json) whose `fill()` writes, every frame, a halfword that is 1 while the transport word says stopped; the DSP finds it through word 1 of its slot's record at X:$7fb0 and ends the event on STOP, holds the cycle at its end and starts step 0 on the first hit or as the transport runs. A repeat's next pass waits until its gate has closed (at most about 1.5 ms), so the read head never jumps while the repeat sounds. Swing and the pattern's own position wait for the base step clock (issue #2491).

## Screens and audio

![FX2 SETUP page of Scat Johnson with MODE, VARY, PTCH, REV, FILT and STPS or SWAP.](media/ot-setup.png)

![FX2 main page of Scat Johnson with SEED, DENS, SIZE, LEN, GATE and MIX.](media/ot-controls.png)

![Set STPS to 64 with F.](media/ot-steps.png)

![Follow the 64-step repeat map.](media/ot-cycle.png)

![The original modes keep SWAP on F.](media/ot-swap.png)

**Audio preview.** [Listen](media/audio-preview.mp3). Fifteen two-bar phrases at 124 BPM from ten rhythm, tone and texture loops: eighth-note stutters, RAND with pitched and reversed repeats or octave drops, gated chops, and FILL with a closing low-pass and swaps or a rising high-pass. Each phrase is level-matched. It is an offline render on a computer through the module's own DSP code, not a recording of an Octatrack. The loops, settings and method are in [audio-preview.json](media/audio-preview.json); rights are in [media rights](media/LICENSE.md). **Screens.** [FX2 SETUP](media/ot-setup.png) and [the FX2 page](media/ot-controls.png), read from the LCD of an MKII running 0.3.0 over USB, provenance in [capture.json](media/capture.json).

## Files

`manifest.py` the module, `octamod.module.json` the listing, `src/community/module-changelogs/scat-johnson.json` the release notes, `TESTING.md` what ran where.
