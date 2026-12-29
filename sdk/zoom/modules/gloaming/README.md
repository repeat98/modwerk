# Gloaming

Reverb for the Zoom MS-70CDR, by Jannik Aßfalg.

## Overview

Gloaming is a stereo reverb in the manner of 1970s digital units: grainy at the start, then wide and slowly moving. Four modes run from a quick hall to a space that swells in, decay goes up to 30 seconds, and the lows can ring longer or shorter than the rest.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | DECAY | 3.0 s | Time for the sound to fade, 0.3 to 30 s (stored as 0 to 100, so the default 50 is 3 s). |
| 1 | MIX | 35 | The dry signal stays full up to 50; at 100 you hear the reverb only. |
| 1 | MODE | HALL | HALL answers at once, PLATE is dense, ROOM fills up, SPACE swells in over a third of a second. |
| 2 | PreD | 20 ms | Pre-delay in milliseconds, 0 to 200, used while SYNC is off. |
| 2 | TONE | 60 | Highs in the reverb. |
| 2 | MOD | 40 | Movement in the tail; 0 is still. |
| 3 | BASS | 75 | How long the lows ring: 0 is down to half as long, 50 the same as the rest, 100 up to twice. |
| 3 | SYNC | Off | Pre-delay as a note value at the tapped tempo, or MIDI clock with MIDISTOMP. A note longer than about 3.25 seconds plays at half its length, or a quarter if half is still too long. |

MODE steps: HALL, PLATE, ROOM, SPACE.

SYNC steps: Off, 1/16, 1/8 triplet, 1/16 dotted, 1/8, 1/4 triplet, 1/8 dotted, 1/4, 1/4 dotted, 1/4 x2, 1/4 x3, 1/4 x4, 1/4 x5, 1/4 x6, 1/4 x7, 1/4 x8.

## Usage

Add Gloaming to your set and sync the set from the pedal page over USB, or install it with Zoom Effect Manager. Then switch the pedal off and on.

### Quick tutorial

1. Add Gloaming to a patch from the Delay group and play a chord: you hear a three-second hall behind it.
2. Turn MODE to SPACE and DECAY up for a slow swell, and MOD for more movement in the tail.
3. Set SYNC to a note value and tap the tempo, so the reverb answers on the beat.

## Compatibility and limitations

- Tested on an MS-70CDR with MIDISTOMP 2.0.5.
- Very short DECAY settings last longer than their number: 0.6 to 0.9 s at 0.5 s.
- Held notes build up at long DECAY: a steady tone can come out more than 20 dB louder at 30 s. Turn MIX or the level down first. It always fades.
- A SYNC note longer than about 3.25 seconds plays at half its length, or a quarter if half is still too long.
- The tempo was tested on MIDI clock; tapping it with the footswitch is not tested on this effect.
- Untested on the MS-50G and MS-60B, and on Zoom's 2.10 without MIDISTOMP.
- DSP 79 of the patch's 225 (300 with MIDISTOMP 2).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Gloaming is by Jannik Aßfalg, MIT. Its code is its own, on Dattorro's published reverb structure (JAES 1997), tuned by measuring only the audio output of a commercial vintage reverb; that maker has no part in it. The file also holds the runtime of [Ziddle](https://berbasoft.com/ziddle/)'s C effect SDK (0BSD). Every licence is in [LICENSE](LICENSE). Source: [src/custom/gloaming](https://github.com/repeat98/ZoomMultistompZDL/tree/f5ea9ef6e6f4edfc1c5ed1e90c106ba36204a24f/src/custom/gloaming); release: [gloaming-1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/gloaming-1.02).

## Screens and audio

![Pedal screen of Gloaming: its name beside a low sun over water, and the DECAY, MIX and MODE dials](media/gloaming-screen.png)

An emulator capture, not a photo of the pedal.
