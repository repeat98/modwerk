# MIDI FX

A Digitakt mod by @ThrowingSnow, for the original Digitakt on OS 1.54 with core 4.4. Version 0.1.0-experimental.

## Overview

MIDI FX is a set of note effects for the Digitakt's own sequencer: an arpeggiator, chords, a scale, velocity shaping, humanize, repeat, a step modulator and a slicer that starts each step on a slice of the sample. Each track, audio tracks T1–T8 and MIDI tracks M1–M8 alike, has its own settings, and you pick the steps the effects act on: by hand, by chance, euclidean or at random.

- **The saved pattern stays yours.** While the pattern plays, each step of a running track is changed a few steps before it plays and written back as it was two steps after. Once it stops, every step is as you made it.
- **Timing is the Digitakt's own.** The steps are ordinary trigs written through the OS's own step setters, so the effects follow the tempo, each track's speed and length, and swing ([sequencing](../../../../docs/module-guides/sequencing.md)). The mod keeps no clock.
- **Nothing changes until you switch a track to RUN.** Every track starts OFF, and at their start values the effects leave the trigs as they are.

## Controls

**SETTINGS > MIDI FX** opens the page on the active track.

```
 T1 | ARP ⇕ | RUN          ♪ 120      track, page, run state, tempo
 MODE   RATE   OCT    RNGE             the page's knobs A-E
 UP     1      2      ALL
 [1][2][3][4][5][6][7][8]   EUC 4/8    FX steps 1-8,  row 1
 [9][10]...           [16]  PRB 80%    FX steps 9-16, row 2
```

### Keys

| Key | What it does |
| --- | --- |
| LEFT, RIGHT | Move between the fields: track, page, run, row 1, row 2. The field in focus is inverted (none on VIEW) |
| UP, DOWN | Change the field in focus (LEVEL/DATA too; on the page and RUN fields it moves every third detent, as on the knobs below; ROT every second): the track (T1–T8, M1–M8), the page (ARP, CHORD, VELO, REPEAT, MOD, SLICE, SLICE2, VIEW, LOCKS, TRACK), the run state, a row's mode; on VIEW, the track row, which becomes the active track |
| LEVEL/DATA | The same on the header; on a row, its value (the chance, or the hits) |
| FUNC + LEVEL/DATA | On a row: EUC's rotation, or the row's filter in the other modes |
| TRK + TRIG 1–16 | Chooses the track as usual; the page follows it |
| TRIG 1–16 | Switches FX step 1–16 on or off (nothing on VIEW); with RECORD on, on every page, edits the track's steps as on the TRIG page |
| RECORD, PAGE | As usual: grid recording on or off, and the 16 steps it edits |
| FUNC + PAGE | As usual: the stock LENGTH and SCALE menu, shown in place of the page; NO or FUNC + PAGE closes it and the page comes back |
| TRIG | SLICE; again, SLICE 2 (and back) |
| SRC | ARP, CHORD and REPEAT in turn |
| FLTR | VELO and MOD in turn |
| LFO | VIEW; again LOCKS, again TRACK (and back) |
| AMP | Nothing on the MIDI FX page |
| Knobs A–E | The page's values, for the track shown (none on VIEW); with a trig held in grid recording, they lock it |
| Trig held + LEVEL/DATA | In grid recording, on every page: the held step starts on the next or previous slice (a STRT lock of your own, saved with the pattern) |
| NO | Closes the page; the effects keep running |
| PLAY, STOP, TRK, FUNC combinations | As usual |

### Run state

| State | What it does |
| --- | --- |
| OFF | The track plays as it is (every track starts OFF) |
| RUN | The effects play, with new random values each pass |
| FREEZE | The last pass plays again and again, random values, FX steps and arpeggio alike, also after STOP and PLAY, until RUN |

### FX steps

The 16 boxes are the steps of the track, in blocks of 16: a track longer than 16 steps repeats them in every block, and the boxes show the block that plays.

| Box | Means |
| --- | --- |
| Filled | The effects act on this step this time round |
| Outlined | The step may be chosen, but is not this time |
| Plain number | The step is switched off |
| A small bar inside | The step holds a trig of its own |
| A line at the bottom inside (ARP page) | The arpeggio adds a note here: its length at a glance |
| A line under the box | The playhead |

