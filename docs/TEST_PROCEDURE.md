# Test procedure

Every change to a module or a base, on every machine, goes through these steps, in this order, on one named build. Then it runs the edge cases its own change asks for. The other testing guides hold the detail of each step; this page holds the order.

## Who runs it

**The submitter tests; the reviewer reads.** The author of the change, or their agent, runs the whole procedure on their own unit, the change's own edge cases included, and delivers the record with the pull request (owner, 20 November 2026).

- A reviewer or maintainer reads the record and checks it against the diff: is it on the named build, did the fixed steps run or say why not, do the edge cases match what the diff touches. They are never required to run the procedure, repeat a step or test on their own unit.
- A pull request that changes what runs on an instrument and comes without the record, or with a "not run" that does not say why, goes back to its submitter. The reviewer does not test it in their place.
- A reviewer may still choose to test. The owner's own qualification of a cumulative base before he ships it is his choice, not a duty this procedure puts on him.

```sh
npm run test:procedure -- <module id>          # a module, built from its source
npm run test:procedure -- <module id> --plan   # the steps and their commands, nothing run
npm run test:procedure -- --base               # the Octatrack base, with every USB package
npm run test:procedure -- --base analog-rytm-mkii   # another machine's base: the same steps ([every machine](#every-machine))
npm run test:procedure -- analog-rytm-mkii:temp-save   # machine:id where two machines have a module of that id
```

It runs the steps below with the tools that already do them and stops at the first failure. Without a unit session it records the unit steps as not run, with the command each would have run. It ends with a record for the build: `procedure.md`, a `TESTING.md` entry with an empty edge-case table, and `procedure.json` for programs. A module's automated part takes under a minute without a unit (temp-save, 20 November 2026: 9 to 18 s for steps 1 to 4, 32 s with the emulator) and a few minutes with one.

**The preflight.** With an Octatrack session it first runs `python3 -B scripts/octatrack-preflight.py`, before step 1 and again when its unit turn starts (before step 1 only while no other session holds the unit). In a few seconds of reads it fails step 6, nothing built or installed, with one line a problem and its fix: a base that does not answer development requests (a flashed release base), the transport playing, arranger mode (step 7 fails in it), a current Part that differs from its saved copy, for a module a current pattern with trigs on more than six tracks unless it is `--pick-pattern` (`device:test` picks on the pattern the unit is on: on C01 with all eight tracks playing admission refused Mackity, CPU FULL), and when the soak runs a MIDI bridge that does not answer or cannot send one tune request (F6), PROG CH RECV off, and, unless `--soak-programs` is given, a bank I to P (the soak changes to patterns of the bank the run starts on, and a program change reaches banks A to H only). On 25 November 2026 each of these cost a 5 to 15 minute run. Run it alone to check the unit before you start.

Options: `--package FILE` tests that package instead of building one, `--published` the catalogue's, `--share SOCKET` names the unit session, `--no-unit` leaves the unit alone, `--emulator OT_EMU --twin DIR` (or `MODWERK_OT_EMU` and `MODWERK_OT_TWIN`) give step 5 its own emulator session, `--no-emulator` leaves it out, `--emulator-socket SOCK` makes step 5 one test on a bench you started, `--target emulator` runs steps 6 to 10 on an emulator session ([below](#one-set-of-cases-two-targets)), `--out DIR` puts the record there (default: the system's temporary folder, which a restart can clear; `module:qualify` needs the record later, so give a folder outside `/tmp`), `--soak-seconds` and `--scene` go to the soak and the price. On another machine: `--stock STOCK.syx --elemod BASE.elemod --label XX01` link the test image, `--link` drives the unit over the machine's own link, `--cases DIR` and `--emu DTBOOT` ([every machine](#every-machine)).

## The steps

