# Mini Verb

## Overview

Mini Verb is a stereo reverb for an Octatrack audio track’s FX2 slot.
DAMP changes how the tail decays. TONE colors the return. For an occasional
echo of a snare or the last note of a phrase, switch F to SEND and raise it
just for that hit. Each track keeps its own reverb.

## Controls

| FX2 encoder | Control | Default | What it does |
| --- | --- | --- | --- |
| A | DECAY | 104 | Sets feedback from 0.65 to just under 0.968 at a fixed room size. |
| B | DAMP | 70 | Higher values darken the tail as it fades. |
| C | TONE | 64 | Colors only the wet output. Try 0 for dark, 64 for neutral and 127 for bright. |
| D | MOD | 80 | Sets the depth of the two modulated allpasses, up to about 64 samples. |
| E | RATE | 1.01 Hz | Selects 0.34, 0.67, 1.01, 1.35, 1.68, 2.02, 2.36 or 2.69 Hz across the full dial. |
| F | MIX or SEND | 40 | MIX blends from dry to fully wet. SEND controls how much signal enters the reverb. |

On **FX2 SETUP**, A selects **MIX** (default) or **SEND**. F keeps its value
when you switch. In MIX, zero silences the return while the reverb continues
to receive input. In SEND, zero stops new input while the existing tail plays
out. SEND adds the return to the full dry track, so leave headroom.

## Usage

Start with TONE at 64. Use DAMP to control how the high frequencies fade,
then turn TONE to shape the entire tail. The tone filters share a crossover
near 453 Hz at 44.1 kHz. Bright cuts bass and dark cuts treble.

### Quick tutorial

1. Select an audio track, hold FUNC and press FX2, then choose Mini Verb with LEVEL and YES.
2. Press FX2 and raise MOD. Turn E through the eight RATE positions. F blends dry and wet by default.
3. Press FUNC + FX2 and turn A to SEND. Press FX2 to return to the main page.
4. Turn F up for one hit, then down to zero. The dry track stays up while the reverb fades.

## Compatibility and limitations

Octatrack OS 1.40C, FX2, effect ID 0x17. The six main controls retain their
0.2.x slots and defaults. RATE still stores 0 through 7 with default 2.
SETUP A uses the first previously unused slot. Check that it reads MIX when
loading an older Part. Locks, LFOs and scenes targeting F now follow the
selected mode. Project recall on hardware still needs testing.

On the tested MKII, on base 0.8.10, it ran on up to six tracks at once, three of
T1 to T4 and three of T5 to T8; a fourth was refused with NO ROOM. Base 0.8.12
has delay memory for all four, and it ran on all eight tracks there.

**Upgrading from 0.1.x** requires moving MIX from C to F. Back up the project,
copy the old MIX value to F in each Part, move its locks, scene assignments
and LFO destinations to F and set C (TONE) to 64. To downgrade to 0.1.x,
reverse that mapping and remove TONE automation.

## Tests and measurements

[TESTING.md](TESTING.md) covers the LCD check, [DSP regressions](verify.py),
[stock comparison](benchmark.py) and remaining hardware work. Since 0.3.1
each stage runs over a whole block of samples: 902 program words, 96 scalar
words a track and the same 15,870-word ring, leaving the last 514 words of the
FX2 slot untouched. On an MKII the dearest setting measured 380 DSP cycles a
sample, about the same as stock SPRING REV.

## Authorship and licences

Mini Verb by Jannik Aßfalg. The delay-tap scheduling and shorter instructions
incorporate Yves Rosius’s work in [octabam](https://github.com/sambanks/octabam)
via [Modwerk #2027](https://github.com/repeat98/modwerk/pull/2027).
Copyright (c) 2026 Sam Banks. See the [MIT licence](LICENSE) and
[SDK credits](../../../octabam/THIRD_PARTY.md).

## Screens and audio

These are emulator captures. 0.3.1 draws them exactly as 0.3.0 did.

Hold FUNC and press FX2. Choose Mini Verb with LEVEL and press YES.

![Mini Verb selected in FX2 SETUP with MIX on A.](media/ot-setup.png)

Press FX2 and turn E through all eight RATE positions.

![RATE at 2.69 Hz at the upper end of the dial with MIX on F.](media/ot-controls.png)

Press FUNC + FX2 and turn A to SEND.

![FX2 SETUP with SEND selected on A.](media/ot-location.png)

Press FX2. Raise F for one hit, then turn it down to let the tail fade.

![Mini Verb main page with SEND on F beside RATE.](media/ot-send.png)

**Audio preview.** [Listen](media/audio-preview.mp3) to the same clap dry,
with a room sound and with a longer, brighter tail. This offline render uses
0.2.0-experimental in MIX mode. The [render notes](media/audio-preview.json)
give the sample and settings. See [media rights](media/LICENSE.md).
