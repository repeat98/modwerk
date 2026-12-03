# Control All Config — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base `6ecdd4b9…`.

## Build

- Package built from this folder's `src/control_all_config.s` and `build.json` with m68k-elf GCC 16.2.0 and binutils
  2.47 (`scripts/build-elemod-packages.mjs`, `scripts/package-elemod-recipe.mjs`): `684b4cd8…`, `.run` 528 bytes,
  `.bss` 4, 5 sites, imports `fw_key_held` and `fw_led_set`. The source is the one of the earlier build below.
- Test image CC01: stock `model-cycles_OS1.13.syx` (`44fe5862…`) with the base `6ecdd4b9…`, this package, Attack
  0.1.0-experimental and the author's MAXSAW (a machine not listed yet), linked with the kit-pinned Elekloader patcher:
  `eb0e579f…`, 1,031,840 bytes. The link checked that no byte is patched twice and that every site holds the stock
  bytes its guard names; the base and this package alone link as well.
- Earlier image: the base `2e5243e6…` and this module, `86c5f5cf…`, 977,312 bytes.

## Hardware

The submitter's Model:Cycles, image CC01 (`eb0e579f…`) flashed as an OS update, 3 December 2026, as reported. Track 1
active, tracks 5 and 6 taken out, each change made with Control All:

| Test | Result |
| --- | --- |
| TRIG 1-6 while TRACK is held | pass: TRIG 1-4 lit, 5 and 6 dark |
| DECAY | pass: tracks 1-4 change, 5 and 6 do not |
| PUNCH | pass: switches on tracks 1-4 only |
| LFO destination, then LFO depth | pass: new on tracks 1-4, as before on 5 and 6 |
| Attack (the Attack module's parameter) to about 90 | pass: set on tracks 1-4 only |
| MAXSAW chosen as the machine | pass: tracks 1-4 play it, 5 and 6 keep their machine |
| Track 5 active while taken out, DECAY | pass: tracks 1-5 change, 6 does not |
| TRIG 1 pressed, then TRACK held as well, TRIG 1 let go | pass: no note hangs, track 1 still follows |
| PATTERN and TRACK held, TRIG 2 pressed; then TRACK alone held | pass: TRIG 2 stays lit, track 2 still follows |

The submitter's Model:Cycles, the earlier image `86c5f5cf…` flashed as an OS update, 23 November 2026:

| Test | Result |
| --- | --- |
| TRACK held, TRIG 5 and TRIG 6 pressed, DECAY turned with TRACK held | pass: TRIG 5 and 6 go dark; DECAY changes on tracks 1-4, not on 5 and 6 |
| Power cycle, then TRACK held | pass: TRIG 1-6 all lit again |

## Emulator

digiemu (macOS app), the earlier image `86c5f5cf…` (not hardware evidence):

| Test | Result |
| --- | --- |
| TRACK + TRIG 5 and 6, DECAY turned with TRACK held, active track 1 | pass: tracks 1-4 change, 5 and 6 keep theirs |
| TRACK held, TRIG 6 pressed twice | pass: TRIG 6 goes dark, then lights again |
| FUNC and TRACK held, TRIG 6 pressed; then TRACK alone held | pass: TRIG 6 stays lit, the module took nothing |
| Restart of the emulator | the choice survived; on the unit a power cycle clears it (above), so digiemu's restart is not a cold boot |

## Load and memory

528 bytes code and 4 bytes state in the shared DDR area. No audio-path code: `ev_key` and `ev_tick` do a few
compares, `ev_key_leds` sets six LEDs only while TRACK is held, and the five sites run only when Control All applies a
change. Not measured on the unit.

## Not tested

- GATE (the same loop as PUNCH).
- Loaded over USB.

## Source fingerprint, 0.1.0-experimental

`evidence.sourceSha256` is the sha256 of `sha256sum build.json src/control_all_config.s` (in that order): `cef65bac65584e4875325befb6d9aa0f7326195f1a4fa3644bdd6dc167414898`.
