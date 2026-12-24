# Control All Config — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base `6ecdd4b9…`.

## Build

- Package built from this folder's `src/control_all_config.s` and `build.json` with m68k-elf GCC 16.2.0 and binutils
  2.47 (`scripts/build-elemod-packages.mjs`, `scripts/package-elemod-recipe.mjs`): `f777df2b…`, `.run` 528 bytes,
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

`evidence.sourceSha256` is the sha256 of `sha256sum build.json src/control_all_config.s` (in that order): `c61464b67dc7182052e0e31973ba13f4a2bad6477833422b42eed63ab9d0beb0`.

### Test procedure: control-all-config 0.1.0-experimental, 2026-12-03

Build: revision `a7dff30f492d`, package `CC01-base-6ecdd4b9-maxsaw-attack-control-all.syx` SHA-256 `eb0e579f09fc1786325425ce7aae245d8723ce56d0c7764f73809daf944675c9`. `npm run test:procedure -- model-cycles:control-all-config --package ../images/aktuell/control-all-config/CC01-base-6ecdd4b9-maxsaw-attack-control-all.syx --no-unit --out /tmp/claude-501/proc-cac`, 5 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- control-all-config` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Model:Cycles has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: Model:Cycles has no scripted emulator rehearsal yet |  |  |
| 6 | Read the unit | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 7 | Scripted unit pass | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 8 | Soak | unit | not run: no soak for Model:Cycles yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for Model:Cycles yet (device:price reads the Octatrack's frame interrupt) |  |  |
| 10 | Put back | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 11 | Agent by hand | unit | not run: the module shows nothing on the display, its lights and the tracks are checked by hand in stage 12 |  |  |
| 12 | Submitter's own stage | unit | done: image CC01, the Hardware table above, as reported |  |  |

Modwerk's own image writer does not seal the Model:Cycles OS yet, so the image is linked with the kit-pinned Elekloader
patcher and named with `--package`.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| The active track is taken out | the knob would seem dead | CC01: track 5 out and active, DECAY with Control All | pass: tracks 1-5 change, 6 does not |
| TRIG pressed before TRACK, let go after | the module takes TRIG keys while TRACK is held and could swallow the release | CC01: TRIG 1 down, TRACK down, TRIG 1 up | pass: no note hangs, track 1 still follows |
| PATTERN held as well | PATTERN + TRIG chooses a pattern | CC01: PATTERN and TRACK held, TRIG 2 | pass: track 2 still follows |
| FUNC held as well | FUNC + TRIG is the OS's | digiemu, the earlier image: FUNC and TRACK held, TRIG 6 | pass: the module takes nothing (not a unit) |
| A parameter another module adds | it reaches Control All through the base's knob lookup | CC01: Attack to about 90 with Control All | pass: tracks 1-4 only |
| An added machine | the machine choice has its own loop | CC01: MAXSAW chosen with Control All | pass: tracks 1-4 play it, 5 and 6 keep theirs |
| Power cycle | the choice lives in RAM | the earlier image: tracks 5 and 6 out, power off and on | pass: all six follow |
