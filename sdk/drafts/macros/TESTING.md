# Macros testing

Version 0.1.0-experimental. The current source is package `02688955`, run on an MKII on 22 December 2026 (last unit section). The results before it are from earlier builds of this version, each named with its package.

Host test (`test_macros.py`): opening and closing, choosing tracks and parameters, inverted tracks, both pages, range limits, a track without the effect, held scenes and trigs, restoring and rejecting the saved record.

Emulator: Not tested.

Unit, 21 December 2026: MKII, OS 1.40C, RAM-booted development base `4bf14cbc`, no other module, package `0a41b6f7`, two timed tests driven over USB (remote keys and encoders), on an unused bank.

- Without the module, T1 held + knob A pressed left no visible change on the screen (one press, knob A only).
- With it, the page opened and drew; NO and FX1 returned to the stock screens.
- Knob A on FX1 BASE for T1 and T2: +10 changed both from 0 to 10 in the Part and no other FX1/FX2, AMP or LFO value; -10 put them back. +200 stopped at 127, -200 at 0.
- Choosing a parameter (FX1 BASE, AMP VOL) and tracks by holding a knob worked. The six assignments came back after the module was removed and loaded again.
- Turning while an empty pattern played: no skipped render, crash or stall. Both tests rolled back cleanly.

Later builds the same night, same unit and base, no other module, driven over USB:

- `f5da01e1`: a knob clicked is selected; a track tapped and the parameter turned while selected. The author used the page by hand; the log shows it opened four times in a row.
- `49260e74`: the numbered squares.
- `335e75f4`, on an unused bank: FX1 DEC with T7 normal and T8 inverted, +5 gave 69 and 59 from 64, -5 put both back.
- `7d7577ff`: RIGHT and LEFT change the page, each with its own assignments; page 1's record of the earlier build was read unchanged. No crash, stall or skipped render.
- `c881395f`: the six help steps drew and moved; YES went through them. While they showed, stopped, the longest frame was 39.6 %, 0 skipped.
- `5e4c1ed5`: both pages with their page number, a selected knob, help steps 1 and 6, on the screen; assignments unchanged by it.
- Stock, no module: a LEVEL click shows the level as a number for a moment; Part 1's bytes did not change (one click).
- `e15befec` (the source with HINT_FOR at 36000 ticks, so the hint waits for a key): the hint showed after the start. The author then used the LEVEL click and the help by hand and liked it. The six-second hint itself: host test only.
- A trial is not removed while the sequencer plays: STOP, then `recover`.

Unit, 22 December 2026: same MKII, package `6badcd4f` (the source before the LFO View fix), beside 16 modules (Mini Verb, Tape Echo, Euclid, LOFI2, Resonator, Midiverb, Cassettebox, VCA160, Echo Hall, FM Synth, Temp Save, SEQ, LFO View, Slice Mem, Amiga and DRSYNTH, a private machine).

On the flashed private base 0.8.702 (`8ffa5cdd`), ten minutes, stopped, by hand: opened four times, 0 skipped, rolled back cleanly.

On its RAM-booted development twin `26a6eff7`, driven over USB, pattern with eight trigs on each of eight tracks:

| | without Macros | with Macros |
| --- | --- | --- |
| Stopped, frame interrupt mean / longest | 33.4 / 55.0 % | 33.4 / 54.6 % |
| Playing, untouched | 54.0 / 105.7 % | 53.9 / 99.9 % |
| Playing, stock knobs turned | 54.5 / 104.5 % | 54.5 / 101.6 % |
| Playing, page open | | 55.3 / 100.9 % |
| Playing, two macros turned on eight tracks | | 55.8 / 105.9 % |

One run each, about 5 to 9 s a row; 0 skipped and 0 late entries in all of them. The pattern passes 100 % without Macros too.

- One macro on eight tracks, T8 inverted: +5 moved exactly that parameter on all eight, -5 put it back. AMP VOL -20 and back the same.
- LEVEL pressed and turned: the track level went 110, 68, 110; the page stayed closed.
- SEQ: LEVEL does not open Macros in its window; opening SEQ closes Macros.
- 300 random keys, turns and pattern picks while playing: longest frame 119.1 %, 0 skipped, no crash or stall.
- FAIL (minor): with LFO View ON (it starts OFF), UP or DOWN held with a knob while Macros is open changes that track's LFO speed or depth and Macros stays on the screen, so the change is not seen. LFO View takes the key first. Fixed since, see the next section.