Each row of eight has a mode, shown on its right:

| Mode | LEVEL/DATA | What it does |
| --- | --- | --- |
| MAN | the filter | The steps you switched on |
| PRB | 0–100 % | Each step switched on, by that chance each time round |
| EUC | hits 0–8 | The hits spread evenly over the row; FUNC + LEVEL/DATA turns them (EUC>2) |
| RND | hits 0–8 | That many steps, placed at random each time round |
| LINK (row 2 only) | — | Row 1's mode covers all 16 steps (4/16) |

A row's filter narrows the steps it may use: **T** only steps with a trig of their own, **O** the odd steps (1, 3, 5 …), **E** the even ones. FUNC + LEVEL/DATA sets it (LEVEL/DATA alone on MAN).

### The pages

**ARP**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | MODE | OFF, UP, DOWN, UP-DN, RAND | How the arpeggio walks through its notes |
| B | RATE | 1–4 | A note every so many steps |
| C | OCT | 1–4 | Octaves the arpeggio spans |
| D | RNGE | 1–16, ALL | How many steps after a trig it plays; ALL until the next trig |

A trig starts the arpeggio. Its notes are the chord CHORD sets on it, or on a MIDI track with CHORD off its own NOTE 2–4; on an audio track with CHORD off it is the trig's note over the octaves. Each note it adds takes the trig's velocity and length. A trig plays the arpeggio's first note itself, as one note.

**CHORD**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | ROOT | C–B | The scale's root |
| B | SCALE | OFF, CHROM, MAJOR, MINOR, DORIA, PHRYG, MIXO, HMIN, MAPEN, MIPEN, WHOLE | Notes move to the nearest note of this scale (the lower of two as near) |
| C | CHORD | OFF, TRIAD, SEV, SUS2, SUS4, POWER, OCT | The chord on each trig: in the scale when SCALE is on, else major |
| D | INV | 0–3 | The chord's inversion |

On a MIDI track CHORD writes the chord into the trig's NOTE 2–4. An audio track plays one note at a time, so there CHORD only gives the arpeggio its notes.

**VELO**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | MIN | 1–127 | Lowest velocity |
| B | MAX | 1–127 | Highest velocity |
| C | COMP | 0–100 % | Pulls velocities towards the middle of MIN–MAX |
| D | RAND | 0–64 | Random velocity, each way |
| E | TIME | 0–23 | Random micro timing, each way (humanize) |

**REPEAT**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | CHNC | 0–100 % | The chance a trig gets a retrig |
| B | RATE | 1/1–1/80 | The retrig rate, as on the stock retrig menu |
| C | LEN | 0–127 | The retrig length, as the Digitakt stores it (46 is its default) |

A trig that already has a retrig keeps its own.

**MOD**

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | DEST | OFF, VEL, NOTE, LEN, TIME | What it moves |
| B | SHAPE | SIN, TRI, SAW, SQR, RND, ENV | The wave; RND holds a new random value each cycle, ENV falls from each trig |
| C | RATE | 1–64 | Steps per cycle |
| D | DPTH | -64–63 | How far it moves: up to ±64 velocity, ±16 semitones, ±16 LEN steps or a full micro timing range |

**SLICE** (audio tracks T1–T8)

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | MODE | OFF, ORDER, REV, RAND | How the steps pick their slice: in order, backwards, or at random |
| B | SLCS | 4, 8, 16, 32 | How many slices divide the sample: 16 puts them at STRT 0, 7.5, 15 … 112.5 |
| C | ROT | 1–SLCS | The slice the first step starts on |
| D | DIV | 1, 2, 4, 8 | Steps per slice |

SLICE sets the STRT of each FX step that plays a trig to the start of a slice, as a lock written just before the step plays and taken back after. A trig with a STRT lock of your own keeps it: SLICE leaves that step alone, so slices set by hand mix with ORDER, REV or RAND on the other trigs. With ORDER the steps play the slices in turn, so a loop plays as it was, but each trig starts at its own slice; REV and RAND rearrange it, and FREEZE keeps a RAND pass you like. It suits a loop on a REPITCH track: the slices stay in time with the tempo.

To set a step's slice by hand, turn RECORD on, hold the trig and turn LEVEL/DATA: the header shows the slice, such as `S3/16`, and the step gets a STRT lock of your own on that slice, kept with the pattern. SLCS of the track sets the grid.

