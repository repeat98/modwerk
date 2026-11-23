# Control All Config — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base `2e5243e6…` (core-mc 0.3 with `ev_key_leds`).

## Build

- Package built from this folder's `src/control_all_config.s` and `build.json` with m68k-elf GCC 16.2.0 and binutils
  2.47: `.run` 528 bytes, `.bss` 4, 5 sites, imports `fw_key_held` and `fw_led_set`.
- Test image: stock `model-cycles_OS1.13.syx` (`44fe5862…`) with the base and this module, linked with the kit-pinned
  Elekloader patcher (Modwerk's writer does not seal the Model:Cycles OS yet): `86c5f5cf…`, 977,312 bytes. The link
  checked that the base and the module patch no byte twice and that every site holds the stock bytes its guard names.

## Hardware

The submitter's Model:Cycles, image `86c5f5cf…` flashed as an OS update, 23 November 2026:

| Test | Result |
| --- | --- |
| TRACK held, TRIG 5 and TRIG 6 pressed, DECAY turned with TRACK held | pass: TRIG 5 and 6 go dark; DECAY changes on tracks 1-4, not on 5 and 6 |
| Power cycle, then TRACK held | pass: TRIG 1-6 all lit again |

## Emulator

digiemu (macOS app), the same image (not hardware evidence):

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

- The other four Control All loops on this build (a value set on every track, the LFO destination, TRACK +
  PUNCH/GATE, the machine choice). Their code is unchanged from Control All Config 1.0, which was tested on a unit.
- PATTERN held with TRACK.
- A TRIG key pressed before TRACK and let go after.
- Beside another Model:Cycles module: none exists yet.
