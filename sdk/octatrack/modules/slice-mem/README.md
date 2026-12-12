# Slice Mem

Version 0.1.0-experimental · by Mikemo (@obbiie) · a draft. An earlier build without the OFF / ON setting worked on an MKII; this one is not yet tested on a unit.

## Overview

Building a pattern from a sliced loop normally means placing a trig, holding
it and turning STRT to the slice you want, for every trig. Slice Mem remembers
the last slice you played in SLICES trig mode on each track. Trigs you then
place in GRID RECORDING get that slice as their STRT lock, so you audition a
slice, switch to the grid and drop it where you want it.

A STRT you turn while holding the trig is kept, and steps that already had a
trig are left alone. Slice Mem never takes a key, so every stock gesture
works as before.

## Controls

| Setting | Where | Choices | Default |
| --- | --- | --- | --- |
| SLICE MEM | PROJ > MODWERK > SETTINGS | OFF, ON | OFF |

OFF leaves every key to stock, exactly as if the module were not installed.
ON turns Slice Mem on. The unit keeps your choice through a power cycle and
through updates of the module. The slice it sets shows in stock's STRT value
when you hold the trig.

## Usage

1. Turn it on: PROJ > MODWERK > SETTINGS > SLICE MEM, choose ON with YES.
1. Load a sliced sample on a Flex or Static track and turn on slices in its
   SRC SETUP.
2. Choose SLICES trig mode (FUNC + DOWN) and play the slice you want on the
   trig keys.
3. Press REC for GRID RECORDING and place trigs. Each new trig plays the slice
   you played last.
4. Play another slice in SLICES mode at any time to change what the next trigs
   get. Each track remembers its own.

## Quick tutorial

1. Set it up: PROJ > MODWERK > SETTINGS > SLICE MEM > ON. Then, on a track with a sliced sample, choose SLICES trig mode and play slice 5 (the fifth trig key on the first page).
2. Press REC for GRID RECORDING and place a trig on step 1. Hold the trig: STRT shows slice 5. Press PLAY and hear slice 5 on step 1.
3. Get back to where you started: hold the trig and turn STRT to any other value (yours is kept), or remove the trig. To stop Slice Mem altogether, set SLICE MEM to OFF. Trigs placed before you played a slice, and in LIVE RECORDING, keep stock's behaviour.

## Compatibility and limitations

- OS 1.40C. GRID RECORDING only; trigs recorded live keep stock's behaviour.
- Starts OFF when installed: turn it on in PROJ > MODWERK > SETTINGS.
- Audio tracks only. MIDI tracks are left alone.
- The remembered slices are kept in memory only. After a power cycle or a
  reinstall, play a slice again before placing trigs. The OFF / ON choice is
  kept.
- It writes the STRT lock only. On a track whose STRT does not select slices
  (slices off in SRC SETUP), the lock plays as an ordinary start point.
- Trig keys pressed to choose a bank or a pattern (BANK or PATTERN held, or
  the bank and pattern you pick after pressing BANK) are left alone: they
  neither change the remembered slice nor get a lock. A bank or pattern change
  between pressing and releasing a trig writes nothing.
- It patches no stock code and claims no keys: `modules:compat` finds no clash
  with any active module or the base.

## How it works

Two of the base's entry points and one row of its settings page, nothing
else (`runtime.json`). While SLICE MEM is OFF both entry points return at once.

- `ot_settings`: the SLICE MEM row (OFF, ON). The base keeps the choice in
  battery RAM under the label and applies it at power-up, after any change of
  the installed modules, and when you choose.

- `module_key` sees a trig key going down before stock acts on it. In SLICES
  trig mode it remembers the slice played on the panel's track (page × 16 +
  key). In GRID RECORDING it snapshots the track's trigs, with the bank and
  pattern they belong to. Trig presses that pick a bank or a pattern are
  neither: it follows BANK and PATTERN to tell them apart.
- `module_tick`: once every trig key is up again, on the same bank, pattern and
  track, each trig that is new since the snapshot and has no STRT lock gets the remembered slice's STRT (stock's
  own encoding, slice × 2). It writes the lock as stock's lock writer does: the
  bank, its battery-backed copy, the bank and project edited marks, then
  stock's after-edit routine.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Written by Mikemo (@obbiie), first released as the elekloader mod SLICEMEM1
(7 November 2026) and ported here with its behaviour unchanged. MIT, see
[LICENSE](LICENSE). Stock code is referenced by address only.

## Screens and audio

Slice Mem draws no page of its own and makes no sound; it writes stock's STRT lock. Captured from an Octatrack MKII's own LCD over USB on 11 December 2026 (media/capture.json).

![The SETTINGS page with one row, SLICE MEM, under the cursor.](media/slice-mem-settings.png)

PROJ > MODWERK > SETTINGS lists SLICE MEM once the module is installed.

![The SLICE MEM window with OFF and ON, the cursor and the mark on ON.](media/slice-mem-choice.png)

YES on SLICE MEM opens its choice: OFF (as installed) or ON.

![The track 1 page in SLICES trig mode, playing, with STRT shown inverted as SL6.](media/slice-mem-lock.png)

Slice 6 played, then a trig placed in GRID RECORDING while playing: holding it shows STRT locked to SL6.

## Develop

- Host gate: `python3 -B sdk/octatrack/modules/slice-mem/verify.py` (or the host test,
  `test_slice_mem.py`).
- Try it on a unit over USB: `npm run module:dev -- slice-mem`.
- Check it: `npm run module:doctor -- slice-mem`.
