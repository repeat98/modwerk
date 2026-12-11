# MAXSAW — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base 6ecdd4b9.

## Build

- Package built from this folder with the shared builder (`scripts/build-elemod-packages.mjs --module
  model-cycles:maxsaw`, exported by `scripts/package-elemod-recipe.mjs`): `maxsaw-0.1.0-experimental-os1.13.elemod`,
  SHA-256 `f112f8f2550f2987ee545ca7a763c1524023d76336a43c4a60dd007c33c89051`, kept at `sdk/imports/packages/maxsaw/`. The
  image was first linked from the same package without the export's final newline; linked again from this file it is
  the same image, `1edb5562…`. Code, tables, icons and the machine's record 9,996
  bytes, state 868 bytes.
- `src/maxsaw_tables.h` and `src/maxsaw_pictures.h` are `src/gen_tables.py`'s and `src/gen_pictures.py`'s output,
  unchanged.
- Test image MX05: as MX03 below with this package: `1edb5562…`, 1,032,352 bytes.
- Test image MX03, the same sound code without the icons (package `19369989…`): stock `model-cycles_OS1.13.syx` (`44fe5862…`) with the base 6ecdd4b9, this package, Attack
  0.1.0-experimental (`1b099c7d…`) and Control All Config 0.1.0-experimental (`f777df2b…`), patched with the kit-pinned
  Elekloader patcher (`--version MX03`): `1856201b…`, 1,031,968 bytes.

## Host

The sources built with the package's flags (-O2) and run on an instruction interpreter for the ColdFire, called as the
base calls them, against the module's own host core: bit for bit the same output. With the sub off the core is bit for
bit the author's Max Saw from model27. Trig flags, a closed envelope, a change of machine and a fresh load were checked
the same way. This is not hardware evidence.

## Hardware

Image MX05, 7 December 2026:

| Test | Result |
| --- | --- |
| The MACHINES list with MAXSAW selected | pass: the module's icon on the right, CHORD's card (SYNTH, MULTI) on the left |
| The list with KICK, TONE and CHORD selected | pass: their pictures as always |
| The preset dialog on a MAXSAW track, opened and closed | pass: the module's track icon, no glitches on the display |
| Screenshots of the display over USB: the MACHINES list, MaxSaw Sub and MaxSaw Phase (`media/`, `capture.json`) | the unit's own screenshot replies, unmodified pixels at 6x |

Image MX03, 3 December 2026 (the sound code is the same in MX05; the host check below gives the same output bit for bit):

| Test | Result |
| --- | --- |
| CONTOUR from 0 to 127 | pass: the sub comes in an octave below the note |
| Hold MACHINES and press PUNCH, then again | pass: the sub drops another octave, then comes back up |
| Hold MACHINES and turn CONTOUR | pass: the display shows MaxSaw Phase; at 0 every note starts the same, with a hard attack |
| The sub's level locked on single steps | pass: the sub comes and goes between steps without a click |
| The sub's level against the seven sawtooths | pass, as reported: the sub is strong enough (raised after an earlier build was too quiet) |

The same image, 7 December 2026:

| Test | Result |
| --- | --- |
| Six MAXSAW tracks with the sub at about 100, a pattern with trigs on all six | pass: all six play with the sub, no dropouts, no clicks |
| Track 2 with MACHINES + PUNCH on, track 3 with Phase at 0; project saved, the unit switched off and on, the project loaded from the list | pass: before and after, track 2 has the sub two octaves down and track 3 starts every note the same, with a hard attack |
| Image CC02 (`391a3610…`, the base 6ecdd4b9 alone), the same project loaded from the list and played | pass: the unit starts normally; the MAXSAW tracks show "----" as their machine and stay silent |
| MX03 flashed again, the project loaded from the list | pass: all six tracks play MAXSAW as before |

An earlier build of the same core (image MX01, `9fdd50a5…`), with the sub as a switch and Phase on CONTOUR, also
passed: the sound, the knobs' display, clean trigs with Phase at 127 and 0 and with the sub, six MAXSAW tracks with the
sub on without dropouts, beside Attack, and a project saved, the unit switched off and on, and the project loaded again
from the list.

### Test procedure: maxsaw 0.1.0-experimental, 2026-12-07

Build: revision `3fecdffac233` (this record not yet in it), package `MX05-base-6ecdd4b9-maxsaw-icons-attack-control-all.syx` SHA-256 `1edb55624d3cbd2cc39f5a785a90eb0dbbf727893179fcaf02cb9fb112452e5b`. `npm run test:procedure -- model-cycles:maxsaw --package ../images/aktuell/maxsaw/MX05-base-6ecdd4b9-maxsaw-icons-attack-control-all.syx --no-unit --out $TMPDIR/proc-maxsaw`, 10 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- maxsaw` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Model:Cycles has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: Model:Cycles has no scripted emulator rehearsal yet |  |  |
| 6 | Read the unit | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 7 | Scripted unit pass | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 8 | Soak | unit | not run: no soak for Model:Cycles yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for Model:Cycles yet (device:price reads the Octatrack's frame interrupt) |  |  |
| 10 | Put back | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 11 | Agent by hand | unit | not run: no USB link the procedure drives; the display and the sound are checked by hand in stage 12 |  |  |
| 12 | Submitter's own stage | unit | done: images MX05 and MX03, the Hardware tables above, as reported |  |  |

Modwerk's own image writer does not seal the Model:Cycles OS yet, so the image is linked with the kit-pinned Elekloader
patcher and named with `--package`.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A project with MAXSAW tracks on the base without the module | the track names a machine that is gone | CC02 (the base alone), the project loaded and played | pass: the unit starts, the tracks read "----" and stay silent |
| The module back after that | the tracks must find their machine again | MX03 flashed again, the project loaded | pass: all six tracks play MAXSAW as before |
| The sub's octave and Phase through a power cycle | both live in the track's sound and must be saved | MX03: project saved, off and on, loaded | pass: as before the power cycle |
| Six MAXSAW tracks with the sub | the most load the machine can take | MX03: trigs on all six tracks | pass: no dropouts, no clicks |
| The module's own icons in the base's picture tables | a wrong bitmap could break other screens | MX05: MACHINES list with MAXSAW, KICK, TONE, CHORD; the preset dialog opened and closed | pass: its icons where they belong, the others unchanged, no glitches |


## Load and memory

9,996 bytes of code, tables, icons and record and 868 bytes of state in the base's shared DDR area.

On the instruction interpreter, one track takes about 1,886 instructions a 32-frame block with the sub off and 2,589
with it on, without the OS's amp chain; while the envelope is closed and no trig comes, 192. Not measured on the unit.

## Not tested

- Loaded over USB (`mc_link.py try`).
- The load on the unit's CPU.
- Whether a screen other than the MACHINES list and the preset dialog shows the icon (the base also gives it to the
  main screen's picture); not looked at.

## Source fingerprint, 0.1.0-experimental

`evidence.sourceSha256` is the sha256 of `sha256sum build.json src/gen_pictures.py src/gen_tables.py src/maxsaw.c
src/maxsaw_cf.s src/maxsaw_pictures.h src/maxsaw_tables.h` (in that order):
`16c084a433eb9a1b22cd8ef3a6e53ea655edc0a64389caf8563b478d03108123`.
