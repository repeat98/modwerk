# SY KEYS

## Overview

SY KEYS, a three-oscillator digital lead for the Analog Rytm MKII (OS 1.74) by @chevyone. Version 0.2.0-experimental.

Three independently tuned oscillators mix into one stream, which goes through the track's own analog filter, AMP and OVR (`modwerk/voice.h`), so the Rytm's FLTR and AMP pages shape it. MODE sets the voicing, including three-note paraphony on overlapping MIDI notes. Each Note On retriggers the AMP; there is no legato yet. The stock LFO page stays.

## Controls

The SYNTH page:

| A MODE | B SUB | C DEP | D POR |
| --- | --- | --- | --- |
| **E OCT** | **F DET** | **G RAT** | **H LEV** |

A and E show their setting as their label (POLY, UNI, ... and 32', 16', ...) instead of a name.

- **MODE** (A): six zones. Default POLY.
  - **POLY** (0–20): one note plays one saw; two or three overlapping notes play that many saws.
  - **UNI** (21–42): three saws at the note.
  - **OCT** (43–63): two saws at the note, one an octave up.
  - **5TH** (64–84): two saws at the note, one a fifth up.
  - **URNG** (85–105): three squares at the note, through an experimental digital ring.
  - **PRNG** (106–127): POLY with squares, ringing when two or three notes sound.
- **SUB** (B): a sine an octave below. In POLY and PRNG it follows the lowest note held, in the other modes the note, and it glides with it under POR. 0 is off.
- **DEP** (C): depth of the internal triangle pitch LFO. 0 leaves the pitch alone.
- **POR** (D): portamento. 0 is immediate. In POLY and PRNG each oscillator glides on its own note.
- **OCT** (E): footage, 32' to 1'. 8' plays the note as it is.
- **DET** (F): spread, oscillator 2 down and 3 up, ±1 semitone at 127.
- **RAT** (G): the internal LFO's rate. Tap G to step FREE and SYNC; the bottom bar shows which. SYNC restarts the LFO at each new note.
- **LEV** (H): level into the analog path.

## Usage

The machine lists of pads 1 to 8 (BD, SD, RS, CP, BT, LT, MT and HT), FUNC + SRC: last before UT NOISE on BD, SD, RS, CP and BT, and just above XT CLASSIC on LT, MT and HT. RS and CP share one of the Rytm's voices, as do MT and HT, so within a pair the last hit cuts the other, whatever machines they hold. Put it on a spare track and keep your kick, snare and tom.

### Quick tutorial

1. Select the BD track, press FUNC + SRC, scroll to SY KEYS in the SY section and press YES.
2. MODE starts on POLY. Hold up to three notes on the pads in CHROMATIC mode, or over MIDI on the track's channel: they share one filter and AMP. The sequencer records one note per trig, so a pattern plays back mono.
3. Turn OCT for the footage, DET for beating, POR for glide. Shorten AMP decay for a pluck; open the filter envelope for a sweep.
4. Turn up DEP for vibrato, then tap G to switch the LFO between FREE and SYNC. It takes effect on the next note.
5. Turn up SUB for a sine an octave down.

### Changes to stock flows

None: SY KEYS is a machine of its own. Choosing another machine, kits, sound locks and saving work as for a stock machine.

## Compatibility and limitations

- Built for OS 1.74 on the Modwerk base's digital voices. Slot 37, on pads 1 to 8 (the tracks SY MONO and SY RAVE take); not on the hats, the cymbal or the cowbell.
- **Chords are played live, not sequenced.** POLY and PRNG are paraphonic from the pads in CHROMATIC mode and over MIDI. The Rytm's sequencer keeps one note per trig, so LIVE RECORDING takes one note of a chord and the pattern plays back mono. For a chord from the sequencer, use OCT or 5TH, which stack oscillators on one note.
- One analog AMP and filter per track: each Note On retriggers the AMP, and the oscillators hold the last chord through its tail. No legato in this version.
- The LFO's FREE/SYNC is the sound's type field: it is not p-lockable.
- URNG and PRNG are a digital product of squares, not an analog ring modulator.
- On OCT with 32', the sub sits at the bottom of the range and is quiet; this is intended.

## Tests and measurements

Host tests of the DSP, allocator, LFO, sub, ring and AMP gate, and what ran on a unit: [TESTING.md](TESTING.md).

## Authorship and licences

Original work by chevyone, GPL-3.0-or-later. The oscillator, 2^x, BLEP, LFO and AMP-follow code comes from chevyone's own SY MONO and SY RAVE in this repository; it is copied, not linked, so SY KEYS works on its own.

## Screens and audio

- [The machine list](media/machine-list.png): SY KEYS last in the SY section of BD's list.
- [The SYNTH page](media/synth-poly.png) on POLY at 32', LFO on SYNC.
- [After a tap of G](media/synth-free.png): the LFO on FREE.

No audio recordings yet.
