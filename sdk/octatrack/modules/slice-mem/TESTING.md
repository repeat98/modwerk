# Slice Mem testing

Emulator and host runs are kept apart from hardware ones. The current build
(with the SLICE MEM OFF / ON setting) passed stage 1 of the test procedure on a
unit with the setting OFF, and the owner's stage 2 checks at the unit with OFF
and ON, through a power cycle and a project save and reload.

## Source

Draft on Modwerk `cafa4470ab9f08bbb2100738c2a69cd492d7666e` (upstream main,
7 December 2026). The ColdFire logic is the elekloader mod obbiie-slicemem 1.1
(SLICEMEM1), unchanged: core's `ev_key` / `ev_tick` became the base's
`module_key` / `module_tick`, which the base raises from the same core events.

## Host gate

`python3 -B sdk/drafts/slice-mem/verify.py` (2026-12-08): 27 passed, 0 failed.
It compiles `slice_mem.c` for the host with a model of the OS 1.40C memory it
reads and writes, and drives it with panel events:

- the PROJ > MODWERK > SETTINGS record: label SLICE MEM, choices OFF then ON;
- OFF, as installed: nothing remembered, nothing written, no key taken;
  switched OFF while a trig is held: nothing written; ON again: works with the
  slice remembered before;
- the key is never taken;
- SLICES mode: page × 16 + key is remembered, per track; other trig modes
  change nothing;
- GRID RECORDING: nothing is written while a trig key is held; once all are
  up, the new trig gets STRT = slice × 2 in the bank and its battery-backed
  copy, the bank and project edited marks are set, stock's after-edit routine
  runs once;
- a step that already had a trig, and a STRT lock the user set, are left alone;
- MIDI mode, a popup at the press, another track or pattern before release,
  leaving GRID RECORDING, or no remembered slice: nothing written;
- steps 33–64 and slice 64 (STRT 126).

Two deliberate mistakes (STRT = slice instead of slice × 2; overwriting an
existing STRT lock) each fail the gate (4 and 5 checks).

## Emulator

