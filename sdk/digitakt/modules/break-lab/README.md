# BREAK_LAB

A Digitakt mod by @ThrowingSnow, for the original Digitakt on OS 1.54 with core 4.4. Version 0.1.0-experimental.

## Overview

BREAK_LAB slices a track's sample and lets the Digitakt's own sequencer play the slices: a drum break cut into 4, 8, 16 or 32 slices, played in order, backwards or reshuffled, with a chance per trig, slices played in reverse and random tuning. Each audio track, T1–T8, has its own settings, and you pick the steps it acts on: by hand, by chance, euclidean or at random.

- **The saved pattern stays yours.** While the pattern plays, each trig BREAK_LAB slices gets its slice as a STRT lock a few steps before it plays (with LEN, PLAY and TUNE locks for SLICE 2), and the locks are taken back two steps after. Once it stops, every step is as you made it. While FUNC is held, and for a second after YES, it holds no lock at all, so copy, paste, clear and save see the pattern as you made it, even while it plays.
- **It only locks, it never rewrites a trig.** Notes, velocities, conditions and the trigs themselves stay as they are. A STRT lock of your own always wins: that step plays your slice.
- **Timing is the Digitakt's own.** The slices are ordinary locks, so they follow the tempo, each track's speed and length, and swing ([sequencing](../../../../docs/module-guides/sequencing.md)). The mod keeps no clock.
- **Nothing changes until you switch a track to RUN** and pick a MODE. Every track starts OFF.

It grew out of the author's [MIDI FX](../midi-fx/README.md) and runs beside it, on the same track too.

## Controls

**SETTINGS > BREAK_LAB** opens the page on the active audio track. The row reads `ON` while at least one track runs. LEFT on the row switches every track off at once and remembers which ran; RIGHT brings exactly those back, a quick stop when playing live.

```
 T1 | SLICE ⇕ | RUN          ♪ 120      track, page, run state, tempo
 MODE   SLCS   ROT    DIV               the page's knobs A-D
 ORDER  16     1      1
 ▶▏··▶▏··▶▏··▶▏··             MAN       the sample, a dotted line at each slice
 · · [3][4][5][6][7][8]       MAN       steps 1-8 and 9-16 with the slice each starts on
```

### Keys

| Key | What it does |
| --- | --- |
| LEFT, RIGHT | Move between the fields: track, page, run, row 1, row 2. The field in focus is inverted (none on VIEW) |
| UP, DOWN | Change the field in focus (LEVEL/DATA too; on the page and RUN fields it moves every third detent): the track (T1–T8), the page (SLICE, SLICE2, VIEW, LOCKS, TRACK), the run state, a row's mode; on VIEW, the track row, which becomes the active track |
| LEVEL/DATA | The same on the header; on a row, its value (the chance, or the hits) |
| FUNC + LEVEL/DATA | On a row: EUC's rotation, or the row's filter in the other modes |
| TRK + TRIG 1–8 | Chooses the track as usual; the page follows it |
| TRIG 1–16 | Switches FX step 1–16 on or off (nothing on VIEW); with RECORD on, on every page, edits the track's steps as on the TRIG page |
| RECORD, PAGE | As usual: grid recording on or off, and the 16 steps it edits |
| FUNC + PAGE | As usual: the stock LENGTH and SCALE menu, shown in place of the page; NO or FUNC + PAGE closes it and the page comes back |
| TRIG | SLICE; again, SLICE 2 (and back) |
| LFO | VIEW; again LOCKS, again TRACK (and back) |
| SRC, FLTR, AMP | Nothing on the BREAK_LAB page |
| Knobs A–D | The page's values, for the track shown (none on VIEW, LOCKS and TRACK but knob A on LOCKS); with a trig held in grid recording, they lock it |
| Trig held + LEVEL/DATA | In grid recording, on every page: the held step starts on the next or previous slice (a STRT lock of your own, saved with the pattern) |
| NO | Closes the page; the slicing keeps running |
| PLAY, STOP, TRK, FUNC combinations | As usual |

