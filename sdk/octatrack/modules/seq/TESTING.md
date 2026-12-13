# SEQ testing

Version **0.1.3-experimental** (`sdk/octatrack/modules/seq`). Results are separated by where they ran.

## Issue 1397: repeat fills (13 Dec 2026)

SEQ records each audio or MIDI track's trig mask after a TRIG fill. Matching
trigs skip ARE YOU SURE?; a manual trig edit restores it. PLCK does not claim
trigs. Trial package SHA-256 `17ce1fa0bffc39e0f9db1d8ddf8d23b4226f26a9857a315703325eb6bd2ee3a6`.
On MKII OS 1.40C, development twin `2b3834113bafed5a`, empty project A01:
audio and MIDI repeat fills passed without a prompt, manual audio TRIG2
restored the prompt, and CUE on SEQ-owned trigs skipped it. Timed trial ended
with Undo and no Keep; no loader refusals. The developer MCP read unit status.
The developer also reports passing manual MIDI trig and bank-switch checks;
these are developer-reported results, separate from the agent's observations.
`npm run test:procedure -- seq --no-emulator --out
/private/tmp/seq013-procedure-2 --pick-pattern 2 --measure-pattern 3` ran on
the same package and MKII. Steps 1-4 and 6-10 passed: `device:test` installed
and undid the package with unchanged inventory; the 120-second soak completed
2,400 operations; A03 Part 1 restored cleanly; device:price measured at-rest
frame cost at 0 %. Step 5 was omitted (`--no-emulator`). Steps 11-12 remain
separate: the agent's repeat-fill checks above passed; the developer reports
manual MIDI trig and bank-switch checks passed. No Keep or power cycle ran.
The test bank has four trigs on T1, T2, T3, T5, T6 and T7, confirmed by its
audio masks (`1111,1111,1111,0000,1111,1111,1111,0000`). T2 and T5 use
card samples; the stock peak frame read 86.1 % while playing.

An earlier run at `/private/tmp/seq013-procedure` passed its soak but stopped
when that soak left four tracks muted. The agent cleared them and verified the
mute bits as `00000000`. On the second run, the agent cleared the soak mutes
before the Part restore check, which passed. No test or gate code was changed. Rhythm and Harmony UI screenshots were recaptured directly on the same 0.1.3 trial package; the screens match their earlier appearance (`media/seq-rhythm-open.png`, `media/seq-harmony-ptch.png`).


## Issue 2606: PTCH locks per machine (4 Dec 2026)

Report (source reading, not heard on a unit): SEQ wrote PTCH locks in Flex
units (5 raw a semitone, C at 64) on every track but FM/SY/CX, so UNGEMACH
(2 raw a semitone, C2 at 34) and Analog BD came out off-key.

Fix: `ef_pitch_kind` picks a record from `ef_pitch_kinds` by the Part
signature: FM/SY/CX 1 step, C 64, radius 64; UNGEMACH 2 steps, C 34, radius
60, range 4..124; unsigned tracks Flex units. Analog BD and THRU have no
record, so Harmony stays closed and slot 0 takes the generic Part ± DEPTH lock.

