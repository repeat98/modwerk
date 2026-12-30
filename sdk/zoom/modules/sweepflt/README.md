# SweepFlt

Auto filter for the Zoom MS-70CDR, by Jannik Aßfalg.

## Overview

SweepFlt is a stereo auto filter. TYPE moves from low-pass through band, high and notch in small steps, at 24 or 12 dB, with a rough and a ladder low-pass in front. The level of your playing and an LFO move the cutoff together, and DRIVE adds soft clipping.

## Controls

| Page | Knob | Default | What it does |
| --- | --- | --- | --- |
| 1 | FREQ | 880 Hz | Cutoff, one semitone a step from 27.5 Hz to 18 kHz (stored as 0 to 114, so the default 60 is 880 Hz). |
| 1 | RESO | 35 | Resonance. It holds itself back on loud notes and never oscillates by itself, but at 100 quiet notes and hiss at the cutoff get up to 28 dB louder. |
| 1 | TYPE | LP24 | GRIT is a rough low-pass, LADR a ladder that loses bass with RESO. Then low, band, high, notch and back to low at 24 dB, with three steps between each pair, and the same again at 12 dB. |
| 2 | ENV | +35 | How far the level of your playing moves the cutoff, down or up (stored as 0 to 200, so 100 is none and the default 135 is +35). |
| 2 | LFO | 20 | How far the LFO moves the cutoff; 4 octaves each way at 100. |
| 2 | RATE | 1/4 x4 | LFO speed: 0.05 to 20 Hz (stored as 0 to 100), then fifteen note values at the tapped tempo from 1/16 (101) to 1/4 x8 (115). The default 111 is 1/4 x4. |
| 3 | DRIVE | 40 | Soft clipping, up to 24 dB into it. |
| 3 | DECAY | 40 | How fast the envelope lets go, 10 ms to 3 s; its attack goes with it. |
| 3 | SHAPE | SINE | LFO shape. With a W, the right side runs half a turn away from the left. |

TYPE steps: GRIT, LADR, LP24, LB25, LB50, LB75, BP24, BH25, BH50, BH75, HP24, HN25, HN50, HN75, NT24, NL25, NL50, NL75, LP12, lb25, lb50, lb75, BP12, bh25, bh50, bh75, HP12, hn25, hn50, hn75, NT12, nl25, nl50, nl75.

SHAPE steps: SINE, TRI, UP, DOWN, SQR, S&H, SIN W, TRI W, UP W, DWN W, SQR W, S&H W.

## Usage

Add SweepFlt to your set and sync the set from the pedal page over USB, or install it with Zoom Effect Manager. Then switch the pedal off and on.

### Quick tutorial

1. Add SweepFlt to a patch from the Delay group and play: the filter opens with your level and sweeps slowly.
2. Turn FREQ and RESO to place the sweep, and ENV and LFO to set how far each one moves it.
3. Set RATE to a note value at the top of its range and tap the tempo. Try the W shapes for a stereo sweep.

## Compatibility and limitations

- Tested on an MS-70CDR with MIDISTOMP 2.0.5.
- There is no dry/wet knob: you hear the filtered sound alone.
- Band-pass and high-pass are much quieter than bypass on bass-heavy sounds.
- With the filter wide open and DRIVE at 100, loud single notes above 5 kHz alias.
- After one restart of the pedal the first three load readings were wrong, with 18 late audio blocks. It has not come back and is unexplained.
- The tempo was tested on MIDI clock; tapping it with the footswitch is not tested on this effect.
- Untested on the MS-50G and MS-60B, and on Zoom's 2.10 without MIDISTOMP.
- DSP 86 of the patch's 225 (300 with MIDISTOMP 2).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

SweepFlt is by Jannik Aßfalg, MIT. It is inspired by the auto filter in Ableton Live, from its public manual only, and has not been compared with that device; Ableton has no part in it. The file also holds the runtime of [Ziddle](https://berbasoft.com/ziddle/)'s C effect SDK (0BSD). Every licence is in [LICENSE](LICENSE). Source: [src/custom/sweepflt](https://github.com/repeat98/ZoomMultistompZDL/tree/7d4a378a4efa45d918e1d6b54f9466f4f9b33ebf/src/custom/sweepflt); release: [sweepflt-1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/sweepflt-1.02).

## Screens and audio

![Pedal screen of SweepFlt: its name beside a filter curve, and the FREQ, RESO and TYPE dials](media/sweepflt-screen.png)

An emulator capture, not a photo of the pedal.
