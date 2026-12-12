# SY Drill

## Overview

SY DRILL, a digital "braaam" voice for the Analog Rytm MKII (OS 1.74), by @chevyone. Version 0.1.0-experimental: a prototype, played by its author on a MKII.

The sound of a hammer drill biting into a concrete wall, without the whine of its motor: a train of impacts at 12 to 90 Hz, on the line between rhythm and tone, each with a short burst of friction noise and a little random jitter, strikes a comb resonator tuned to the note. The resonator turns the dry rattle into a hollow, massive, metallic mass, a cinematic trailer horn. A soft clip melts the impacts together and a fixed 2.5 kHz low-pass keeps anything shrill out. There is no filter in the machine: the voice's stream goes through the track's own analog filter, AMP and OVR, as Analog BD's does.

## Controls

SYNTH page:

| A TUN | B RAT | C LOD | D DEC |
| --- | --- | --- | --- |
| **E WAL** | **F GRT** | **G BND** | **H LEV** |

- **TUN**, Tune: centred at 64, a semitone a step. At 64 note 60 tunes the wall to C2 (65.4 Hz); the trig's note adds to it. The wall holds between about 23.5 Hz and 2 kHz.
- **RAT**, Rate: the impacts, from 12 Hz (separate hits) to 90 Hz (a growl), on an exponential scale.
- **JITT**, the jitter of each impact's timing and size: tap the RAT encoder to step it, MID, HI, OFF (a robotic, steady train), LO. The page's bottom bar names it, and it saves with the sound. A new sound starts at MID.
- **LOD**, Load: the drill's pressure against the wall. Turned up, the impacts slow down (up to 0.35 octave) and hit harder, the wall drops up to a semitone, the soft clip is driven up to three times harder, a triangle sub at the wall's pitch comes in and the jitter grows a little.
- **DEC**, Decay: how long the impact train keeps going after the hit, 40 ms at 0 to 6 s at 126; held at 127, so the AMP page shapes it.
- **WAL**, Wall: the resonator's character, hollow ringing metal at 0 (high feedback, little damping) to dense, dark concrete at 127 (lower feedback, strong damping in its loop). The level into the clip follows, so both ends play about as loud.
- **GRT**, Grit: the friction noise each impact sets off, a burst of band-passed noise 1.8 ms long, into the resonator.
- **BND**, Bend: the brake at the hit. The wall starts up to two octaves above its pitch (at 127) and falls back with a 70 ms time constant; the impacts follow by half as much.
- **LEV**, Level: the voice's level into the filter, as every Rytm machine has.

A new sound starts as its author plays it: RAT, LOD, DEC, GRT and BND at 127, WAL at 0, TUN at 64, LEV at 100, JITT MID.

**Velocity** sets the size of the impacts. **Locks and turns.** Every knob follows a turn or a lock while the voice rings; TUN glides over about 5 ms, BND and the velocity are taken at the hit.

## Usage

The machine list of any track on pads 1 to 8 (BD, SD, RS/CP, BT, LT, MT/HT), in the SY section (FUNC + SRC).

### Quick tutorial

1. Select the BD track, press FUNC + SRC, scroll to SY DRILL in the SY section and press YES. Play the pad: the braaam.
2. Turn RAT down for separate hits, up for a growling tone; tap the RAT encoder to step JITT.
3. Turn WAL up for a darker, denser wall and LOD down to ease the pressure; BND sets the brake at the hit.
4. On the FLTR page close the filter a little and give the AMP a long decay for a trailer horn.

### Changes to stock flows

None: SY DRILL is a machine of its own in the machine list. Choosing another machine, kits, sound locks and saving work as for a stock machine; JITT is stored in the sound's mod storage.

## Compatibility and limitations

- Built for OS 1.74 on the Modwerk base's digital voices (the voices variant; send-bus when the set also holds a send effect). It takes a machine slot and nothing else: no stock site, no key gesture.
- The prototype takes machine slot 35 for testing; the slot it releases with waits on the owner, as the Rytm's slots run short.
- JITT is not a parameter a lock or the LFO can reach; a sound lock carries it.
- One SY DRILL costs about 1 % of the Rytm's audio block while it rings (10 % at the dearest block), measured on a MKII. It goes quiet once the track's AMP has closed and costs nothing until its next trig; with DEC at 127 and AMP DEC at INF it rings, and costs, until the next hit.

## Tests and measurements

Host tests of the DSP, and the author's tests on a MKII: [TESTING.md](TESTING.md).

## Authorship and licences

Original work by chevyone, GPL-3.0-or-later ([LICENSE](LICENSE)). The algorithm and its coefficients are this module's own (`tools/gen_tables.py` writes the table); the build carries no Elektron code or tables, and no recording's samples.
