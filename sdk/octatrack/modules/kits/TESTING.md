# Kits testing

## Kits 0.1.3-experimental after the code inspection, 23 to 26 December 2026

The whole of `kits.s` was read before the release. Package SHA-256 prefix `5e7e0b17` replaces `8fef8e47`; the sections below are
about `8fef8e47` and earlier. It is kept on the developer's MKII, checked there by hand and its CPU use read (below). **Not tried on an MKI unit.** The other results are from the emulator: MKII panel, base 0.8.11 with the FX page fix
(`188dfd82`) and nine other modules in the silent emulator; the runs with sound on a development build of base 0.8.10, with
Arr Rows, Mute Modes, Smart Reload and Songbook.

| Case | `8fef8e47` | `5e7e0b17` |
| --- | --- | --- |
| Two patterns of a bank share a Kit, one is edited, other Kits are played in between, then the second pattern | Fail. The second plays the Kit as saved | Pass. Both play the edit |
| Clear a Kit, paste on it, visit a pattern that uses it, undo the paste | Fail. That pattern's Part is left nearly empty | Pass. The Part keeps playing |
| RELOAD PROJECT, kits.strd whole | Pass | Pass. The saved Kits are back |
| RELOAD PROJECT, one byte of kits.strd damaged | Fail. Neither the saved nor the current Kits are left | Pass. The current Kits stay, KITS FILE ERROR shows when the project is loaded |
| The same, kits.strd cut short, or missing | Not run | Pass. The current Kits stay |
| Power off after each of these reloads | Pass, with what the reload left | Pass. Library and patterns the same |
| Six patterns, six Kits with unsaved edits, switched stopped, playing, edited while playing, stopped | Not run | Pass. Every working Part compared byte by byte; one byte that differed was the test script's own knob turn, repeated on purpose |
| Arrangement row D02 to D03, then arranger off, stopped and playing | Not run | Pass. The Parts change only in the scenes the rows set |

Repeated on this package from the tables below, 24 December 2026, all with every pattern and slot on its Kit after the start: a Kit
moved and power off before the write (the move is lost, nothing else), after the write (kept), and between the file and
the battery-RAM copy (kept); the newest log damaged or cut short (the older one is used).

**Test procedure**, `npm run test:procedure -- kits --no-unit`, 24 December 2026, on merged main: steps 1 to 4 passed. Step 5 was not
run: its scripted pass switches stock Parts, which a timed trial leaves off (see below). Steps 6 to 10 wait for a unit.
Cost in the emulator, executed instructions, measured again on 26 December: a Kit loaded with YES 58,560, the write after a move 795,133, the UI tick at rest 9, SAVE PROJECT with a changed library 52,507,180.

25 December 2026, the same package beside the same nine modules on a private build of base 0.8.11 (`cf0e6ea6`), silent emulator:
the install, the shared Kit's edits, the undone paste, the damaged kits.strd, and power off after a written move and
between the file and the battery-RAM copy passed again. The base's memory reservation at power-up was not tested here with a full sample pool.

**By hand on the developer's MKII**, 25 December 2026: `5e7e0b17` kept with ten other modules on a private build of base 0.8.11 (`cf0e6ea6`), as the developer reported:

| Check | Result |
| --- | --- |
| Cold start | All eleven modules came up, no error window |
| Two patterns of one bank on one Kit, a knob turned on the first | The edit sounds on the second |
| A Kit moved with CUE+RIGHT and back with CUE+LEFT | The pattern sounds as before |
| An arrangement playing for a couple of minutes | No problem noticed: Parts and sound did not change by themselves |
| PART, stopped | Opens the Kit list |
| A Kit edited, the Songbook book changed at once, SYNC TO CARD, power off and on | The edit was kept |

Power-offs right after a move and without SYNC TO CARD were done by hand on `8fef8e47` only, and in the emulator on this package.
`test:procedure` was not run on the unit: a timed trial leaves Kits waiting, so its unit steps would measure nothing.

**CPU on the developer's MKII**, 26 December 2026: package `5e7e0b17` beside nine other modules, a private development build of base
0.8.11 (`8d7eda73`) in RAM, one eight-track pattern playing at 70 BPM, three readings of 8 s each. Without Kits means a timed removal.

| | CPU meter, mean | Frame interrupt | Longest frame |
| --- | --- | --- | --- |
| With Kits | 61.6, 62.4, 62.8 % | 53.4, 45.3, 44.9 % | 91.2, 85.6, 85.3 % |
| Without Kits | 62.8, 61.7, 61.7 % | 45.8, 45.3, 45.5 % | 85.7, 87.1, 87.4 % |

No measurable cost while playing, and no skipped track. The first reading with Kits (53.4 and 91.2 %) was the first play of the run and did not come back; its cause is not known. Loading and moving
Kits and the card writes were not measured. The Kits, their patterns and the edits in memory were the same before and after.

By code only: KITS FILE ERROR when the card fails between the check of kits.strd and its second reading.

## Kits 0.1.3-experimental: Kits' own small card write, emulator only, 22 December 2026

**What changed.** The automatic SYNC TO CARD of 0.1.2 is gone. After 300 quiet UI ticks with a changed Kit or pool entry,
`kits_tick` posts a card job of Kits' own (stock's job type 15, detoured at 0x40085a18; any other record goes on to
stock). It writes the tables and only the records changed since kits.work to kitslog1/2.work in turn, with CRCs and the
number and CRC of the kits.work they add to. The battery-RAM copy names Kits as the card's files number them, and its sum
holds the order's number. DUPLICATE KIT refuses a cleared Kit. SAVE TO NEW writes the library to the new folder.

**Build.** Package SHA-256 `7fb442909a202e0b294323388d9a330f0a38e60ae5116aa5725ee67e946678e6`, ot_emu, MKI panel, base
0.8.6 RAM twin, a project with 64 Kits, Kits restored from the card's saved set at boot.

**How.** A power-off is a new emulator started from the card and the battery RAM (CS1) as they were at that moment. The
base's stall counters in CS1 were cleared between boots: the emulator's DSP stalls at each boot, and the base stops
restoring modules after repeated stalls. Each case read the whole library from memory before and after, and compared the
Kit (name and record CRC) of all 256 patterns and 64 Part slots.

