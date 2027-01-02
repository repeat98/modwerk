# SY SUB

## Overview

SY SUB, a digital sub-bass voice machine for the Analog Rytm MKII (OS 1.74) by @chevyone. Version 0.1.0-experimental.

It is built for weight and punch, and to carry on small speakers. The Rytm's own analog filter, AMP, OVR, LFO and sequencer come after it (`modwerk/voice.h`), so it has no filter or envelope of its own.

- **CORE** rounds the oscillator from a pure sine (0) towards a triangle (127).
- **Two subs, two octaves below**: a triangle and a darkened square (two poles at 120 Hz), from the same phase as the note. GRIT and MOD never touch them.
- **Phase lock**: every trig restarts every layer at the zero crossing, with a 0.7 ms crossfade from the sound before, so a retrig never clicks.
- **PCH and SWP** throw the pitch up at each trig and bring it back, from a 5 ms click to a 400 ms dive.
- **DRP** then ramps every oscillator down exactly one octave and holds it there until the next trig: the gut punch after the hit.
- **GRIT** splits the signal at 90 Hz with a complementary filter: the low and high bands sum back to the input exactly. Only the high band is driven, then high-passed at 60 Hz so the drive adds nothing below the fundamental. TUBE, FUZZ and FOLD are set to the same level.
- **MOD** left of centre is a 2:1 phase modulation: the note's pitch never moves. Right of centre it adds a REESE saw a few cents sharp, high-passed at 120 Hz with four poles, so the subs below it stay one steady mono phase.
- **Glide**: a fixed 8 ms touch between notes.
- **Output**: a rumble cut (two poles at 20 Hz), a soft knee that flattens at 0.8 of full scale, and a DC blocker. So the analog filter after it gets no hard clipping and no DC.

## Controls

The SYNTH page:

| A TUN | B COR | C PCH | D SWP |
| --- | --- | --- | --- |
| **E GRT** | **F MOD** | **G DRP** | **H LEV** |

- **TUN** (A), Tune: centred at 64, one semitone a step, held at ±24. Note 60 at 64 plays C2 (65.4 Hz), its subs at C0. Play an octave up (note 72) to feel the subs at 33 Hz.
- **COR** (B), Core: 0 is a pure sine; turning up blends it towards a triangle, nearly reached at 127.
- **PCH** (C), Punch: how far the pitch starts above the note at each trig, from about half an octave at 0 through two octaves at the default 64 to four octaves at 127.
- **SWP** (D), Sweep: how fast the punch comes back, from 5 ms (a click) to 400 ms (a dive).
- **GRT** (E), Grit: the drive and the blend of the band above 90 Hz. Tap E to step the type: TUBE (asymmetric, even harmonics), FUZZ (symmetric clipping), FOLD (a wavefolder). The label follows the type, and the type saves with the sound.
- **MOD** (F): 64 is clean. Below 64 is FM 2:1, deeper towards 0. Above 64 is REESE, louder and wider towards 127.
- **DRP** (G), Drop: how long the one-octave fall after the trig takes, from about 75 ms at 0 through 330 ms at the default 64 to 1.5 s at 127. The fall is always exactly one octave.
- **LEV** (H): the machine's level, as on every Rytm machine.

## Usage

The machine lists of the BD, SD, RS, BT, LT and MT tracks: SY SUB, in the SY section.

### Quick tutorial

1. Select the BD track, press FUNC + SRC, choose SY SUB (in the SY section) and press YES.
2. Play notes in CHROMATIC mode: note 60 is C2 with its subs at C0; an octave up the subs hit the chest. Shorten AMP decay for a pluck or lengthen it for a long tail.
3. Turn PCH up and SWP down for a click at each trig, or SWP up for a slow pitch dive.
4. Turn GRT up for harmonics that carry on small speakers, and tap its encoder for TUBE, FUZZ or FOLD.
5. Turn DRP for how fast the octave falls after each hit, and MOD left of centre for a hollow FM tone or right for a REESE beat above a steady sub.

### Starting points

- **Gut punch** (the defaults): COR 0, PCH 64, SWP 100, GRT 50 on TUBE, MOD 64, DRP 64, LEV 100. The filter low-pass, mostly closed, with a fast filter-envelope decay; AMP attack 0 and a long decay.
- **Boom**: PCH 60, SWP 50, GRT 60 on TUBE or FUZZ, DRP 40, a long AMP decay.
- **Rolling**: MOD 20 (FM) or 110 (REESE), GRT 70 on FOLD, AMP hold up. Lock TUN 52 on the steps an octave down.

### Changes to stock flows

None. SY SUB is a machine of its own: choosing another machine, kits, sound locks and saving work as they do for a stock machine.

## Screens and audio

- [The machine list](media/machine-list.png): SY SUB in the SY section of BT's list.
- [The SYNTH page](media/synth-tube.png) with GRIT on TUBE.
- [After a tap of E](media/synth-fuzz.png): GRIT's type on FUZZ.

No audio recordings yet.

## Compatibility and limitations

- Built for OS 1.74 on the Modwerk base's digital voices. It is built in slot 35 for testing; its final slot waits on the base's answer about free slots. It plays on BD, SD, RS, BT, LT and MT. It is not offered on CP, HT, the hi-hats or the cymbal.
- GRIT's type is the sound's type field: a tap steps it, and it cannot be p-locked.
- There is no oversampling. FOLD at full GRIT on high notes adds some aliasing ([TESTING.md](TESTING.md)).
- Each track has one analog AMP, and every trig retriggers it.
- There is no fine tune and no glide knob, and no amplitude envelope of its own: use the AMP page, or the LFO for a duck.

## Tests and measurements

[TESTING.md](TESTING.md) has the host tests and what ran on a unit.

## Authorship and licences

Original work by chevyone, GPL-3.0-or-later. The 2^x, polyBLEP and AMP-follow code is copied from chevyone's own SY MONO in this repository, not linked, so SY SUB works on its own.