### Run state

| State | What it does |
| --- | --- |
| OFF | The track plays as it is (every track starts OFF) |
| RUN | The slices play, with new random draws each pass |
| FREEZE | The last pass plays again and again, random slices and FX steps alike, also after STOP and PLAY, until RUN |

### FX steps

Two rows of eight, on the right of SLICE and SLICE 2, choose the steps BREAK_LAB may slice, in every block of 16 steps. TRIG 1–16 switch a step on or off (all start on).

| Mode | LEVEL/DATA | What it does |
| --- | --- | --- |
| MAN | the filter | The steps you switched on |
| PRB | 0–100 % | Each step switched on, by that chance each time round |
| EUC | hits 0–8 | The hits spread evenly over the row; FUNC + LEVEL/DATA turns them (EUC>2) |
| RND | hits 0–8 | That many steps, placed at random each time round |
| LINK (row 2 only) | — | Row 1's mode covers all 16 steps (4/16) |

A row's filter narrows the steps it may use: **T** only steps with a trig of their own, **O** the odd steps, **E** the even ones. FUNC + LEVEL/DATA sets it (LEVEL/DATA alone on MAN). Only a trig is ever sliced, so on a step without one an FX step does nothing.

### The pages

**SLICE**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | MODE | OFF, ORDER, REV, RAND | How the steps pick their slice: in order, backwards, or at random |
| B | SLCS | 4, 8, 16, 32 | How many slices divide the sample: 16 puts them at STRT 0, 7.5, 15 … 112.5 |
| C | ROT | 1–SLCS | The slice the first step starts on |
| D | DIV | 1, 2, 4, 8 | Steps per slice |

With ORDER the steps play the slices in turn, so a loop plays as it was, but each trig starts at its own slice; REV and RAND rearrange it, and FREEZE keeps a RAND pass you like. It suits a loop on a REPITCH track, whose slices stay in time with the tempo.

Below the knobs, left of the FX step rows:

- **The waveform** of the track's sample, with a dotted line at each slice (with 32 slices, a tick at the top and bottom).
- **The slice playing** is inverted on the waveform from its trig to the next trig. While you hold a trig and turn LEVEL/DATA, its slice is inverted instead.
- **The sixteen steps** on show (those playing, or in grid recording the page PAGE chose), two rows of eight. Each trig carries the slice it starts on: a filled box where BREAK_LAB sets it, a framed box where a STRT lock of your own does, `--` where RAND has yet to draw. A trig with neither shows a small block and plays its sound's own STRT; an empty step shows a dot. The playing step is inverted. The numbers show only while RUN is on.

The waveform reads the sample slot of the track's sound; a step that locks another sample still shows the track's own.

**SLICE 2** (press TRIG again on SLICE)

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | CHNC | 0–100 % | The chance a trig is sliced; otherwise it plays as it is |
| B | LEN | OFF, AUTO | AUTO also locks LEN to the slice's length, so a slice ends where the next begins |
| C | REV | 0–100 % | The chance a slice plays backwards: PLAY FWD becomes REV, FWD.L becomes REV.L (a sound already set to play backwards stays so). A backwards slice also gets AUTO's LEN, so it plays its own slice |
| D | PTCH | 0–12 | Tunes each slice by a random number of whole semitones, up to this many either way from the sound's TUNE |

These are locks too, written with the STRT lock and taken back after the step plays. A lock of your own on LEN, PLAY or TUNE stays as it is.

**A slice by hand.** Turn RECORD on, hold a trig and turn LEVEL/DATA: the header shows the slice, such as `S3/16`, and the step gets a STRT lock of your own on that slice, kept with the pattern. SLCS of the track sets the grid.

### VIEW, LOCKS and TRACK

