# Turing testing

Work in progress (0.1.0-experimental). Nothing here qualifies a release yet. Keep firmware, dumps and build outputs
out of this folder.

## Host tests

`tests/host_test.c` (register, LCK, LEN, depth, scale snapping, bake preview): all pass (22 December 2026).

## Development builds, 22 December 2026

Built from branch `module/turing` (on upstream `0f5be3923`), linked with `link-image.mjs` on the plain development
base (core 0.7.1) and stock OS 1.74, Turing as the only module. Unit: paulsso's Analog Rytm MKII, flashed development
base DV01, test builds RAM-booted over USB.

| Build | Where | Observed |
| --- | --- | --- |
| TU03 | rytm-emu | Boots, no faults. LFO steps LFO, TURING, LFO. Loop cells, DST list, bake writes locks. |
| TU04 | unit | TURING page, DST list, LCK below 64 rewrites while playing, YES bakes (DST back to OFF). BD TUN locks in whole semitones; CH LEV bake matched the loop exactly at LCK 127, DEP +63. |
| TU06 | rytm-emu | All four values always on the page; FUNC + turn on C sets LCK 64 from 34 and from 104. |
| TU07 | unit | Plain trig keys on TURING go to stock (trigs, GRID RECORD) and leave the loop alone; FUNC + T16 flipped cell 16. |
| TU08 | rytm-emu | NO right after YES puts BD's TUN locks in A01 back byte for byte (steps 1-11 read), DST back to TUN; a bake over an earlier bake, then NO, gives the earlier bake back. |
| TU08 | unit | BD, DST SWD, pattern A01 empty of locks: YES locked SWD on all 16 steps, NO put all 16 steps back byte for byte (1408 bytes read), DST back to SWD, "UNDONE" shown. The header shows "K001:KIT 1" instead of "TURING" after a bake: stock does the same on every page (rytm-emu: FILTER and LFO show their name on entry, the kit name a few seconds later), so not a bug. paulsso on a clean track: the lock trigs the bake added stayed after NO (stock's lock trig maker does nothing with on 0). |
| TU09 | rytm-emu | Undo puts back each made step's trig flags as read before the bake. turing-undo and turing-bake pass. Lock trigs gone after NO: not yet seen on the unit. |
| TU09 | unit | Documentation captures (media/capture.json): page, list, BAKED, UNDONE. |
| TU09 | unit | paulsso, clean track: YES made lock trigs on the empty steps, NO removed them ("UNDONE"). Trig LEDs: paulsso saw the loop on the trig LEDs in GRID RECORD and outside it. |

## Source binding

`evidence.sourceSha256` is the SHA-256 of the JSON object mapping `build.json` and every file in `src/` (sorted) to its SHA-256. TU09 was built before a comment-only edit of `src/main.c`; relinking the edited source gives the same image (2a29bb27…).

## Package, 23 December 2026

Compiled in the pinned toolchain (`build-elemod-isolated.sh`, image `sha256:a3cec3b0…`) from commit 96f9207c8: `sdk/imports/packages/turing/turing-0.1.0-experimental-os1.74.elemod`, SHA-256 d691a9c5… (source tree 9ef35804…). Linked with `link-image.mjs --elemod` on the development base it gives TU09's image byte for byte (2a29bb27…), the build every unit result above from TU09 is about.

## Memory and load, 23 December 2026

- Memory: linked on the development base, the shared mod area's `ramSpare` drops from 3,688,044 to 3,678,596 bytes with TURING (9,448 bytes); fast SRAM unchanged (0).
- Audio load: the base's load reading over the link, window average of eight readings 2.5 s apart, pattern A01 playing, BD's DST on TUN. TU09: 52.05 % and 52.08 % in two runs. DV01, the same base without TURING, same project: 51.48 %. So about 0.6 % of the audio block. Window peaks 63.2 % to 64.8 % with and without.

Not tested yet: other track speeds, Turing beside Rytm modules other than Euclidean Accents, UI tick and drawing time. Live modulation is not possible yet:
it needs a base hook, requested from the owner on the board (23 December 2026).

## Test procedure, 0.1.0-experimental, package d691a9c5 (image 2a29bb27), 23 December 2026

`npm run test:procedure -- turing --package ~/modwerk-builds/turing/TU09-pkg.syx --link --emu DTBOOT`, 94 s. The image is
`sdk/imports/packages/turing/turing-0.1.0-experimental-os1.74.elemod` (d691a9c5…) linked on the development base, SHA-256
2a29bb27ca4b… (CRC afcf4a5b), the same image as TU09. Revision 3c36e735fcab, with this TESTING.md entry not yet committed.
Unit: paulsso's Analog Rytm MKII, OS 1.74, flash DV01, scratch project on pattern A01. Emulator results are not hardware
evidence; only what ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks (`module:doctor`) | host | passed |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet |
| 3 | Name the build | host | passed: 2a29bb27 |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal (`rytm_test.py emu`, cases/turing) | emulator | passed: turing-func-lck, turing-undo |
| 6 | Read the unit (`rytm_link.py ident`) | unit | passed: DV01, armed |
| 7 | Scripted unit pass (RAM boot, `rytm_test.py unit` cases/turing) | unit | passed: turing-func-lck, turing-undo |
| 8 | Soak | unit | not run: no soak for the Rytm yet |
| 9 | Cost on the unit | unit | by hand (above): audio load 52.05 % / 52.08 % with TURING, 51.48 % with the base alone, the same pattern |
| 10 | Put back | unit | passed: label DV01, RAM image afcf4a5b, transport stopped |
| 11 | Agent by hand | unit | done on TU09 (same image): every control by the README's steps, the four captures in media/ |
| 12 | Submitter's own stage | unit | paulsso, on TU07 to TU09: the workflow, the TURING page and the trig LEDs ("visually the turing page works", "lock trigs gone after NO"); a baked melody in a pad scale by ear (passed), a 64-step bake (passed), a power cycle with loops saved ("the baked loops are still there", "Turing settings persisted") |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| NO right after YES on a clean track | the bake adds lock trigs that stock's own call can't remove | TU09 on the unit by hand (paulsso); `turing-undo` on the unit and in rytm-emu | pass |
| YES over an earlier bake, then NO | undo must restore the earlier locks, not empty steps | `turing-undo` on the unit and in rytm-emu | pass |
| FUNC + knob C from below and above 64 | the snap must land on 64 from both sides | `turing-func-lck` on the unit (screens) and in rytm-emu | pass |
| Plain trig keys on the TURING page | the page must not take stock's step entry | TU07 on the unit by hand | pass |
| 64-step pattern | the bake writes the track's own length | paulsso, by hand on the unit (TU09) | pass, as reported: all 64 steps locked |
| Power cycle with loops saved | each loop lives in project storage | paulsso: project saved, power cycle, TU09 loaded again (TU09) | pass, as reported: baked locks, loops and DST, DEP, LCK, LEN came back |
| LOCK MEM FULL! | the bake must refuse and write nothing | over the link on pattern A02 (TU09): bakes of every DST on BD, SD, RS and CP until 71 rows, then CP's DST 16 | pass: 71 rows reached with CP's DST 15 (BAKED), DST 16 showed LOCK MEM FULL!, CP's 5,674 bytes of locks unchanged, DST kept |
| Beside Euclidean Accents 1.2.0 | shared pages, keys and storage | image TE01 (2044478f, CRC f2b9477f): both pinned packages on the development base, linked without a clash; paulsso by hand: a full track of trigs, EUC on with OR*, FUNC + EUC off, then a TURING bake on the same track, switching between both pages | pass, as reported: accents on euclid hits ("very subtle even with accent set to 127"), kept after the lock-in and after the TURING bake, the bake plays as expected, no oddities on either page |

Tested on a unit: package 2a29bb27ca4b (image of d691a9c5), Analog Rytm MKII OS 1.74, test:procedure steps 6, 7, 10; the developer's stage: workflow, screens, a baked melody in a pad scale by ear, a 64-step bake and a power cycle with loops saved, as reported by paulsso.
Edge cases: the table above.

## The published package, speeds, other modules and a soak (run by the agent, 29 and 30 December 2026)

No code changed: these are the published 0.1.0-experimental package's results. The package is the one the library serves, `vendor/elekloader/catalog/turing-0.1.0-experimental-os1.74.elemod` (d691a9c5…, main at 1addb0f05). It was linked on the voices development base f88f4a32 and RAM-booted on paulsso's MKII (OS 1.74, flash DV01, his scratch project, pattern A01). The rig ran everything with nobody at the unit; nobody listened.

- **TM01**, TURING alone (sha256 0e9a1e11…, CRC 612a355a): `turing-undo`, `turing-func-lck` and the new `turing-speed-alone` pass.
  - `turing-speed-alone`: with a frozen loop (LCK 64), the pattern plays 4 s at 3/2X and 4 s at 3/4X. Each bake then writes the same locks as at 1X, and NO puts them back.
- **TM02**, TURING with Track Swing 0.4.3, Euclidean Accents 1.2.0, Dice Lock 0.1.0, Velocity Humanise 1.2.0, Quick Fill Trig Condition 0.2.0, LFO RND 1.2.0, Loop Sync 0.2.0 and Light Taps 0.1.0 (sha256 f70b2fe9…, CRC 0f9f6ddf): the eight linked without a clash.
  - `turing-beside-pages`, `turing-undo-beside`, `turing-func-lck-beside` and `turing-speed-beside` pass.
  - Dice Lock's `dice-lock-hold-undo` and `dice-lock-two-params` pass.
  - With LFO RND installed both modules add a page behind LFO, and the LFO key steps LFO, LFO RND, TURING, LFO. The README now says so.
- **Soak on TM02**, 20 minutes playing pattern A01: TURING on BD, SD and CH with DST TUN, DEP +63 and LCK turned down by 40 (from 64 on BD), so the loops kept changing. Every 20 s the link was read; every 2 minutes a YES and a NO ran on BD while it played.
  - 58 readings, none failed. Audio load 46.6 % mean and 46.7 % at most, window peak 56.2 % at most.
  - 10 bakes wrote locks, and 10 undos put BD's locks back exactly. BD's locks were as before at the end.
  - No new incident in the base's diagnostics log. The script is outside the repository (`~/modwerk-builds/turing-main/soak.py`).
- **Fixed in the release cases** (`sdk/machines/analog-rytm-mkii/tools/cases/turing/`): they failed on a second run, not because of TURING.
  - `turing-undo` picked DST by turning the knob from wherever the last run had left it. It now takes TUN from the top of the list.
  - Both cases opened TURING by pressing LFO twice from wherever they were, but the LFO key reopens the page it showed last. They now start from the TRIG page.

| Edge case | Result |
| --- | --- |
| Track speeds 3/2X and 3/4X | pass (frozen loop: the same bake as at 1X) |
| Beside LFO RND, which also adds a page behind LFO | pass: LFO, LFO RND, TURING in turn |
| Beside Dice Lock, Track Swing and five other sequencing modules | pass (TURING's and Dice Lock's cases) |
| Bake and undo while the pattern plays, 20 minutes | pass, 10 of 10 |

Not tested: the UI tick and drawing time (no tool reads them), live recording at other speeds, Dice Lock and TURING on the same parameter (a documented limitation), anything by ear.