| Case | Result |
| --- | --- |
| DUPLICATE KIT on 013 of 64, then 9 s quiet | Pass. 52 records, a 330 KB log; kits.work not rewritten |
| Move a Kit, power off before the write | Pass. The old order, every pattern and slot on its Kit |
| Move, write, power off | Pass. The new order, library and references identical |
| Power off between the log and the battery-RAM copy | Pass. The log's own tables are used |
| Newest log damaged, or cut short | Pass. The older log is used, every pattern and slot on its Kit |
| Move, SYNC TO CARD, power off with old logs on the card (`fc253c6c`, the build before the SAVE TO NEW fix) | Pass. The old logs are ignored |
| SAVE KIT, RENAME KIT, clear in the list, power off | Pass |
| DUPLICATE KIT on a cleared Kit | Pass. NO KIT ON PATTERN, the library byte for byte unchanged |
| SAVE, move, write, RELOAD PROJECT, power off | Pass. The saved library, before and after the power-off |
| SAVE TO NEW with no other change, power off | Pass. The library is in the new folder (stock's FILE NOT FOUND there is the test card's missing samples: the same without Kits) |

**UNDO KIT in Part Edit**, package SHA-256 prefix `1e26e91b`, the same setup: the list starts at Kit 001 with no UNDO
KIT row; Part Edit shows five rows before a load and UNDO KIT as the sixth after one; UNDO KIT brought back the pattern's
Kit, also after a move had changed the numbers, and was offered again as a redo; a pattern with no load showed five rows,
and going back showed six. On this build the move cases with a power-off (before, after and inside the write) passed
again, and so did every other row of the table.

**More cases on `1e26e91b`**, the same setup unless named:

| Case | Result |
| --- | --- |
| UNDO KIT after RELOAD KIT, pattern copy and paste, SAVE PROJECT, RELOAD PROJECT | Pass. RELOAD KIT and SAVE PROJECT keep it, a paste clears that pattern's, RELOAD PROJECT clears all |
| DUPLICATE KIT on Kit 255 | Pass. NO EMPTY KIT, the library byte for byte unchanged |
| Five patterns with five edited Kits, power off | Pass. The Kit set aside came back with its edit when its pattern was picked |
| Card with 40 KB free: move, wait, power off | Every pattern and slot keeps its Kit, the move is lost. This build said nothing about it: see KITS NOT SAVED below |
| FUNC+MIDI while Kits starts | Pass. KITS LOADING, then the list opens |
| MKII panel, base 0.8.11 with the FX page fix of repeat98/modwerk#3125 (`188dfd82`) in RAM, with Arr Rows, Bus Comp, Defrost, Mute Modes, Play Modes, Push Pull, Sidechain Comp, Smart Reload and Songbook | Pass. List, Part Edit, load, UNDO KIT, move; nothing written while playing, written after the stop; the library identical after a power-off |

**KITS NOT SAVED**, package SHA-256 prefix `8fef8e47`, the same setup, the card filled to 40 KB free:

| Case | Result |
| --- | --- |
| A move, then 9 s quiet | Pass. Stock's message window: KITS NOT SAVED, 'CARD FULL', KEPT UNTIL POWER OFF. YES and NO close it |
| Left alone after it closes; another change | Pass. It does not come back by itself; the next failed write opens it again |
| SAVE PROJECT, where two Kits files fail | Pass. kits.work is written and the window opens once |
| Power off, room made on the card, a move | Pass. Patterns, slots and library as before the power-off; the move is written, no window |

Every case of the two tables above ran again on this build and passed. By code only: the window waits while the sequencer
plays, and an error at the close of a file counts as a failed write (it was ignored before).

