# TZ Flanger

Version 0.1.1-experimental · by repeat98 · rendered and measured in dsp_host, not yet run on a unit. 0.1.0, whose sound it repeats bit for bit, ran on the owner's MKII (test procedure steps 6 to 11, 8 December 2026); nobody has listened to either there.

## Overview

A through-zero flanger for FX1 or FX2 of any track. It reads the track from a short delay line twice: once at a fixed point 2.9 ms back (the reference) and once at a point that sweeps around it. Mixed together they make the moving comb of a flanger. With MAN at 0 the sweep passes through the reference, the through-zero point of two tape machines running in step: the comb's notches rush up out of hearing and come back down. With POL on NEG the track cancels there for a moment, the deep swoosh tape flanging is known for. MAN moves the sweep's centre away from zero for a classic flange, FB feeds the swept tap back (signed: a ringing comb one way, a hollow one the other), and SYNC locks one sweep to a note value at the project's tempo.

Idea: the FLNG and PHSR modes of Sam Banks' MODULATION in octabam. This module is Modwerk's own design and code; nothing of octabam's code, tables or data is in it.

## Controls

| Control | Default | Range | Behavior |
| --- | --- | --- | --- |
| SPD | 40 | 0-127 | Sweep rate with SYNC on FREE: 0.03 Hz at 0 to 10 Hz at 127, rising as a cube (0.33 Hz at 40, 1.3 Hz at 64). Ignored when SYNC picks a note value. |
| DEP | 64 | 0-127 | Sweep depth either side of MAN's centre, a square law: 0.7 ms at 64, 2.9 ms at 127. 0 stops the sweep and leaves a fixed comb at MAN. |
| FB | 64 | -64…+63 | Feedback of the swept tap, signed: none at the centre, up to +0.89 for a ringing comb, down to −0.9 for a hollow one. DC-blocked (5 Hz). |
| MAN | 0 | 0-127 | The sweep's centre: 0 is the through-zero point; 127 is 8.6 ms past it, a classic flange that never crosses zero. |
| MIX | 127 | 0-127 | How much of the swept tap: 0 is the reference alone (the track, 2.9 ms late), 127 the two taps half and half, the deepest comb. |
| SYNC | FREE | FREE, 8BAR, 4BAR, 2BAR, 1BAR, 1/2, 1/4, 1/8, 1/16 | FREE: SPD sets the rate. A note value: one sweep cycle lasts that long at the project's tempo (30-300 BPM), following tempo changes. |
| POL | POS | POS, NEG | The swept tap's polarity. NEG cancels the track at the through-zero point. |

Page 1 holds SPD, DEP, FB, MAN and MIX on knobs A-D and F; page 2 holds SYNC (knob A) and POL (knob C). DEP, MAN, FB, MIX and POL glide over about 1.5 ms, so a twist, a lock or an LFO moves without zipper noise; POL glides through zero rather than jumping. The sweep is a sine and both channels share it, so the effect stays mono-compatible.

## Usage

Select an audio track, hold FUNC and press FX1 or FX2 for SETUP, turn LEVEL to **TZ FLANGER**, then press YES. Press the FX button for its page, and again for page 2.

## Quick tutorial

1. Select a track playing a bright sustained sound or a drum loop, hold FUNC and press FX1, turn LEVEL to TZ FLANGER and press YES; press FX1 for its page. The defaults sweep slowly through zero.
2. Press FX1 again for page 2 and set POL (knob C) to NEG: at each pass through zero the track hollows out and cancels for a moment. Back on page 1, turn FB up or down for a stronger comb, and MAN up to move the sweep away from zero.
3. Set SYNC (page 2, knob A) to 1BAR so the sweep moves with the pattern. Turn MIX to 0 to hear the track without the sweep, or pick NONE in SETUP to remove the effect.

## Compatibility and limitations

