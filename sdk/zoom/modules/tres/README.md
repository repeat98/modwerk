# T-Res

Two ladder filters woven into a stereo delay network, for the Zoom MS-70CDR, by Jannik Aßfalg.

## Overview

T-Res puts two 24 dB ladder filters inside the feedback path of a stereo delay. The delay plays into the filters, the filters play back into the delay, and each filter can disturb the other, so a small turn can change everything. There is no dry/wet knob: you hear the filters.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | CUT | 62 | Cutoff of both filters, 30 Hz to 16 kHz. |
| 1 | RESO | +30 | Right of centre: resonance, up to self-oscillation. Left: positive feedback, more bass and then a deep tone by itself. -100 to +100. |
| 1 | TIME | 70 | Delay time, pipe length, chorus or flanger rate, or reverb time, depending on PROG. |
| 2 | PROG | DLY 1 | The delay network: chorus, flanger, four or six short tuned pipes, two delays, two reverbs. |
| 2 | WEAVE | +45 | Delay into the filters and filters back into the delay, in phase (right) or against it (left). Howls by itself near the ends. -100 to +100. |
| 2 | CROSS | 0 | Right: each filter into the other in opposite phase, a narrow screaming band. Left: each filter shakes the other's cutoff. -100 to +100. |
| 3 | SPLIT | +25 | Moves the right side's cutoff up to 3 octaves and its time up to half or double. -100 to +100. |
| 3 | MOD | 0 | Left: envelope times LFO, restarted by each attack. Right: the LFO alone, moving the two filters apart. -100 to +100. |
| 3 | RATE | 25 | LFO speed, 0.15 to 22 Hz. |

PROG steps: CHOR, FLANG, PIPE4, PIPE6, DLY 1, DLY 2, REV 1, REV 2.

## Usage

Add T-Res to your set and sync the set from the pedal page over USB, or install it with Zoom Effect Manager. Then switch the pedal off and on.

### Quick tutorial

1. Add T-Res to a patch from the Delay group and turn your level down: near the ends of RESO, WEAVE and CROSS it gets loud.
2. Play a drum loop, set PROG to PIPE4 and turn TIME: the delay becomes a tuned pipe.
3. Turn WEAVE slowly past 80 until it howls, then play CUT and CROSS. Switch the effect off to stop it.

## Compatibility and limitations

- Tested on an MS-70CDR with MIDISTOMP 2.0.5.
- It can howl by itself and gets loud, up to about full scale. Turn the level down before you explore, and switch the effect off to stop it.
- No tempo sync and no dry/wet knob: you hear the filters.
- It has not been compared with a Jomox T-Resonator, so nobody can say how close it comes.
- Turning TIME quickly over MIDI makes some audio blocks late; Ferric does the same. Whether you hear it is not tested.
- Its sound and loudness on the pedal were not measured, only its load.
- Untested on the MS-50G and MS-60B, and on Zoom's 2.10 without MIDISTOMP.
- DSP 145 of the patch's 225 (300 with MIDISTOMP 2).
- Start with one T-Res. Two fit the MIDISTOMP budget but a test with the same processing code recorded two late audio blocks. Check your patch before playing live.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

T-Res is by Jannik Aßfalg, MIT. The idea of two coupled filters inside a delay's feedback path is the Jomox T-Resonator's, taken from its public manual only; Jomox has no part in this. The file also holds the runtime of [Ziddle](https://berbasoft.com/ziddle/)'s C effect SDK (0BSD). Every licence is in [LICENSE](LICENSE). Source: [src/custom/tres](https://github.com/repeat98/ZoomMultistompZDL/tree/15e66541b53e043b4abfa6ce4b7ebf0cfbca9a5c/src/custom/tres); release: [tres-1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/tres-1.02).

## Screens and audio

![T-Res's screen: its name beside woven threads, and the CUT, RESO and TIME dials](media/tres-screen.png)

An emulator capture, not a photo of the pedal.
