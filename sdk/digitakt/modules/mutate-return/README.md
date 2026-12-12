# Mutate Return

Let a pattern drift away from a snapshot while it plays, and pull it back into order. A Digitakt mk1 mod by @ThrowingSnow. GPL-3.0-or-later · Digitakt OS 1.54 · version `0.1.0-experimental` · **author-tested on a Digitakt I: boot, menu and quick tutorial**

## Overview

- **Snapshot:** YES on its page takes a snapshot of the pattern. That is the order the pattern returns to.
- **Chaos:** while the pattern plays, each step that has just played may change a little on every pass: its trig, NOTE, VEL, LEN and micro timing. Eight controls set how often, which fields and how far.
- **Order:** ORDER pulls changed steps back to the snapshot, field by field; at 127 it holds the chaos off and the whole pattern is back within a loop. LEFT returns at once, and so does STOP.
- **In key:** a wandering note stays in the chosen root and scale.
- **See the chaos:** the VIEW page shows a track's steps floating off the snapshot line as they change. Hold TRK and press PTN on any screen to open it.
- **Your edits win:** a step you change by hand becomes part of the snapshot and is never overwritten.
- **Timing is the Digitakt's own.** Mutate Return writes ordinary trigs two steps behind the playhead and keeps no clock, so it follows the tempo, each track's speed and length, and swing ([sequencing](../../../../docs/module-guides/sequencing.md)).

## Controls

The page has three pages: CHAOS and SHAPE hold the knobs, VIEW shows what the chaos does. Its title bar shows the page and the state: NO SNAP, READY, RUN, FROZEN, RETURN, or OTHER PTN while another pattern is shown and the snapshot's pattern still plays. The boxes along the bottom are tracks 1–16: filled ones mutate, the line marks the active track.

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
| H | ORDR (ORDER) | 0–127 | The chance a changed field returns to the snapshot each time it plays; at 127 the chaos stops and every step returns, whatever AMOUNT is |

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
| UP, DOWN | The pages, in the order CHAOS, SHAPE, VIEW; on the track pairs they choose the track before or after (on four pairs, the other four follow when the choice leaves them) |
| TRIG 1–16 | Turns mutation on or off for that track; on VIEW it chooses the track to watch, and on the track pairs it freezes that track |
| TRK + TRIG 1–16 | On VIEW: chooses the track; its row or solid is drawn in negative |
| LEVEL/DATA | On VIEW's steps and solids: the chosen track's share of AMOUNT, 0–100 %. On the track pairs: a trig more or fewer on the chosen track |
| TRK + LEVEL/DATA | On the track pairs: the chosen track's share of AMOUNT |
| Press knob A | Rolls the dice: every step of every mutating track gets one chaos pass at once, with the settings as they are; LEFT or STOP brings the snapshot back |
| REC | On VIEW's steps: place and clear trigs with the trig keys |
| NO | Closes the page; the mutation keeps running |
| TRIG (page key) | CHAOS; pressed again, SHAPE |
| SRC, FLTR | VIEW as track pairs 1–4 or 5–8, twice as tall |
| AMP | VIEW's steps of one track; pressed again, the solids |
| LFO | VIEW as all eight track pairs |
| PAGE | On VIEW: the steps, pairs 1–4, pairs 5–8, all eight pairs and the solids in turn |
| PLAY, STOP, FUNC combinations | As usual |

Defaults: AMOUNT 40, TRIG 0, NOTE 2, VEL 32, LEN 0, TIME 0, EVERY 1, ORDER 16, ROOT C, SCALE CHROM, MODE DRIFT, KEEP OFF.

**VIEW** (DOWN from SHAPE, or TRK + PTN from any screen)

It shows sixteen steps of one track, the sixteen the playhead is in, against the snapshot:

![VIEW while playing: AMOUNT up, the steps scatter off the line; ORDER up, they settle back](media/mutate-view-animation.gif)

*Recorded in digiemu (OS 1.54, image 19e93276), sequencer running: snapshot, PLAY, AMOUNT to 127, then ORDER to 127 with AMOUNT still at 127.*

- **The line** is the snapshot. A trig sits on it as a block; a gap in the line is a trig the chaos took away.
- **A block floats** above or below the line by how far its note has wandered (two pixels a semitone), is taller the louder it plays, and leans a pixel with its micro timing. A hollow block is a trig the chaos added.
- **A step lights up** for a moment when it changes, or when ORDER or a return puts it back.
- **The dot** under the steps is the playhead; **the bar** at the bottom fills as more of the track differs from the snapshot.
- **The top line** shows the track (OFF if it does not mutate), which sixteen steps are shown (1/4 on a 64-step track), and AMOUNT and ORDER.

