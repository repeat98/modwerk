# Mutate Return

Let a pattern drift away from a snapshot while it plays, and pull it back into order. A Digitakt mk1 mod by @ThrowingSnow. GPL-3.0-or-later · Digitakt OS 1.54 · version `0.1.0-experimental` · **author-tested on a Digitakt I: boot, menu and quick tutorial**

## Overview

- **Snapshot:** YES on its page takes a snapshot of the pattern. That is the order the pattern returns to.
- **Chaos:** while the pattern plays, each step that has just played may change a little on every pass: its trig, NOTE, VEL, LEN and micro timing. Eight controls set how often, which fields and how far.
- **Order:** ORDER pulls changed steps back to the snapshot, field by field. LEFT returns at once, and so does STOP.
- **In key:** a wandering note stays in the chosen root and scale.
- **Your edits win:** a step you change by hand becomes part of the snapshot and is never overwritten.
- **Timing is the Digitakt's own.** Mutate Return writes ordinary trigs two steps behind the playhead and keeps no clock, so it follows the tempo, each track's speed and length, and swing ([sequencing](../../../../docs/module-guides/sequencing.md)).

## Controls

The page has two pages of knobs. Its title bar shows the page and the state: NO SNAP, READY, RUN, FROZEN, RETURN, or OTHER PTN when another pattern is shown or playing. The boxes along the bottom are tracks 1–16: filled ones mutate, the line marks the active track.

**CHAOS** (UP)

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | AMNT (AMOUNT) | 0–127 | The chance a step changes each time it plays; 0 adds no chaos |
| B | TRIG | 0–127 | The chance a change adds or removes the trig |
| C | NOTE | 0–24 | How many scale notes a note may wander each way |
| D | VEL | 0–127 | How far velocity may wander, half the value each way |
| E | LEN | 0–127 | How far note length may wander, up to 16 LEN steps each way |
| F | TIME | 0–127 | How far micro timing may wander, up to ±23 |
| G | EVRY (EVERY) | 1, 2, 4, 8, 16 | Changes happen every so many loops of the track |
| H | ORDR (ORDER) | 0–127 | The chance a changed field returns to the snapshot each time it plays |

**SHAPE** (DOWN)

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | ROOT | C–B | The root of the scale |
| B | SCALE | CHROM, MAJOR, MINOR, DORIA, PHRYG, MIXO, HMIN, MAPEN, MIPEN, FIFTH | The notes a wandering note may land on |
| C | MODE | DRIFT, WOBBL | DRIFT lets changes build up within the ranges; WOBBLE picks afresh around the snapshot each time |
| D | KEEP | OFF, BEAT, TRIGS, BOTH | BEAT protects steps 1, 5, 9, 13 and so on; TRIGS adds no trig to an empty step |

| Key | On the page |
| --- | --- |
| YES | Takes a snapshot of the pattern, or keeps the pattern as it is now as the new snapshot |
| LEFT | Returns the pattern to the snapshot now |
| RIGHT | Freezes: nothing changes until you press it again |
| UP, DOWN | The CHAOS and SHAPE pages |
| TRIG 1–16 | Turns mutation on or off for that track |
| NO | Closes the page; the mutation keeps running |
| PLAY, STOP, FUNC combinations | As usual |

Defaults: AMOUNT 40, TRIG 0, NOTE 2, VEL 32, LEN 0, TIME 0, EVERY 1, ORDER 16, ROOT C, SCALE CHROM, MODE DRIFT, KEEP OFF.

## Usage

Open the page from SETTINGS, take a snapshot, play, and move between chaos and order with AMOUNT and ORDER.

### Quick tutorial: let a pattern drift and bring it back

1. **Open it.** Press SETTINGS, choose MUTATE and press YES. The page opens on CHAOS and shows NO SNAP.
2. **Take a snapshot.** Make or load a pattern with a melodic track, then press YES on the page: the active track starts mutating.
3. **Play and use one control.** Press PLAY and turn AMOUNT (knob A) up; turn NOTE (knob C) to 3 and listen to the notes wander.
4. **Bring it back.** Turn ORDER (knob H) to 127: within a loop the pattern is the snapshot again. Press STOP; the pattern is as it was.

### Ideas

- Let a hi-hat track breathe: TRIG and VEL up, ORDER low, KEEP BEAT.
- Let a bassline wander in key: NOTE 2, SCALE MINOR, MODE WOBBLE, so it never strays far.
- Build chaos for a breakdown, then turn ORDER to 127 and hear it fall back into place.
- Freeze a mutation you like with RIGHT and keep it as the new snapshot with YES.

## Screens and audio

Captured in the pinned digiemu on OS 1.54 with Modwerk's capture script (record: [media/capture.json](media/capture.json)). No audio was recorded yet.

![SETTINGS scrolled to its last row, MUTATE](media/mutate-settings-row.png)

![The CHAOS page after a snapshot](media/mutate-chaos-page.png)

![The SHAPE page](media/mutate-shape-page.png)

## Timing

| Instrument timing | What Mutate Return does |
| --- | --- |
| Transport | PLAY starts the loop count again. STOP returns every mutating track to the snapshot. |
| Tempo, track speed, swing | It reads the step each track plays now (the sequencer's own byte) at the UI's 30 Hz tick and changes only steps two behind the one playing, every one passed since the last tick, in order (the step byte moves on the straight grid, so a swung or late trig has played before its step is written). Nothing is timed by the mod. |
| Track length and scale | Read from the track at each tick (its effective length); EVERY counts each track's own loops. |
| Pattern changes | Writes only while the pattern being edited is the snapshot's pattern and the one playing. On another pattern it pauses and shows OTHER PTN; a STOP there returns the snapshot's pattern once it is shown again. |

## Compatibility and limitations

- **OS 1.54 only.** It calls the OS's own step setters at OS 1.54's addresses ([research](../../research/pattern-write.md), [playhead](../../research/playhead.md)).
- **SETTINGS row.** It adds the row MUTATE (`settings:MUTATE`) and takes no key gesture. While its page is open every key but PLAY, STOP and FUNC combinations is the page's.
- **Trigs and parameter locks.** Removing a trig clears that step's parameter locks, as clearing it on the grid does. Returning brings back the trig, NOTE, VEL, LEN and micro timing, not the locks. Keep TRIG at 0 on tracks with locks you want to keep.
- **Steps it leaves alone:** trigless locks and any step whose flags hold more than a plain trig.
- **Not saved.** The snapshot and the settings are lost at power-off. The pattern itself is a normal pattern and saves with the project; save it while it sounds the way you want to keep.
- **No undo of its own.** The snapshot is the way back: LEFT or STOP.
- **Memory.** 13,684 bytes of the 128 KiB shared mod memory (with core 4.4 on OS 1.54), most of it the snapshot of 16 tracks × 64 steps; no fast SRAM; nothing in the audio render.

## Tests and measurements

- **Engine:** host tests (`tests/test_engine.py`), about 2.35 million checks under ASan and UBSan: every value stays in its stock range, notes stay in the scale, KEEP protects what it says, ORDER 127 returns at once and a lower ORDER returns over a few passes.
- **Emulator and hardware:** see [TESTING.md](TESTING.md).

## Authorship and licences

Design and code by ThrowingSnow, GPL-3.0-or-later ([LICENSE](LICENSE)). The OS 1.54 addresses come from Modwerk's Digitakt research ([pattern-write.md](../../research/pattern-write.md), [playhead.md](../../research/playhead.md)); the SETTINGS row follows the pattern of Modwerk's Crossfader module.
