# FLNGR-21

Flanger for the Zoom MS-70CDR, by Jannik Aßfalg.

## Overview

FLNGR-21 is a stereo BBD flanger and double tracker, voiced after the Dynacord TAM-21. Two flangers and two double trackers are joined by JET, where the two delay lines move against each other. It costs less than a third of the DSP of the pedal's TapeEcho3.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | RATE | 0.4 Hz | Sweep speed while SYNC is off, 0.1 to 10 Hz (stored as 0 to 100, so the default 30 is 0.4 Hz). |
| 1 | DEPTH | 70 | How far the sweep goes. |
| 1 | F.B | 35 | Feedback. From about 93 it howls by itself, at full scale or above, and goes on when you stop playing: turn your monitors down first. |
| 2 | MIX | 50 | Dry and effect equal at 50, effect alone at 100. |
| 2 | MANU | 0 | Moves the sweep to longer delays. |
| 2 | MODE | FL1 | Two flangers, two double trackers, and FL1 with the two lines moving against each other. |
| 3 | SYNC | Off | One full sweep lasts this note at the tapped tempo, or MIDI clock with MIDISTOMP. |
| 3 | DELAY | LONG | Long or short line. The + settings add the effect to the dry sound instead of subtracting it. |

MODE steps: FL1, FL2, DT1, DT2, JET.

SYNC steps: Off, 1/16, 1/8 triplet, 1/16 dotted, 1/8, 1/4 triplet, 1/8 dotted, 1/4, 1/4 dotted, 1/4 x2, 1/4 x3, 1/4 x4, 1/4 x5, 1/4 x6, 1/4 x7, 1/4 x8.

DELAY steps: LONG, SHRT, LNG+, SHR+.

## Usage

Add FLNGR-21 to your set and sync the set from the pedal page over USB, or install it with Zoom Effect Manager. Then switch the pedal off and on.

### Quick tutorial

1. Add FLNGR-21 to a patch from the Delay group and play a chord: it sweeps slowly.
2. Turn F.B up to about 80 for a sharper sound. From about 93 it howls by itself, so turn your monitors down first.
3. Try MODE on JET, and DELAY on LNG+ for a fuller low end. Set SYNC to a note value and tap the tempo.

## Compatibility and limitations

- Tested on an MS-70CDR with MIDISTOMP 2.0.5.
- F.B howls by itself from about 93, at full scale or above even on a quiet patch, and goes on when you stop playing. Switching the effect off or turning F.B down stops it.
- DT2 plays the effect in opposite phase left and right: from a mono source it disappears when both outputs are summed to mono.
- Whether a real TAM-21 adds or subtracts its effect, and whether its lines move together, is not settled; LNG+ and JET cover the other way round.
- Not tested on the pedal: a saved patch after a power cycle.
- The tempo was tested on MIDI clock; tapping it with the footswitch is not tested on this effect.
- Untested on the MS-50G and MS-60B, and on Zoom's 2.10 without MIDISTOMP.
- DSP 30 of the patch's 225 (300 with MIDISTOMP 2).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

FLNGR-21 is by Jannik Aßfalg, MIT. It is voiced after the Dynacord TAM-21 through the author's own circuit model; Dynacord has no part in it and none of its code or data is used. The file also holds the runtime of [Ziddle](https://berbasoft.com/ziddle/)'s C effect SDK (0BSD). Every licence is in [LICENSE](LICENSE). Source: [src/custom/flngr21](https://github.com/repeat98/ZoomMultistompZDL/tree/e79ed1507ed71b80411489712760c5afe09d0d03/src/custom/flngr21); release: [flngr21-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/flngr21-1.00).

## Screens and audio

![Pedal screen of FLNGR-21: its name beside a comb of notches, and the RATE, DEPTH and F.B dials](media/flngr21-screen.png)

An emulator capture, not a photo of the pedal.
