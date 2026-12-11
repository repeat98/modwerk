# Pickup Free-Loop

Version 0.1.0-experimental · author: [@bgmw](https://github.com/bgeorge77) (`bgeorge77`)

## Overview

Pickup Free-Loop lets Octatrack Pickup machines loop without forcing their recorded tempo onto the project, and lets any Pickup track play back raw and unstretched. It adds a `TMPO` (`GRAB` / `OFF`) control to slot A of PICKUP Page 2 (`SRC SETUP`) and unlocks `OFF` in `TSTR` (slot E) independently of `TMPO`.

Existing Pickup tracks keep stock defaults (`TMPO = GRAB`, `TSTR = AUTO`), so projects and stock workflows stay untouched until you switch a track to `OFF`.

## Controls

- **TMPO** (`PICKUP SRC SETUP`, encoder A): `GRAB` / `OFF` (default `GRAB`).
  - `GRAB`: stock Octatrack behaviour; finishing or syncing a Pickup recording updates the project BPM.
  - `OFF`: prevents Pickup record/sync paths from changing the project BPM and calls stock `set_sample_tempo` so the loop's internal `BPMx24`, tempo ratio table, bars metadata, and `AED:ATTR` `ORIGINAL TEMPO` all match the actual project tempo rather than a length-estimated perceived tempo.
- **TSTR** (`PICKUP SRC SETUP`, encoder E): `OFF` / `AUTO` / `NORM` / `BEAT` (default `AUTO`).
  - Adds `OFF` below `AUTO` on Pickup tracks. Only explicit `TSTR = OFF` bypasses stock's Pickup `NORM` clamp (`0x40007D9C`) to play unstretched and skip stock's tempo-nudge and `bpm24 == tempo24` overdub-abort checks while still enforcing unity `PTCH` (`0.0`). `TSTR = AUTO` keeps stock behaviour (even if a short recording's buffer has `TIMESTRETCH = OFF`).

## Usage

1. Assign an audio track to a **PICKUP** machine.
2. Hold **FUNC** and press **SRC** to open **PICKUP SRC SETUP** (Page 2).
3. Turn encoder **A** (`TMPO`) to **OFF** so Pickup recordings do not modify project tempo.
4. Turn encoder **E** (`TSTR`) to **OFF** for raw, unstretched playback and free-running overdub.

## Quick tutorial

1. Set the project tempo (for example 120 BPM) and assign Track 1 as a PICKUP machine.
2. Open FUNC + SRC (SRC SETUP) and set TMPO = OFF and TSTR = OFF.
3. Record a free-length loop at an unquantized length (RLEN = MAX, OP = HOLD or ONE2), overdub onto it, and change project tempo: the project BPM stays independent and the loop plays unstretched.
4. Set TMPO = GRAB and TSTR = AUTO to return to stock Pickup behaviour.

## Stock-page change

- **What changes:** Adds `TMPO` (`GRAB`/`OFF`, default `GRAB`) on PICKUP Page 2 (`SRC SETUP`) slot A, and lowers slot E `TSTR` minimum from `1` (`AUTO`) to `0` (`OFF`) so PICKUP Page 2 offers `OFF`, `AUTO`, `NORM`, and `BEAT`.
- **Why:** Allows Pickup tracks to record and loop independently of the project tempo (`TMPO = OFF`) and play unstretched (`TSTR = OFF`).
- **Scope:** All UI pokes and runtime detours apply only while Pickup Free-Loop is installed; defaults remain `TMPO = GRAB` and `TSTR = AUTO` (including short `<= 0.71 s` buffers under `TSTR = AUTO`), leaving stock flows untouched until a track switches to `OFF`.
- **Neighbouring flows checked:** Stock `TMPO = GRAB` / `TSTR = AUTO`, `NORM` / `BEAT`, `OP` (`ONE`, `ONE2`, `HOLD`), `LEN`, `DIR`, `GAIN`, `QREC` / `QPL`, `RLEN`, `PTCH`, and `AED:ATTR` `ORIGINAL TEMPO` (re-verified on the final packaged build in `TESTING.md`).

## Saved Parts

- Saving a Part with `TMPO = OFF` (`1` in PICKUP Page 2 slot A) or `TSTR = OFF` (`0` in slot E, below stock's minimum `1`) stores those bytes in the stock Part record.
- Opening that saved Part on MKII **with Pickup Free-Loop removed** (Modwerk base `117eb07f2ebc8040`) or on **official stock OS `1.40C`**:
  - Slot A is empty (`---`, stock tempo-grab restored) and `TSTR` initially displays `OFF` while the byte remains `0`.
  - Pickup plays back with normal stock timestretch (`AED:ATTR` shows `NORMAL`).
  - All other settings in the Part remain intact.
  - Nudging encoder E (`TSTR`) snaps it back into stock `AUTO / NORM / BEAT` (unable to return to `OFF`).

## Compatibility and limitations

- Claims **PICKUP Page 2 slot A (`TMPO`)** and **PICKUP Page 2 slot E (`TSTR = OFF`)** (`11` stock-code sites: `4` detours, `1` symbol reference, `6` pokes).
- **MKI:** Not tested. Tested only on Octatrack MKII running OS 1.40C.
- Overdub with raw `TSTR = OFF` skips tempo-nudge and `bpm24 == tempo24` checks, while preserving the unity pitch (`PTCH = 0.0`) guard.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original ColdFire assembly, manifest, and documentation written by `bgeorge77` (`@bgmw`) under the [MIT License](LICENSE).

## Screens and audio

![PICKUP SRC SETUP showing TMPO on GRAB in slot A and TSTR on AUTO in slot E.](media/ot-location.png)

![PICKUP SRC SETUP with TMPO switched to OFF in slot A and TSTR switched to OFF in slot E.](media/ot-controls.png)

These are actual headless `ot_emu` LCD captures (2x monochrome greyscale), not hardware results. See [TESTING.md](TESTING.md), [capture provenance](media/capture.json), and [media rights](media/LICENSE.md).

## Develop

- Hear it: `npm run module:dev -- pickup-free-loop` builds it and loads a RAM trial onto a connected Octatrack over USB.
- Check it: `npm run module:doctor -- --draft pickup-free-loop` validates the draft checks; `--release` validates publication readiness.
