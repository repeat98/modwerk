# Pickup Free-Loop

Version 0.1.0-experimental · author: [@bgmw](https://github.com/bgeorge77) (`bgeorge77`)

## Overview

Pickup Free-Loop lets Octatrack Pickup machines loop without forcing their recorded tempo onto the project, and lets any Pickup track play back raw and unstretched. It adds a `TMPO` (`GRAB` / `OFF`) control to slot A of PICKUP Page 2 (`SRC SETUP`) and unlocks `OFF` in `TSTR` (slot E) independently of `TMPO`.

Existing Pickup tracks keep stock defaults (`TMPO = GRAB`, `TSTR = AUTO`), so projects and stock workflows stay untouched until you switch a track to `OFF`.

## Controls

- **TMPO** (`PICKUP SRC SETUP`, encoder A): `GRAB` / `OFF` (default `GRAB`).
  - `GRAB`: stock Octatrack behaviour; finishing or syncing a Pickup recording updates the project BPM.
  - `OFF`: prevents Pickup record/sync paths from changing the project BPM and aligns the loop's internal `BPMx24` to the project tempo.
- **TSTR** (`PICKUP SRC SETUP`, encoder E): `OFF` / `AUTO` / `NORM` / `BEAT` (default `AUTO`).
  - Adds `OFF` below `AUTO` on Pickup tracks. When effective timestretch is `OFF` (`TSTR = OFF`, or `TSTR = AUTO` with the sample's `TIMESTRETCH` attribute `OFF`), Pickup plays unstretched and skips stock's tempo-nudge and `bpm24 == tempo24` overdub-abort checks while still enforcing unity `PTCH` (`0.0`).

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

## Compatibility and limitations

- Claims **PICKUP Page 2 slot A (`TMPO`)** and **PICKUP Page 2 slot E (`TSTR = OFF`)** (`11` stock-code sites: `3` detours, `1` symbol reference, `7` pokes).
- **MKI:** Not tested. Tested only on Octatrack MKII running OS 1.40C.
- **OP = ONE:** Not tested on hardware; `ONE2` and `HOLD` were tested and verified.
- Overdub with effective `TSTR = OFF` skips tempo-nudge and `bpm24 == tempo24` checks, while preserving the unity pitch (`PTCH = 0.0`) guard.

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
