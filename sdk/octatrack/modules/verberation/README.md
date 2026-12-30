# Verberation

Version 0.1.1-experimental · by Sam Banks (sambanks) · imported from octabam · a draft. 0.1.1 is the same sound for less DSP. It ran on the owner's MKII on 28 December 2026 ([TESTING.md](TESTING.md)). 0.1.0 ran on the same unit (test procedure steps 6 to 11, 8 December 2026). Nobody has listened to either there.

## Overview

A reverb for FX2, from small rooms to long halls, with a desk-style gate. It is Sam Banks' VERBERATION from octabam, built on the reverb of Mutable Instruments Clouds (Émilie Gillet's Griesinger plate): four input allpasses feed a loop of two halves, each two allpasses and a delay, with the first allpass smeared by an LFO and the long delay swung by another. TYPE picks one of four ways to run it: ROOM, PLATE, HALL or 80S.

## Controls

Page 1 (FX2): TIME, DIFF and GATE above HP, LP and MIX. Page 2 (FX2 SETUP): TYPE, SIZE and PRE above MOD, RATE and GAIN. TYPE is labelled with the type it is set to (PLAT at the default).

| Knob | Default | What it does |
|---|---|---|
| TIME | 82 | decay: the loop gain, 0.35 to 0.98 |
| DIFF | 100 | diffusion, the allpasses' coefficient; 100 is Clouds' |
| GATE | 0 | 0 off; otherwise holds the tail 52 to 784 ms after the input goes quiet, then closes like a desk gate (−60 dB in about 320 ms) and empties the tank |
| HP | 20 | high-pass inside the tank: 0 off, about 250 Hz at 64, 1 kHz at 127 |
| LP | 90 | damping low-pass: lower is darker; 90 is Clouds' |
| MIX | 35 | up to 64 the reverb rises to full over the dry; past 64 the dry fades out. 0 is exactly dry |
| TYPE | PLAT | ROOM, PLAT, HALL or 80S (below). Turning it lands the other knobs on that type's values |
| SIZE | 127 | room size: the tank's delays from 20 % (0) to full (127) |
| PRE | 0 | predelay, 0 to 69 ms |
| MOD | 64 | depth of the long delay's swing: 0 still, 64 the original, 127 about four times it |
| RATE | 64 | speed of both LFOs: 0 frozen, 64 the original, 127 about four times it |
| GAIN | 51 | input gain into the tank; 51 is Clouds' |

The types:

- **ROOM** adds early reflections: a dense, wide burst in the first 20 ms ahead of the tail.
- **PLATE** is Clouds' reverb.
- **HALL** swings a second delay against the long one, so the tail detunes and spreads more.
- **80S** keys the gate on hits rather than level: each hit gets one burst, the hold and a release, even on a loop that never goes quiet. Its values are the gated snare: 15 ms of predelay, the hit ahead of the wash.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX2 to open FX2 SETUP. Turn LEVEL to Verberation and press YES.
3. Press FX2 for TIME, DIFF, GATE, HP, LP and MIX; FUNC + FX2 again for TYPE, SIZE, PRE, MOD, RATE and GAIN.

STOP, STOP, STOP cuts the tail, as it cuts the stock reverbs'; the reverb is back at the track's next trig.

## Quick tutorial

1. Put Verberation on FX2 of a drum track and play the pattern: you hear PLATE at MIX 35.
2. On FX2 SETUP, turn TYPE to 80S: the knobs land on the gated snare. Turn GATE to hear the hold get longer or shorter.
3. Turn TYPE back to PLAT, or MIX to 0 for the exact dry track.

## Compatibility and limitations

- FX2 only: the tank is a 14,366-word ring in the FX2 instance buffer. Four copies on T1 to T4 and four on T5 to T8 ran at once, at the settings it starts with and with FILTER on every FX1. With Sidechain Compressor installed, 0.1.1 needs base 0.8.13 to fit on all eight tracks.
- The stop kill is a subscriber to the base's ev_tail_kill hook. It knows the effect by its id, 0x22, so its package keeps that id when it is listed: a set where another module holds 0x22 is refused.
- Analog BD refuses it, as it does every effect not in its companion list.
- What is not ported: octabam's VERB PLATE, VERB ROOM and VERB HALL rows on the stock reverbs' ids, and VERB PARTS, which moved Parts saved with a stock reverb onto VERBERATION. Here a Part saved with PLATE, SPRING or DARK REV keeps the stock reverb.
- SIZE, PRE, MOD, RATE and GAIN are on the SETUP page, so the OS does not lock, modulate or scene them.
- The 14,366-word ring uses a non-power-of-2 modulo with (Rn+Nn) addressing, which no stock code uses at this size. 0.1.0 ran it on a unit. 0.1.1 steps its pointers through the ring in other strides and has run on the owner's MKII too.

