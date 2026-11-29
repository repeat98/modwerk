# Persistent Buffers

Version 0.1.0-experimental · by @ilia-murzinov · draft, not listed in the library.

## Overview

On **PROJECT SAVE**, each non-empty recorder buffer (Flex slots 128–135) is
written to `BUFFERS/REC1.wav`..`REC8.wav` under the project folder. On
**PROJECT LOAD** or **RELOAD**, those files load back into the same slots.
Empty buffers (length ≤ 64 frames) are skipped.

The save path writes the WAV, sets PATH, and runs stock flex post-load without
re-reading the card, so the UI shows `RECn` as soon as the write finishes.

## Controls

None. The module hooks stock project save and load.

## Usage

1. Record into a Flex recorder buffer.
2. **PROJECT > SAVE** writes `BUFFERS/RECn.wav` for each non-empty slot.
3. **PROJECT > LOAD** or **RELOAD** restores files that are present on the card.

## Quick tutorial

1. Install the module over USB (or include it in a build). Nothing on the panel changes until you save a project.
2. Record a short take into a recorder buffer, then **PROJECT > SAVE**. Check the card: `BUFFERS/REC1.wav` (and others if used).
3. Clear or change the project, then **PROJECT > LOAD**. The recorder slot should show `RECn` and play the take.

## Compatibility and limitations

- **OS 1.40C.** MKI and MKII use the same project paths; panel save timing not covered by the emulator gate.
- **BUFFER SAVER** (if ever listed): both write recorder buffers on save. Do not install both.
- **Octabam proof:** author MKII R2–R7, Oct 2026 (`ea03487c`). **Modwerk:** `verify.py` only; USB try pending.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

`pbuf.s` from [sambanks/octabam](https://github.com/sambanks/octabam)
`modules/persistent-buffers` at `ea03487c`. Modwerk packaging and `runtime.json` subscriptions (no STORE module) by
Ilia Murzinov. MIT, same as octabam `LICENSE`.

## Screens and audio

No module-specific screens. Optional card file listing for reviewers only.

## Develop

```sh
npm run module:dev -- persistent-buffers
npm run module:doctor -- --draft persistent-buffers
```