| Check | Where | Result |
| --- | --- | --- |
| `PitchLocks` (5 cases) | host `test_seq_port.py`, `ef_write_dest` run on a ColdFire core (Unicorn) | pass. On 0.1.1 source: Flex 69 and FM/SY/CX 65 pass unchanged; UNGEMACH 34 → 39 (want 36), Analog BD 69 (want 63..65) and the Harmony gate fail |
| full `test_seq_port.py` | host | pass |
| `npm run device:price -- --write` | unit, twin `43ac2465`, 4 Dec 2026 | pass: at-rest +0 frame on package `45a64db0` (`evidence/cpu-price.json`) |
| timed `try` (120 s), no Keep | unit, twin `43ac2465` | pass twice: no crash/stall/freeze/skipped track; rolled back; inventory `[]` |
| `device:test` scripted pass | unit, twin `43ac2465` | install trial clean then harness `chooser_names` MEM refusal at `0x40d43ea9` (#2519); not a SEQ fault |
| STATIC T1: TRACK+PAGE, RIGHT | unit, LCD | pass: rhythm opens SRC/PTCH; Harmony opens (SCAL MAJ / ROOT C) |
| THRU T2: DEST IN A B, RIGHT | unit, LCD | pass: Harmony stays closed (rhythm page unchanged) |
| UNGEMACH / Flex / STATIC / FM / Analog BD PTCH | unit stage 2 | pass (author ear). No Keep / power cycle |

Package `45a64db0…` (0.1.2-experimental, 38,432 bytes of code and data,
static [YES] path 13,891 instructions). Stage 1 on twin `43ac24652a89f28b`
(4 Dec 2026): price, open/Harmony/THRU gate, and UI captures. Stage 2 author
pass on UNGEMACH, Flex, STATIC, FM Synth and Analog BD (no Keep / power cycle).

### Unit — stage 1 (agent, 4 Dec 2026)

Package `45a64db0…` (`0.1.2-experimental`). RAM twin of release base
`eb667962`: **release twin** `43ac24652a89f28b`
(`scope-dev-current-20261127-2`). Bank A pattern 2, Part 1, stopped. Rolled
back; no Keep.

| Case | How run | Result |
| --- | --- | --- |
| CPU price | `device:price -- --write --readings 3` | pass: frame 24.1 % before and at rest (+0); package `45a64db0` |
| Install trial | `device try … --seconds 120` twice | pass: verdict clean; generation advanced; inventory empty after rollback |
| `device:test` | `--testing-entry` on `45a64db0` | install trial clean; then `chooser_names` → MEM refuse `0x40d43ea9` (#2519) |
| Open SEQ | `T1+PAGE` during trial; `png:` | pass: PULS 5, ROT 0, TRIG, SRC/PTCH (`media/seq-rhythm-open.png`) |
| Harmony on STATIC/PTCH | RIGHT | pass: SCAL MAJ, ROOT C (`media/seq-harmony-ptch.png`) |
| THRU slot 0 | FUNC+SRC → THRU; TRACK+PAGE; RIGHT | pass: DEST IN A B; RIGHT leaves rhythm page (`media/seq-thru-inab.png`, `media/seq-thru-harmony-closed.png`) |
| UNGEMACH / Analog BD / FM | stage 2 | all three pass (author) |

### Unit — stage 2 (author, 4 Dec 2026)

Package `45a64db0…`. Author at the panel on RAM twins; rolled-back trials; no
Keep; no power cycle (persistence unchanged by this pitch-law fix).

| Case | Result |
| --- | --- |
| UNGEMACH PTCH + Harmony | pass (ear / panel) |
| Flex PTCH + Harmony | pass |
| STATIC PTCH + Harmony | pass |
| FM Synth PTCH + Harmony | pass (hooks twin `0c8b6906` + hooks FM package; catalogue `synth` 0.1.5 refused RUNTIME_EVENT on that twin) |
| THRU slot 0 Harmony closed | pass (stage 1 LCD; author OK) |
| Analog BD | pass on twin of base `ddb56b72` (`seq-abd-20261204`); Harmony closed on SRC/PTCH |
| Keep / power cycle | not run: author — nothing changed there |

## Issue 2490: Modwerk FX destinations (1 Dec 2026)

Report: with E-Verb or Resonator on FX2, SEQ knob D stopped at AMP BAL;
stock Delay on FX2 listed every FX2 page-1 destination.

Cause (source): `ef_fx_dest` indexed stock `FX*_IDS`. Free effect ids there
point at NONE, while the base keeps module descriptors in `modwerk_fx*_ids`
and patches the FX editor lea operands to those tables.

Fix: read those lea operands (`0x4003ac28` / `0x4003aa20`) before indexing.

### Automated so far

| Check | Where | Result |
| --- | --- | --- |
| `test_fx_dest_follows_base_lea_sites` | host `test_seq_port.py` | pass: `seq.s` uses `FX1_LEA`/`FX2_LEA`, no stock `FX*_IDS` absolutes |
| `test_plock_trig_fx_dests_use_lea_validity_and_lock_store` | host `test_seq_port.py` | pass: dest order includes FX1/FX2 page-1; seek validity and labels use `ef_fx_dest` leas; `ef_yes`→`ef_fill`→`ef_plk_save`; `ed_store` writes `LOCK0+ef_dest` through `DEST_LAST` 29 |
| full `test_seq_port.py` | host | pass |
| `fx_plock_unit.py` dest sweep TRIG+PLCK | unit (share socket) | pass: E-Verb on T2 FX2; scroll D with PULS/ROT/DEPTH; YES; MEM peek LOCK0 — TRIG wrote flats incl. FX2 25/27/29; PLCK wrote 18–29 incl. all FX2 24–29 (`/tmp/fx-plock-sweep.log`) |
| octabam `verify_seq_scenarios.py` | image gate | not ported to Modwerk |

### Unit — stage 1 (agent, 1 Dec 2026)

Package `ffb0ab4d…` (`0.1.1-experimental`). Two RAM twins of release base
`eb667962`: **release twin** `43ac24652a89f28b`
(`scope-dev-current-20261127-2`) for stock Delay, and **pr2352 twin**
`0c8b6906b80812ae` (`pr2352-hooks-audio-exact-b-20261130`, moduleSets) for
multi-module Modwerk FX trials. Rolled back; no Keep.

| Case | How run | Result |
| --- | --- | --- |
| FX2 = E-Verb: knob D past AMP BAL | twin `0c8b6906`; LEVEL via `modwerk_fx2_id2pos` row 15; TRACK+PAGE; enc D; LCD | pass: DEST **EVRB / MIX** |
| FX2 = stock Delay: page-1 dests + YES locks | twin `43ac2465`; SEQ-only trial; LIVE_FX FX2=8; LCD DEL TIME/VOL/SEND; PLCK YES wrote flats 18–25 incl. FX2 24–25 | pass |
| FX1 = Resonator: page-1 dests + YES locks | twin `0c8b6906`; MCP SEQ+Resonator; FX1 `id2pos` `0x40AD7238` row 11; LCD RESO/PTCH + RESO/DCAY; PLCK YES wrote FX1 flats 22–23 | pass |
| Dest sweep TRIG+PLCK, peek locks (E-Verb FX2) | `fx_plock_unit.py --track 2` on twin `0c8b6906` | pass: see Automated table |
| PLCK/TRIG YES with FX dest (host path) | `test_plock_trig_fx_dests_use_lea_validity_and_lock_store` | pass (assembly) |

`pick:T#:FX#:Name` fails on these twins (stock `effectTables` lea sites sit
outside the development MEM windows). LEVEL via `modwerk_fx*_id2pos` works.
E-Verb is FX2-only; Resonator covers FX1.

### Unit — stage 2 (author, 1 Dec 2026)

Author on the same package tip with SEQ + E-Verb + Resonator in a rolled-back
trial: Modwerk FX destinations on knob D work. Pass.


### Shipped package vs earlier record

Package `ffb0ab4d…` (0.1.1-experimental) is the one that ships. The 1 Dec 2026
unit pass above ran that package (EVRB/MIX, TRIG/PLCK dest sweep with lock peek).
The functional hardware record now names `ffb0ab4d`. The older `5c88a76b` run
still documents the 0.1.0 catalog procedure; it does not need a re-qualify for
this lea-site fix beyond the 0.1.1 unit evidence above.

## CUE and trial rollback (fix36)

Package SHA-256 `5c88a76b8748de8e656351884e2249805061c2d803ca387820fd2c74a565d771`.
Development twin `4c7eb79b`. After closing SEQ following CUE, the draft
clears remaining SEQ pointers in the stock dispatch cache after the layer
is popped and the cache rebuilt. The cleanup saves its registers in correctly
sized frames. The host verifier passed all four checks.

The emulator passed removal trials after pressing **`[CUE]`** then
**`[NO]`**, after tapping **`[CUE]`** before pressing **`[TRACK 2]`** and
**`[TRACK 3]`** and closing with **`[TRACK 1]`** + **`[PAGE]`**, and after
holding **`[CUE]`** through the track presses and closing with
**`[TRACK 1]`** + **`[PAGE]`**. The loader reported an empty
slot during each removal trial. On the MKII in A03, the tap sequence
left SEQ installed after timed Undo and an explicit recovery attempt, both
with `needs-recovery`. This sequence can open the rhythm confirmation on a
track with existing trigs. The run did not capture the screen immediately
after CUE, so it did not establish which UI state blocked Undo. The trial
was never accepted. A power cycle returned the flashed base with no live
modules.

Two fresh timed trials on the same MKII then passed. Both ended at the
development twin's original active identity with an empty live inventory.
The loader reported zero saved modules before and after the trials.

| Keys after opening SEQ on T1 | LCD and rollback |
| --- | --- |
| Hold CUE, press and release T2 and T3, release CUE, then close with TRACK+PAGE | Stock page after the close. Timed Undo passed at generation 2. |
| Tap CUE on the track with existing trigs, then press NO twice | CUE opened ARE YOU SURE?. The first NO returned to SEQ. The second NO returned to the stock page. Timed Undo passed at generation 4. |

On 27 Nov, standalone `remove` also passed on the MKII with the same
package and development twin. The accepted installation showed one live
and one saved module. Holding CUE through T2/T3 and closing with
TRACK+PAGE returned the LCD to the stock page. `remove --accept` then ran
with an empty slot and zero loader refusals, and finished at generation 2
with zero live and zero saved modules. The trial log reported no crash,
stall, freeze or skipped track.

On 28 Nov, shipping package `5c88a76b` on twin `43ac24652a89f28b`, the
author re-ran the CUE tap case that failed on A03 in the draft package:
tap **`[CUE]`** on a track with trigs, press **`[NO]`** twice, close with
**`[TRACK 1]`** + **`[PAGE]`**, then timed Undo. The trial rolled back
with an empty inventory.

### Emulator rollback after use (26 Nov 2026, draft `fix22`, package `25f5d04f…`)

Twin `4c7eb79b`, `ot_emu` without `--dsp`. With `--dsp`, USB key sequences often hit the 21 s bench limit.

For each case, start a fresh emulator session, install and accept the SEQ trial,
open SEQ on **`[TRACK 1]`**, send the listed keys, then run standalone
removal. A pass means removal rolled back without `RUNTIME_UI_OPEN` or
`needs-recovery`.

| Keys after opening SEQ | Result |
| --- | --- |
| Press **`[NO]`** to close, then `remove` | pass |
| Close with **`[TRACK 1]`** + **`[PAGE]`**, then `remove` | pass |
| Hold **`[CUE]`**, press **`[TRACK 2]`** and **`[TRACK 3]`**, close with **`[TRACK 1]`** + **`[PAGE]`**, then `remove` | pass |
| Press **`[CUE]`**, then **`[NO]`**, then `remove` | pass |

All four emulator rollback cases passed on 26 Nov 2026 in about 11 minutes without `--dsp`.

## On the unit: close and trial removal (26 Nov 2026, fix22)

Author's MKII, OS 1.40C. Flashed base `eb667962` (USB keys need a development
image; trial upload there still reports slot running with loader refusals).
**RAM-booted development twin** `4c7eb79b`, stopped, author's project.
Package SHA-256 `05120b20ec4f52f321cebd71babf4b536d928bc3a6ba8d10fdadff08248070a9`
(branch `module/seq`, draft `seq.s` with unlink + selective scrub after LPOP,
`ef_page` close without `PAGE_GO`, `ev_in_use`, kthunks). Keys over USB
(`device-send` / `device.mjs key`).

| Scenario | Result |
| --- | --- |
| `try` 60 s, `--accept` | pass: verdict clean, generation 1, package active |
| **`[TRACK 1]`** hold, **`[PAGE]`** release (open) | pass: USB sequence completes |
| **`[CUE]`** press/release, **`[TRACK 2]`**, **`[TRACK 3]`**, release, **`[TRACK 1]`** + **`[PAGE]`** close | pass: sequence completes; status stays normal; no trial fault in the run |
| **`remove`** right after the CUE chord | **fail:** loader refusal 11 `RUNTIME_UI_OPEN` |
| **`[NO]`** then **`remove`** after the CUE chord | **fail:** same `RUNTIME_UI_OPEN` |
| Open via **`[TRACK 1]`**+**`[PAGE]`**, close via **`[PAGE]`**, **`[NO]`**, **`remove`** | pass: `rolled back`, generation 3 |
| health during accepted trial | no new crash/stall in trial verdict for these runs |
| `diaglog` | one crash record still listed (vector 14, PC `0x400005a6`); not tied to a step above |

After the same chord on the panel (not the automated `remove` rows), the
author reported SEQ open/close and stock page behaviour acceptable for this
build. The fix36 tests above supersede the removal failures on fix22.

## Host (26 Nov 2026, branch `module/seq`)

- `python3 -B sdk/octatrack/modules/seq/verify.py`: 4 tests pass. `seq.s` assembles for
  the 54455 with no undefined symbols; every `runtime.json` handler and
  manifest symbol is a global text symbol; `upstream/seq.s` is the pinned
  file (SHA-256 `625f0fda…0b63`); the `seq.work` payload offsets, `ef_bank`
  through `ef_dirty`, equal upstream's.
- `npm run module:dev -- seq --build-only`: `seq.mwrm`, 36,760 bytes of code
  and data, 0 of bss, 881 relocations, 8 hooks, 3 stock-code sites.
- `npm run module:doctor -- --draft seq`: the experimental lines are green,
  including cross-compatibility with every active module and the base.

## On the unit: `test:procedure` for catalog release (27 Nov 2026)

Build: revision `90ecc046`, package `5c88a76b8748de8e656351884e2249805061c2d803ca387820fd2c74a565d771`. Author's MKII, OS 1.40C. Flashed **release base** `eb6679620d0c9ed7` does not answer USB development requests, so the runner RAM-booted the **development twin** `43ac24652a89f28b` built from that release (`scope-dev-current-20261127-2`; a power cycle returns to `eb667962`). Author's project, bank **A pattern 2**, Part 4, stopped (`--pick-pattern 2`). `npm run test:procedure -- seq --no-emulator --out /tmp/seq-procedure-release-eb667962`:

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | passed |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed |
| 7 | Scripted unit pass | passed (`device:test`; rolled back, no crash/stall/freeze) |
| 8 | Soak | passed (120 s seeded soak) |
| 9 | Cost on the unit | passed: 0.0 frame points at rest (`evidence/cpu-price.json`, twin of `eb667962`) |
| 10 | Put back | passed |

## On the unit: procedure (26 Nov 2026, earlier draft package)

Build: revision `69ce65cf`, package SHA-256 `880a54b1…2b26`. Author's MKII,
development twin `4c7eb79b` RAM-booted over the flashed base `eb667962`
(no modules kept). Author's project, A02, Part 1, stopped.
`npm run test:procedure -- seq --no-emulator`:

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | judged by step 1 (draft) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no adapted `ot_emu` on this computer |
| 6 | Read the unit | passed |
| 7 | Scripted unit pass | passed: no crash, stall, freeze or skipped track; rolled back |
| 8 | Soak | passed: 2,400 operations in 120 s; 0 pattern changes (the project's program-change receive is likely off) |
| 9 | Cost on the unit | passed: at rest adds 0.0 points of the frame interrupt (60.3 before and with it), DSPs within noise |
| 10 | Put back | passed |

## On the unit: persistence and stock flows (28 Nov 2026)

Package `5c88a76b…`, twin `43ac24652a89f28b`, author's project on the MKII.
The author saved the project with SEQ installed, power-cycled, reloaded the
project, and opened SEQ on a track that had written rhythms: PULS, ROT, LANE
and depths matched the state before save. After the power cycle the unit ran
the flashed release base `eb667962` (no development USB). For the reload check
the author RAM-booted twin `43ac24652a89f28b` again; SEQ stayed in the kept
module set on the card, so the project load did not need a new trial. The stock-flow rows from
`docs/TEST_PROCEDURE.md` (project copy and save with the module kept) passed
on the panel.

## On the unit: by hand (26 Nov 2026)

Same build and twin, A03 (a scratch pattern the author chose), Part 1,
stopped, inside a `module:dev` trial. Keys sent over USB, with screenshots;
trig masks read from the pattern in RAM.

| Check | Result |
|---|---|
| **`[TRACK 1]`** + **`[PAGE]`** opens SEQ | pass: **PULS** 5, **ROT** 0, **TRIG**, **SRC** / **PTCH**, **DPTH** 0, `1>` |
| **PULS** 3, **`[YES]`** | pass: TRIGS CREATED; trigs on steps 1, 7, 12 |
| Turning **ROT** after a write | pass: ARE YOU SURE? opens. The author's own **`[YES]`** unlocked the knobs. A USB-sent **`[YES]`** also reached SEQ's key layer and wrote again, so the knobs stayed locked: a driver artifact, not seen with a real press |
| **ROT** 2, **`[YES]`** | pass: steps 3, 9, 14 |
| PLCK lane, **PULS** 8, **DPTH** 20, **`[YES]`** | pass: trigless trigs on steps 1, 5, 7, 11, 13, 15 (the eight lock steps without the sample trigs) |
| **`[RIGHT]`** | pass: Harmony, `<2`, **SCAL** **MAJ**, **ROOT** **C**, **PHRS** **RAND**, **JUMP** 0; no **VOIC** or **CHRD** on an audio track |
| **`[FUNC]`** + **`[BANK]`**, **CLEAR ALL+TRIGS** | pass: the three menu rows show; trig and trigless masks cleared; SEQ returns |
| **`[MIDI]`** | pass: **NOTE** / **NOTE**, MIDI tracks marked |
| **`[TRACK 2]`** | pass: SEQ and stock both move to track 2 |
| **`[NO]`** | pass: closes to the stock page |
| health during the trial | no crash, stall or loader error |
| **The trial's rollback** | **fail:** the base refused it, `needs-recovery`; `recover` was refused the same way and the inventory still listed SEQ. The procedure's step 7 trial, where SEQ was never opened, rolled back. `diaglog` names no reason. The author's power cycle returned the flashed base with an empty set |

Persistence on the shipping package is recorded in the section above. This
by-hand row used draft package `880a54b1…` only.

## Emulator: rollback after use (26 Nov 2026)

The unit's failed rollback reproduced in the emulator (`ot_emu` on the
twin base, the build of 6d814d4d). The base refuses removal while its UI
walk finds a word pointing into SEQ. Two causes, both fixed in 924a6e6a:

- A stock layer pushed above one of SEQ's (the **`[TRACK]`** hold, the
  CLEAR list's cancel) keeps its next link at SEQ's layer after stock pops
  it, and `LPOP`'s cache refill follows that link.
- Upstream's **`[CUE]`** release handler overwrites `%d2`, where stock's key
  dispatch (`0x40031734`) keeps the key number. Stock then cleared the
  wrong key's held flag, and **`[CUE]`** stayed routed to SEQ.

Each case ran in a fresh `ot_emu` session on twin `4c7eb79b`. The test
started a SEQ trial, accepted it, opened SEQ on **`[TRACK 1]`**, sent the keys below, then
ran standalone removal. A pass means removal rolled back without
`RUNTIME_UI_OPEN` or `needs-recovery`. These results come from the emulator,
not the unit. With the layer fix alone, the **`[CUE]`** case still failed; it
passed once the handlers ran through the thunks.

| Keys after **`[TRACK 1]`** + **`[PAGE]`** | 924a6e6a |
| --- | --- |
| **`[NO]`** | pass |
| **`[TRACK 1]`** + **`[PAGE]`** | pass |
| **`[FUNC]`** + **`[BANK]`**, **`[NO]`**, **`[NO]`** | pass |
| encoders, **`[YES]`**, **`[NO]`** at the dialog, **`[NO]`** | pass |
| **`[CUE]`**, **`[NO]`** | pass |
| **`[CUE]`**, **`[MIDI]`**, **`[TRACK 3]`**, **`[NO]`** | pass |
| the by-hand flow above | pass |
| bare **`[PAGE]`** twice (SEQ never opens) | pass |

## Not tested

- MKI: install, **`[TRACK]`** + **`[PAGE]`**, FUNC+BANK clear path, and D
  never offering FX page-2 or CX destinations (the SymbolRef exists; no MKI
  unit run).
- KITS beside SEQ on an MKI: **`[FUNC]`** + **`[BANK]`** reaching KITS' SAVE
  KIT outside SEQ.
- Track Solo beside SEQ: a 0.5 s **`[TRACK]`** hold soloing while SEQ follows
  the track change.
- A `seq.work` written by octabam's SEQ on hardware (layout only in
  `test_seq_port.py`).
- Audio capture over USB while editing SEQ.

Hardware rows name two RAM-booted twins of release base `eb667962`: full id
`43ac24652a89f28b` in the 27 Nov catalog procedure and stress runs, and
`4c7eb79b` in the 26 Nov draft-package runs.

## Performance

At rest on twin `43ac24652a89f28b`: 0.0 points of the frame interrupt
(`device:price`, 3 readings of 8 s, bank A pattern 2). SEQ adds no
frame-interrupt code: its detours are on the PAGE key and FUNC+BANK paths in
the UI task, and its hooks run in the project-file task.
