# PE WOMP

## Overview

PE WOMP, a bendy tom for the Analog Rytm MKII (OS 1.74), by @paulsso. Version 0.1.0-experimental.

A deep, round tom body, nine decaying sines of a heavy drum skin, whose pitch swoops up and sags down on every hit (the womp), under a tom's attack of noise and a pitched tick. The voice then goes through the track's own analog filter, AMP and OVR, so the stock filter and envelope shape it as on any machine. It costs about 5 % of the audio block per voice while it rings, measured on a MKII with every knob at its dearest.

## Controls

| A TUN | B DEP | C ATK | D DEC |
| --- | --- | --- | --- |
| **E DLY** | **F GLT** | **G SNP** | **H LEV** |

| Knob | What it does | Default |
| --- | --- | --- |
| TUN | The body's pitch, +-1 octave; 0 is 71.3 Hz | 0 |
| DEP | How far the body bends: 0 none, 64 up 6 then down 10 semitones, 127 twice that | 64 |
| ATK | The attack's level: a band of noise and a pitched tick | 64 |
| DEC | The body's decay, 0.2 s to 6 s | 70 |
| DLY | The body comes in 0 to 200 ms after the attack | 0 |
| GLT | How fast the bend runs: up in 8 ms to 0.32 s, down always four times as long | 70 |
| SNP | The attack's tone: the noise's top (1 to 12 kHz) and the tick's pitch | 64 |
| LEV | Level | 100 |

Every knob is taken at the hit, so a step's locks play as set, and turning a knob changes the next hit, not the one ringing. Velocity sets the hit's level and how sharp its pitch starts.

## Usage

Any track's machine list (FUNC + SRC), with the toms. Its SYNTH page reads TUN DEP ATK DEC / DLY GLT SNP LEV.

### Quick tutorial

1. Select the LT track, press FUNC + SRC, choose PE WOMP with the toms and press YES. Play the pad: the default womp.
2. Turn DEP to 127 and GLT to 100 for a long, deep swoop; DEP 0 for a plain tom.
3. Turn ATK and SNP up for a sharper, brighter attack; ATK 0 leaves the body and a soft thud.
4. Set DLY to 60: the attack, then the body a moment later, like a flam.

### Changes to stock flows

None: PE WOMP is a machine of its own in the machine list. Choosing another machine, kits, sound locks and saving work as for a stock machine.

## Compatibility and limitations

- Built for OS 1.74 on the Modwerk base's digital voices (the voices variant; send-bus when the set also holds a send effect). It takes machine slot 38 and nothing else: no stock site, no key gesture.
- MT and HT share one voice, as on stock: PE WOMP on both plays one hit at a time.
- A DLY longer than the time between two hits restarts the body's wait at each hit, so fast rolls with a long DLY play only the attacks until the last one.
- Not yet tried in one set beside other digital voice machines.

## Tests and measurements

Host tests of the fixed-point voice against its float model (`tools/run_host_test.sh`, `tools/compare.py`); on a MKII the 12 unit cases in `sdk/machines/analog-rytm-mkii/tools/cases/pe-womp/` pass, a project save and power cycle bring it back, and one voice costs 4.8 to 5.3 % of the audio block with every knob at its dearest: [TESTING.md](TESTING.md).

How it works: `tools/proto.py` is the float model and the source of every constant; `tools/gen_tables.py` writes `src/pw_tables.h` from it, since the unit has no FPU. `src/pw_dsp.c` is the fixed-point voice (Q31, no 64-bit products, no float).

## Authorship and licences

Original work by paulsso, GPL-3.0-or-later ([LICENSE](LICENSE)). The sound is synthesised from the module's own model; the build carries no Elektron code, tables or samples.

## Screens and audio

Captured on a MKII running the pinned package alone on a development base, RAM-booted, the screen read over USB ([capture.json](media/capture.json)):

- ![PE WOMP in the machine list](media/machine-list.png) PE WOMP with the toms in the LT track's machine list (FUNC + SRC).
- ![PE WOMP's SYNTH page](media/synth-page.png) The SYNTH page.

No audio yet.