## Tests and measurements

In the DSP emulator 0.1.1's output equals 0.1.0's bit for bit. The worst case falls from 280.5 to 205.8 executed instructions a sample (stock PLATE REV: 218.25), the cycle model's dearest block from 473 to 256 cycles a sample, and the program from 822 to 677 words. Delay memory stays 14,366 words.

On the owner's MKII (28 December 2026, a development build of base 0.8.13 started from RAM) every knob of 0.1.1 was turned end to end while it played on T1, then on T1 and T5. Then it ran on FX2 of all eight tracks at once, at the settings it starts with. No frame was skipped. Still open for 0.1.1: listening, a saved project, a power cycle and an MKI. Details: [TESTING.md](TESTING.md).

0.1.0: on the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Upstream did not run VERBERATION itself on a unit either. As reported upstream, its predecessor GATE VERB (a different, larger ring and no page 2) had cursory testing on the author's MKII (16 Oct 2026) and a measured slot cost of 7.76 % on a unit (27 Oct 2026), where its audio check flagged its dearest settings (every knob at 127) for clicks, static, level and clipping. None of that is evidence for this build. Details: [TESTING.md](TESTING.md).

## Authorship and licences

VERBERATION is Sam Banks' (GitHub sambanks): the design, the DSP56300 code, the float model and the gates, in octabam ([sambanks/octabam](https://github.com/sambanks/octabam) `modules/verberation` at `ad1523f2`). Zac Kyoti (Zac-Kyoti) sized its ring, and Yves Rosius (yvesrosius) made its bit-identical tap passes. The algorithm is Émilie Gillet's reverb for Mutable Instruments Clouds (`clouds/dsp/fx/reverb.h`, MIT, 2014): its topology, delay lengths before scaling, the five setters' laws and the LFO rates and depths. No Clouds code is carried; the DSP is fixed-point assembly written from that design.

The author's files are in `upstream/` as they were at that commit, and `import-record.json` gives each one's path and SHA-256. `verberation.asm` plays upstream's bit for bit: its sample loop is Sam Banks' own faster one ([sambanks/octabam #1539](https://github.com/sambanks/octabam/pull/1539)), and Modwerk shortened the setup around it. LICENSE holds octabam's MIT licence (with its octamax notice) and the Clouds notice.

What Modwerk changed: the setup code in `verberation.asm` (constants written once, one table for the loop, shared routines); one module, with TYPE's four modes and none of octabam's alias rows; the stop kill as the base's `ev_tail_kill` subscriber (`stopkill.s`, `runtime.json`) instead of a detour of the stock site; and `verify.py`, upstream's gates on Modwerk's shared DSP harness.

## Screens and audio

Real LCD pictures of 0.1.1, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`. They show the FX2 SETUP chooser with its SETUP page, and the main page. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with Verberation selected at the bottom.](media/verberation-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to Verberation and press YES. Its SETUP page holds TYPE (labelled with the type it is set to, PLAT here), SIZE, PRE, MOD, RATE and GAIN.

![Octatrack FX2 page of Verberation on track 2, pattern D01: TIME, DIFF, GATE, HP, LP and MIX at their defaults.](media/verberation-fx2-page.png)

Press FX2 for its page. TIME (A), DIFF (B) and GATE (C) shape the tail, HP (D) and LP (E) filter it, MIX (F) sets dry and wet.

## Develop

- Check the DSP: `python3 -B verify.py` runs upstream's gates in dsp_host against the float model of Clouds' reverb.
- Hear it: `npm run module:dev -- verberation --cycles 206 --cycles-kind executed --state 66 --slots fx2 --buffer 14366` builds it and tries it on your unit over USB.
- Check it: `npm run module:doctor -- --draft verberation`.
- Before you change DSP code: the traps in sdk/octabam/AGENTS.md.