`ot_emu --mkii` from Octabam `f7d7290` (Modwerk's pinned checkout), 2026-12-08.
Not hardware.

- Base: the published Modwerk base (identity `ddb56b72…`, `.bin` SHA-256
  `14ba0d5e…`), built from OS 1.40C by the site's own `buildPublishedBase`.
  Its bootloader copy (0x400de1e0–0x400e21e0) is byte-identical to stock.
- Packages: `sdk/runtime/loader/build.py` with GCC 14.2 and binutils 2.42
  (`m68k-linux-gnu`), not the pinned GCC 16.2 / binutils 2.47 image.
  - Build 1 (always on, no setting): `package.c` built as
    `slice-mem-0.1.0-experimental.mwrm`, ABI 4, 716 bytes, 608 of code and data.
    Its module id came from that file name and it had no title, so the unit's
    MODULES page listed it as UNNAMED.
  - Build 2 (current): `package.c --subscribe ot_settings:sm_setting:50 -o
    slice-mem.mwrm`, ABI 8, titled `slice-mem`, module id `8729fd82`, 1,128
    bytes (SHA-256 `49ddd754…`): 712 bytes of code and data, 16 of bss, 24
    relocations, no stock-code sites.
  - Build 2 again with GCC 16.2.0 (built from gcc-mirror) and binutils 2.42,
    for the unit session: same command, 708 bytes, SHA-256 `5c2fe7bc…`. This
    is the package stage 1 ran (On the unit).
- Card: a fresh empty project made by the firmware (`ot_fresh.py`), with
  `MODWERK0.SET` for that base holding the package (`encodeCardSet`).
- Steps: dismiss the startup popups, FUNC + DOWN to SLICES trig mode, play trig
  5 (slice 5), REC for GRID RECORDING, place a trig on step 3.

| run | step 3 STRT lock |
| --- | --- |
| base + build 1 (restored from the card set) | 8 (slice 5) |
| base, no set file | none |
| stock OS 1.40C | none |
| base + build 2, no choice stored (OFF) | none; the installed copy's `enabled` byte is 0 |

Build 2 with ON was not reached in the emulator: PROJECT opens only the "NO SET
IS MOUNTED!" popup there, so PROJ > MODWERK > SETTINGS cannot be chosen; a
battery-RAM image with ON stored changed the boot so that no module was
restored, and writing the store after the load came after the base had already
applied OFF.

The emulator shows "NO SET IS MOUNTED!" on the base after the project load,
with or without the set file; the project loads underneath and YES dismisses
it. Not seen on stock in the same emulator.

## On the unit

- Build 1, MKII, published base `ddb56b72…`, installed from the card set
  (owner, 2026-12-08): works as the elekloader original; MODWERK > MODULES
  listed it as UNNAMED (fixed in build 2, see Packages).
- Build 2: stage 1 and stage 2 below.
- The elekloader original was tested on an MKII on 7 November 2026 (SLICEMEM1)
  and ran in OBBIIE-OS 1.0 and LV8.

### Test procedure: slice-mem 0.1.0-experimental, 2026-12-09

Build: module source as in commit `f725926510bd` (the unit session ran it as an
untracked draft on checkout `5521b99faea6`; rebuilding that commit's source
with the same toolchain gives the same package), package `slice-mem.mwrm` SHA-256
`5c2fe7bc57c8f49f6a697c91d098c4ee23c22712e6793099738f7cc9ef60bf5a` (build 2,
built with the pinned GCC 16.2). Owner's Octatrack MKII, OS 1.40C, RAM-booted
on development twin `a726d533` of base 0.8.6 (built from `e68348a10` with the
beta base's flags and `--dev`); scratch project, bank H laid out as
docs/TEST_PROCEDURE.md's test bank, starting on H01, Part 1 equal to its saved
copy, transport stopped. Run by a Claude Code agent on the owner's PC (WSL2,
USB bridge on Windows) with the board check off (`MODWERK_BOARD=off`: the
module is not yet claimed), 307 s.

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks (`module:doctor --draft`) | passed; board claim not checked |
| 2 | Beside every other module | covered by step 1's compatibility line |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on H01, working = saved, saved once for the final reload |
| 7 | `device:test` | passed: trial in RAM, rolled back; selftest passed, longest frame 411 µs; 12 of 12 Part switches; inventory unchanged; crash test not run |
| 8 | Soak, 120 s | passed: 2,400 operations, 249 pattern changes (programs 112–115, channel 11), health median 12 ms, most 31 ms; back on H01, Part 1 reloaded, working = saved. Verdict "note": the CPU at 90 % or more for 1 s on busy H03, no fault logged |
| 9 | Cost on the unit (`device:price`, H01 playing) | passed: adds 0 to frame, CPU and both DSPs at rest; rolled back |
| 10 | Put back | passed: nothing to put back |
| 11 | Agent by hand | not run |
| 12 | Owner's stage | not run |

The trial's "refusals" climbed to 7,341 during the soak and stopped with its
polling: word 4 of the base's USB diagnostics, the tools' own traffic
(resonator's TESTING.md), not a module refusal.

What this run covers: the package installs, runs beside the base through Part
switches and a soak, costs nothing measurable, and rolls back cleanly. What it
does not: the twin had no SLICE MEM choice stored, so the base applied OFF and
`sm_key` / `sm_tick` returned at once. Remembering a slice and writing STRT
locks were not exercised on the unit by this build; the host gate covers them,
and build 1 (always on) did them on the unit on 2026-12-08.

Edge cases: none run by the procedure; the owner's stage 2 below covers the
setting and persistence.

### Stage 2: the owner at the unit, 2026-12-09

The same package (SHA-256 `5c2fe7bc…`) kept on the owner's MKII, OS 1.40C,
flashed published base `ddb56b72…` (0.8.5): installed at power-on from a card
set made with Modwerk's own `encodeCardSet` for that base, replacing the
earlier set (backed up first). Scratch project. The owner reported every check
as expected:

| Check | Expected | Result |
| --- | --- | --- |
| PROJ > MODWERK > MODULES after the power-on | lists `slice-mem` | as expected |
| PROJ > MODWERK > SETTINGS, untouched | SLICE MEM: OFF | as expected |
| OFF: track 1 in SLICES trig mode, play slice 5, GRID RECORDING, place a trig on step 3 | no slice lock | as expected |
| ON, the same steps | the new trig plays slice 5 | as expected |
| OFF again | a new trig gets no lock; the lock placed with ON stays | as expected |
| ON, then a power cycle | SETTINGS still shows ON, and the ON check still works | as expected |
| Project save, then reload | the slice locks are still there | as expected |

Not covered: a Part reload on its own, two tracks at once, slices past 16 on
the unit, MIDI and scenes while placing trigs, and the CPU price with ON while
placing trigs (`device:price` measured it at rest with OFF only). The results
are the owner's report; no log or photos were kept.

### Test procedure: slice-mem 0.1.0-experimental, 2026-12-11 (the release run)

Build: revision `5d18c35218fe` (upstream main, the draft unchanged since
#2892), package `slice-mem.mwrm` SHA-256
`5c2fe7bc57c8f49f6a697c91d098c4ee23c22712e6793099738f7cc9ef60bf5a`, built with
`sdk/runtime/loader/build.py package.c --subscribe ot_settings:sm_setting:50`
(m68k-elf GCC 16.2.0, binutils 2.47): the same bytes as the 2026-12-09 run
and as the published `public/octatrack-modules/slice-mem/0.1.0-experimental.mwrm`.
The developer's Octatrack MKII, OS 1.40C, RAM-booted on development twin
`a726d533` of base 0.8.6 (`build_core.py --dev` with the beta flags but the
controller rows and the stream channel); bank H laid out as the test bank,
H01, Part 1 equal to its saved copy, transport stopped. Run by a Claude Code
agent (WSL2, USB bridge on Windows): `npm run test:procedure -- slice-mem
--package PKG --no-emulator --price-base TEXT`, 310 s.

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks (`module:doctor --draft`) | passed |
| 2 | Beside every other module | covered by step 1's compatibility line |
| 3 | Name the build | passed (the package above) |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on H01, working = saved |
| 7 | `device:test` | passed: trial in RAM, rolled back |
| 8 | Soak, 120 s | passed; Part 1 on H01 reloaded, working = saved |
| 9 | Cost on the unit (`device:price`) | passed: -0.1 points of the frame interrupt at rest (setting OFF), written as 0 % into `resources.cpuPrice` and `evidence/cpu-price.json` |
| 10 | Put back | passed: nothing to put back |
| 11 | Agent by hand | below |
| 12 | Developer's stage | not run in this session |

#### Step 11, by hand (same package, 120 s RAM trials, each rolled back)

- PROJ > MODWERK > SETTINGS lists SLICE MEM; its window offers OFF and ON
  (`media/slice-mem-settings.png`, `media/slice-mem-choice.png`).
- SLICE MEM ON, track 1 (a sliced Static sample), SLICES trig mode, slice 6
  played, GRID RECORDING, PLAY; trig 15 pressed 21 times while playing,
  STOP, Part 2, PLAY, 21 more presses, STOP, Part 1. Holding trig 15 after an
  odd count showed STRT locked to SL6 (`media/slice-mem-lock.png`). The base's
  health before and after: no stall, crash or error, frames running; guard:
  frame at most 73.6 %, nothing skipped. The trial's verdict: no crash,
  stall, freeze or skipped track.
- An earlier trial pressed trig 3 once on H01 in GRID RECORDING without a
  readable result; H01's track 1 mask afterwards read `1551`, which may mean
  a trig left on steps 3 and 15. The developer was asked to check the
  pattern.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Many trigs placed one after another, steps 49-64, slice 64 | the 64-step scan and the highest STRT (126) | ot_emu, twin a726d533, an empty project the firmware made, trig mode and slice page poked | each new trig got STRT 0x7e, read back from the bank; emulator, not hardware |
| 42 presses while playing, a STOP and a Part change between | the tick writes into the playing pattern | on the unit, above | no fault; locks written (SL6) |
| SLICE MEM OFF on the same presses | OFF must write nothing | ot_emu | no lock written (steps 33-48 placed with OFF; key span 32,305 against 32,304 with ON) |
| Part reload on its own | the remembered slices live in RAM, the locks in the pattern | not run | not run |
| Slices past 16 on the unit | slice = page x 16 + key | not run on the unit (host gate and ot_emu only) | not run on the unit |
| Steps 33-64 on the unit | the scan's upper half | not run on the unit (host gate and ot_emu only) | not run on the unit |
| Keep, removal and a power cycle with the release package | install lifecycle | not run in this session (`device:qualify --keeps-ok` was not approved); the 2026-12-09 stage 2 kept this same package through a power cycle | not run on this run |

Tested on a unit: package 5c2fe7bc57c8, MKII OS 1.40C, test:procedure steps 6, 7, 8, 9, 10 and step 11 by hand; the developer's stage not yet.

## Stock flows

Not tested on a unit. By construction no key is taken and no stock code is
patched; the only writes are STRT locks on trigs placed in GRID RECORDING
after a slice was played.

## Performance

On the unit with the setting OFF (stage 1 above): 0 added to frame, CPU and
both DSPs at rest. With ON, `evidence/performance.json` (perf:audit, key-press
record, 2026-12-11): in ot_emu the dearest key-site span was 32,304
instructions a press (32,305 with OFF) and the dearest tick-site span 122,815,
the base's own periodic tick (122,811 with OFF); 42 presses while playing on
the unit, no hang. Before that, with ON, not measured; nothing was heard or seen to change
in the owner's stage 2. It runs in the UI task only: a few loads on a trig key press, and
a check of the held trig keys each UI tick (a 64-step scan only after trigs
were placed).