**Songbook 0.2.5 beside Kits** (both post the card task's job 15), the same package, the ten-module set on the MKII panel,
base `188dfd82`: an arrangement edited, a Kit moved, then another book opened while Kits' write was due, once at once and once as
the 5 s ran out. Pass. The edited arrangement, Songbook's book and the Kits log were each written; after a power-off the
book opened as left, and the arrangement files and the whole library were the same.

**Cost**, package `8fef8e47`, executed ColdFire instructions in the emulator (not chip cycles; `evidence/performance.json`,
`npm run perf:audit -- check`):

| Event | Instructions |
|---|---|
| A Kit loaded with YES | 57,878 |
| The changes log, about 32 KB, five seconds after a move (card task) | 1,265,646 |
| SAVE PROJECT with a changed library: both files whole, inside stock's SAVING PROJECT window (card task) | 52,326,278, over the 26,600,000 key-press budget |
| UI tick at rest | 7 |
| 20 cycles of PLAY, two loads and a move, STOP | no hang, no card error, all 64 Kits there |

This package has 15,211 bytes of code, 408 of data and 40,532 of bss. Cost and card time on the unit: not measured.

**Test procedure**, `npm run test:procedure -- kits --no-unit`, package `8fef8e47`, 22 December 2026:

| Step | Result |
|---|---|
| 1. Software checks, 2. compatibility, 3. build, 4. DSP cost model | Passed |
| 5. Emulator rehearsal, development twin `d324c269` of this branch's base | Stopped in the scripted pass: `Part 2 did not become active`. A timed trial leaves Kits waiting and stock Part switching off (README), and the pass switches stock Parts. The trial rolled back, no fault logged |
| 6 to 10 on a unit | Not run: step 7 is the same scripted pass, and a timed trial does not run Kits' own code |
| 11 and 12 | By hand, below and in the emulator tables above |

**On a unit, by hand** (reported by the developer, 22 December 2026): MKII, base 0.8.10 (`6627789e`), package SHA-256
prefix `8fef8e47`, kept with Arr Rows, Bus Comp, Defrost, Mute Modes, Play Modes, Push Pull, Sidechain Comp, Smart Reload
and Songbook, a copy of a project.

| Step | Reported |
| --- | --- |
| PART opens the list on the current Kit, YES loads | Works |
| FUNC+PART: five actions, no UNDO KIT before a load | Works |
| UNDO KIT after a load, not on another pattern | Works |
| Songbook 0.2.5 beside Kits: a Kit moved, another book opened and an arrangement chosen at once, about 10 s, power off | Works: the Kit order, the book and the arrangements came back |
| Five Kits on five patterns of one bank, an unsaved edit on each (the fifth sets one aside), stopped about 10 s, power off | Works: all five edits came back |
| CUE+LEFT/RIGHT moves a Kit, the patterns sound as before | Works |
| A move, about 10 s stopped, power off and on | The new order is kept |
| A move, power off before 5 s | The move is lost, the rest seemed in place |
| Playing across patterns with different Kits, and the write after a stop | No clicks, gaps or wrong sound noticed |

**Not tested:** an MKI unit; card errors other than a full card; the time a write takes on a unit, measured; a change to a Kit inside a running write (the emulator's
card finishes a write in under 1 ms, so no key lands in it); sound.

## Kits 0.1.3-experimental, earlier builds, 15 and 20 December 2026

**What changed.** One Kit list (PART; MKI FUNC+MIDI) with no title flash; FUNC+BANK in it opens the Part Edit window on
the MKI; SAVE KIT saves at once, SAVE AS NEW, DUPLICATE KIT and CUE+LEFT/RIGHT moves are new; the automatic SYNC TO CARD
of 0.1.2 is removed (developer's decision, 15 December: stock Parts have none either). `kits_tick` now only shows a
deferred PART notice. On 20 December the owner's 0.1.2 startup fix (KITS WAITING / LOADING / NO RAM / FILE ERROR, READY
after staging) was carried over from main's Kits folder.

**Emulator, MKI panel** (ot_emu, base 0.8.6 RAM twin from the offline kit, card tree TESTSET; package SHA-256 prefix
`eb58a148`, the same screens as the 15 December build): the list opens with no flash; FUNC+BANK opens Part Edit with five
rows; SAVE KIT shows KIT SAVED; SAVE AS NEW opens the name editor on the current name and saves into Kit 065, which the
pattern plays; DUPLICATE KIT on 003 made 004 a copy and moved 004 to 005, the status stayed 003; RELOAD KIT shows KIT
RELOADED; RENAME KIT opens the editor; FUNC+BANK in the name editor cancels; CUE+LEFT/RIGHT swap Kits with the cursor
and the pattern's status following; LEFT without CUE changes nothing. Reference remapping was read from the screens,
not from memory peeks.

These builds had no write of their own: found by reading, a move or duplicate followed by a power-off would have applied
the battery RAM's new Kit numbers to the card's old library. The build above replaces them.

## Kits 0.1.2-experimental, PART at startup, 19 December 2026

**Reproduction.** The base can announce MODULES LOADED before Kits has read the library.
PART then opened the four stock Parts and left them open after the pattern's Kit was ready.
This happened with both 0.1.1 `c1cb63e5` and the earlier 0.1.2 draft `206aea06`.

**Build.** The private build and `npm run octatrack:module-packages` agreed byte for byte.
SHA-256 `3e2613e23a183e597638000a5dc4accc90de4ecd49b288c722a07c4f5bad2ea6`.
The package has 12,336 bytes of code and data with alignment, 38,984 bytes of bss,
380 relocations, 17 hooks and the same 15 stock sites. The package rebuild check passed.
`modules:compat` reported no problems across 85 modules. The DSP cycle scan passed.
It gives no timing figure for this ColdFire code.

**How to repeat.** Boot OS 1.40C, Modwerk base 0.8.8 (`577e1747`, MAIN `3980da50`) in
ot_emu with a disposable project, retained battery RAM and a saved set on a writable
copy of the card. Use a valid v1 kits.work. Restore the set at boot without an extra
LOAD PROJECT. A USB trial alone misses this path. These runs restored 14 modules.
Keep playback stopped. Check both the screen and the menu state, since a notice
can cover an open window. Use frame interrupts for the timing check. For the separate
screen checks, leave them off to avoid the emulator's repeated DSP warning.
Live DSP and audio were off throughout.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Early PART | A stock selector can survive the read | MKII, press as MODULES LOADED appears, release, wait and press again without NO | Pass. KITS LOADING, neither selector opened, then LOAD KIT |
| Early FUNC+PART | Part Edit could show the wrong actions | MKII, same sequence with FUNC held | Pass. KITS LOADING, then the Kit actions |
| Early FUNC+MIDI | The MKI shares the PART handler | MKI panel in the emulator during the read, repeat after the read | Pass. KITS LOADING, then LOAD KIT |
| First press after the read | An unnecessary delay could swallow a valid key | MKII, wait for READY before the first PART | Pass. LOAD KIT opened directly |
| Sample memory refused | Waiting indefinitely would lock out stock Parts | Simulate 330 free pages at allocation, return them after the refusal, press PART | Pass. KITS NO RAM over the stock selector |
| Library refused | A damaged library must stay intact | Change one payload byte on a copy, boot, press PART | Pass. KITS FILE ERROR over stock Parts, one bad file, NOWRITE set, file unchanged |
| Before the base decides on a loan | A queued install must stay distinct from a refusal | MKII, Kits first in the set, PART before the 331 pages were granted | Pass. KITS WAITING with stock Parts closed, then LOAD KIT on the next press after startup |
| Hardware restart and timing | The emulator cannot establish physical boot timing | MKII with this exact package in the saved set | Not run. The unit runs a release base and a rollback-only trial cannot test a retained install |

On the MKII frame run, READY was clear at tick 510. At 517, stock's Part window
at `0x460d1060` was open on the old draft and closed on this build. At 541 both
were ready. The old selector was still open at 673. On the new build the next
PART opened LOAD KIT by tick 627. The project name and the 16 Bank A patterns
stayed the same. All 53 files in each test project matched the staged input,
including the deliberately damaged file in the refusal case. These short checks
do not establish persistence after idle sync. No project switch or pattern loss
was reproduced.

With Kits first in the set, the request for 331 pages was pending at tick 350.
The loan arrived by tick 372, READY by 420 and the next press opened LOAD KIT
by tick 833. Stock Parts stayed closed.

**Second project path.** Start a disposable SECOND project with TEMPLATE's
cached Kit state in battery RAM, then repeat on a fresh copy without that cache.
Both runs loaded SECOND. After idle sync, bank01.work, project.work and kits.work
differed from the staged files, but all 53 files matched between the two runs.
The 256 assignments and all Kit records matched the staged library in both runs.
Only the resident slot map and checksum changed in kits.work.

**Shared edits, 20 December 2026.** On a disposable template without kits.work,
load Kit 1 on A02, then on A01. Check both name the same working Part slot.
Turn T1 SRC A three steps on A01. Switch to A02, check the working Part still
has the edit, load Kit 2 with PART and YES, then return to A01. In the MKII
emulator on 0.8.8, both 0.1.1 `c1cb63e5` and 0.1.2 `3e2613e2` still assigned
Kit 1 to A01, but its 6,322 working Part bytes matched the unedited original.
No restart was needed. Repeat on 0.1.2 using FUNC+PART and SAVE KIT on A01
after the edit, confirming the same Kit and name. A01 then matched the edited
Part byte for byte. This manual LOAD KIT issue remains open.

**Idle sync and restart, 20 December.** Start on a copy of the card with
A01 through A05 already assigned to Kits 1 through 5. Turn T1 SRC A by a
different amount on each pattern and record each 6,322-byte working Part.
Let idle sync finish and start a fresh emulator with the resulting card.
All five working Parts matched on return. Repeat on A01 through A08, first
with the 14-module set and then with Kits alone. All eight edits came back
in both runs. Both checksums in `kitsedit.work` passed and its four pooled
Parts, for Kits 1, 2, 4 and 6, matched their edited copies byte for byte.

**Qualification, 20 December.** The owner approved this exact source
(`e9c4fe7c47141ba44fde92d88645d5d2b9a343d9d17fefdad504d587ca9838a5`)
with the SAVE KIT warning and waived `chip-worst-case-cycles` and
`current-build-hardware`. There is no worst-case event timing, stock
comparison, stress measurement or physical test for this package.
The earlier hardware and gallery records below refer to older builds.

**USB trial, 0.8.8 development twin `0710d272`.** The default cardless
rehearsal passed steps 1–4 and failed step 5 on `part2 part1`. Its stock
PART+RIGHT shortcut expects Part 2 to become active. Kits intercepts that
key while it waits for sample memory. The stock RELOAD step backed out
without selecting a row. The trial rolled back with no fault logged.

The documented `--emulator-socket` form of `test:procedure -- kits --no-unit`
passed steps 1–5 on the same package and twin, including a 20-second USB
trial and rollback. In a separate emulator session, switching to stock
Part 2 and back worked before the trial and after rollback. During the
trial PART showed KITS WAITING and PART+RIGHT left Part 1 selected. The
inventory and working and saved Part snapshots matched after rollback.
The stock Part-switch sequence remains inapplicable during the trial.
The saved-set checks above exercised Kits on the release base with a card.

## Kits 0.1.2-experimental on 18 December 2026

The original 0.1.1 failure and the earlier MKII checks are recorded below. This pass used no hardware.
The step 9 measurement mentioned in evidence/performance.json remains planned. There is no timing result for 0.1.2.
The package from `177a6db7816f` with `ff17d131c` merged locally matched the fresh build byte for byte.
Both had SHA-256 `206aea063a0ac2228e9bc69b181fe8f98679409b700e9db36b76a13c585a557b`.

We ran `npm run test:procedure -- kits --no-unit --emulator <ot_emu> --twin <build>`
with `--package public/octatrack-modules/kits/0.1.2-experimental.mwrm` on the 0.8.6 twin
`3478d4b5` (125 s) and a fresh build on the 0.8.7 twin `04ff9c35` (116 s).

| Step | Result on both runs |
| --- | --- |
| 1. Software checks | Passed module:doctor under the existing version and source approval. |
| 2. Compatibility | Passed modules:compat. |
| 3. Package | Same hash above for the committed package and rebuild. |
| 4. DSP cost model | Cycle scan passed. No chip timing measurement for Kits. |
| 5. Emulator | Trial rolled back. Inventory unchanged. Part 1 on A01 matched its saved copy. |
| 6–10. Hardware checks | Not run. No unit read, scripted unit pass, soak, device:price or restore. |
| 11–12. Hands-on checks | Pending on a unit, including timing and playing beside other modules. |

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Five edited Kits in four Part slots, then project change | The fifth edit used to disappear | MKII, 0.8.5 twin, pool build `d8fae968` | pass |
| SAVE PROJECT, change all five and RELOAD PROJECT | The stored pool must replace newer edits | Same MKII and pool build | pass |
| Rename and five edits, stop for 5 s, then power cycle | Unwritten names and pooled edits could disappear | MKII, `206aea06`, 0.8.5 twin then flashed 0.8.4 on restart | pass |
| Clear twice, then repeat with a stock copy and paste between clears | An immediate undo must work without restoring another pattern | Emulator with undo build `84f4c5c8`, A04 and A03 | pass |
| Paste twice with a stock clear between pastes | Another pattern can replace the undo data | Same emulator, A03 and A06 | pass |
| Trial, playback, Part change, reload and rollback | Automatic sync could interfere with playback or leave changes behind | Emulator, `206aea06` on 0.8.6 and 0.8.7 twins, inventory and A01 Part 1 checked | pass |
| Project change and SAVE then RELOAD on the final package | The earlier pool build had no idle sync | MKII with `206aea06` | not run: no Octatrack connected for this pass |
| Repeat across banks, after track edits or with a held trig | The undo target includes the bank and depends on key order | MKII with two banks | not run: needs a test project on a unit |
| Old projects, SAVE TO NEW, several pooled entries, full card | Missing or refused pool files must leave other Kits intact | Disposable project and card | not run: no unit for this pass |
| Armed recorder, other menus, busy module sets and MKI keys | Idle sync could interrupt other controls | Unit soak, gestures and cost measurement | not run: no Octatrack connected |

## Kits 0.1.2-experimental: the edit pool kept with the project, and Kits' files written without a project job, owner's MKII, 7 December 2026

**What was wrong (0.1.1 and octabam's module).** When all four Part slots of a bank hold unsaved edits and a fifth Kit
plays, Kits moves one slot's edits into its edit pool and brings them back when that Kit plays again. The pool lived
in RAM only and `kinit` emptied it at every project load, power-up, new project and install, so those edits were lost
without a message (#2605, reported in #2439).

**Fix.** The pool is written to `kitsedit.work` in the project folder (header with two CRC-32s, the 64 entry keys, the
64 records: 405,712 bytes) by `write_if_dirty` when it changed, beside `kits.work`; `read_project` reads it back after
a good `kits.work`. SAVE PROJECT writes it and copies it to `kitsedit.strd`; RELOAD PROJECT copies that back and reads
it (no `kitsedit.strd`: an empty pool, written). A missing or refused file leaves the pool empty. `kits.work` is
unchanged.

**Second cause, found from a tester's report (Kit names gone after a power-off unless the project was saved).** Stock
runs its bank writer (`0x400917c8`, after which Kits writes its files) only from project jobs: its five calls are in
the project task (`0x40084dc2`, `0x4008505c`, `0x400851e0`, `0x40085534`, and `0x40091a9c` inside `0x400919e4`, called
only from `0x40084xxx`). So a SAVE KIT, a rename, a LOAD KIT or a pool change stayed in RAM until the next CHANGE, SAVE
or SYNC TO CARD, and a power-off lost it; the slots' sound came back from battery RAM, the library's names and saved
Kits did not. Fix: `kits_tick` (module_tick) posts stock's SYNC TO CARD job (`0x40022cd4(0)`, as Songbook does) once
the files are behind, the transport is stopped (`0x800065b8`), no message (`0x460d1e70`) or Kits list (`M_OBJ`) is open
and 300 UI ticks (5 s) passed without a key (`kits_key`, module_key, passes every key) or a turn (`kits_level`); it
closes the job's NOW SAFE TO EJECT! (`0x40056bec`) when it opens. A first build that waited 2 s from the change alone
posted the job between two scripted pattern changes and the second PATTERN press was lost under SYNCING PROJECT: hence
the key and turn count.

**Build.** Base twin `17abd3e0…` (development twin of base 0.8.5, booted from RAM; the flashed base `34fe3dd9…`, 0.8.4,
stays in flash) on the owner's MKII, OS 1.40C, project LIVE/Dev17, bank C, transport stopped unless named. Kits
0.1.1 `c1cb63e5…` kept for the reproduction; `d8fae968…` (the pool file, no tick) for the project-load and
SAVE/RELOAD runs; this release's build `206aea06…` (`npm run module:dev -- kits --build-only`, source as this commit)
for the write and power-cycle runs. Agent's runs, read over USB (`mem`, `png`); the power cycle by the owner.

Reproduction on 0.1.1, before the fix:

| Step | Result |
| --- | --- |
| C04 (Kit 009) with new T5 trigs and a T1 pitch edit, PTN+FUNC+RIGHT | C05 is an exact copy of C04 but its Part byte; plays the new Kit 065 |
| More trigs and a pitch edit on C05, then C04, C05, C04 | every trig and both unsaved edits unchanged |
| The same from C05 to C06 while playing | the same |
| Five Kits with unsaved edits in bank C (C04, C05, C06, C08, C09), the fifth played | one slot's edits went to the pool and came back byte for byte when its Kit played again |
| PROJECT > CHANGE > Dev17 (the same project) with C05's edits in the pool | the four slots' edits, all trigs and Part bytes kept; **C05 came back as its saved Kit (T1 pitch 0x3d instead of 0x4f)** |

With this build:

| Step | Result |
| --- | --- |
| Unsaved T1 pitch edits on C09, C04, C05, C06, then C08 (C09's edits to the pool), PROJECT > CHANGE > Dev17 | all five Kits' working Parts equal the edited ones byte for byte, C09's from the pool included; trigs unchanged |
| New edits (C09's in the pool), PROJECT > SAVE, new edits on all five (C09's in the pool), PROJECT > RELOAD | all five equal the state at SAVE, byte for byte, C09's pooled edit included; trigs unchanged |
| `206aea06`: RENAME KIT on C04's Kit (ONE to ONE1), YES, hands off | KIT RENAMED, then SYNCING PROJECT for about a second about 5 s after the last key; NOW SAFE TO EJECT! never showed |
| `206aea06`: new edits on five Kits, C09 played last (C06's edits to the pool), hands off | SYNCING PROJECT about 5 s after the last key, then the pattern screen |
| Owner's power cycle; the flashed base 0.8.4 `34fe3dd9…` restored Kits; then the twin booted from RAM | C04's Kit reads `009 ONE1`; all five Kits' working Parts equal the edited ones byte for byte, C06's from the pool included; trigs unchanged |

The emulator (`ot_emu`, a base 0.8 twin, card project MODWERK/DRUMS) showed the same PTN+FUNC+RIGHT result: the copy
equals the source but its Part byte.

Not tested: a project saved before 0.1.2 reloaded, SAVE TO NEW, a full card (write refused: the pool stays in RAM and
`CNT_IOERR` counts it), the MKI, a pool with more than one entry across a load, the write while another module's
window or a stock menu is open (only stock's message box and Kits' lists hold it back), the write right after STOP
while a recorder is armed.

## Kits 0.1.2-experimental: the stale PTN+FUNC+TRIG undo, emulator only, 30 November 2026

**What was wrong (0.1.1 and octabam's module).** A PTN+FUNC+TRIG paste or clear repeated on the same pattern is an
undo: Kits writes stock's undo buffer (`0x460bf218`) back into the pattern. Kits remembered only the op and the pattern
of its last paste or clear, never that stock had refilled that buffer since. In OS 1.40C about two dozen routines
between `0x40026768` and `0x4002c166` write stock's undo record (`0x460c80f0`, `0x460c80f4`, `0x460c80f8`) and fill
the buffer: the pattern paste and clear through `0x40026ef0` (Kits' `kits_psnap` site), the others not through it.
So a stock pattern paste or clear (or another edit with an undo) between two Kits
ops made the "undo" write another pattern's bytes, its Part byte included, into the target. A bank change between
the two ops would do the same (the target was the pattern number only); not reproduced, see below.

**The fix.** After its snapshot Kits keeps the CRC-32 of the undo buffer (its own `crc32`) and the target as
bank * 16 + pattern; a repeat undoes only when op, bank, pattern and CRC still match, else it pastes or clears again.
The pattern copy (`kits_pcopy`, stock's and Kits' own) forgets the pending undo, as stock's copy clears its own undo
record. A pattern trig pressed with PTN but without FUNC forgets PTN+FUNC+TRIG's target. Cost: two CRCs over 36,568
bytes per paste or clear on the UI task (estimated 1 to 3 ms each, not measured).

A first attempt that used stock's own undo check (`0x4002ba2c`, the repeat-is-undo of stock's FUNC+STOP and FUNC+PLAY)
was discarded: Kits' clear (eight `0x40039df4` track clears) leaves stock's undo record zeroed, so the control below
failed with it (run5 in the local log).

**Build.** Source `fix/kits-stale-undo` on `main` `d5f759a98`. `npm run module:dev -- kits --build-only`: package
`84f4c5c89a98dce4…`, 11,340 bytes of code and data, 38,968 of bss, 319 relocations, 15 hooks, 15 stock-code sites.
Before: Kits 0.1.1 `c1cb63e5…`.

**Emulator (`ot_emu --frame`, not hardware).** A development twin of base `724dba4cc` (`build_core.py` with the beta
flags and `--dev`, MAIN `276500fc…`), the TEMPLATE project, Kits installed alone with `device try --accept`. Bank A's
patterns 1-8 given trigs on tracks 1-4 (pattern n: steps 1-16 as `nnnn`), patterns 9-16 empty; each check read the
bank's 16 patterns, their Part bytes and Kits' state over the emulator's `peek`. Transport stopped.

| Case | Steps | 0.1.1 `c1cb63e5` (30 Nov, run3) | 0.1.2 `84f4c5c8` (30 Nov, run6) |
| --- | --- | --- | --- |
| Clear | Kits clear A03; stock copy A05, paste A12; Kits clear A03 again | the undo ran and wrote A12's pre-paste snapshot into A03 (empty, so A03 stayed empty) | no undo: A03 cleared again, A12 untouched; the copy forgot the pending undo |
| Paste | copy A01, Kits paste onto A03; stock clear A06; Kits paste onto A03 again | A03 got A06's trigs and A06's Part byte (Part 3) | no undo (the buffer's CRC had changed): A03 got A01's trigs and Part 1 again |
| Control | Kits clear A04 twice, nothing between | trigs back | trigs back (undo) |

**Not tested:** anything on a unit (the owner tests this exact build before it leaves draft); the bank case (the
TEMPLATE card has no bank B: `BANK`, `TRIG2` showed BANK UNAVAILABLE); a stock track or trig edit between two Kits ops
(covered by the CRC by reading, not run); the PTGT reset; the CRC's time on the ColdFire; playing transport; the MKI.

## Kits 0.1.1-experimental on base 0.8: agent's run, 24 November 2026

Build: this branch with `main` `29c22d7a5` merged (base 0.8, with the Part Edit popup fixes of #1947). A development
twin of base 0.8 (`build_core.py` with the beta flags and `--dev`, without the controller rows) booted from RAM as
`95adb64b…` on the developer's MKII (OS 1.40C); the flashed base `254c5a75…` (0.7.12) stays in flash. Package: Kits
0.1.1 `c1cb63e5…` (`npm run module:dev -- kits --build-only`; the same bytes as the base 0.7.13 twin runs below this
section's date). No other module installed. Bank C, pattern C02, Part 2, transport stopped unless named. Every install
was a 120 s trial without a Keep and was rolled back (inventory empty afterwards; the crash 1 and stall 13 records
predate these runs). Screens read with `png:` over USB.

- `npm run device:test` (Kits 0.1.1): installed, self-test passed, meters (CPU 363, core 1 peak 339, core 0 peak
  429), twelve Part switches with PART+arrow while playing all landed, a queued change of bank and back landed. The
  next Part switch did not become active and the run stopped there, as on base 0.7.9 above (PART is LOAD KIT while
  Kits is active). Verdict: no crash, stall, freeze or skipped track.
- Kits alone: FUNC+PART draws the one-row Part Edit window with SAVE KIT, RELOAD KIT and RENAME KIT; it reopened on
  the row used last. The status line shows the pattern's Kit (`010 TWO`).
- FUNC+PASTE+PART: FUNC+REC on C02 (COPY PATTERN), PATTERN+TRIG16, then FUNC+STOP (PASTE PATTERN) and PART with FUNC
  and STOP still held: `KIT COPIED TO NEXT`, and C16 played `065 TWO`, a copy of C02's `010 TWO` in the next empty
  Kit, instead of its `009 ONE`. The Part Edit window did not open. A second stock FUNC+STOP pastes again (stock has
  no paste undo there; Kits' own PTN+FUNC+TRIG paste is the one a repeat undoes).
- Performance, C16 playing with crossfader sweeps, ten CPU readings and the frame guard per run:

  | Run | CPU meter (mean of 10) | Longest frame interrupt |
  | --- | --- | --- |
  | Stock, no Part change | 41.8 % | 40.9 % |
  | Stock, six Part switches (PART+arrow) | 41.8 % | 49.3 % |
  | Kits, six LOAD KIT loads | 41.9 % | 49.0 % |

  A Kit load's longest frame is a stock Part switch's; no skipped render. `evidence/performance.json` holds these.

Developer's report (twwwy), 24 November 2026, the same twin and package, Kits alone as a trial, given: PART to load
another Kit while playing and listen at the switch, then FUNC+CUE; a knob changed, SAVE KIT into an empty Kit, another
Kit loaded and the saved one again: "they all work". Verdict of that trial: no crash, stall, freeze or skipped track.

With Pattern Sample Locks: Pattern Sample Locks 0.1.9 `6fea272e…` kept on the same twin (with the developer's OK), then
Kits as a trial beside it. FUNC+PART drew PART EDIT with LOCKS (LOCK SAMPLES, CLEAR LOCKS) and KITS; PART was left out
(agent's screen). Developer's report (twwwy), 24 November 2026, given: SAVE KIT from KITS and the Kit back after
another load; LOCK SAMPLES and CLEAR LOCKS from LOCKS; a Kit loaded with PART while playing, listening at the switch;
FUNC+PASTE+PART after a pattern paste: "they all work". Verdict of that trial: no crash, stall, freeze or skipped
track; Locks stayed kept and Kits was rolled back.

Developer's report (twwwy), 21 November 2026, a base 0.7.13 development twin `5b9c4b1e…` with the same package beside
kept Pattern Sample Locks 0.1.9 `6fea272e…`: "they all works. the menu works too".

Not tested: FUNC+PASTE+PART on an MKI (FUNC+PASTE+MIDI), a Keep of Kits, the flashed base 0.8, a power cycle.

## Kits 0.1.1-experimental on base 0.7.9: agent's run, 19 November 2026

Build: source `f8e443f33` (branch `module/kits-0.1.1`, base sources as `main` `7b2f35abb`). A development twin of base
0.7.9 (`build_core.py` with the beta flags and `--dev`, without the controller rows) booted from RAM as `87830783…`
on the developer's MKII; the flashed base `27c9d36f…` stays in flash. Packages: Kits 0.1.1 `8ce226a5…` (the same
bytes as the 17 November restyled-window run's), Pattern Sample Locks 0.1.9 `6fea272e…`. Bank H, pattern 1, Part 1,
transport stopped unless named. Every install was a timed trial without a Keep and was rolled back (inventory empty
afterwards). Screens read with `png:` over USB. Agent's run, not the developer's.

- `npm run device:test` (Kits 0.1.1), twice: installed, self-test, meters (CPU 372, core 1 peak 357, core 0 peak 233
  with Kits alone; 369 before), twelve Part switches with PART+arrow all landed, a queued change to bank A and back
  landed. The next Part switch (PART+RIGHT) did not become active and the run stopped there; verdict both times: no
  crash, stall, freeze or skipped track. Kits 0.1.0 `main` package fails at the same step; Pattern Sample Locks
  0.1.9 passes it. With Kits active, PART is LOAD KIT and the pattern plays its Kit's slot, so the script's PART+arrow
  Part switch does not apply to Kits (design, not a fault of 0.1.1).
- Kits alone, as a trial on this base: Kits is active (the base lent the pages). PART opens LOAD KIT (026 TWO to
  029 ONE), the status line shows `029 ONE`. FUNC+PART draws the Part Edit window with PART and KITS; KITS shows
  SAVE KIT; YES on it showed `SAVE PART FIRST!` (bank H's Parts have no saved copy). NO closed each screen.
- Kits with Pattern Sample Locks, one 110 s trial: FUNC+PART draws PART, LOCKS and KITS with their icons; the window
  reopened in LOCKS' actions; DOWN moved to CLEAR LOCKS; LEFT, DOWN, RIGHT showed KITS > SAVE KIT. Kits was not
  active in this trial: PART opened stock's Part window (ONE to FOUR) and YES on SAVE KIT returned to the main screen.
  Verdict: no crash, stall, freeze or skipped track.
- After the Kits 0.1.0 run, its KIT NAME editor was still on screen with no module installed; NO closed it, no new
  crash record (crash 1 and stall 13 on the unit predate this run).
- The tracks of bank H Part 1 showed MISSING effects after the trials; its working and saved copies were equal and
  no Part of the bank was marked unsaved. Not established whether those are the Part's own references to modules
  the twin lacks.

Not tested: a Kit saved, LOAD KIT applied, FUNC+PASTE+PART, MKI, a Keep, a power cycle, sound.

## Kits 0.1.1-experimental: the base's Part Edit menu, unit run of 17 November 2026

Build: source `598edfaa4`; a development twin of base 0.7.6
(`build_core.py` with the beta flags and `--dev`, without the resident controller rows), MAIN booted from RAM as
`812ac544…`. Packages: Pattern Sample Locks 0.1.9 `b79de4b9…`, Kits 0.1.1 `af773397…`, installed together as one timed
trial (`npm run device -- set A,B --seconds 600`, no Keep) on the developer's MKII, project on bank K, transport
stopped. Screens read with `png:` over USB. The trial was interrupted after about 82 s and rolled back (inventory empty
afterwards, active base still the twin; loader 0 rejected, 0 rollbacks). Agent's run, not the developer's.

- FUNC+PART draws the two-column window: PART, SAMPLE LOCKS, KITS on the left; RENAME, RELOAD, SAVE, SAVE ALL on the
  right. DOWN on the left shows SAMPLE LOCKS' LOCK SAMPLES and CLEAR LOCKS; RIGHT moves into them, DOWN moves the
  cursor; LEFT goes back; KITS shows SAVE KIT.
- YES on LOCK SAMPLES opens LOCK SAMPLES TO PATTERN (the track screen, as 0.1.8); NO closes it.
- YES on SAVE KIT shows KITS NOT ACTIVE: during a trial Kits gets no pages, as its README says. The SAVE KIT list
  itself was not reached (it needs a Keep).
- FUNC+PART again opens on KITS, the module row chosen last.
- PART's actions open on stock's remembered row (SAVE here), as stock's Part Edit does: YES there ran stock's Part
  Save (`PART 1 SAVED`) by the agent's mistake. The Part's working and saved copies read the same bytes before and
  after (`mem`), and its edited flag stayed set.
- Seen on the twin, not traced to these packages: a DSP stall record about 57 s after the RAM boot (tick 3119), before
  either package was installed, after which T5-T8 showed no effects; a crash record (address error, PC `0x40d52f64`)
  from an earlier boot; a 1.5 s UI tick gap in minute 5, around the trial's install.

Not tested: the SAVE KIT list and a Kit saved from it, CLEAR LOCKS and a Lock or Clear applied, MKI, playing
transport, a Keep, a power cycle, sound.

Kept run, the same day, same twin and packages, with the developer's OK to Keep (and to save one Kit):
`npm run device -- set A,B --accept` installed both (loader 0 rejected); Kits became active (status line `033 ONE`).

- FUNC+PART > KITS > SAVE KIT opens the SAVE KIT list on the current Kit (033). LEVEL scrolled to the first empty Kit,
  065; YES opened KIT NAME (NEW KIT); YES saved: `KIT SAVED`, status line `065 NEW KIT`. Saving also named the Part
  NEW KIT (it was ONE) and wrote kits.work, as Kits does.
- FUNC+PART then opened on KITS (chosen last); SAMPLE LOCKS > CLEAR LOCKS opened CLEAR SAMPLE LOCKS; NO closed it.
- PART's actions opened on SAVE (stock's remembered row); LEFT went back, NO closed the window. No PART action run.
- Both removed with a second Keep (`set -- -A,-B --accept`): inventory empty, and FUNC+PART then showed stock's own
  one-column Part Edit popup.

Not tested: FUNC+PASTE+PART, a Lock or Clear applied, playing transport, MKI, a power cycle, sound.

Restyled window, the same day: a development twin of base 0.7.6 booted from RAM as `9173ba81…`, Pattern Sample Locks
`6fea272e…` and Kits `8ce226a5…` as one timed trial (no Keep), rolled back afterwards (inventory empty). Agent's run.

- FUNC+PART draws the window as PROJ draws its menu: the title bar PART EDIT, icons beside PART, LOCKS and KITS, the
  rule, the track strips left and right still showing; compared by screenshot with PROJ on the same unit.
- In LOCKS' actions on CLEAR LOCKS, NO closed the window; FUNC+PART reopened it there (right column, CLEAR LOCKS);
  LEFT went back to the left column; NO closed it. PROJ on the same unit reopened in the SYSTEM list on CARD TOOLS after
  NO, the behaviour this copies.


## 0.1.0-experimental (draft, 16 November 2026)

Assembled and packaged only. Nothing has run on a unit or in the emulator: the base side of `ot_sample_memory` (hook 52), which lends Kits its pages, is not written yet, so the package cannot be installed with pages on any base today.

## Commands and exact revision

Branch `module/kits` on base branch `base/module-bss-cap` at `e39515311` (the `ot_sample_memory` contract; base 0.7.4 allows a module 288 KiB of image and bss).

- `m68k-elf-as -mcpu=5475 kits.s`: 10,548 bytes of code, 196 of data, 38,968 of bss; `m68k-elf-nm -u` lists no undefined symbol.
- `npm run module:dev -- kits --build-only`: package `f1c13a07…` (SHA-256; the same on a rebuild), 10,744 bytes of code and data, 38,968 of bss (49,712 bytes, under the 294,912-byte limit), 294 relocations, 14 hooks (12 base hooks, `module_enc`, the `ot_sample_memory` record), 15 stock-code sites.
- `npm run modules:compat -- --with kits` (with the draft staged, as `module:doctor` stages it): installs beside the 38 active modules and the base; `ot_sample_memory` is then full (room 1).
- `npm run module:doctor -- --draft kits`: the experimental lines are green.
- `python3 -X utf8 -B -m unittest discover -s sdk/tests -p test_battery_ram.py`: green, with Kits' two ranges in `battery-ram.json`.
- The 15 stock sites match a local OS 1.40C byte for byte (upstream's manifest bytes against the image); the manifest keeps only their SHA-256. None overlaps a site of the MIDI Scenes draft.

### The library and the edit pool

octabam's `KIMG` (the kits.work image, 1,622,944 bytes) and `EDREC` (the edit pool's 64 records, 405,632 bytes) were bss. Here they are the 331 pages the base lends: `kits_ready` takes `at` from the `ot_sample_memory` record into `KBASE` and `KBASE + 1,622,944` into `EDBASE`, and every one of upstream's 56 code references in its version-1 build (61 with the MIDI SCENES code) goes through those two longs (46 `KLEA`, 7 `moveal KBASE`, 2 `moveal EDBASE`, 1 `addl KBASE`) (`KLEA off,An` = `moveal KBASE,An` / `lea An@(off),An`, neither of which changes the condition codes; `kit_at` adds `KBASE`; the two `KIMG+12` operands go through `a0` where it is free). Checked by: no `KIMG` or `EDREC` token anywhere in kits.s; `m68k-elf-nm` of the object lists no such symbol and `nm -u` nothing undefined (a reference left behind would assemble as an undefined symbol); upstream's bss with MSCKIT 0 (2,067,544 bytes) minus this port's (38,968) is exactly the two buffers (2,028,576); every `.bss` relocation addend is below the bss size.

## Changed from octabam's module

- The project events come from the base's hooks (runtime.json): ev_banks_load/loaded, ev_bank_load/loaded (the caller tells the loads apart, as STORE's d2 did), ev_project_new, ev_bank_written, ev_project_store/stored, ev_project_reloaded, ev_part_saved, ev_part_clear and ev_modules_ready, through one shim that keeps d2-d7/a2-a6. STORE's file and CRC helpers were already Kits' own.
- STORE's prompt for a refused kits.work (IGNORE, OVERWRITE, BACKUP) is not here: the file is never overwritten and the project plays as stock.
- The library and the edit pool are in borrowed sample memory (above). Until the base writes `at`, Kits is inactive: no hook handler runs, and every detour takes the stock path because READY stays 0.
- At install (ev_modules_ready, the first time `at` is set) the loaded project is read as octabam's power-up load read it: kits.work, else the Octakit import or the migration, then the battery-RAM RESID and ASSIGN. The follow-up load that only a LOAD PROJECT has does not come, so its flag is cleared.
- The battery-RAM copy moved: ASSIGN from 0x100ffe00 (now the base's machine map) to 0x100fbf00; RESID stays at 0x100f85a0. Its sum starts from the project directory's FNV-1a, so a copy left by another project is not applied.
- No MIDI scene locks in a Kit: kits.work version 1 only (octabam's MSCKIT 0 build).
- Part Clear marks the clear only while Kits is READY. In octabam a clear while READY was 0 (a refused kits.work) left the mark set, so the next SAVE KIT after a later load forgot its slot and marked a Kit valid that it never filled; in borrowed sample memory that record can hold anything.
- Not here: the detour on the boot's blank path (modules install after the boot; ev_modules_ready reads that project), and the FUNC+YES quick save (Temp Save patches 0x4005e3d8).
- The LEVEL scroll in the lists answers the core's encoder event (`module_enc`) instead of patching the encoder dispatch call, which the base owns.
- The state moved from `.text` to `.data`.

## Not tested

Everything on a unit and in the emulator: install with and without pages, the migration and the Octakit import, LOAD KIT, SAVE KIT and the name editor, UNDO KIT, FUNC+CUE, the list copy, paste, clear and undo, the LEVEL scroll, pattern changes and chains while playing (with an external clock too), the edit pool, the pattern clipboard, PTN+FUNC+RIGHT, PTN+FUNC+TRIG, the status line, kits.work and kits.strd through a save, a reload and a power cycle, the battery-RAM copy and its project tag, Part Clear, removal, the MKI key map, CPU cost, and running beside MIDI Scenes and Temp Save.

octabam's own results for KITS (its README, "Measured" and "On the unit": under its emulator port and on Sam's MKII, 6 October 2026) are for octabam's image with STORE, not for this package.

## Unit runs, 16 November 2026

Package SHA-256 `f1c13a071b299906…` (b8bd326d8's source), on a development twin of base 0.7.4 with `ot_sample_memory`
(`7250475e`, from `base/module-bss-cap` 0bb47282c), booted from RAM on the owner's MKII, the owner's project loaded.
Each run a 2-minute `device -- try`, rolled back.

- **The borrow.** The base took Kits' 331 pages at install, at once: the pool's `total` (0x80006920) went 10,109 to
  9,778, `used` stayed 258 (the project's samples). After the rollback both read as before, and the list's top
  entries were 10,108 and 10,109 again.
- **Through a project load.** CHANGE to the same project while Kits held its pages: during the load the counters read
  used 0, total 13,458 (13,789 pages less Kits' 331: the base's arena clear kept them out of the fresh list); after it
  used 258 and total 9,778, the list's top entries 9,777, 9,778 then 0, so no page of Kits' run (9,779 to 10,109)
  went back to samples. The load finished with Kits active ("001 ONE" on the status line).
- **On install** Kits wrote its battery record (`KCS1` at 0x100f85a0), the status line read `001 ONE`, and PART opened
  LOAD KIT: UNDO KIT, 001 ONE, 002 TWO, 003 THREE (the project's Parts migrated).
- **CPU.** `device:price` at rest: frame interrupt +0.0, CPU meter +0.1 (A01 playing, 46.7 to 46.8 %). Playing A01
  with Kits installed: CPU meter 46.6 %, frame interrupt 28.6 % (28.5 % without it in an earlier run).
- No crash or stall record was added.
- **In a whole-set trial Kits stays inactive.** Installed as one of 16 packages through `device -- set` (a trial), Kits
  got no pages: the base holds back its engine-task service, ev_modules_ready included, while a set trial is open
  (`modwerk_runtime_set_busy`), so a set becomes live for Kits at Keep. Not changed here.

- **Beside 14 kept modules** (POLY8, FM Synth, Amiga, Repitch, Mute Modes, Euclid, Tape Echo, Mini Verb, E-Verb, Apply
  Scene, Arp Key Locks, Direct Jump, Temp Save, Track Solo; kept for the run, then removed): Kits as a trial took its
  331 pages at once. Six LOAD KIT loads (between Kits 006 and 007) while B16 played, with crossfader sweeps: CPU meter
  48.7 % (at most 49.2), frame interrupt 29.7 %, against 48.4 % and 29.7 % with the 14 alone; no skipped render,
  crash or stall. Bank B's four Parts read the same as before the run afterwards.

Not tested on a unit: SAVE KIT, pattern chains and queued patterns, FUNC+CUE, the list
copy/paste/clear, Part Clear, power cycle (the battery record), Kits beside other active modules, removal with a list
open, the MKI.
