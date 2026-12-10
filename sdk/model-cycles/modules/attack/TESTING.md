# Attack — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base 9192a8ce and 50a44d75 (voice hooks and the sound
word, ABI 2 with the knob's pictures; 50a44d75 also reads the tables from the build).

## Build

- Package built from this folder's `src/attack.c` with m68k-elf GCC 16.2.0 and binutils 2.47:
  `python3 -B sdk/machines/model-cycles/tools/build_sites.py sdk/model-cycles/modules/attack/src/attack.c
  --contribute mw_voice_hooks=attack_hook:50 --contribute mw_sound_word=attack_word:50 -o attack.mwrm`.
  4,604 bytes, 2 records, no stock-code site, SHA-256 `140442ee8d558b8e6d5493b7d1626a6486fdac9a47cba7bb9105acf83978d00d`
  (`attack.mwrm`; the package carries its file's stem as the module's name). Code 376 bytes, tables and pictures 3,961
  bytes, state 96 bytes. Earlier packages named in the tables below: `fc785e1f…` (before the GATE handling) and older.
- `src/attack_table.h` and `src/attack_pictures.h` are `src/gen_table.py`'s and `src/gen_pictures.py`'s output,
  unchanged.
- Test image: stock `model-cycles_OS1.13.syx` (`44fe5862…`) with the base 9192a8ce, patched with the kit-pinned
  Elekloader patcher (`--version AT04`): `8673fc0d…`, 1,019,808 bytes.

## Hardware

The submitter's Model:Cycles, OS 1.13 with the base flashed, the module loaded on trial over USB
(`mc_link.py try`, then kept for the session), 1 December 2026. The module's code changed between the runs below
only in what the display shows; the rise, the fade and the records are the same.

| Test | Base | Result |
| --- | --- | --- |
| Without the module: hold MACHINES, turn DECAY | 49e751ef | pass: turns DECAY, as stock |
| With the module: hold MACHINES, turn DECAY, the display, a sustained sound from 0 to 127 | 49e751ef | pass: the display shows ATK, sound swells up to 3 s; 0 plays as stock |
| Retrigger a sounding track with ATK at about 0.55 s, then with ATK 0 | 49e751ef | pass: no click; at 0 as stock |
| ATK locked on one step, LFO on ATK, project saved and loaded | 49e751ef | pass: lock, LFO destination and value come back |
| CC 73 with the module; after a restart without it, CC 73 and MACHINES + DECAY | 49e751ef | pass: CC 73 sets ATK; without the module CC 73 does nothing and MACHINES + DECAY turns DECAY |
| LFO destination list with and without the module | 6723c268 | pass: ATK listed with the module, no extra entry without it |
| The display shows 0 to 127 (an earlier package without pictures, `d09ea04b…`) | 6723c268 | pass |
| This package (`fc785e1f…`) on image AT04: MACHINES + DECAY from 0 to 127 | 9192a8ce | pass: the display shows Amp Attack on two lines; the envelope picture follows the value, its release the same in every picture; the number stays beside it |
| Screenshots of the display at 0, 64 and 127 over USB (`media/`, `capture.json`) | 9192a8ce | the unit's own screenshot replies, unmodified pixels at 6x |
| Image AT09 (`de717f3e…`, the base alone): MACHINES + DECAY, then this package loaded over USB and kept | 50a44d75 | pass: DECAY as stock before; Amp Attack on the display after |
| Image AT08 (`19becb79…`, the module before the GATE handling linked in from its `.elemod`), nothing over USB: MACHINES + DECAY; attack about 90 on a long sound, project saved, power off and on | 50a44d75 | pass: Amp Attack on the display without USB; after the power cycle the sound still swells in and the display still shows it |
| Image AT10 (`46ce0fa2…`, this source linked in): GATE on, attack about 100, medium decay; a short key press, then a long one | 50a44d75 | pass: the short press plays part of the rise and decays from there; the long one rises, holds while the key is down, decays on release |
| Image AT10: GATE off, the same sound, a short key press | 50a44d75 | pass: the rise and the decay play out, as before |
| GATE on, trigs on back-to-back steps (12 to 15), on AT10, on AT08 and on stock 1.13 | 50a44d75 | the same on all three: artefacts on some sounds, as stock 1.13 plays them |
| Image AT13 (`b9a04ff3…`, this package linked in), 2 December 2026: three TONE tracks with attack 0, 60 and 120, GATE off, at the slowest and the fastest tempo; then track 2 turned to 0 while playing | 6ecdd4b9 | pass: each track keeps its own rise; the change reaches track 2 only |
| The same project saved on AT13, then stock 1.13 flashed, the project loaded there and played, nothing saved; AT13 flashed again, 2 December 2026 | 6ecdd4b9 | pass: stock loads it and plays all three tracks without a rise. Back on AT13 the project still open has no attack; loaded from the list it has 0, 60 and 120 again |
| Linked in and loaded over USB at once, 3 December 2026: image MX01 (`9fdd50a5…`, this package linked in beside the author's MAXSAW, a machine not listed yet), then `attack.mwrm` (`140442ee…`) loaded with `mc_link.py try --seconds 20 --keep`; a TONE track, GATE off, attack 60, then 120, then 0, then power off and on | 6ecdd4b9 | pass: kept; the rise at 60 is the same as before the load, 120 is slower and the display shows Amp Attack with its value, 0 starts the notes as stock; the unit starts normally after |

## Load and memory

4,433 bytes in the shared DDR area. Per track and 32-frame block: before the machine's update a few compares (and, on a
held trig, two writes); after it one table read and at most four writes to the voice. Not measured on the unit.

