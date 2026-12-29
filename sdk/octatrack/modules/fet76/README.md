# FET76

Version 0.1.1-experimental · by MaMarko (Marko Brajković, GitHub braikomarko-hub) · imported from octabam. 0.1.1 renders the same samples as 0.1.0 for about 40 % fewer DSP instructions. It ran on the owner's MKII on 28 December 2026 ([TESTING.md](TESTING.md)). 0.1.0 ran on the same unit (test procedure steps 6 to 11, 8 December 2026). Nobody has listened to either there.

## Overview

FET76 is a feedback peak limiter for one track, built around a FET gain cell. There is no threshold knob: INPT drives the track into a fixed threshold, the ratio buttons set how hard it holds, and the release follows the music (quick after a short peak, slower after held limiting). It suits the master track as the last stage of a chain, and works on single tracks too.

## Controls

| Page | Knob | Range and default | What it does |
|---|---|---|---|
| 1 | INPT | −30 … +30 dB, default 64 (0 dB) | Gain into the fixed threshold: more input, more limiting |
| 1 | OUTP | −30 … +30 dB, default 64 (0 dB) | Output gain after the limiter |
| 1 | ATK | 0–127, default 100 | Attack: 1 = 800 µs … 127 = 20 µs; 0 = OFF (no limiting, the amplifier stays in) |
| 1 | REL | 0–127, default 64 | Release after held limiting: 0 = 1.1 s … 127 = 50 ms; short peaks let go faster |
| 1 | RATI | 4:1, 8:1, 12:1, 20:1, ALL; default 20:1 | The ratio buttons; ALL is all four pressed in: lower threshold, slower attack, more grit |
| 1 | MIX | 0–127, default 127 | Dry/wet: 127 = the limiter alone, 0 = an exact passthrough |
| 2 | REV | LN, BLUE; default LN | LN = the FET linearised (clean); BLUE = the earlier revision, more 2nd harmonic |

## Usage

On an audio track, hold FUNC and press FX1 or FX2, turn LEVEL to FET76 and press YES. The FX1 or FX2 key then shows INPT, OUTP, ATK, REL, RATI and MIX; REV is on the second page (FX SETUP).

## Quick tutorial

1. Put FET76 on the master track's FX2 (or any track's FX1 or FX2) and play the pattern.
2. Raise INPT until the loud hits are held down, then bring the level back with OUTP. Try RATI ALL and ATK 127 for the hard, gritty sound; lower MIX for parallel limiting.
3. MIX 0 is an exact passthrough; selecting NONE removes the effect.

## Compatibility and limitations

- Stereo-linked: the louder of the two channels drives one gain, so the image does not shift.
- No buffer and nothing outside its own state block: it runs beside any other module. The effect id is assigned by the Modwerk base at install.
- The ratios come out near 4, 8, 12 and 20:1 a few dB over the threshold. The buttons' thresholds at INPT 64, ALL's numbers, the size of the FET's harmonic and the coupling between the two release capacitors are the author's choices, not published values.
- 0.1.0 and 0.1.1 ran on the owner's MKII (see [TESTING.md](TESTING.md)); neither has been listened to there. Eight copies of 0.1.1 on T1 to T4 and eight on T5 to T8 (FX1 and FX2) ran at once, at the settings it starts with. Reported upstream, not seen here: octabam's record says the author's octabam images have carried FET76 on an MKI since 2 Nov 2026, mostly on the master track, with no defect noticed by ear.

## Tests and measurements

0.1.1 is 0.1.0 bit for bit in the DSP emulator: every ratio button and REV, knob extremes, moving knobs, a trig split at every position, both DSP cores and eight copies on each at once. The dearest block executes 186.5 instructions a sample (0.1.0: 305), 242.8 cycles in the chip model (484.6). The program is 501 words on each core with its table (544).

On the owner's MKII (28 December 2026, a development build of base 0.8.13 started from RAM) every knob of 0.1.1 was turned end to end while it played on T1, then on T1 and T5. Then it ran in both effect slots of all eight tracks at once, at the settings it starts with. No frame was skipped. Still open for 0.1.1: listening, a saved project, a power cycle and an MKI. Details in [TESTING.md](TESTING.md).

0.1.0: on the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

FET76 is MaMarko's module (Marko Brajković, GitHub braikomarko-hub): the idea, the listening and the tests on his unit. He wrote the code with Claude (Anthropic) in octabam, Sam Banks's Octatrack framework, from the published manual and specifications of a classic 1960s FET studio limiter. Ported from [sambanks/octabam](https://github.com/sambanks/octabam) `modules/fet76` at `ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2` under octabam's MIT licence, Copyright (c) 2026 Sam Banks, kept in full in [LICENSE](LICENSE). The DSP primitives in `fet76_ref.py` come from the same author's `modules/distorx/distorx_ref.py` at that commit. The original files are in `upstream/`, and every copied file is recorded with its SHA-256 in `import-record.json`.

What Modwerk changed: the base assigns the effect id (no octabam registry id or remix), `fet76.asm` is edited directly (no `generate_asm.py` templating) and since 0.1.1 has a shorter sample loop with the same output, and `verify.py` assembles and renders it directly in dsp_host with upstream's gates unchanged and three of its own.

## Screens and audio

Real LCD pictures of 0.1.1, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`. They show the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with FET76 selected at the bottom.](media/fet76-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to FET76 and press YES. Its SETUP page holds REV (LN or BLUE).

![Octatrack FX2 page of FET76 on track 2, pattern D01: INPT, OUTP, ATK, REL, RATI and MIX at their defaults.](media/fet76-fx2-page.png)

Press FX2 for its page. INPT (A) drives into the fixed threshold, OUTP (B) sets the output, ATK (C) and REL (D) the attack and release, RATI (E) picks the ratio buttons and MIX (F) sets dry and wet.

![Octatrack FX1 SETUP: the effect list with FET76 selected at the bottom.](media/fet76-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to FET76, YES.

## Develop

- Hear it: `npm run module:dev -- fet76` builds it and tries it on your unit over USB.
- Check it: `python3 -B sdk/octatrack/modules/fet76/verify.py` (bit-exact against `fet76_ref.fixed()`, then the model's ratios, attack OFF, distortion and release) and `npm run module:doctor -- fet76`.
- Before you change DSP code: the traps in sdk/octabam/AGENTS.md.
