# Defrost

Version 0.1.0-experimental · by @Andrey-Sidorkin · tested on one Octatrack MKI over USB.

## Overview

A frozen Echo Freeze Delay no longer loops on after STOP. On stock OS 1.40C a DELAY on FX2 that loops forever (LOCK on, or FB at 127, for example frozen by a trigless trig that locks SEND to 0 right after a one-shot) keeps playing after STOP until the track's next trig. With Defrost, STOP lowers that track's feedback so the loop dies away like a normal echo tail, and PLAY brings the track's own feedback back.

It helps most in arrangement mode. When the arrangement moves to the next Part, a frozen echo used to play on until the track's first trig, and a track muted in the arrangement never gets one, so you had to find which track was ringing and turn its SEND down. Now it ends on its own after one repeat.

## Controls

None. Defrost has no page, no setting and takes no key. It acts on its own when the transport stops or the Part changes.

## Usage

1. Install Defrost with your set.
2. Freeze an echo as you usually do: FX2 = DELAY, LOCK on or FB at 127.
3. Press STOP once. The frozen loop fades out over a few repeats instead of playing on.

What it does, exactly:

- **STOP:** every track whose FX2 is DELAY and can loop forever (LOCK on, or FB 127) gets FB 60 for 20 s (reached over 0.3 s: a jump clicked), by when the tail is gone. SEND, LOCK, VOL and the other values stay as they are.
- **PLAY** (or 20 s after STOP): the track's own FB comes back, so the pattern sounds as it always did.
- **A Part change** (another Part, or a pattern of another bank) while the echo rings: stock breaks it off after about two repeats, whether the new Part has DELAY on that track or another effect. Defrost sets FB to 0 for 4 s, so it ends cleanly after one repeat, then puts the track's own FB back. If the new Part's effect takes FX2 earlier (at the track's next trig), Defrost lets go at once and writes nothing more, so that effect plays as saved.
- **STOP, STOP, STOP** stays stock's: it already cuts the echo at once.

Nothing is saved: Defrost changes only the live values stock plays with, never the Part, the pattern or the project.

## Quick tutorial

1. On T1 set FX2 to DELAY, FB 127, and play a pattern with a one-shot trig on T1 until the echo loops.
2. Press STOP: the loop dies away over a few repeats.
3. Press PLAY: the echo freezes again as before, with the track's own FB.

## Change to a stock flow

- **What changes:** after a single STOP, a DELAY on FX2 that would loop forever plays out like a normal tail instead of looping until the next trig. Only for tracks whose FX2 is DELAY with LOCK on or FB 127.
- **Why:** a frozen echo that keeps playing after STOP, and into the next song, cannot be ended without a trig or STOP, STOP, STOP, which cuts it at once. An own page or gesture was not needed: STOP is where a musician already ends the sound.
- **What a musician does differently:** nothing. To get stock's endless loop after STOP, leave Defrost out of the set.
- **Neighbouring flows checked:** STOP, PLAY, STOP, STOP, STOP, a Part change in an arrangement, and the pattern's trigs before and after (TESTING.md).

## Compatibility and limitations

- **A Part change** cannot fade like STOP: stock breaks the echo off whatever its values (holding every DELAY value on both FX2 pages did not keep it). Defrost makes that one clean repeat instead of two.
- **Removing Defrost while it holds a low FB** (up to 20 s after STOP, 4 s after a Part change) leaves FB 60 (or 0) on that track until you turn FB or a locked trig sets it; a Part change does not always reset it. Defrost cannot tell when the base removes it, so it holds as briefly as it can.
- **A lock or a knob turn** on FB while Defrost holds it wins: Defrost leaves that track's FB as you set it.
- No stock code is patched and no key or screen is taken (`uiClaims` is empty), so it installs beside every other module.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by Andrey Sidorkin under the MIT licence in LICENSE. Stock addresses come from reading the running unit's RAM and octabam's firmware notes; no stock code or data is included.

## Screens and audio

None: Defrost draws nothing. Its effect is heard only.

## Develop

- Hear it: `npm run module:dev -- defrost` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- defrost`, and `python3 -B sdk/octatrack/modules/defrost/verify.py` for the host gate.
- The logic is in `defrost.c`; `generate.py` compiles it into `defrost_core.s`, which the manifest links. Never edit the `.s` by hand.