**The track pairs** (LFO on the page) show the trigs of every track at once, as eight rows: track 1 and track 9 (MIDI 1) share the first row, track 2 and track 10 the next, and so on. SRC shows pairs 1–4 and FLTR pairs 5–8 the same way at twice the height (titled MUTATE T1-4 and T5-8), so the marks and locks are easier to read; everything below works there too.

![The track pairs while playing: AMOUNT up, trigs come and go across all rows; ORDER up, every row is back to its pattern](media/mutate-pairs-animation.gif)

*Recorded in digiemu (OS 1.54, image 650cc37b), all sixteen tracks mutating, the same knob moves as the animation below; track 3 chosen with TRK + trig 3 and set to 0 % with LEVEL/DATA before PLAY.*

- **A cell's upper half** is the audio track's trig, **its lower half** the MIDI track's; a full cell is both.
- **A narrow mark** is a trig the chaos added, **a dot** one it took away.
- **Parameter locks:** a trig with parameter locks is drawn hollow, open towards the cell's middle, so a cell whose two trigs both have locks is an open square. A trigless lock is two dots at the half's outer corners. A trig without locks stays solid. The chaos can take locks away with a trig (see Limits), and the cell then turns solid.
- **The step playing now** is inverted in each track, so a trig blinks as it fires; each track shows the sixteen steps its own playhead is in.
- **Trig keys 1–16 freeze a track** as it is now: no chaos and no ORDER on it until you press its key again. A box at the start of a row marks a frozen track, upper for the audio track, lower for the MIDI track. STOP and LEFT still return a frozen track to the snapshot.
- **TRK + a trig key chooses a track:** its row turns negative, and the top line shows its share of AMOUNT instead of the step window. **TRK + LEVEL/DATA** sets that share here, 0–100 % (each track starts at 100 %). The track's chaos is AMOUNT times its share: at 0 % it gets no new changes, while ORDER and STOP still bring it back.
- **The numbers at a row's end** are how many trigs each track has now, audio/MIDI, over its whole length (trigless locks do not count): watch them climb and fall as the chaos adds and takes trigs. The bars after them are each track's share of AMOUNT, upper audio, lower MIDI.
- **LEVEL/DATA changes the chosen track's trig count:** each detent adds a trig on a random empty step or takes one away from a random trig. It counts as chaos, so LEFT and STOP bring the snapshot back and ORDER may too. It leaves alone the steps KEEP protects, trigless locks and trigs with parameter locks (taking one away would clear its locks).

**The solids** (AMP twice) show the whole pattern as eight floating wire-frame solids, one for each trig key: track 1 and track 9 (MIDI 1) share one, track 2 and track 10 the next, and so on. The audio track's drift turns the outer solid, the MIDI track's the small one inside it.

![The solids while playing: AMOUNT up, they drift, circle, turn in space and shake; ORDER up, each settles in its place](media/mutate-objects-animation.gif)

*Recorded in digiemu (OS 1.54, image b847ae4a), all sixteen tracks mutating, the same knob moves and choice of track 3 as above.*

- **A pair grows with its mass,** the particles it has drawn in. Under 15 % a tetrahedron builds up edge by edge; from 15 % it is whole, and as more particles come it turns into the next solid, up to 100 %: tetrahedron, octahedron, truncated tetrahedron, cube, cuboctahedron, truncated cube, dodecahedron, icosahedron. Every pair can take every form. The small solid inside grows the same way with the MIDI track's part of the mass.
- **The more of a pair differs** from the snapshot, the wider the object circles its place. Each solid turns in space with its own track's drift, outer and inner apart, and its corners shake.
- **Particles feed the solids.** A cloud of 128 particles floats evenly over the screen. A pair that drifts draws particles to its corners, the more the further it drifts: all it can hold once half the steps of a track differ, fewer when many pairs drift at once and share them. At rest, or when its tracks do not mutate, a pair is only its corners. Back on the snapshot the particles float off again and the solids fall back to tetrahedra.
- **A solid swells** by a pixel while its track plays a trig.
- **The chosen pair's place** (TRK + trig) is drawn in negative. The bar at the bottom is still that track's drift.
- **Back on the snapshot** every object stops, turns back and settles where it started.