Every step applies to modules and bases alike; what differs for a base is in each row and [below](#what-a-base-adds).

For a ColdFire track machine, leave grid and live recording off. Step 7 records the longest sequenced render on T1 and T5. On hardware it also measures the increase in the frame interrupt’s mean share when the selected machine is triggered. With transport stopped, it takes one six-second quiet reading and a second six-second reading with panel auditions four times per second. Each starts a fresh `guard` window. A mean increase above the machine’s declared price fails this check. A skipped track fails the test. This measures the tested settings. The release price uses the fully voiced, every-step pattern in [Module performance](MODULE_PERFORMANCE.md).

| # | Step | Layer | Command | Passes when | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | `npm run module:doctor -- <id>` (a draft: `--draft <id>`); a base: `npm run sdk:check` | green | its log |
| 2 | Beside every other module | contract | `npm run modules:compat -- <id>`; a base: `npm run modules:compat` | 0 problems | its log |
| 3 | Name the build | host | `npm run module:dev -- <id> --build-only`; a base: its `.elemod` | a package exists | revision and SHA-256 |
| 4 | DSP cost model | contract | `node scripts/cycle-scan.mjs check` | every record current | its log |
| 5 | Emulator rehearsal | emulator | its own `ot_emu` session on a development twin, and in it the commands of steps 6, 7 and 10 | as steps 6, 7 and 10 | its log and `emulator/device-test.md`, labelled emulator |
| 6 | Read the unit | unit or emulator | `node scripts/device.mjs status` and `do inventory` on the session; `node scripts/octatrack-part-state.mjs read` | it answers | the starting inventory; the bank, pattern and Part, and whether the Part equals its saved copy |
| 7 | Scripted unit pass | unit or emulator | `npm run device:test -- --testing-entry FILE PKG`; a base: `node scripts/device.mjs test-set A,B,… --seconds 30 --split`, every USB package but one of each declared conflict, halved while the unit has no room | no crash, stall, freeze or skipped track; the set rolls back | `device-test.md`, its log |
| 8 | Soak | unit or emulator | `node scripts/octatrack-soak.mjs`, a module in its own timed test; then `octatrack-part-state.mjs restore` | no new crash, stall or frozen frame; the Part put back | `soak.json` |
| 9 | Cost on the unit | unit | `npm run device:price -- --out price.json --curve T1,T3,T6,T7 PKG`; a base: none, or the packages it names with `--price-modules` | at rest at most 0.2 points of the frame interrupt, or the module rests (a machine, or it answers `ev_in_use`), and at most 2 points of the CPU meter either way; an effect or a machine: its first instance read under 100 % of a frame, and alone on the empty and the medium pattern it is admitted and plays with no dropped render and no stall | `price.json`: frame interrupt, CPU meter, both DSPs, at rest and in use; the curve and the admission run |
| 10 | Put back | unit or emulator | `do inventory` again; `octatrack-part-state.mjs restore` | the inventory equal to step 6; the unit back on step 6's bank, pattern and Part, that Part's working copy equal to its saved one, the mutes and the focused track as step 6 found them | its log; what it put back |
| 11 | Agent by hand | unit or emulator | during `npm run module:dev -- <id>` | what you saw matches the README | screenshots, captures |
| 12 | Submitter's own stage | unit | their hands and ears | what they report | their words, as they said them |

Each step proves only what it ran. Steps 1 to 5 prove the code paths they exercised, never audio, timing, a saved project or a power cycle. Steps 6 to 11 on the unit are hardware evidence for what they measured, never for the sound or for persistence; on the emulator they are not hardware evidence at all. Step 12 is the developer's.

- **1-2.** The doctor runs the module's host tests, the contract, the performance record and the compatibility lines. A draft is judged beside every other module by the doctor itself.
- **1, a base.** Run it with the m68k-elf toolchain on PATH: without it `sdk:check` skips every package rebuild, as CI's SDK job does, so a stale reviewed recipe goes unseen. A failure there is the change's to fix, not the computer's (20 November 2026: Tape Echo's and Euclid's standalone recipes had gone stale on main).
- **A first release runs this as a draft.** Listed, a module's step 1 is the release doctor, which wants the price and curve this run measures; `module:qualify` writes them in (Midiverb, 25 November 2026). An update of a listed module runs step 1 as `module:doctor -- --procedure <id>`: its qualification record still names the version before it, which `module:qualify -- <id> --procedure DIR --write` replaces from this run (Midiverb 0.2.0, 27 November 2026). So does a listed first release whose code changed after its qualification, before it was published: its record names an earlier source of the same version (Glitchbox, 2 December 2026). Their price and curve wait for the run too: step 9 measures them and `module:qualify` records them (Loopbox 0.1.1, 3 December 2026). The record does not wait: step 1 refuses an update whose `TESTING.md` lacks the `npm run test:procedure -- <id>` line and the first 8 characters of the package's SHA-256. Start the new version's entry with both before the first run (FM Synth 0.1.6, 9 December 2026). After a failed step, fix its cause and run the whole `npm run test:procedure` again (about 6 to 10 minutes with a unit): steps run by hand leave no `procedure.json`, so `module:qualify` has nothing to read.
- **3. A rebuild starts again at step 1.** The record names the source revision (and says when the tree had uncommitted changes) and the package's SHA-256. Every later result is about this build only. A draft DSP module with no published figures is built with the builder's placeholders (600 modeled cycles, buffer 0), which the loader refuses at verify with refusal 6, `RUNTIME_CYCLES` (Ghost Cut, 21 November 2026), and the runner takes no figures. Build it yourself with the measured ones and hand it over: `npm run module:dev -- <id> --build-only --cycles N --cycles-kind modeled --state N --buffer N --out PKG`, then `--package PKG`. `--buffer` is the Y words of the slot buffer the effect reads.
- **4.** The check fails a cycle-scan record whose module source changed since its scan. After changing a module's DSP code, scan it again on a computer with the scan's tools: `node scripts/cycle-scan.mjs record <id>` ([sdk/cycle-scan](../sdk/cycle-scan/README.md), [MODULE_PERFORMANCE.md](MODULE_PERFORMANCE.md)).
- **5.** The runner starts `ot_emu` on a development twin of the base and a session on it ([below](#one-set-of-cases-two-targets)), runs the commands of steps 6, 7 and 10 there, and stops both, so a fault shows before any unit time. It needs [the adapted `ot_emu`](../scripts/octatrack-emulator/README.md) (the plain port refused the trial with loader refusal 5, 20 November 2026) and a twin's build folder, both outside Git: set `MODWERK_OT_EMU` and `MODWERK_OT_TWIN` once in your shell profile, or pass `--emulator` and `--twin`. Without them the step is not run and says which is missing. A failure there stops the procedure before the unit (`--no-emulator` skips the step); a session that does not start leaves it not run. A package with DSP code, and a base, run with `--dsp`; a ColdFire module without, about ten times faster. What passes here can still fail on the unit: read [what `ot_emu` does not show](OCTATRACK_HARDWARE_TRAPS.md#the-emulator-and-the-tools). It does not show a pick the unit refuses for load (CPU FULL), since the emulator measures none ([below](#one-set-of-cases-two-targets)): Mackity's refusal on a busy eight-track pattern (25 November 2026) showed only on the unit. Build the twin with `build_core.py --dev` and the beta flags; on main it links only with `--resident-stock-hooks --resident-on-demand` among them, and without them stops at "Core has unexpected unresolved imports" (the arena, bss and run symbols and the `ev_` hooks). This set linked on 21 November 2026: `--dsp-loader --dev --usb-midi --packaged-usb-audio --site-events --table-owners sdk/machines/octatrack/module-adapters/table-owners.json --resident-stock-hooks --resident-on-demand --cached-modules --module-sets --sample-editor --module-ui-roots --part-menu`, with `ELEKLOADER_DSP_ASM` naming `dsp_asm` in the `dsp56300` build tree and `dsp56kDisassemble` built beside it.
- **6-10.** The unit steps go through the device commands and keep [the driving rules](OCTATRACK_DRIVING.md): a development base, transport stopped, a bank and Part whose working copy equals its saved one ([a test bank](#a-test-bank), never the owner's music; [the preflight](#who-runs-it) checks each first). Each test restores the original set without saving. The runner takes the unit for steps 6 to 10 as one turn of [the unit queue](UNIT_QUEUE.md) (`npm run unit -- run`), and the device commands inside it do not queue again; an emulator target takes no turn. `MODWERK_UNIT_KEEP=10m` before the command keeps the turn this checkout's after step 10, for a rerun or step 11.
- **8.** The fast seeded soak needs the MIDI bridge on the computer the unit is plugged into (`scripts/octatrack-midi-bridge.py`; outside Windows its Python needs `pip install mido python-rtmidi`, or the soak fails with no MIDI bridge on its port; the preflight checks it first) and the project's MIDI receive settings ([A fast soak](OCTATRACK_DRIVING.md)). After a RAM boot the bridge opens the unit's port again by itself; the preflight refuses a project with PROG CH RECV off, and a soak none of whose program changes lands fails. Its program changes select patterns 1 to 4 of the bank step 6 found the unit on (bank C: programs 32-35), on channel 1; `--soak-programs 32-35 --soak-pc-channel 11` name others and the project's channel (`--soak-auto-channel` for the crossfader and scenes), and step 6 then reads those banks' Parts too. Afterwards the runner puts step 6's bank, pattern and Part back (step 10's `restore`), so step 9 prices that scene. A failure prints the seed and a log that replays it (`--replay FILE`). In a checkout without `scripts/octatrack-soak.mjs`, a module soaks inside step 7 (`device:test --soak 120`) instead.
- **9.** "At rest" is the module installed and used nowhere: what every player pays for having it. The figure is `device:price`'s at-rest reading: the share of the frame interrupt (`guard`, three 8-s readings a state, `--readings`) the module adds while the selected pattern plays with sounding sample tracks, installed and used nowhere, against the same scene without it, on a development twin of the base it is released for. It is the one measure the limit is judged on: a machine's render price or a figure from another tool is not compared with it, and the record (`evidence/cpu-price.json`) names its base and scene. Above 0.2 points the module must rest: a machine does by itself, any other module answers `ev_in_use` and marks its frame detours `"rests"`, and `module:doctor` fails a release from 20 November 2026 that does neither (`AT_REST_LIMIT` and `AT_REST_FROM` in `scripts/module-cpu-price.mjs`, both the owner's to change). Judge both figures against [MODULE_PERFORMANCE.md](MODULE_PERFORMANCE.md); a base-bound package is left out, since a development twin does not trust it. An effect or a machine is then placed on one to four empty tracks for its instance curve, and picked alone on the empty pattern (`--pick-pattern`, 2) and the medium one (`--measure-pattern`, 1) after each has played: a refusal, a dropped render, a stall, a first reading past 100 % of a frame or a curve read where stock alone takes under 67 % fails the step, and a release from 24 November 2026 needs the same in its `evidence/frame-cost.json` ([what a release measures](MODULE_PERFORMANCE.md#measure-a-module)). [The test bank](#a-test-bank) therefore needs an empty pattern and a medium one (a trig every four steps on six tracks, two playing samples) with T1, T3, T6 and T7 free. When the measure pattern reads under 67 % with stock alone, `device:price` takes a medium pattern it built earlier in the bank, or records one on the first empty pattern (a trig on steps 1, 5, 9 and 13 of T1 to T6: 69.8 % on the owner's MKII, 78.1 % before base 0.8.11), names it, and clears one it recorded at the end. Read the curve and the admission run on the medium pattern, never a lighter one: a heavy machine reads low there (UNGEMACH 0.1.0: +14.6 with stock alone at 63 %, +23.5 at 79 %; FM Synth 0.1.5: +16.8 at 64 %, +26.9 at 81 %; owner, 26 November 2026). A machine whose first instance takes the medium pattern past 100 % is too heavy for a medium project: make it cheaper, or its release needs the owner's `release-cost` waiver. The unit judges picks by the cost table the last set sent, kept through rollbacks and power cycles, so the curve installs its module with this checkout's table and the module's `each` booked at 0 (a booked guess must not refuse the instances that measure it), then sends this checkout's own table back. A machine's further picks are held to the Part's CPU allowance by its price too (Grain 0.1.3: 35 against 45), so for a machine's curve the tool raises the allowance to 400 % on the twin and sets it back before the admission runs. Each reading presses STOP before PLAY, and one the transport did not play through is refused and ends the run. For a machine limited to a single owner, use `--price-tracks T1` to read its one-track curve. The default is `T1,T3,T6,T7`. Step 9 keeps its readings in the record's `price.json`. With `--price-base TEXT` (the base the unit runs), it also writes the price and the curve into the module's folder, a draft's included. Without it, `npm run module:qualify -- <id> --procedure DIR --base TEXT --write` brings them in afterwards, with the rest of the release record ([write the record from the evidence](MODULE_QUALIFICATION.md#write-the-record-from-the-evidence)).
- **10.** The soak's CCs edit the Part it plays (left edited, it stops the next `device:test`, 25 November 2026). So step 6 notes the bank, pattern and Part and whether the Part equals its saved copy, and SAVEs a clean one once, stopped: the same bytes, but after a RAM boot RELOAD refuses a Part not saved since. After the soak and here, `octatrack-part-state.mjs restore` stops the transport, goes back to that bank, pattern and Part, RELOADs the Part when it was clean at the start and differs now, and checks both copies against the saved copy read first. A Part that differed at the start is left as found. The soak's mute CCs are not in the Part, so it also puts back the mutes and the focused track step 6 read: a project save would keep them (6 December 2026). It also runs after a later unit step failed, and fails with the fix when a RELOAD is refused (SAVE PART FIRST!), the saved copy changed, or another Part step 6 read as saved changed; the record says what it put back.
- **6-10, a module that starts only after Keep** (Kits: KITS WAITING) is off in a trial, so they measure nothing; step 7 may fail (`Part 2 did not become active`). Ask the owner in the PR to accept it kept: by hand from the README with power-offs, and its CPU on a development twin with and without.
- **11.** Reach every control and screen by the README's button steps and take a `png:` screenshot of each. Record MAIN and CUE over USB with a sustained sound and look for runs of exact zeros or a block played twice. Then end the test and check the inventory again ([/modwerk-test-on-unit](../.claude/skills/modwerk-test-on-unit/SKILL.md)).
- **12.** The developer here is the submitter: the person whose agent ran steps 1 to 11, at their own unit, not a reviewer. Only after 1 to 11 passed on this build. Give the developer the button steps and what they should see or hear for each item the record lists: the sound, timing by ear, MIDI and scenes, two instances, Part and project reload, the install and the power cycle. On a contributor's unit the install, the power cycle, a flash and listening are theirs, and the agent asks for each run; on the owner's computer agents need no OK for RAM checks, RAM boots of development builds or an install a test needs, and never ask him for a card, while flashing and power cycles stay his ([owner operations](OWNER_OPERATIONS.md)). A fault they find is fixed, and the procedure starts again on the new build.

A machine without a USB link runs the steps its tools reach, and the record lists the rest as not run with what is missing; step 12 then carries all the hardware evidence ([every machine](#every-machine)).

## A test bank

Unit runs edit the Part they play and switch patterns, so they run on one bank kept for them, never on the owner's music. Set it up once by hand in the project the unit runs (no tool creates or changes a project), and select it, stopped, before a run: the procedure works on the bank, pattern and Part it finds, and puts them back at the end.

| Pattern | What it holds | Used by |
|---|---|---|
| 1, medium | a trig every four steps on T1, T2, T3, T5, T6 and T7, samples on T2 and T5 only: T1, T3, T6 and T7 trig with no sample | step 9's `--measure-pattern 1`: the curve and admission ([module performance](MODULE_PERFORMANCE.md)) |
| 2, empty | no trigs | `--pick-pattern 2`: picks judged with room |
| 3, busy | samples on all eight tracks, a trig on every step | listening and the soak, never the curve: near the line the guard drops renders |
| 4, short | four steps, trigs on two tracks | the soak: a program change lands at a pattern's end |

- Every pattern on Part 1, with stock effects. SAVE the Part once after setting it up (FUNC+PART, SAVE), so its working copy equals its saved one: step 6 checks that, and step 10 reloads it. A run that finds it changed leaves it alone, and `device:test` refuses it.
- The soak's program changes go to patterns 1 to 4 of the bank the run starts on (program 16 × (bank − 1) + pattern − 1: bank C pattern 1 is 32), so the project needs PROG CH RECEIVE and the channels [the soak](OCTATRACK_DRIVING.md#a-fast-soak) names.
- Name the bank in `--scene` ("C01, Part 1, stopped"); `--pick-pattern 2 --measure-pattern 1` are the defaults. A bank without a medium pattern gets one from step 9.

## What a release measures

Every release of an Octatrack module proves these on a unit, on the version it ships (owner, 23 November 2026). `module:doctor` and `modules:check` refuse a release dated from 24 November 2026 without them, whenever its module was first listed; step 9 runs the unit part. Only the owner can excuse a curve's first reading or admission run, or a frame-interrupt figure at rest over the limit, for one exact version: `release-cost` in the module's approval (`sdk/approvals/<id>-build-approval.json`). The curve itself is still read on that version.

| Figure | What it is | Command | Record |
| --- | --- | --- | --- |
| Idle | what it adds installed and used nowhere | `device:price --write` | `evidence/cpu-price.json` (`atRest`) |
| Mean | its CPU price: the frame interrupt's share in use | `device:price --write`; a machine with `guard` (below) | `resources.cpuPrice` |
| DSP | both cores' load in use, for a module with DSP code | `device:price --write` | `evidence/cpu-price.json` (`inUse.dsp1to4`, `dsp5to8`, each core's peak `dsp1to4Peak`, `dsp5to8Peak`, and the readings' `spread`) |
| Curve | the longest frame with 1 to 4 instances: `first`, `each`, `rest` | `device:price --write --curve` | `evidence/frame-cost.json` |
| Admission | alone on an empty and on a medium pattern: admitted, then played with no dropped render and no stall | the same run | `evidence/frame-cost.json` (`admission`) |
| Worst case | worst-case cycles, a stock benchmark and a stress run | `perf:audit` | `evidence/performance.json` |

Three rules close what earlier releases slipped through. A price record names the version it was read on, and a release takes no other's (Tape Echo 0.1.9 carried 0.1.6's). A curve is read on the medium pattern, and its first reading must stay under 100 % of a frame, or the release needs the owner's `release-cost` waiver: a lighter pattern reads a heavy machine low (FM Synth 0.1.5: 107.9 % on C04, +26.9; re-read on a 64 % pattern, +16.8). And a machine's price is the whole track, the machine against the same trigs on the track's own sample, never its trigs against none on a machine that is already running: that comparison cancels the engine's cost (FM Synth 0.1.5 read 3.2 points that way).

A module that is refused alone on the medium pattern, or drops a render there, does not ship until it is cheaper or the owner decides otherwise for that version.

## Every machine

All machines use the same steps and record. The [runner](../scripts/test-procedure.mjs) marks a missing tool “not run” and explains why. Add new tools to this table and `MACHINE_STEPS` together ([machine progress](MACHINE_RECIPE.md#where-each-machine-stands)).

| # | Octatrack | Analog Rytm MKII | Every other machine |
|---|---|---|---|
| 1 | `module:doctor`; a base: `sdk:check` | the same | the same |
| 2 | `modules:compat` | not yet: link the image beside the modules it must work with (the link refuses two on one site) | not yet, as the Rytm |
| 3 | `module:dev`; a base: its `.elemod` | `link-image.mjs` from `--stock`, `--elemod` (a development base: `machine:base -- analog-rytm-mkii --stock STOCK.syx --dev --out DIR`) and `--label`; or `--package IMAGE.syx` | an elemod machine as the Rytm; otherwise `--package FILE` |
| 4 | `cycle-scan.mjs check` | not run: the scan models the Octatrack's DSP | not run |
| 5 | `ot_emu` (`--emulator-socket`) | `rytm_test.py emu` with `--emu DTBOOT` or `RYTM_EMU` | not yet |
| 6, 10 | `device.mjs status`, `do inventory` | `rytm_link.py ident`: the flashed label is unchanged at the end | manual where supported |
| 7 | `device:test`; a base: `device.mjs test-set` | `rytm_link.py ramboot`, then `rytm_test.py unit` with the module's cases (a base: the link's own) | not yet |
| 8 | `octatrack-soak.mjs` | not yet: a script of your own on the link ([soak](../sdk/machines/analog-rytm-mkii/TEST_RUNNER.md#soak)) | not yet |
| 9 | `device:price` | by hand: the audio load (`core_audio_load`) with and without the change | not yet |
| 11, 12 | by hand, then the submitter | the same | the same |

- **Rytm unit steps** run only with `--link`, in a scratch project with REMOTE CTRL armed on a development base ([LINK.md](../sdk/machines/analog-rytm-mkii/LINK.md)). The RAM boot writes nothing to the flash and restarts the unit, so on a contributor's unit say so and get their OK first; their power cycle brings the flashed base back. Cases live in [`tools/cases/<id>/`](../sdk/machines/analog-rytm-mkii/tools/cases/README.md) and may change the saved state ([TEST_RUNNER.md](../sdk/machines/analog-rytm-mkii/TEST_RUNNER.md)); a module without them records step 7 as not run until they are written.
- **Digitakt II** uses its [USB link](../sdk/machines/digitakt-ii/LINK.md) by hand for steps 6–10. Choose the [release plan](../sdk/machines/digitakt-ii/RELEASE_TESTS.md#choose-the-test-plan) before testing.
- **A base on another machine** is tested on an image linked from its development base with the set it is tested beside: link it with `--module` for each and pass it as `--package`, or the runner links the base alone. `--target emulator` is the Octatrack's session switch; elsewhere the emulator is step 5.

## The layers

**Prove each claim on the lowest layer that can prove it.** The emulator and the unit are slow and scarce: keep them for what the layers below cannot show. A check that a host test or the contract already makes is not repeated per module in the emulator or on the unit.

| Layer | What it proves | Steps | How fast |
|---|---|---|---|
| host | the module's own code and the shared code, against fakes: the module's `test_*.py`, its `dsp_host` render gate, the SDK's loader and runtime tests | 1, 3 | seconds |
| contract | what every module shares, checked once for all of them from their declarations | 2, 4 (and CI's package rebuild) | seconds |
| emulator | the code paths that ran on the real stock code: install, run, rollback, screens | 5, or 6 to 11 with `--target emulator` | minutes; `ot_emu` runs below real time with `--dsp`, about ten times faster without |
| unit | timing, load, audio, USB, persistence, what a person hears | 6 to 12 | minutes, one session at a time |

**The contract covers these; do not test them again per module:**

- installing beside every other active module and the base: no two modules claim the same stock site, FX id, DSP hook, private Y range, buffer region, data range, key gesture or stock screen unless the base owns the site or the module declares the conflict (`modules:compat`, step 2);
- the manifest, version, catalogue pin, release notes, documentation, screenshots, resource gauges and qualification record (`modules:check`, in step 1 and CI's `module-contract` job);
- that the committed packages rebuild byte for byte from source (CI's `octatrack-source` job), and that a cycle-scan record matches the source it scanned (step 4);
- the loader's install, replace, remove and rollback, and the restoring of every patched site after removal: shared base code, tested once in the SDK suite and in the emulator's `sites` scenario (`scripts/verify-octatrack-dsp-loader.mjs`), not per module.

**A module still proves on its own:** its own code (host tests, the render gate, its cycles), its controls and screens against its README, what it does at its own sites with stock running (step 7 and by hand), its cost (step 9), and the edge cases its change creates.

## One set of cases, two targets

Steps 6 to 10 talk to a session, not to a device. `npm run device -- serve --share SOCK` opens one link and shares it; `device:test`, `device.mjs` and the MCP drive the session. `npm run device:emulator` starts the same session on `ot_emu` and runs a command inside it:

```sh
npm run device:emulator -- --image MAIN.raw --emulator OT_EMU -- npm run test:procedure -- <module id>
```

`MAIN.raw` is a development twin of the base, `OT_EMU` the [adapted build](../scripts/octatrack-emulator/build.py) (or set `MODWERK_OT_EMU`). The session ties the emulator's time to the wall clock (`ot_emu --interactive` with `pace on`), so every wait and timeout in `device:test` means the same as on the unit and nothing in it changes for the unit. (In batch mode the bench holds the emulator's time while its client waits, so a wait there passes no emulated time; `--dsp-rt` needs `--interactive`, and that needs `pace on` before the bench answers.) Inside the session the runner targets the emulator by itself (`--target emulator` does it by hand): every result is labelled emulator, the unit queue is left alone, the soak and step 9 are not run (no MIDI port; the emulator's load figures are not the unit's), and the record never gets a "Tested on a unit" line. The switch runs the same cases on both targets; it never replaces the unit. Step 5 starts the same session by itself (`startSession` in `session.mjs`) and runs steps 6, 7 and 10 in it before the unit's turn.

On 20 November 2026 temp-save ran this way end to end in 101 s (73 s of procedure, 61 s of them `device:test`): the trial, 12 of 12 Part switches, the knob sweeps, Undo and the inventory unchanged. Without `--dsp` the emulator's DSP frames stand still, so `device:test` lists its frame checks, the queued bank change and the self-test as not run there; with `--dsp` the frames did not advance under `pace on` either, which is the emulator's limit, not a step to fake.

Without a card the base's card gate never opens, so a saved set is never restored and a whole-set offer is refused. `--card CARD.img --set SET --project NAME` boots on a copy of a CF card image you keep outside Git: the restore runs and a set trial installs (29 November 2026, twin `470342f3`: restore NONE_SAVED, two packages installed). Its rollback does not: with the DSP frames standing still a card job trips the stall watchdog, which shuts the loader off, so automatic recovery returns needs-recovery, with `--dsp` too. Use it for a start's restore, not for steps 7 and 10.

An effect can be picked on a track there, but its cost cannot be judged. Up to base 0.7.13 the CPU meter read 1000 per mille from boot on a development twin under `ot_emu`, with and without `--dsp`, so the busy-unit guard refused every pick of a module's effect with CPU FULL, and `device:test`'s picks failed for any effect (21 November 2026). From 0.8 picks are judged by the frame share ([performance](MODULE_PERFORMANCE.md)), and they go through under `ot_emu`, but only because nothing is measured: on a 0.8 twin with `--dsp` and no project loaded, Mini Verb's pick on T1 FX2 ran 112 ms after YES, while `guard` counted no frames and every render read 0.0, and `stats` still read 1000 per mille (23 November 2026). The meter is the share of DTIM3 counts main spends in `status.s`'s idle spin, and the adapted emulator skips that spin as idle, so it never counts. So the emulator can try a pick but not judge its cost. For an effect the emulator still runs the temporary hardware check, the loader's verify, the Part switches and the rollback. Its sound and its cost go to the `dsp_host` render gates and the unit.

## What a base adds

Test the whole [cumulative draft](DEVELOPER_WORKFLOW.md#change-a-base) against the last published release. Record both image hashes, the diff, the plan, pending work and results in `docs/verification/<YYYY-MM-DD>-<topic>.md` and the draft. Only the owner promotes it after unit testing.

**Full testing is the default.** Use it for first releases, unknown changes, missing comparisons or changes to audio, real-time scheduling, load, USB protocols, shared runtime, module contracts, saved data formats or firmware recovery. A machine may define a **focused update** for isolated changes if its release guide specifies the comparison, hardware minimum and escalation criteria. Verify identical DSP, layout and module packages, then review the controller diff. Reuse only specific observations on the original build. Gaps stay open. Any regression or doubt restores the full plan. Reassess every rebuild.

Keep steps 1–7 and 10–12, including the changed paths, edge cases and restoration on the exact candidate. Only the machine guide can narrow soak and cost checks (8–9). Module qualification stays unchanged.

- Run the SDK and compatibility checks. Check all USB packages together except declared conflicts. Split for pool or DSP capacity (feature 512). A refusal fails. Recovery must restore inventory and active identity. Elsewhere link the set into the image.
- Do not reprice the packages: a base changes no package's own code (owner, 19 December 2026). Price only a package whose code the base changes, with `--price-modules`. Where supported, RAM boot the development build and back, checking the original modules. Do not save the test package. Tell contributors the restart count and get their OK first. The owner's standing permission covers RAM checks. Only the owner flashes or power cycles.

## Edge cases

Every change also runs the edge cases it creates. The steps above test what every change shares; these test what this change touched. Derive them before you test, run each one, and record each one.

1. **List what the change touches.** Read the diff, not the description. For each item, name the kind:
   - a hook or stock site, and who else uses it (another module, the base);
   - a page, a menu row or a key gesture, and the windows it can be pressed in;
   - memory: the module pool, a delay buffer, DSP words, battery RAM;
   - timing: tempo, track speed, swing, pattern and bank changes, the arranger;
   - persistence: the Part, the project, the card's set, battery RAM;
   - the loader: install, replace, remove, a refused set and a transfer that times out;
   - the USB link, load and admission (the CPU meter, the guard), boot and the restore.
2. **Find its boundaries and its neighbours.** Boundaries: the smallest and largest value, empty and full, the first and last track, one instance and eight, both FX slots and both DSP cores, MKI and MKII. Neighbours: what runs beside it at the moment it changes (a Part change while playing, automatic recovery, removal, a power cycle) and the modules that share its hook, gesture or memory.
3. **Seed the list** from what has gone wrong before. The record suggests a start from the manifest and the changed files:

   | It touches | Start from |
   |---|---|
   | an effect slot | two instances, both slots, both cores ([qualification](MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)) |
   | a key gesture or a page | [key gestures in windows](OCTATRACK_MODULE_EDGE_CASES.md#key-gestures-in-windows); a page open when the test ends |
   | a project, Part or save | [projects](OCTATRACK_MODULE_EDGE_CASES.md#projects-and-the-installed-modules), [copying and saving](OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving), [boot and power](OCTATRACK_MODULE_EDGE_CASES.md#boot-and-power) |
   | playback | [while playing](OCTATRACK_MODULE_EDGE_CASES.md#while-playing), [sequencing](module-guides/sequencing.md) |
   | stock code | [patching stock code](OCTATRACK_HARDWARE_TRAPS.md#patching-stock-code) |
   | DSP code or load | [the DSP loader](OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code), [ColdFire and DSP load](OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load) |
   | the USB link | [USB and EP0](OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0) |
   | RAM boot, NOR, cold starts | [RAM boot](OCTATRACK_HARDWARE_TRAPS.md#ram-boot), [cold starts](OCTATRACK_HARDWARE_TRAPS.md#cold-starts-and-card-writes) |

4. **Run each case** on the unit when it depends on the instrument, in the emulator only to rehearse it. A case only the developer can judge (a sound, a power cycle) goes to them with its steps.
5. **Record each case** in one row of the record's table, in the pull request and in `TESTING.md`:

   | Case | Why this change makes it a risk | How run | Result |
   |---|---|---|---|
   | (an example) two instances, on FX2 of T1 and T5 | the change moved the state block | `npm run device -- do 'pick:T1:FX2:… pick:T5:FX2:… stats'` during the test | pass |

   The result is `pass`, `fail: what happened` or `not run: why`. A case not run stays in the table.

   A fix may add a **Control** column before Result: `seen failing on <build from before the fix>`, `no control: <why>` or `not shown`. A check that never failed on the broken build proves nothing about the fix, because it may not reach the fault at all; the control shows it does. The column is optional, and the four-column table stays valid.

When the change cannot behave differently on an instrument (a package rebuilt to the same bytes, say), write `Edge cases: none, because …` instead.

## Where the record goes

For Digitakt II, name the exact USB package digest in the record. A separately hosted module also names its engine export digest. An Octatrack package with the same name and version is a different build.

- **A module:** `procedure.md` with the edge-case table filled in, as an entry in the module's `TESTING.md`, followed by the submitter's own results apart from their agent's. Every new version needs it, a first release or an update: a ready pull request that gives a module a new version fails its module checks until that `TESTING.md` holds the `npm run test:procedure -- <id>` command and, for an Octatrack module, the first 8 characters of the shipped package's SHA-256; a draft only warns ([the check](../scripts/module-qualification.mjs)).
- **A base:** a dated record in `docs/verification/`, linked from the cumulative draft's description.
- **The pull request:** the record's last lines, "Tested on a unit: …" (or "Not tested on a unit: why") and the edge-case table under a line "Edge cases". A ready pull request that changes a `.mwrm`, `.elemod` or `.ZDL` file fails its description check without both ([the check](../scripts/pr-body.mjs); `npm run pr:body -- FILE.md`, with `--draft` for a draft, runs it before you save the description). A draft may still be in test, so it needs no unit line yet, but it lists its edge cases from the start, each "not run: why" until it ran. For base work, keep this table on the machine’s cumulative draft.

"Not tested" is a valid result, and it stays visible. An emulator result never counts as hardware evidence. A tester's report stays labelled as reported.