## Not tested

- Beside another Model:Cycles module: none is listed yet.

## Source fingerprint, 0.1.0-experimental

`evidence.sourceSha256` is the sha256 of `sha256sum build.json src/attack.c src/attack_table.h src/attack_pictures.h src/gen_table.py src/gen_pictures.py` (in that order): `0ae6d05215edcc4c2ec1aff7d9d233675339f39ba6710b4d26042708dae7345c`.

### Test procedure: attack 0.1.0-experimental, 2026-12-01

Build: revision `1e44bc3cc320`, package `AT12-base-50a44d75-attack-0.1.0.syx` SHA-256 `5dc25647cf97e81608b6fdd9df1308902c3078f60593eee3bb8b3ae6b7de1735`. `npm run test:procedure -- model-cycles:attack --package ../images/aktuell/attack/AT12-base-50a44d75-attack-0.1.0.syx --no-unit --out /tmp/claude-501/proc-1796154536`, 5 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- attack` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Model:Cycles has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: Model:Cycles has no scripted emulator rehearsal yet |  |  |
| 6 | Read the unit | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 7 | Scripted unit pass | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 8 | Soak | unit | not run: no soak for Model:Cycles yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for Model:Cycles yet (device:price reads the Octatrack's frame interrupt) |  |  |
| 10 | Put back | unit | not run: Model:Cycles has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 11 | Agent by hand | unit | done before this build: screenshots of the display at 0, 64 and 127 over USB on base 9192a8ce with package fc785e1f… (`media/`, `capture.json`) |  |  |
| 12 | Submitter's own stage | unit | done: AT10, the same main OS as this build (`007dda0c…`), and earlier builds; the table below and the Hardware table above, as reported |  |  |

This build's main OS is the one of image AT10 (`46ce0fa2…`) byte for byte (`007dda0c…`); only the version field
differs. Modwerk's own image writer does not seal the Model:Cycles OS yet, so the image is linked with the kit-pinned
Elekloader patcher and named with `--package`.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A retrig on a track that still sounds | the module holds the trig back 2 ms and fades the old note | by ear, attack about 0.55 s, then 0 | pass, as reported (base 49e751ef, the same fade) |
| GATE on: a short and a long note | the module ends the rise when the note ends | AT10, attack about 100, medium decay | pass, as reported |
| GATE off: a short note | must stay stock's: rise and decay play out | AT10 | pass, as reported |
| GATE on, trigs on back-to-back steps | the rise meets the next trig early | AT10, AT08 and stock 1.13 | as stock 1.13 plays them (artefacts on some sounds there too) |
| Saved project, reload and power cycle | the word is saved in record slot 31; the module must come back | AT08 (linked in): attack about 90, saved, power off and on | pass, as reported |
| Without the module | MACHINES + DECAY and CC 73 must stay stock's | AT09, and base 49e751ef after a restart | pass, as reported |
| Over USB on the base alone | the loader's row as well as the build's | AT09 + package fc785e1f…, kept | pass, as reported |
| A sound with attack above 0 under stock 1.13 and back | stock reads k 31 nowhere | AT13, stock 1.13, AT13, nothing saved in between | pass, as reported: no rise on stock; back on the base the values return once the project is loaded from the list |
| Linked in and loaded over USB at once | both copies' hooks run | MX01 + `attack.mwrm` (`140442ee…`) kept; attack 60, 120, 0 | pass, as reported: plays as with one copy. From the code: the linked copy runs first and holds the trig back; the other sees it once the track is silent |
| Different values on several tracks at once, slowest and fastest tempo | per-track state (`trk[6]`) | AT13, three tracks with 0, 60 and 120 | pass, as reported |

For the pull request:
Tested on a unit: the source of this build (image AT10, same main OS) on the author's Model:Cycles, OS 1.13, as reported; the procedure's unit steps are not run: Model:Cycles has no USB link the procedure drives yet.
Edge cases: the table above.