- It shows as **TZ FLANGER** in the FX lists, so it is never confused with the stock FLANGER beside it.
- An insert with its own 2,048-word buffer from its slot (an FX1 slot gives 3,072 words, an FX2 slot 16,384; it stops far short of Sidechain Compressor's key window). It runs on FX1 or FX2 of any track, on both DSP cores, several at once. It patches no stock code and takes no key gesture or screen (`uiClaims` is empty).
- Not beside Analog BD, which currently admits only stock DSP effects (declared in `compatibility.conflicts`, like the other custom DSP effects).
- **Latency:** the whole effect runs 2.9 ms (128 samples) behind the dry track, MIX 0 included. The reference tap is what lets the sweep pass through zero; a dry path without it would comb against the reference at partial MIX.
- **Timing (sequencing.md):** with SYNC on a note value the rate follows the project's tempo word (tempo24, read every call, so a tempo change is followed at once), but not the transport: the sweep's phase starts when the effect is chosen and is not reset on PLAY, so it is not aligned to the bar. Its phase counter is the one timer of its own, unavoidable for a free-running LFO; the DSP does not see PLAY. Track speed, swing and pattern length do not apply to a continuous sweep.
- On FX1 the tempo word is read at r6+$19, derived from the frame record's layout (halfword 31, one past the trig word other modules read at r6+$18 on FX1). FX2's r6+$13 is the one Glitchbox reads on units. Not tested on a unit.
- **Feedback saturates:** a loud track at high FB drives the delay line into its limit, a hard clip (fx:audit: a −1 dBFS 9.1 kHz tone on a comb peak at FB 120). Turn the track or FB down for a clean comb.
- A project that picks it on a build without the module falls back as every missing effect does (`MODULES.md`, "What an unimplemented id falls back to"). Not tested on a unit.

## Tests and measurements

0.1.1 ran on the owner's MKII in unsaved trials (25 December 2026): its recording matches 0.1.0's, and one instance takes 2.4 points of four tracks' DSP instead of 6.9. For 0.1.0, on the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: picked by keys on track 2 FX1 and FX2, its pages captured, played with no crash or stall. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). See [TESTING.md](TESTING.md). In short: `verify.py` holds `engine.asm` to `reference.py` bit for bit in dsp_host; it costs at most 113.8 executed DSP instructions a sample (0.87x stock FLANGER, 0.36x stock SPRING REV's worst; 0.1.0 took 183.8).

## How it works

One 1,024-word line per channel. Each sample the line is read at the reference, 128 samples back, and at the swept tap d = 128 + MAN's centre + DEP's depth × sin, linearly interpolated. The sine comes from a 48-bit phase p in [−1, 1): y = p(1 − |p|), corrected to sin(πp)/4 ≈ 0.775y + 0.9y|y|. The swept tap, high-passed at 5 Hz, times FB plus the input goes into the line. The output is ref − h·ref + hm·sweep, with h = MIX/2 and hm = ±h by POL: at the zero point POS gives the reference back and NEG cancels it. The through-zero design is the textbook one (Dattorro, "Effect Design, Part 2: Delay-Line Modulation and Chorus", JAES 1997).

## Authorship and licences

Design, DSP code and gates by Jannik Aßfalg (repeat98), written with Claude, MIT (LICENSE). Idea: the FLNG and PHSR modes of Sam Banks' MODULATION in octabam.

## Screens and audio

Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): the FX2 SETUP chooser, the main page and the FX1 chooser. No audio preview yet.

![Octatrack FX2 SETUP: the effect list with TZ FLANGER selected at the bottom.](media/flanger-fx2-setup.png)

Select an audio track, hold FUNC and press FX2, turn LEVEL to TZ FLANGER and press YES. Its SETUP page holds SYNC (A) and POL (C).

![Octatrack FX2 page of TZ FLANGER on track 2, pattern C02: SPD, DEP, FB, MAN and MIX at their defaults.](media/flanger-fx2-page.png)

Press FX2 for its page. SPD (A) sets the rate, DEP (B) the depth, FB (C) the feedback, MAN (D) the sweep's centre and MIX (F) how much of the swept tap.

![Octatrack FX1 SETUP: the effect list with TZ FLANGER selected at the bottom.](media/flanger-fx1-setup.png)

It fits FX1 too: FUNC + FX1, LEVEL to TZ FLANGER, YES.

## Develop

- Hear it: `npm run module:dev -- flanger` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft flanger`; `python3 -B verify.py` (the DSP tools); `python3 -B perf.py` for the cost.
