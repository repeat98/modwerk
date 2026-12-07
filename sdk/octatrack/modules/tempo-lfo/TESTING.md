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