Unit, 22 December 2026, later: same MKII and development twin `26a6eff7`, package `dfdecd2d`, beside the same 16 modules, LFO View ON, driven over USB:

- The assignments survived a power cycle: read back byte for byte on the RAM-booted twin (saved by `6badcd4f`).
- UP or DOWN held, or UP tapped, while Macros is open: Macros closes before a knob is turned, and LFO View's change is seen.
- LFO View latched by a tap first, then Macros opened: the first detent still changes the LFO, and Macros closes at it.
- A macro afterwards moved its parameter on its five tracks, and back.
- Playing, about 15 s of macro turns, UP, DOWN, opening and closing: longest frame 102.5 %, 0 skipped, no crash or stall; every value back where it was.
- The build before it, `6c849f73`, FAILED the second point: it read stock's key records, which miss a key another module took. It now reads the key matrix.

Unit, 22 December 2026, Track Solo: same MKII, RAM-booted development base `68866fc6` (private), stopped, only Macros and Track Solo 0.2.6 loaded, driven over USB. Knob A selected, then T3 tapped, held and tapped again; each should move T3 one step (in, inverted, out). One run each, all rolled back, the saved assignments unchanged:

| Build | Loaded first | Held | Tap after the hold |
| --- | --- | --- | --- |
| `dfdecd2d` | Macros | 1 s | counted |
| `dfdecd2d` | Track Solo | 3 s | FAIL: lost |
| `605757f2` | Track Solo | 3 s | counted |
| `605757f2` | Macros | 3 s | counted |

Track Solo takes the release of a track key it held for half a second, and the old build then took the next tap for a repeat. Macros now forgets a track key the key matrix shows as up. Whether a solo sounds during the hold was not listened to.

Unit, 22 December 2026, last: same MKII, RAM-booted development base `429af519` (private), package `02688955` (this source), pattern with four trigs on each of T1 to T6, driven over USB, timed tests rolled back. New in this build: it forgets any key whose release another module took, and leaves FUNC and CUE combinations alone.

- CPU price, `device:price`, no other module, page closed, three readings of 8 s: frame interrupt 44.4 % without, 44.3 % with Macros; 0 skipped ([readings](evidence/cpu-price.json)).
- Beside 16 modules (Track Solo loaded first, then Mini Verb, Tape Echo, Euclid, LOFI2, Resonator, Midiverb, Cassettebox, VCA160, Echo Hall, FM Synth, Temp Save, SEQ, LFO View, Slice Mem and Amiga), one run a row, 0 skipped:

| Playing | Frame interrupt mean / longest | CPU meter |
| --- | --- | --- |
| Page closed, untouched | 50.0 / 100.5 % | 66 % |
| Page closed, stock knob turned | 49.6 / 93.4 % | 67 % |
| Page open, untouched | 49.6 / 97.8 % | 72 % |
| Page open, a macro turned on six tracks | 51.6 / 94.4 % | 73 % |

- In the same set: the tap after a long hold of T3 counts; FUNC + T1 with a knob selected leaves the macro alone and the page open; FUNC + YES reaches Temp Save (TEMP SAVED shows), and Macros closes at that message box. Assignments and Part values unchanged afterwards.
- Beside Butter Fingers alone: selecting a knob and tapping tracks work, 0 skipped while turning. Its own gesture is tested below.

Unit, 22 December 2026, Part, scenes and locks: same unit and package, RAM-booted development base `8acaed10` (private), an empty pattern and an unused Part, driven over USB; the Part's and the pattern's bytes were read before and after each step:

- Part: RELOAD brings every macro value back, and a macro moves on from there; SAVE keeps the values a macro set, and a later RELOAD returns to them.
- Scenes: with the page open and a scene key held, a turn does nothing. With a scene lock on T1's parameter, a macro changes the Part's value and leaves the lock.
- Parameter locks, in grid recording: a macro changes the Part and leaves the lock; with a trig held, a turn makes no lock and moves nothing.
- Live recording: macro turns wrote nothing to the pattern; the stock knob did. Known limit.
- Butter Fingers loaded: with the page open, a trig held and knob A pressed selects the macro and leaves the lock; with it closed, stock clears the lock as usual.
- No crash, stall or skipped track was logged.

A random test against the host model (not in the repository): about 3.8 billion actions in six runs on this source, with releases taken by another module, no assertion failed.

Not tested: a judgement of the sound, CUE combinations (host test only), a scene or lock heard while a macro moves its parameter (its bytes were read, not listened to). The power cycle and the LFO View cases were not repeated on the current build.