Below the knobs, left of the FX step rows, the page shows the track's sample and the steps on it:

- **The waveform** of the track's sample, with a dotted line at each slice (with 32 slices, a tick at the top and bottom).
- **The slice playing** is inverted on the waveform from its trig to the next trig, so you see which part of the loop sounds. While you hold a trig and turn LEVEL/DATA, its slice is inverted instead.
- **The sixteen steps** on show (those playing, or in grid recording the page PAGE chose), two rows of eight. Each trig carries the slice it starts on: a filled box where SLICE sets it, a framed box where a STRT lock of your own does, `--` where RAND has yet to choose. A trig with neither shows a small block and plays its sound's own STRT; an empty step shows a dot. The playing step is inverted. SLICE's numbers show only while RUN is on.

The waveform reads the sample slot of the track's sound; a step that locks another sample still shows the track's own.

**SLICE 2** (press TRIG again on SLICE)

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | CHNC | 0–100 % | The chance a trig is sliced; otherwise it plays as it is |
| B | LEN | OFF, AUTO | AUTO also locks LEN to the slice's length, so a slice ends where the next begins |
| C | REV | 0–100 % | The chance a slice plays backwards: PLAY FWD becomes REV, FWD.L becomes REV.L (a sound already set to play backwards stays so). A backwards slice also gets AUTO's LEN, so it plays its own slice |
| D | PTCH | 0–12 | Tunes each slice by a random number of whole semitones, up to this many either way from the sound's TUNE |

These are locks too, written with the STRT lock and taken back after the step plays. A lock of your own on LEN, PLAY or TUNE stays as it is. The lower half shows the waveform and steps as on SLICE.

### VIEW

The last page in the page field (one DOWN past MOD) shows every track of a bank at once: T1–T8, or M1–M8 when the chosen track is a MIDI track. It only shows; it changes nothing.

```
 T1        ⊓   ≡ ▶   ⌕                     P-LEN     the track; above its steps, the menu each lock is in
 T1  ■ · · ■  ⊓ · ⊓ ⊓  ⊓ · · ■  · ■ ■ ·   08/32      a row a track: its 16 steps now, step / length
 T2  · · ■ ⊓  · · · ·  ■ · · ·  · · · ·   08/16
 …
 M   [■■■■■■|·······|·······|·······]    17/64      the master length, filling as it plays
```

| Shows | Means |
| --- | --- |
| A dot | An empty step |
| A block | A trig |
| A hollow block (⊓) | A trig with parameter locks |
| Two bars and a dot (├·┤) | A trigless lock (a yellow trig) |
| An inverted step | The step playing now |
| The row in negative | The chosen track |
| P-LEN | The step the track plays now and its length (-- while stopped) |
| M | The master length as a bar, a mark every 16 steps, and the master step / length; INF when it has none |
| A symbol above a step | The menu the chosen track's step locks a parameter in: a square wave LFO, a magnifier SRC, a note TRIG, sliders FLTR, a triangle AMP. A step that locks in several menus shows them in turn, half a second each. TRIG counts a trig's own NOTE, VEL and LEN |

Each row shows the 16 steps its playhead is in, so a 32-step track shows its second half while that plays. With SCALE per pattern the bottom row is the pattern's length. UP, DOWN and LEVEL/DATA choose the track row, and past T8 M1, the other bank. The row becomes the Digitakt's active track. TRIG, SRC and FLTR take you back to the other pages.

**LOCKS** (press LFO again on VIEW): the chosen track's sixteen steps on show, how each is programmed.