**VIEW** (LFO) shows T1–T8 at once: a row a track with its 16 steps now (a dot an empty step, a block a trig, a hollow block a trig with locks, two bars and a dot a trigless lock), the playing step inverted, the step playing and the track's length on the right, the master length at the bottom. Above the chosen track's steps, a symbol for each menu a step locks. A line under a trig marks one BREAK_LAB will slice. Top right, `LAB`, or while the chosen track plays the slice it plays now, such as `S12/16`. UP, DOWN and LEVEL/DATA choose the track row, which becomes the active track.

**LOCKS** (LFO again): the chosen track's sixteen steps as a lock map, a row per menu (T, S, F, A, L); `L:` the track's LFO, `S:` BREAK_LAB's mode and slices; and a lane with one parameter's value on each step, picked with knob A, such as `S STRT` to see the slices as values.

**TRACK** (LFO a third time): everything the chosen track is set to: SLC (MODE, SLCS, R ROT, D DIV), SL2 (C CHNC, LEN, R REV, P PTCH) and ROW (the two FX step rows), a bar by each that acts, and the FX steps along the bottom.

The settings, FX steps and run states last until power-off.

## Usage

A short walk through the page with a drum break, then a few ideas.

### Quick tutorial: slice a break

1. Load a drum break on T1 and place trigs on every step. Press SETTINGS, choose BREAK_LAB and press YES. The page shows T1 SLICE.
2. Press RIGHT twice and DOWN: the run field reads RUN. Turn MODE (knob A) to ORDER and SLCS (knob B) to 16.
3. Press PLAY: the break plays slice after slice, one a step. Turn MODE to RAND: the slices reshuffle. Press STOP: the pattern is as it was.

### Ideas

- A loop on a REPITCH track (LEN 30, 1 BAR) with 16 slices on RAND and row 1 RND 4/8: four steps reshuffle each pass, the rest of the break plays as it was. FREEZE the pass you like.
- REV with DIV 2: the break backwards, each slice held for two steps.
- SLICE 2 REV 25 % and PTCH 2 on a hi-hat loop: a few slices backwards, the rest a little out of tune each pass.
- Set the downbeats by hand (RECORD, a held trig, LEVEL/DATA) and let RAND fill the rest: your slices always win.
- With [MIDI FX](../midi-fx/README.md) on the same track: BREAK_LAB reshuffles the slices, MIDI FX the velocity and timing.

## Screens and audio

Captured in the pinned digiemu on OS 1.54 with Modwerk's capture script (record: [media/capture.json](media/capture.json)), with Modwerk's own one-second DOC_LOOP fixture (four synthetic hits) loaded on T1. The sequencer does not run in the capture, so no playhead and no PRB or RND draws show; the master length is the default INF. No audio was recorded yet.

![SETTINGS scrolled to its last row, BREAK_LAB](media/break-lab-settings-row.png)

![The page on T1 as it opens: OFF, the loop with 16 slice lines, the trigs as small blocks](media/break-lab-open.png)

![ORDER on RUN: each trig starts on its own slice, 3 to 15](media/break-lab-slice-order.png)

![SLICE 2: CHNC 100 %, LEN AUTO, REV 30 %, PTCH ±2](media/break-lab-slice2.png)

![RAND: the trigs wait for their draw](media/break-lab-slice-rand.png)

![RECORD, TRIG 5 held, LEVEL: S3/16, slice 3 inverted on the waveform](media/break-lab-hand-slice.png)

![VIEW: T1–T8, LAB top right](media/break-lab-view-page.png)

![LOCKS on T1: the lock map, L:OFF and S:RAND 16](media/break-lab-locks-page.png)

![TRACK on T1: SLC, SL2 and ROW](media/break-lab-track-page.png)

## Grid recording

Press RECORD with the BREAK_LAB page open, on any page: the header shows `REC` and the page the trig keys edit, such as `REC 1/2`, in place of the tempo. The trig keys then edit the pattern of the track shown, as on the TRIG page:

- TRIG 1–16 place or remove a trig, FUNC + a trig key a trigless lock; PAGE picks the 16 steps.
- Hold a trig and turn a knob to lock it. The knobs act on the last parameter page the Digitakt showed; a page key pressed while the trig is held picks another, as usual.
- Hold a trig and turn LEVEL/DATA to start it on the next or previous slice.
- RECORD again ends grid recording: the trig keys switch FX steps again.

If the track runs and the step you press holds BREAK_LAB's locks for this pass, they go back first and you edit the step as you made it; BREAK_LAB leaves it alone until you let go of the key, and your edit stays.

## Timing

| Instrument timing | What BREAK_LAB does |
| --- | --- |
| Transport | PLAY locks the first steps before the transport starts. STOP takes every lock back. |
| Tempo, track speed, swing | It reads the step each track plays now at the UI's 30 Hz tick and locks the next four steps of a running track before they play. Nothing is timed by the mod. |
| Track length | Read from the track at each tick. Tracks shorter than 8 steps are left alone. FX steps repeat every 16 steps. |
| Pattern changes | It locks only while the pattern being edited is the one playing. When another plays, the locks of the one before go back. |

## Compatibility and limitations

- **OS 1.54 only.**
- **Audio tracks T1–T8 only.** MIDI tracks have no sample.
- **Where it sits.** The Digitakt has no shared playback-setup list a mod could add a value to, so BREAK_LAB has its own SETTINGS row and page, as MIDI FX does. Stock pages and gestures are unchanged.
- **Locks it writes:** STRT always, LEN, PLAY and TUNE with SLICE 2, on the trigs it slices, a few steps ahead, taken back after. A lock of your own on any of them stays; a STRT lock of your own also keeps BREAK_LAB off that step.
- **Copy, paste, clear and save while it plays.** Each of them starts with FUNC or is confirmed with YES. At that key BREAK_LAB gives every lock back before the OS acts on it, and writes none while FUNC is held or for a second after YES. Those steps play without their slice then, and slicing goes on from the next steps.
- **Steps it leaves alone:** trigless locks and steps without a trig.
- **Beside MIDI FX:** both can run on the same track. MIDI FX rewrites a step's trig data, BREAK_LAB only its locks. A trig MIDI FX adds for this pass (an arpeggio note) is not sliced.
- **The waveform** reads the track sound's own sample slot.
- **Memory**: 20,924 bytes of the 128 KiB shared mod memory (with core 4.4 on OS 1.54); no fast SRAM; nothing in the audio render.

### Change to a stock flow

- **What changes, and for whom.** While a track runs, the steps a few ahead of each playhead hold BREAK_LAB's slice locks for a moment. Only someone who has switched a track to RUN is affected.
- **Why.** The Digitakt plays a sample start only from the step's own data, so a slice has to be a lock on the step before it plays. Setting the start inside the stock playback instead would need a base hook that does not exist yet, and the mod patches no stock site.
- **What the musician sees and does.** Nothing to do: FUNC (copy, paste, clear) and YES (saving, confirming) take every lock back before the OS acts, so the saved or copied pattern is as made. A power-off while it plays is the one way left that could keep a slice lock: stop first.
- **How to turn it off.** Set the track to OFF, or LEFT on the SETTINGS row, which switches every track off; all locks go back at the next tick.
- **Neighbouring flows checked.** Copy pattern with FUNC + RECORD while playing and paste with FUNC + STOP into another pattern (digiemu, the pasted pattern equals the original byte for byte); FUNC held and YES pressed while playing. See TESTING.md.

## Tests and measurements

See [TESTING.md](TESTING.md). Host tests run the FX step rules; the emulator runs the mod on OS 1.54, alone and beside MIDI FX. It has not run on a unit yet.

## Authorship and licences

Written by @ThrowingSnow with Claude, split out of the author's MIDI FX. GPL-3.0-or-later ([LICENSE](LICENSE)). Nothing comes from Elektron firmware: the OS is reached only through addresses documented in `sdk/digitakt/research/` and measured in digiemu. The DOC_LOOP in the screenshots is Modwerk's own synthetic fixture.