On VIEW the knobs are the CHAOS knobs, so you can play AMOUNT and ORDER while you watch. Trig keys 1–16 choose the track to watch instead of switching mutation; YES, LEFT, RIGHT and NO work as on the other pages. TRK + PTN again closes it. On the steps, **REC** turns on placing: trig keys 1–16 then place or clear trigs on the chosen track's sixteen steps, as in grid recording, and the title reads MUTATE REC; your trigs become part of the snapshot. REC again turns it off.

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
- Open VIEW with TRK + PTN during a set, watch the steps scatter, and turn ORDER until they settle back on the line.

## Screens and audio

Captured in the pinned digiemu on OS 1.54 with Modwerk's capture script (record: [media/capture.json](media/capture.json)). No audio was recorded yet.

![SETTINGS scrolled to its last row, MUTATE](media/mutate-settings-row.png)

![The CHAOS page after a snapshot](media/mutate-chaos-page.png)

![The SHAPE page](media/mutate-shape-page.png)

![The VIEW page opened with TRK + PTN](media/mutate-view-page.png)

![VIEW as track pairs 1–4 after SRC](media/mutate-view-four.png)

![VIEW as all eight track pairs after LFO](media/mutate-view-pairs.png)

![VIEW as the eight objects after AMP twice](media/mutate-view-objects.png)

## Timing

| Instrument timing | What Mutate Return does |
| --- | --- |
| Transport | PLAY starts the loop count again. STOP returns every mutating track to the snapshot. |
| Tempo, track speed, swing | It reads the step each track plays now (the sequencer's own byte) at the UI's 30 Hz tick and changes only steps two behind the one playing, every one passed since the last tick, in order (the step byte moves on the straight grid, so a swung or late trig has played before its step is written). Nothing is timed by the mod. |
| Track length and scale | Read from the track at each tick (its effective length); EVERY counts each track's own loops. |
| Pattern changes | Writes only while the pattern being edited is the snapshot's pattern and the one playing. When another pattern plays (or, stopped, is shown) it becomes the snapshot, and the chaos goes on there. Until the new pattern plays, the page shows OTHER PTN. |

## Compatibility and limitations

- **OS 1.54 only.** It calls the OS's own step setters at OS 1.54's addresses ([research](../../research/pattern-write.md), [playhead](../../research/playhead.md)).
- **SETTINGS row and one gesture.** It adds the row MUTATE (`settings:MUTATE`) and takes TRK + PTN on every screen to open and close VIEW. Stock OS 1.54 gives TRK + PTN no job: in digiemu the screen and the pattern stay exactly as with TRK alone, on the TRIG and SRC pages and in grid recording, and no manual or guide names it. TRK held stays the OS's, so TRK + trig, TRK + COPY (FUNC + REC, copy the track's sound) and the other TRK combinations work as usual. Only one module can hold a gesture on every screen. While its page is open every key but PLAY, STOP and FUNC combinations is the page's.
- **Trigs and parameter locks.** Removing a trig clears that step's parameter locks, as clearing it on the grid does. Returning brings back the trig, NOTE, VEL, LEN and micro timing, not the locks. Keep TRIG at 0 on tracks with locks you want to keep.
- **Steps it leaves alone:** trigless locks and any step whose flags hold more than a plain trig.
- **Not saved.** The snapshot and the settings are lost at power-off. The pattern itself is a normal pattern and saves with the project; save it while it sounds the way you want to keep.
- **No undo of its own.** The snapshot is the way back: LEFT or STOP.
- **A new pattern is a new snapshot.** When another pattern starts to play, it becomes the snapshot; the pattern before keeps the changes it has, and nothing returns it later. Press STOP before you change patterns to leave it as it was.
- **Memory.** 26,148 bytes of the 128 KiB shared mod memory (with core 4.4 on OS 1.54), most of it the snapshot of 16 tracks × 64 steps and VIEW's change marks; no fast SRAM; nothing in the audio render.

## Tests and measurements

- **Engine:** host tests (`tests/test_engine.py`), about 2.35 million checks under ASan and UBSan: every value stays in its stock range, notes stay in the scale, KEEP protects what it says, ORDER 127 returns at once, even with every chaos control at its top, and a lower ORDER returns over a few passes.
- **Emulator and hardware:** see [TESTING.md](TESTING.md).

## Authorship and licences

Design and code by ThrowingSnow, GPL-3.0-or-later ([LICENSE](LICENSE)). The OS 1.54 addresses come from Modwerk's Digitakt research ([pattern-write.md](../../research/pattern-write.md), [playhead.md](../../research/playhead.md)); the SETTINGS row follows the pattern of Modwerk's Crossfader module.