- **The lock map**: a row per menu, T, S, F, A and L (TRIG, SRC, FLTR, AMP, LFO). TRIG's row shows the trigs (a block), trigless locks (a frame) and empty steps (a dot); the others a block where the step locks a parameter of that menu. The playing step's column is inverted.
- **The modulators**: `L:` the track's LFO, its destination, depth and wave, such as `L:FREQ+30 SIN`; `M:` MIDI FX's MOD, its destination and depth.
- **The lane**: one parameter's value on each step. Knob A (or the header's field with LEVEL/DATA, UP and DOWN) picks it, named in the header with its menu's letter, such as `F FREQ`: TRIG's NOTE, VEL and LEN, and the eight knobs of SRC, FLTR, AMP and LFO. A bar where the step locks it, a line at the sound's value where a trig plays it unlocked, the sound's value dotted across. When the LFO's destination is the lane's parameter (or MOD's is NOTE, VEL or LEN), its curve runs over the bars. On the right, the value of the step playing, or the sound's when stopped.

The LFO's curve is drawn from its settings, taking SPD × MULT = 128 as one cycle every 16 steps, with FADE left out: a picture of its shape and depth, not a recording of what the engine plays. A track's base values are the sound's (audio tracks); on M1–M8 the lane shows locks only.

**TRACK** (press LFO a third time): everything the chosen track is set to, on one screen. A line per page; a bar left of the name marks the pages that change what plays.

| Line | Shows |
| --- | --- |
| ARP | MODE, R RATE, O OCT, RNGE (N and the steps, or ALL) |
| SCL | ROOT, SCALE, CHORD, I INV |
| VEL | MIN-MAX, C COMP, R RAND, T TIME |
| REP | CHNC, RATE, L LEN |
| MOD | DEST, SHAPE, R RATE, D DPTH |
| SLC | MODE, SLCS, R ROT, D DIV (audio tracks) |
| SL2 | C CHNC, LEN, R REV, P PTCH |
| ROW | the two FX step rows: MAN, P chance, E euclidean, R random or LINK, and the filter |

At the bottom the sixteen steps on show: a block an FX step this pass, a line under a trig of the track's own, the playing step inverted; on the right the step playing and the track's length. UP, DOWN and LEVEL/DATA choose the track; the knobs do nothing here.

**Editing in grid recording.** It works on VIEW as on every page; see [Grid recording](#grid-recording). On VIEW every row shows the 16 steps of the page PAGE chose, and the trig keys edit the chosen row's track.

The settings, FX steps and run states last until power-off.

## Usage

Two short walks through the page: one for a MIDI synth, one for a drum track.

### Quick tutorial: arpeggiate a chord

1. Press SETTINGS, choose MIDI FX and press YES. The page shows T1 ARP.
2. Press TRK + TRIG 9 to show MIDI track M1, with a trig on step 1 and a synth on its channel. Press RIGHT twice and DOWN: the run field reads RUN.
3. Press SRC and turn CHORD (knob C) to TRIAD; press TRIG and turn MODE (knob A) to UP and OCT (knob C) to 2.
4. Press PLAY: the trig's triad plays as a rising line, one note a step, until the next trig. Press STOP: the pattern is as it was.

### Quick tutorial: euclidean velocity

1. On a drum track, press RIGHT twice and DOWN for RUN, then RIGHT for row 1.
2. Press DOWN twice for EUC (3 hits), then RIGHT and UP: row 2 reads LINK and row 1 EUC 3/16.
3. Press FLTR and turn RAND (knob D) to 30: three steps in sixteen, evenly spread, play with random velocity.
4. Like a pass? Press LEFT twice and DOWN: FREEZE plays it again and again.

### Ideas

- Pull a melodic track into a scale with SCALE alone, then try CHORD on it.
- Loosen a drum track: RAND 20, TIME 4 on row PRB 60 % with filter T, only on its own trigs.
- MOD on NOTE with SHAPE RND and DPTH 20, with a scale on, on RND 2/8: two new notes each pass, always in key. FREEZE the one you like.
- MOD on VEL with ENV and RATE 4: each trig loud, the arpeggio's notes after it softer.
- A drum loop on a REPITCH track (LEN 30, 1 BAR): SLICE with 16 slices on RAND 4/16 shuffles four steps each pass, each on a clean drum hit. Set a step's slice by hand with RECORD, a held trig and LEVEL/DATA.

## Screens and audio

Captured in the pinned digiemu on OS 1.54 with Modwerk's capture script (record: [media/capture.json](media/capture.json)). The sequencer does not run in the capture, so no playhead and no PRB or RND draws show; the master length is the default INF. No audio was recorded yet.

![SETTINGS scrolled to its last row, MIDI FX](media/midi-fx-settings-row.png)

![The page on T1 as it opens: OFF, every FX step on](media/midi-fx-open.png)

![ARP UP over two octaves on RUN, row 1 EUC 4/8 with steps 3 and 7 off; lines mark the arpeggio's notes](media/midi-fx-arp-page.png)

![CHORD: SCALE MAJOR, CHORD TRIAD](media/midi-fx-chord-page.png)

![VELO with RAND and TIME; row 2 PRB 80 %](media/midi-fx-velo-page.png)

![REPEAT, the track field in focus](media/midi-fx-repeat-page.png)

![MOD on velocity, the page field in focus](media/midi-fx-mod-page.png)

![TRK + TRIG 9: MIDI track M1 with its own settings](media/midi-fx-track-m1.png)

![VIEW: T1–T8, T1 chosen; above its locked steps 5, 7, 8 and 9 the menus they lock](media/midi-fx-view-page.png)

![Half a second later: step 5 locks LFO and FLTR and shows the other one now](media/midi-fx-view-symbols-turn.png)

![DOWN chooses T2: AMP above its locked step 4](media/midi-fx-view-row-t2.png)

![RECORD on VIEW: TRIG 3 and 6 placed trigs on T1; REC 1/1 in the header](media/midi-fx-view-grid-rec.png)

![VIEW on M1: the MIDI bank](media/midi-fx-view-midi-bank.png)

## Grid recording

Press RECORD with the MIDI FX page open, on any page: the header shows `REC` and the page the trig keys edit, such as `REC 1/2`, in place of the tempo. The trig keys then edit the pattern of the track shown, as on the TRIG page, and you keep seeing the effect's settings:

- TRIG 1–16 place or remove a trig, FUNC + a trig key a trigless lock; PAGE picks the 16 steps.
- Hold a trig and turn a knob to lock it. The knobs act on the last parameter page the Digitakt showed; a page key pressed while the trig is held picks another, as usual. The values are not shown on the MIDI FX page.
- The 16 boxes show the pattern on that page: filled a trig, outlined a trigless lock, a bar inside a step with locks.
- Hold a trig and turn LEVEL/DATA to start it on the next or previous slice ([SLICE](#the-pages)).
- RECORD again ends grid recording: the boxes are the FX steps again and the trig keys switch them.

If the track runs with MIDI FX on and the step you press was changed for this pass, it first goes back as you made it, and you edit that; MIDI FX leaves the step alone until you let go of the key, and your edit stays.

![RECORD on ARP: the pattern's trigs in the boxes, REC 1/1 in the header](media/midi-fx-arp-grid-rec.png)

## Timing

| Instrument timing | What MIDI FX does |
| --- | --- |
| Transport | PLAY writes the first steps before the transport starts. STOP writes every step back. |
| Tempo, track speed, swing | It reads the step each track plays now at the UI's 30 Hz tick and writes the next four steps of a chosen track before they play, so a trig with negative micro timing is written in time. Nothing is timed by the mod. |
| Track length | Read from the track at each tick. Tracks shorter than 8 steps are left alone. FX steps repeat every 16 steps. |
| Pattern changes | It writes only while the pattern being edited is the one playing. When another plays, the steps of the one before are written back. |

## Compatibility and limitations

- **OS 1.54 only**: it calls the OS 1.54 step setters.
- **One note a step.** The arpeggio plays at most one note a step (RATE 1); faster notes come from REPEAT's retrigs.
- **Saving while it plays** can save the few steps around each playhead as they play then. Stop first, then save.
- **Hand edits while it plays:** a step you change in the few steps around the playhead keeps your change.
- **Steps it leaves alone:** trigless locks.
- **Beside Mutate Return:** do not run a track in both at once; both rewrite its steps.
- **Tempo** on the page is the tempo in use (the pattern's or the global one), rounded to whole BPM.
- **VIEW** reads the pattern being edited; a parameter lock in a slot no knob of the five pages reached in the emulator shows no symbol.
- **Memory**: 34,676 bytes of the 128 KiB shared mod memory (with core 4.4 on OS 1.54); no fast SRAM; nothing in the audio render.

## Tests and measurements

See [TESTING.md](TESTING.md). Host tests run the engine; the emulator runs the mod on OS 1.54. It has not run on a unit yet.

## Authorship and licences

Written by @ThrowingSnow with Claude. GPL-3.0-or-later ([LICENSE](LICENSE)). Nothing comes from Elektron firmware: the OS is reached only through addresses documented in `sdk/digitakt/research/`.
