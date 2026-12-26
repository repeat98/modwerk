# Defrost

Version 0.2.0-experimental · by @Andrey-Sidorkin · 0.1.0 tested on one Octatrack MKI over USB; the fades of 0.2.0 recorded on one MKII at 65, 120 and 180 BPM with an earlier build. The current build passed the emulator, the test procedure on the MKII and a short listening trial of STOP and PLAY there (TESTING.md).

## Overview

A frozen Echo Freeze Delay no longer loops on after STOP. On stock OS 1.40C a DELAY on FX2 that loops forever (LOCK on, or FB at 127, for example frozen by a trigless trig that locks SEND to 0 right after a one-shot) keeps playing after STOP until the track's next trig. With Defrost, STOP lowers that track's feedback so the loop dies away like a normal echo tail, and PLAY brings the track's own feedback back.

It helps most in arrangement mode. When the arrangement moves to the next Part, a frozen echo used to play on until the track's first trig, and a track muted in the arrangement never gets one, so you had to find which track was ringing and turn its SEND down. Now it fades out on its own, like after STOP.

## Controls

None. Defrost has no page, no setting and takes no key. It acts on its own when the transport stops or the Part changes.

## Usage

1. Install Defrost with your set.
2. Freeze an echo as you usually do: FX2 = DELAY, LOCK on or FB at 127.
3. Press STOP once. The frozen loop fades out over a few repeats instead of playing on.

What it does, exactly:

- **STOP:** every track whose FX2 is DELAY and can loop forever (LOCK on, or FB 127) gets FB 60 for 20 s (reached over 0.3 s: a jump clicked), longer for a long TIME at a slow tempo, by when the tail is gone. SEND, LOCK, VOL and the other values stay as they are.
- **PLAY** (or 20 s after STOP): the track's own FB comes back, so the pattern sounds as it always did.
- **A Part change** (another Part, a pattern of another bank, or a Part you choose by hand) while the echo rings: if the new Part has DELAY on that track too, FB falls to 60 the same way from the change on and the echo fades out, also on a track with no trig or muted in the arrangement. The track's first trig brings the new Part's own FB, so the new notes echo as saved. Without a trig the track's FB comes back after 4 to 60 s, longer for a longer TIME and a slower tempo, when the tail is gone. A trig on the first step means no fade. If the new Part has another effect there, the echo ends when that effect takes FX2 (from base 0.8.5 at the Part change), and Defrost writes nothing to it.
- **Another pattern chosen after STOP:** the tail goes on fading, also when that pattern loads another Part, until the track's first trig after PLAY.
- **A muted track,** or one silenced by another track's solo: a trig you cannot hear (MUTE MODE OTFX of Mute Modes plays them silently) does not end the fade. The track's FB comes back when you hear the track again.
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
- **Neighbouring flows checked:** STOP, PLAY, STOP, STOP, STOP, a Part change in an arrangement or by hand, another pattern after STOP, muted tracks, and the pattern's trigs before and after (TESTING.md).

## Compatibility and limitations

- With the Kits module, a Kit you choose by hand for the playing pattern does not start the fade: the echo goes on as it does without Defrost. Changing the pattern does. Seen in the emulator only.
- **A Part change to another effect** cannot fade: the DELAY is gone, and its echo with it.
- **On base 0.8.2** stock ended the echo about two repeats after any Part change, so there was nothing left to fade (heard on an MKI). Under the emulator with base 0.8.6 it rings on, and fades with Defrost. On an MKII with base 0.8.10 plus its display fix it rings on without Defrost too, and fades with it (recorded, 22 December 2026).
- **Effects on the master track.** If T8's effects differ between the two Parts, the level can jump at the change, with a click, and the fade cannot smooth that: keep T8 the same in both.
- **Removing Defrost while it holds a low FB** (20 s after STOP, 4 to 60 s after a Part change) leaves FB 60 on that track until you turn FB or a locked trig sets it; a Part change does not always reset it. Defrost cannot tell when the base removes it, so it holds as briefly as it can.
- **AMP HOLD near 0:** very rarely a note right after a Part change is missed, and its echo fades like the old one. The next trig is normal again.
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
