# Tempo LFO testing

Version **0.1.0-experimental**. Upstream listing build: USB package
`654530b1accbaa058768f36cc17f1e541680d31d0187d4f46191de2eb8751c96`
(`public/octatrack-modules/tempo-lfo/0.1.0-experimental.mwrm`, 852 B, Base
index 63). Undo-only `device:price` = 0 on that digest (2026-11-26).
Keep/reboot/audible cites remain fork tip `643b46c3…` unless re-Accept on
the shipped image.

## 6–7 December 2026: TMPO and TSND on a base with #2751

MKII, OS 1.40C, development twin `1ae43910d9fc6bac` (RAM-booted; #2751 at
`b91922988`: the dial reaches the highest contributed index, chained records),
Tempo LFO as a trial only, A01, Part 1. Every trial rolled back. Words read over
USB once a second: setting `0x80000020`, running `0x8000181c`, PTN `0x80000024`.

| Check | Build | Result |
| --- | --- | --- |
| Count word `0x400d38a8` | both | 30 before, **41** in the trial, 30 after the rollback |
| PMTR dial | both | ends on TSND then TMPO (tester's report) |
| TMPO, first mapping (absolute, words not reset) | `9b4cb5fc…` | setting and running tempo slammed between 30 and 300 BPM at any depth: **FAIL**, the reason for the swing below |
| TMPO, swing around the setting | `19150b87…` | at 166 BPM the setting and the TEMPO page swung between **83 and 248** BPM (half either way) and stayed where the LFO stopped; after a hand turn to 111 BPM it swung 56–166. One stretch also reached 30 and 300 while depth and tempo were changed by hand; the log does not separate which LFO wrote then |
| TSND, swing around the setting | `19150b87…` | setting stayed at 166 while the running tempo swung 83–248; at 56 BPM the running tempo stopped at 30 (the floor) |
| The tester's verdict | `19150b87…` | "all as expected" |
| Health | both | frames advancing; crash record still 8 and stall 17, the same as before the runs |

**Cost on the unit, final package `ae4f5465…`** (7 December 2026, `npm run
device:price -- --write`, twin `1ae43910`, Part 1 playing, stock FILTER/DELAY on
T1–T7, empty inventory, three readings of 8 s a state, rolled back): frame
interrupt 38.2 % before, **39.6 % installed and used nowhere (+1.4)**, CPU meter
+1. The readings agreed (spread 0). That is over the 0.2-point limit for a module
at rest. The November package read 0 on a base whose destination site never ran;
on this base, installing any destination module turns on the base's per-LFO
pick (`0x4000d046`) and store (`0x4000d07a`) sites for every LFO on every track.
Which of the two costs what is not separated yet; the fix belongs in the base
(#2751), not this module.

**Again on the fixed base** (7 December 2026, twin `bbd2db2431942e77`: #2751 at
`a88e9d9f8`, the pick and store with their stock path first), same scene and
package: frame interrupt 36.6 % before and **36.6 % at rest (+0)**, CPU meter +0,
spread 0. `resources.cpuPrice` is this reading. In a hand trial on the same twin,
TMPO moved the setting 56–166 BPM and TSND the running tempo 30–248 with the
setting still (tester: "both as expected"); rolled back, count 30, no new crash
or stall record.

Not yet run on the final package: the full test procedure (it waits for #2751).

## 6 December 2026: TEMPO alone on the PMTR dial

MKII, OS 1.40C, development twin `dce64a781f8581b4` (RAM-booted; base
reader of `ot_lfo_pmtr_dest` from #2261), package `654530b1…` as a trial
beside the kept Micro Timing (no other LFO destination module), A01, Part 1
saved. Rolled back.

| Check | Result |
| --- | --- |
| Count word `0x400d38a8` | 30 before, **31** in the trial, 30 after the rollback |
| PMTR turned by hand to its end on LFO SETUP (screen recorded over USB) | … DEL TIME, DEL SEND, then **`‹A›`** and stops. **TEMPO never shows** |
| Why | the base publishes 30 + contributors; TEMPO is index 39 |
| LFO 1 left on `‹A›` when the trial rolled back | Part kept index 30 past stock's list; no new crash or stall record; turned back to SRC PTCH by hand, Part equal to its saved copy again |
| Remote `enc A±n` on LFO SETUP | PMTR did not move (knob B and a hand turn of A did) |

Asked the owner on #2268 which fix to take before the full procedure runs.

## Test procedure record (0.1.0-experimental)

`npm run test:procedure -- tempo-lfo` for package
`654530b1accbaa058768f36cc17f1e541680d31d0187d4f46191de2eb8751c96` — **not
run as a full procedure on the upstream image** (USB digs paused; unit
parked for Jon). Prior evidence this draft cites instead:

| # | Step | Result |
|---|---|---|
| 1 | Software checks | not run: full `test:procedure` deferred; `module:doctor` / `modules:check` used on this tip |
| 2–5 | Compat / name build / DSP / emulator | not run: no full procedure this turn |
| 6–8 | Unit / soak | not run: USB/unit paused |
| 9 | Cost on the unit (`device:price`) | pass (prior): Undo-only 2026-11-26 on this exact mwrm → `resources.cpuPrice` 0 |
| 10–12 | Put back / agent / developer stage | not run: no Accept; Keep cites stay fork tip `643b46c3…` |

Do not invent unit PASS for the upstream image. Re-run
`npm run test:procedure -- tempo-lfo` (with unit) before ready-for-review.

### MOP-204 tip scaffold

Parked draft under `sdk/octabam/modules/tempo-lfo/`: contribute `ot_lfo_pmtr_dest`
**TEMPO** index **39**, order **100**, `after_store` → `tm_on_store` →
`PROJECT_BPM24` (`0x8000181c`). Hub note in
[`docs/OCTATRACK_LFO_PMTR_EXTENSION.md`](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md).
Peer conflict lists + `drafts:park-check` updated. **No USB / Accept /
catalog force-list** in the scaffold tip. Do not invent Proven.

## Commands and exact revision

```sh
python3 sdk/octabam/modules/tempo-lfo/fill_guards.py --os ~/.cache/modwerk-native/section_3_MAIN_OS.bin
npm run drafts:park-check
# static cycles (MOP-213)
m68k-linux-gnu-as -mcpu=54455 -o /tmp/tempo-lfo.o sdk/octabam/modules/tempo-lfo/unit.s
m68k-linux-gnu-objdump -d /tmp/tempo-lfo.o
# (optional, local with Elekloader + OS)
# npm run module:doctor -- tempo-lfo
```

`verify.py` only prints readiness notes; it is not a behavioural gate.

## Hardware and audio quality

### MOP-205 USB smoke — SETUP TEMPO + BPM24/words (25 Nov 2026 Europe/London)

Keep tip24. Twin `775d9322…`. Private tip-matched package
`643b46c3…` + coexist MWMS (PROB…TEMPO). Undo only. **No Accept.**

| Gate | Result |
| --- | --- |
| Dial max | **39** |
| SETUP PMTR → TEMPO | **39** |
| Dest `wordsPtr` / `afterStore` | live |
| PLAY `tm_bpm_w` T1 high unique | **16** (`0…63`) |
| PLAY `PROJECT_BPM24` unique | **25** (`720…3912` ≈ 30…163 BPM) |
| Undo | **`[]`** |
| Catalog / Proven / WAV | **SHUT** / not claimed |

Evidence: [`evidence/usb-smoke-mop205-2026-11-25.md`](evidence/usb-smoke-mop205-2026-11-25.md).
Fixture note: first PLAY-only pass was flat unique=1; mop184-shaped
LFO-page max + mid-PLAY wiggle moved words/BPM. `holdTrial` emptied
inventory mid-dig — leave trial active until Undo leave.

### MOP-213 tip publish gates — static cycles + qual hooks (25 Nov 2026)

No USB / Accept. Catalog **SHUT**.

| Gate | Result |
| --- | --- |
| `cycles.static` | **624** (39 authored ×16; `tm_on_store` 25 + `tm_map_bpm24` 14) |
| `cycles.measured` / load / stress | **Filled later** — see [MOP-255](#mop-255-measured-cycles--load--stress-25-nov-2026) |
| `tests.qualification` | **Absent** — recipe hooked; place still Open |
| Proven / WAV / catalog | not claimed / **SHUT** |

Evidence:
[`evidence/usb-cycles-static-mop213-2026-11-25.md`](evidence/usb-cycles-static-mop213-2026-11-25.md),
[`evidence/cycles-performance-plan-mop213-2026-11-25.md`](evidence/cycles-performance-plan-mop213-2026-11-25.md),
[`evidence/qualification-fill-recipe-mop213-2026-11-25.md`](evidence/qualification-fill-recipe-mop213-2026-11-25.md),
[`evidence/catalog-gate-mop213-2026-11-25.md`](evidence/catalog-gate-mop213-2026-11-25.md).
Hub: [MOP-213](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md#tempo-lfo-tip-publish-gates-mop-213).

### MOP-226 catalog-gate honesty (25 Nov 2026)

Tip-docs only. No USB / Accept. Restates that USB smoke PASS + static
**624** + qual hooks do **not** open the catalog — measured / WAV /
`tests.qualification` place / pin still **SHUT**. Do not invent Proven.

Evidence:
[`evidence/catalog-gate-mop226-2026-11-25.md`](evidence/catalog-gate-mop226-2026-11-25.md).
Hub: [MOP-226](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md#tempo-lfo-catalog-gate-honesty-mop-226).
Current stamp: [MOP-250](#mop-250-audible--keep-tip-25-nov-2026).

### MOP-250 audible + Keep tip (25 Nov 2026)

Tip-docs only. No USB dig claimed. No Accept. Catalog **SHUT**. Index
**39** locked. Audible Keep-safe Undo protocol + Keep Accept protocol
(Jon auth only) tip-ready. Do not invent Proven / WAV / Keep.

| Gate | Result |
| --- | --- |
| Audible WAV fixture tip | Ready — [`next-audible-fixture-mop250-2026-11-25.md`](evidence/next-audible-fixture-mop250-2026-11-25.md) |
| Keep Accept protocol tip | Ready under Jon auth — [`protocol-mop250-keep-usb-2026-11-25.md`](evidence/protocol-mop250-keep-usb-2026-11-25.md); AFK must **not** `device_keep` |
| USB audible / Keep this tip | **Not run** |
| Catalog / Proven | **SHUT** / not claimed |

Evidence:
[`evidence/publishability-gates-hub-mop250-2026-11-25.md`](evidence/publishability-gates-hub-mop250-2026-11-25.md),
[`evidence/catalog-gate-mop250-2026-11-25.md`](evidence/catalog-gate-mop250-2026-11-25.md).
Hub: [MOP-250](../../../docs/OCTATRACK_LFO_PMTR_EXTENSION.md#tempo-lfo-audible-and-keep-tip-mop-250).

### MOP-255 measured cycles / load / stress (25 Nov 2026)

Private ot_emu dig after mop254. Catalog **SHUT**. No Accept.

| Gate | Result |
| --- | --- |
| `cycles.measured` | **624** (matches static; high 0/64/127) |
| OOR early exit | authored **9** → **144** |
| cfmeter load stock/module | longest ISR **287.8 / 287.8** µs |
| ≥60 s stress | REACHED; hangs **0**; dropped **0** |
| Budget | **4790** (peer 10% frame cite) |

Evidence:
[`evidence/otemu-cycles-mop255-2026-11-25.md`](evidence/otemu-cycles-mop255-2026-11-25.md),
[`evidence/performance.json`](evidence/performance.json).

### Test procedure: tempo-lfo 0.1.0-experimental, 2026-12-07

Build: revision `8b8daa368f15`, package `tempo-lfo-procedure.mwrm` SHA-256 `ae4f5465d5f369fae39a862f56712cac8ce8cc6039e7802d4bac60e9e942b83d`. `npm run test:procedure -- tempo-lfo --package 'tempo-lfo-procedure.mwrm' --share 47813 --no-emulator --out 'procedure-2026-12-07h' --price-base 'development twin 215a01e9 (#2699 a22e0bbf8 + #2751 a88e9d9f8)'`, 318 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure tempo-lfo` | logs\01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- tempo-lfo` | logs\02-compat.log |
| 3 | Name the build | host | passed |  | logs\03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs\04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket 47813`<br>`node scripts/octatrack-part-state.mjs read --socket 47813 --out 'procedure-2026-12-07h\part-start.json'`<br>`node scripts/device.mjs do inventory --socket 47813` | logs\06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share 47813 --testing-entry 'procedure-2026-12-07h\device-test.md' 'tempo-lfo-procedure.mwrm'` | logs\07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try 'tempo-lfo-procedure.mwrm' --seconds 420 --socket 47813`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --log 'procedure-2026-12-07h\soak.json'`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'procedure-2026-12-07h\part-start.json'` | logs\08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share 47813 --out 'procedure-2026-12-07h\price.json' --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --write --base 'development twin 215a01e9 (#2699 a22e0bbf8 + #2751 a88e9d9f8)' 'tempo-lfo-procedure.mwrm'` | logs\09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket 47813`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'procedure-2026-12-07h\part-start.json'` | logs\10-restore.log |
| 11 | Agent by hand | unit | passed for TMPO; TSND not reached by the script (reported by the developer) | `node tempo-dial.mjs edges` / `tsnd` (private driver) | edges-2026-12-07T05-12-54-612Z, tsnd-2026-12-07T05-16-35-307Z |
| 12 | Submitter's own stage | unit | partly done: the developer listened to TMPO and TSND in a 10-minute trial (all as expected; no crash, stall, freeze or skipped track logged). Keep and power cycle wait for a flashed base with #2751 |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- a track machine: the project naming it after it is removed (MISSING); a Part change into a Part that uses it while playing (docs/OCTATRACK_MODULE_EDGE_CASES.md#projects-and-the-installed-modules)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- boot and restore: PROJ held at power-on; the restore held back; a RAM boot back to the flashed base (docs/OCTATRACK_MODULE_EDGE_CASES.md#boot-and-power)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Installed, no LFO on TSND or TMPO | contributing destinations must not touch the tempo by themselves | agent, unit: trial of ae4f5465 on twin 215a01e9, transport playing, tempo words read every 250 ms for 4 s | passed: setting and running tempo stay at 59.96 BPM |
| TMPO with depth | the setting is written from the audio path | agent, unit: LFO 1 of T1 on TMPO, depth from 0 up, 10 s | passed: setting and running tempo swing together over 30.00-89.46 BPM around 59.96 (half the centre either way, held at the 30 BPM floor) |
| TMPO depth back to 0 | the tempo must land where the LFO leaves it | agent, unit: depth to 0, 3 s | passed: the tempo returns to 59.96 exactly |
| Undo with TMPO in use | the trial ends while the LFO writes the tempo | agent, unit: rollback with the LFO on TMPO | passed: module gone, tempo stays at 59.96, frames run, no new crash or stall record |
| TSND with depth | the running tempo moves while the setting stays | not reached by the agent's script (the SETUP knob step from TMPO did not register; screenshots show TMPO) | reported: the developer confirmed TSND and TMPO by hand on twin bbd2db24 (#2751 a88e9d9f8), same unit.s, 7 December 2026 |
| A saved Part names TMPO, the module not installed | a contributed destination outlives its module | observed on the unit during this run, not set up on purpose | observed: Part 1 saved with LFO 1 on 40 (TMPO) read 29 (DEL SEND) in its working copy without the module, so working and saved differed; reloaded during the soak with the module in trial, the LFO drove TMPO again. The procedure's first price read +1.3 then; three later reads with the LFO on DEL SEND read +0 |
| PTN tempo (TMPO writes nothing) | the setting is not the playing tempo on PTN | agent, unit: trial of ae4f5465 on twin 215a01e9, TEMPO page on PTN, transport playing; LFO 1 of T1 on TMPO at depth 127 for 12 s, then depth 0, then Undo (7 December 2026) | passed: the pattern tempo stays at 120.0 and the project tempo setting at 176.21 throughout; Undo removes the module, frames run, no new crash or stall record |
| Keep, project save and reload, power cycle | the tempo TMPO leaves is saved with the project | the developer, flashed base 0.8.6 (`e05aee5b`), 9 December 2026: Keep of ae4f5465, power cycle, tempo set to 140, LFO on TMPO with depth, project saved while it swung, depth 0, project reloaded | reported: Tempo LFO and TMPO back after the power cycle; the reloaded project came back at 140, the tempo set before the swing. Whether the save caught the swing near 140 or the saved tempo is the set one was not separated |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### Listening and persistence

10-minute trial of ae4f5465 by the developer: TMPO and TSND all as expected.

On the flashed base 0.8.6 (`e05aee5b`, the first released base with #2751), the author's MKII, OS 1.40C, 9 December 2026:

- 120 s trial of ae4f5465 run by the agent, buttons by the developer: TSND and TMPO the last two PMTR entries, and TMPO with depth swings the tempo on the TEMPO page (reported). The trial logged no crash, stall, freeze or skipped track, and rolled back.
- Keep of ae4f5465 beside the developer's 23 other modules: accepted, nothing missing.
- Power cycle: Tempo LFO and TMPO back (reported), all modules present, Play Start's setting kept.
- Project save while TMPO swung, then a reload: the tempo came back at 140, the tempo the developer set before the swing (reported).

#### For the pull request

Tested on a unit: package ae4f5465d5f3, Octatrack MKII, OS 1.40C, development twin 215a01e9, test:procedure steps 6, 7, 8, 9, 10; the developer's stage done: listening, then a Keep, a power cycle and a project save and reload on the flashed base 0.8.6 (e05aee5b), 9 December 2026.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

### Performance re-measured on the current source (7 Dec 2026)

The MOP-255 figures above were taken on the single-destination code. TSND and TMPO changed the code, so the three measurements ran again in `ot_emu` on `unit.s` at `582bf3bf8` (emulator results, not the chip), and `npm run perf:audit -- check sdk/octatrack/modules/tempo-lfo/evidence/performance.json --stamp` judged and stamped them:

| Check | Result |
| --- | --- |
| record | coldfire record for tempo-lfo@0.1.0-experimental |
| cycles | worst event 768 of 4790 cycles (16%): TMPO 48 instructions on its first store, 47 after, 38 with the tempo unchanged; TSND 32 (512); out of range 9 (144) on both |
| stock benchmark | under the same flood the longest frame interrupt grows by 0.0 us (287.8 us on both images) and idle time falls by 0.0 points |
| stress | 3000.1 messages/s at 240 BPM for 62 s, no stuck note, no hang, 0 dropped |

How: the private `test/tempo-lfo` remix (BUILD=T5) under `ot_emu --watch-pc` over all 66 instructions of the unit, a trampoline calling each after_store with the word's high byte at 0, 64 and 127 and with an out-of-range pointer; `test/cfmeter-port` against `test/cfmeter-tempo-lfo` under the mop179 `load.midi` flood (`--watch-mem 0x80000a40,6`); and a 62 s `stress.midi` run. The upstream compose has no LFO destination table, so the flood never calls the code: the load row shows the linked image adds nothing, and the cycle row is the store's own cost.

### MOP-256 qualification tip honesty (25 Nov 2026)

Tip-docs only. No place of `tests.qualification`. No catalog pin.
A–G audited; place **blocked** on owner review (G). **Ask Jon** before
any `sdk/catalog.json` pin.

| Gate | Result |
| --- | --- |
| Example cycles stub | Filled — worstCase **624**; budget **4790** |
| `tests.qualification` in manifest | **Absent** |
| Catalog / pin | **SHUT** |

Evidence:
[`evidence/qualification-gate-mop256-2026-11-25.md`](evidence/qualification-gate-mop256-2026-11-25.md),
[`evidence/catalog-gate-mop256-2026-11-25.md`](evidence/catalog-gate-mop256-2026-11-25.md).

### Still open (not claimed)

1. Place `tests.qualification` + **Jon owner review (G)**.
2. Catalog pin — **ask Jon**; never AFK force-list.
3. SETUP LCD glyph OCR for the TEMPO label (panel PNG retained; not OCR'd).
4. Hardware functional checks as qualification report (cite prior only until place).

Catalog remains **SHUT**.

## Not tested

- MIDI LFO / MIDI clock interaction while TEMPO is driven
- Coexistence with TSPD on the same remix (conflict-listed until base
  table + `modules:compat`)
- Catalog pin / `tests.qualification` place / OCR Proven

### MOP-257 qualification place + catalog pin (25 Nov 2026)

Jon AUTHORIZES owner review (G) + catalog pin. `tests.qualification`
**Placed**; `sdk/catalog.json` **PINNED**; promoted to
`sdk/octabam/modules/tempo-lfo/`.

| Gate | Result |
| --- | --- |
| Place | **PASS** — cycles **624** / budget **4790** / bss **24** |
| Catalog pin | **PINNED** (fork) |
| Accept invent | none |

Evidence:
[`evidence/qualification-place-mop257-2026-11-25.md`](evidence/qualification-place-mop257-2026-11-25.md),
[`evidence/catalog-pin-mop257-2026-11-25.md`](evidence/catalog-pin-mop257-2026-11-25.md).

### MOP-273 upstream first-release blocked on `cpuPrice` (26 Nov 2026)

Tip-docs only. **No USB. No Accept.** Intended mirror of Micro Timing
[#2193](https://github.com/repeat98/modwerk/pull/2193) to `repeat98/modwerk`
`resources.cpuPrice` **measured** Undo-only 2026-11-26: value **0** on
shipped `654530b1…` / 852 B (`evidence/cpu-price.json`). mop255 cfmeter
is **not** a price. Base PR [#2261](https://github.com/repeat98/modwerk/pull/2261)
open (index **63**; lea deferred); do not merge Base here.

**Shipped vs Keep package:** hardware/qual cites bind Keep tip
`643b46c3…` / 724 B (fork base index 31). Staged upstream USB package is
`654530b1…` / 852 B / module `038b0514` (offline rebuild vs Base draft
index 63). The earlier Keep run does **not** cover the shipped digest —
after `device:price`, run `device:qualify` (or re-Accept) on the priced
tip-matched image and rebind `imageSha256`. See
[`evidence/mwrm-rebuild-base63-mop273-2026-11-26.md`](evidence/mwrm-rebuild-base63-mop273-2026-11-26.md).

| Gate | Result |
| --- | --- |
| Fork pin / Keep / qual / cycles | **PASS** (cite mop253–257; Keep `643b46c3…`) |
| Staged upstream `.mwrm` | `654530b1…` / 852 B — **not** covered by Keep |
| Base `ot_lfo_pmtr_dest` on upstream | **Draft** on fork (PR held); not on `main` |
| `resources.cpuPrice` | **0** — Undo-only `device:price` 2026-11-26 on `654530b1…` (`evidence/cpu-price.json`) |
| Upstream listing PR | **Ready to open** (Keep cites remain fork tip; shipped digest priced) |
| Accept invent | none |

Evidence:
[`evidence/upstream-first-release-blocked-cpu-price-mop273-2026-11-26.md`](evidence/upstream-first-release-blocked-cpu-price-mop273-2026-11-26.md),
[`STAGING.md`](STAGING.md).
