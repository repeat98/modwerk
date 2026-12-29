# PE WOMP

A bendy tom for the Analog Rytm MKII (OS 1.74), by @paulsso. Version 0.1.0-experimental.

A deep, round tom body, nine decaying sines of a heavy drum skin, whose pitch swoops up and sags down on every hit, under a tom's attack of noise and a pitched tick. The voice then goes through the track's own analog filter, AMP and OVR, so the stock filter and envelope shape it as on any machine.

## Reach it

1. Select a track and press FUNC + SRC.
2. Choose PE WOMP (with the toms) and press YES.
3. The SYNTH page reads TUN DEP ATK DEC / DLY GLT SNP LEV.

## Controls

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

Every knob is taken at the hit, so a step's locks play as set.

## Quick tutorial

1. Choose PE WOMP on the LT track and play the pad: the default womp.
2. Turn DEP to 127 and GLT to 100 for a long, deep swoop; DEP 0 for a plain tom.
3. Turn ATK and SNP up for a sharper, brighter attack.
4. Set DLY to 60: the attack, then the body a beat later, like a flam.

## How it works

`tools/proto.py` is the float model and the source of every constant; `tools/gen_tables.py` writes `src/pw_tables.h` from it, since the unit has no FPU. `src/pw_dsp.c` is the fixed-point voice (Q31, no 64-bit products, no float). `tools/run_host_test.sh DIR` renders the same test hits as the model and checks the pieces; `tools/compare.py PROTO_DIR FIXED_DIR` compares them.
