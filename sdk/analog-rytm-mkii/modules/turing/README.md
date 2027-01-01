# Turing

A looping random sequence for one sound parameter per track, which you can lock, flip and write into your pattern. An Analog Rytm MKII mod by @paulsso, version 0.1.0-experimental, for OS 1.74.

## Overview

Each voice track gets a 16-cell loop. Every step it moves on one cell. The cells it holds give a value, and TURING turns that value into a parameter value around where the knob sits: a tune, a filter, a decay. On TUN the notes keep to the pattern's PAD SCALE.

LCK decides how the loop changes. Turn it left and cells are drawn again as they come round, so the line keeps changing. At 12 o'clock (64) it repeats exactly. Turn it right and cells are inverted as they come round, up to a loop twice as long at 127. Find a line you like and lock it.

YES writes the loop into the pattern as ordinary p-locks on every step of the track. Press NO right after and everything goes back.

This version doesn't move the sound while the pattern plays yet. You hear the loop once it's written into the pattern. Moving the sound live needs a change to the Modwerk base, which has been requested.

![The TURING page: TUN, DEP +12, LCK 47, LEN 8, the loop's cells and the depth bar.](media/turing-page.png)

## Controls

The TURING page is behind LFO on a voice track: press LFO, then LFO again. With LFO RND installed both add a page there, and LFO steps through LFO, LFO RND and TURING. The LFO key reopens the page it showed last, so after TURING one press may land on it straight away.

| Do this | And |
| --- | --- |
| Knob A (DST), or press A | Opens the destination list: the machine's SRC parameters, then some from SMPL, FLTR and AMP. UP and DOWN move, YES or A takes it, NO closes. OFF turns TURING off for the track. |
| Knob B (DEP) | How far the loop swings around the knob, -64 to +63. Negative turns the line upside down. On TUN full depth is two octaves each way. |
| Knob C (LCK) | 0 to 63: cells are drawn again, more often further left. 64: the loop repeats. 65 to 127: cells are inverted, more often further right. |
| FUNC + knob C | Sets LCK to 64, so the loop stays as it is. |
| Knob D (LEN) | Loop length, 2 to 16 steps. |
| FUNC + trig keys | Flip a cell of the loop. While FUNC is held the trig LEDs show the loop. Without FUNC the trig keys place trigs as on any page. |
| YES | Writes the loop into the pattern as p-locks on every step of the track, adds lock trigs on empty steps, and sets DST to OFF. |
| NO, right after YES | Undoes it: the locks, lock trigs and DST as they were. Any other key, knob, page, track or pattern first keeps the write. |
| TRACK menu > PAD SCALE | On TUN every value keeps to the pattern's scale and key. CHROMATIC uses every semitone. |

The settings belong to the track's sound, so they travel with kits and sounds. Each track's loop is saved with the project as it stands at its first step, so PLAY always starts the loop from there.

## Usage

Hunt for a line while LCK is left of 64, lock it, flip a cell or two by hand, then write it into the pattern. Five minutes on one track:

### Quick tutorial

1. Pick a voice track with a few trigs, press LFO and then LFO again (once more with LFO RND installed): the TURING page opens.
2. Press knob A, choose TUN with UP and DOWN, and press YES. Turn knob B to DEP +12 and knob D to LEN 8.
3. Press PLAY and turn knob C left of 64: the loop's cells keep changing. Hold FUNC and turn knob C to lock the loop at 64, and hold FUNC and press trig keys to flip cells.
4. Press STOP, then YES: BAKED. Press PLAY and hear the melody, in the pattern's PAD SCALE, written as p-locks on every step.
5. Press NO right after YES to undo it, or set DST to OFF to stop using TURING on that track.

![The destination list over the TURING page, TUN highlighted.](media/turing-list.png)

## Compatibility and limitations

Built for OS 1.74 on the Modwerk base. It patches no stock site: it adds a page behind LFO and listens to the base's key, encoder, tick, draw, project and audio events. It takes knobs A to D, A's press, UP, DOWN, YES and NO on its own page, and FUNC + trig keys there.

- It doesn't move the sound while the pattern plays yet: you hear the loop only once YES has written it. The live part waits for a hook in the Modwerk base, which has been requested.
- YES writes on every step of the track's length, up to 64. If the pattern has no lock memory left for the parameter, the page says LOCK MEM FULL! and writes nothing.
- Undo only works right after YES. Once you've done anything else, NO does what it always does.
- With DICE LOCK installed: if DICE LOCK follows the same parameter on the same track, its next knob turn rewrites every lock and TURING's write is gone.
- On TUN the scale is counted with the trig playing its own note, so a trig with a note of its own can land outside it.
- The destination list follows the machine's own parameter order, which isn't always the knob order on SRC.
- The page header shows TURING when you open it and then the kit name, as on every stock page.
- Tried on one MKII with 16- and 64-step patterns, through a power cycle, at track speeds 3/2X and 3/4X, beside Euclidean Accents, and in one set with Track Swing, Euclidean Accents, Dice Lock, Velocity Humanise, Quick Fill Trig Condition, LFO RND, Loop Sync and Light Taps, including a 20-minute run while playing.

## Tests and measurements

Ran on the author's MKII from RAM over the development link, builds TU04 to TU09 on the development base: the page and list, YES writing TUN, SWD and LEV locks that match the loop step for step, NO putting all 16 steps and their lock trigs back exactly, FUNC + trig flipping cells, the trig LEDs showing the loop. The register, LCK, depth and scale arithmetic run as host tests. CPU load isn't measured yet. [TESTING.md](TESTING.md) has every result and what isn't tested yet.

## Authorship and licences

Original work by @paulsso, with an AI coding agent. The idea follows Tom Whitwell's Turing Machine (Music Thing Modular): a looping shift register whose returning bit is kept, replaced or inverted. No code from it or from any instrument is used, and the scale intervals are music theory. GPL-3.0-or-later ([LICENSE](LICENSE)). The thumbnail is original art. The screenshots are the author's captures of the Rytm's screen ([media/LICENSE.md](media/LICENSE.md)).

## Screens and audio

- [The TURING page](media/turing-page.png) while the pattern plays.
- [The destination list](media/turing-list.png).
- [BAKED](media/turing-baked.png) after YES: DST back to OFF.
- [UNDONE](media/turing-undone.png) after NO.

No audio recordings yet.
