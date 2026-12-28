# Ferric

A three-head tape echo for the Zoom MS-70CDR, by Jannik Aßfalg.

## Overview

Ferric is a tape echo with three playback heads. Repeats lose highs, thicken with level and drift in pitch the way tape does, and TIME glides like a motor changing speed. Its first six knobs follow the pedal's own TapeEcho3; WOW, AGE and HEADS are added.

The heads sit at 1 : 1.89 : 2.735. The first one that plays lands on TIME or on the SYNC note, so changing HEADS keeps the beat.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | F.B | 50 | Repeats. With one head they build up by themselves from about 70, with several heads from about 75 to 85. |
| 1 | MIX | 45 | The dry signal stays full up to 50; at 100 you hear the echo only. |
| 1 | TIME | 360 ms | Delay of the first playing head, 10 to 1000 ms (stored as 0 to 990, so the default 350 is 360 ms). Used while SYNC is off; it glides like a tape motor, so the pitch bends as you turn. |
| 2 | RecLv | 50 | Level onto the tape: higher is more saturated and compressed. |
| 2 | SYNC | Off | Delay as a note value at the tapped tempo, or MIDI clock with MIDISTOMP. A note longer than about 4 seconds plays at half its length. |
| 2 | P-Amp | Off | A warm preamp on the dry signal and the echo. |
| 3 | WOW | 50 | Pitch drift of the tape; its rate follows the tape speed. |
| 3 | AGE | 50 | Tape wear: 0 is a new, bright tape, 100 an old, dull and noisier one. |
| 3 | HEADS | 1 | Which of the three playback heads you hear. The first playing head lands on TIME or SYNC; the others follow at 1 : 1.89 : 2.735. |

SYNC steps: Off, 1/16, 1/8 triplet, 1/16 dotted, 1/8, 1/4 triplet, 1/8 dotted, 1/4, 1/4 dotted, 1/4 x2, 1/4 x3, 1/4 x4, 1/4 x5, 1/4 x6, 1/4 x7, 1/4 x8. HEADS steps: 1, 2, 3, 1+2, 2+3, 1+3, 1+2+3.

## Usage

Add Ferric to your set and sync the set from the pedal page over USB, or install it with Zoom Effect Manager. Then switch the pedal off and on. Switching the effect off lets the repeats ring out; if they are building up by themselves, turn F.B or MIX down first.

### Quick tutorial

1. Add Ferric to a patch from the Delay group and play a short note: one head repeats it.
2. Turn HEADS to 1+2+3 for the three-head pattern, and TIME to bend the pitch while it repeats.
3. Set SYNC to a note value and tap the tempo. Turn F.B to 90 for a wash that keeps building, and back down to stop it.

## Compatibility and limitations

- Not yet tested on a pedal in this exact file: 1.0.0 renames the build that was played and measured on an MS-70CDR.
- A SYNC note longer than about 4 seconds plays at half its length: at 120 BPM that is 1/4 x8, at 60 BPM 1/4 x4 and up. A head beyond 4 seconds is silent.
- The echo is mono: it takes the sum of left and right and plays the same on both sides. The dry signal stays stereo.
- Switching the effect off does not stop repeats that build up by themselves. Turn F.B or MIX down.
- Not yet tested on a pedal: tapping the tempo, and a saved patch after a power cycle.
- Untested on the MS-50G and MS-60B, and on Zoom's 2.10 without MIDISTOMP.
- DSP 70 of the patch's 225 (300 with MIDISTOMP 2).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Ferric is by Jannik Aßfalg, MIT. Its sound was tuned by measuring the audio output of UA's Galaxy Tape Echo, with none of its code or data; UA has no part in it. The file also holds the runtime of [Ziddle](https://berbasoft.com/ziddle/)'s C effect SDK (0BSD). Every licence is in [LICENSE](LICENSE). Source: [src/custom/ferric](https://github.com/repeat98/ZoomMultistompZDL/tree/6e2a17b14d3a9a2cbe6381249071f24401b94a04/src/custom/ferric); release: [ferric-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/ferric-1.00).

## Screens and audio

![Ferric's screen: its name beside two tape reels, and the F.B, MIX and TIME dials](media/ferric-screen.png)

An emulator capture, not a photo of the pedal.
