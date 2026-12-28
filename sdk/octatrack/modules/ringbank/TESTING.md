# Ringbank testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is valid. Keep emulator runs separate from hardware runs.

Source pin: `sambanks/octabam` `fb2e276616b2cebef5a38e9b0281566166b82b2c` (`modules/resonator`). Modwerk id `ringbank`, panel **RINGBANK**, FX2 preference id **0x20**.

**0.1.0 package:** `public/octatrack-modules/ringbank/0.1.0-experimental.mwrm`, SHA-256 `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68` (571 DSP program words with `peak_limiter` substitution, 132-word r7 state, 400 modeled cycles in the USB loader).

**UI screens** (`media/*.png`): the unit's LCD over USB, 28 December 2026, 0.1.1; provenance in `media/capture.json`. Not emulator frames.

## 0.1.1 against 0.1.0, 26 December 2026: the same sound for less DSP time

Everything up to the unit table ran in the DSP emulator on a Mac. Every unit result further down is of 0.1.0, and so is `evidence/hardware.md`; `evidence/cpu-price.json`, `evidence/frame-cost.json` and the pictures in `media/` are of 0.1.1.

What changed: one loop body serves left and right, the four band-passes run in a loop inside it instead of eight subroutine calls, constants stay in registers, one table lookup serves DECY, SCAL and the four PITs, and the sample loop finds LIM's peak itself. LIM's gain pass is one loop instead of two. r1 to r5 are set to step linearly at the start of every call. Knobs, tables, defaults and latency are unchanged. State is 58 words ($00 to $39) in a new order.

| | 0.1.0 | 0.1.1 |
|---|---|---|
| Program words a core | 571 (472 code, 99 table) | 321 (222 code, 99 table) |
| State words | up to $5a | 58 |
| Chip model, whole block, cycles a sample | 639.1 | 254.1 |
| Chip model, a trig inside the block | 678.1 | 282.2 |
| Executed instructions a sample, a trig inside the block | 411.6 | 213.6 |

Dearest setting in all rows: SCAL, LIM and all GN at 127 over loud noise. Silence, MIX 64, moving knobs and LIM letting go cost no more. The package should declare **214 executed instructions**, which the base books at 7/4: 375 cycles, so eight copies take 3,000 of the 3,120 it has on T5 to T8.

| Check, all in `dsp_host` | Result |
|---|---|
| `identity.py` (part of `verify.py`): 39 cases, 420 renders against pins taken from 0.1.0. Every knob at both ends, knobs that jump and ramp, LFO dirt, a trig split after 1 to 15 frames, address registers left wrapping, both cores, eight copies on one core, silence, full scale, -1.0, clicks, DC, the state filled from two seeds | every sample equal |
| 40 one-line faults planted in the new source, `identity.py` on each | 38 caught at once; one more (r3 left to wrap) since every call enters with r1 to r5 set to wrap; the last starts the block's peak at 1 instead of 0 and cannot be heard |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.0 | 27 of 27 renders equal; it still ends with DIFFERS because the state words moved |
| 120 more random stereo renders, output and the filter and limiter state after every block (mapped to the new cells) | equal |
| `verify.py` | all pass. MIX, the excitation and PIT are no longer kept as raw words: MIX and the excitation are now checked by what they do to the sound, PIT by the filter coefficient it gives |
| `perf.py bench` | worst 209.44 instructions a sample above NONE, 0.67 of SPRING REV's 314.19 (CHORUS 293.06, DJ EQ 330.94) |
| `perf.py stress`, now eight copies per core (FX1 and FX2 of all tracks), 2 s | no stray write, no clobber, no hang; peak 1,681 executed instructions a sample per core |

### Instruction forms new to the chip in RINGBANK

Compared with stock's DSP code, 32 other modules of this repository and 0.1.0, by operation, registers and parallel move.

- Known operation, other registers: `cmpm x0,a` and `cmpm x1,a` (stock has `cmpm x0,b` and `cmpm y0,b`).
- Known operation and known parallel move, not seen together: `add a,b x:(r3)+,y0`, `asl a (r3)-n3`, `cmp y0,b n1,b`, `mac y0,x0,a #N,b`, `mac y0,x0,a x1,b`, `maxm a,b a,x:(r0)+`, `mpy x1,y0,b r5,a`, `mpy y0,x0,a n2,y0`, `mpy y0,x0,a n4,y1`, `sub x0,b n0,y0`, `sub y1,a r1,r5`, `sub y1,b x0,a`, `sub y1,b x1,a`, `tfr y1,b x0,a`.
- Three nested `do` loops. Stock nests three as well.

### Test procedure: ringbank 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `75a2753534feae75dde4e96496b52e51e5af5c8ab89ba7dba81b4d02d1040d5b`. `npm run test:procedure -- ringbank --package public/octatrack-modules/ringbank/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 57 % on T1-T4 and 68 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (ringbank and everb) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 93.3 dB below the signal; two takes of the old version: 93.1 dB; no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## Before the unit (host)

```sh
cd modwerk
export PATH=~/.nvm/versions/node/v24.21.0/bin:$PATH
npm run modules:generate -- ringbank
npm run modules:check
npm run module:doctor -- ringbank
npm run octatrack:module-packages -- --check
python3 sdk/octatrack/modules/ringbank/verify.py
npm run perf:audit -- check sdk/octatrack/modules/ringbank/evidence/performance.json
```

`verify.py` (29 Nov 2026): standalone `dsp_asm` + `dsp_packages.subst` for LIM, `peak_limiter_gate`, scheduler and limiter-arm render paths: all PASS.

`scripts/build-module-packages.py` builds the loadable program via `native._loadable_text` (includes `manifest.dsp.subst` for LIM on main after #2433).

## Sound quality

Not tested on this revision. `npm run fx:audit` (aliasing, DC, clipping, idle) has not been run. `verify.py` only checks render gates and the limiter block in `dsp_host`; it does not judge timbre or aliasing on hardware.

## Emulator cost (static)

0.1.1: by the same rule (a cycle a word), counted from the listing because the tool refuses a nested loop, the sample loop is **185** cycles a sample: 2 x 91 words for left and right and 3 words a frame around them.

0.1.0: `tools/build/cycle_count.py` on substituted `ringbank.asm`: **431** cycles/sample in the main loop with LIM armed (`evidence/performance.json`). USB loader budgets **400 modeled** cycles (under the static figure). Four instances per core: 4 × 431 = 1724 of 3120 usable static cycles.

`perf.py stress` was not run for 0.1.0; for 0.1.1 see the top of this file.

## On the unit (MKII, dev twin)

**Development twin** `46a4d71d…` config hash `46a4d71dd9654e67cb892c36e2b960c7cae48939b95ac0a87c8dc293fb158007` (RAM boot, not flashed). Scene: bank A pattern A01 medium (six tracks, samples on T2 and T5) / A02 empty, Part 1 stopped.

**Price and admission** (`evidence/cpu-price.json`, `evidence/frame-cost.json`, 29 Nov 2026, package `8ee6b57e…`, trials rolled back):

- Frame interrupt at rest **+0**; in use on T1 FX2 **+0.1** (three readings of 8 s on A01 medium).
- CPU meter: **−0.2** at rest, **0** in use; DSP T1–4 **+15.1** (peak **+14.3**).
- Curve T1, T3, T6, T7: rest **0**, first **4.8**, each **1.5** (percent of a frame).
- Admission on empty A02 (frame max **54 %**) and medium A01 (**95.2 %**): admitted, 0 dropped, 0 stalls.

**Informal USB trial** (29 Nov 2026, tester ilia-murzinov, ~300 s `--accept` then listening; see `evidence/hardware.md`):

- Published hash `8ee6b57e…` (not the emulator UI image `d8bc579f…`).
- Earlier 471-word trial without `subst`: LIM did not act on hardware.
- Current build: rings and overall level judged good; LIM on SETUP checked by ear when LIM > 0.

**Not run on hardware:** `device:qualify --keeps-ok`, eight instances per core in one soak, locks and LFOs, MAIN/CUE USB recording, Vibrato beside RINGBANK on the card, stock-only project with saved FX2 id `0x0b`.

Prior octabam (not this package): Ilia's MKII, remix `resonator` BUILD RR, 19 Oct 2026.

### Test procedure: ringbank 0.1.0-experimental, 29 November 2026

`npm run test:procedure -- ringbank --published --share /tmp/modwerk-share.sock --no-emulator --out /tmp/ringbank-procedure-unit-spotless --soak-seconds 120 --pick-pattern 2 --measure-pattern 1 --price-base 46a4d71dd9654e67cb892c36e2b960c7cae48939b95ac0a87c8dc293fb158007 --scene 'MKII, dev twin 46a4d71d; bank A A01 medium (6 tracks) / A02 empty, Part 1 stopped'`

Build revision `74cdfd122` after Docker package import; package SHA-256 `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68`, dev twin `46a4d71d…` (RAM boot `/Users/iliamurzinov/modwerk-builds/rezzonator-dev-083-20261129`). Step 9 needs bank A pattern 1 at about 75 to 90 % frame load before price; use A02 for picks (`--pick-pattern 2`).

| # | Step | Result |
| --- | --- | --- |
| 1 | module:doctor | passed |
| 2 | modules:compat | passed |
| 3 | name the build | `8ee6b57e` (published `.mwrm`) |
| 4 | `cycle-scan.mjs check` | passed |
| 5 | emulator rehearsal | not run (`--no-emulator`) |
| 6 | read the unit | passed (Part 1 saved once for RELOAD) |
| 7 | `device:test` | passed (scripted pass in procedure: multi-track FX2 picks, selftest, rollback clean) |
| 8 | soak | passed (120 s, 2400 ops, health ok) |
| 9 | `device:price` | passed (`--measure-pattern 1 --admission-pattern 1`; rest 0, first 4.8, each 1.5; see `evidence/*`) |
| 10 | put back | passed |
| 11 | by hand (README checklist) | passed (30 Nov 2026, rows 1–10 on `8ee6b57e…` trial) |
| 12 | submitter | passed: matches octabam `resonator`; Part reloads clear, no artifacts |

Step 9 failed if pattern 1 is light (stock under 75 %). Prepare bank A A01 medium (about 85 to 90 % frame max), pick on A02, then price with `--measure-pattern 1`.

Edge cases (catalog and informal USB where noted):

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| FX1 and FX2, both cores | insert on any audio track; id `0x20` on FX2 | `device:test` FX2 on T1–T8; informal USB on T1 FX2 | pass |
| LIM via `dsp_packages.subst` | package without subst did not limit | USB trial of `8ee6b57e…`, SETUP LIM > 0 | pass (informal) |
| Beside **Vibrato** in one set | separate ids (`0x20` vs `0x0b`) | `npm run modules:compat -- ringbank` | pass |
| Old stock projects | saved id `0x0b` may label DARK REV | load stock project on twin | not run: no stock-only 0x0b project on card |
| Pool / admission at 85 % line | 571-word program + 400 modeled cycles | `device:price --curve T1,T3,T6,T7` on bank A medium pattern | pass: admitted, 0 dropped |
| Persistence: Part save, reload, power cycle | new effect id in Parts | accept catalog set `8ee6b57e…`, STORE Part with RINGBANK, reload Part, Part switch, power off/on, reopen Part | pass (30 Nov 2026): RINGBANK and audio intact; no artifacts |

### On the unit checklist (FX1 or FX2)

| step | action | pass if |
| --- | --- | --- |
| 1 | FUNC+FX1 or FX2 → LEVEL → RINGBANK → YES | Chooser shows RINGBANK |
| 2 | Defaults, MIX 127, trigger audio | Rings after hits |
| 3 | DECY low vs high | High rings longer |
| 4 | FUNC+FX1: PIT1–PIT4 apart | Bands move in pitch |
| 5 | SCAL 8 vs 127 | 127 much hotter |
| 6 | GN all 0 | Wet nearly silent |
| 7 | MIX 0 | Dry pass |
| 8 | Repeat on FX2 (other slot) | Same ring behaviour |
| 9 | Two tracks, two instances | Both ring |
| 10 | Part change | No stuck noise |

For a listed release with the unit connected: `npm run device -- serve`, then `npm run test:procedure -- ringbank --published --share /tmp/modwerk-share.sock` and copy the finished table here. See `docs/OCTATRACK_DRIVING.md` for bank hygiene.

### Frontend MCP trial: 29 November 2026

Checkout `rezzonator-catalog`, `device serve --share /tmp/modwerk-share.sock`, MCP data dir `~/.modwerk/mcp-rezzonator`. RAM boot `rezzonator-dev-083-20261129` (base `46a4d71d…`). Cleared FX2 on T1–T8 to stock **DELAY**, removed the prior **ringbank** install (active `b898ff6f…`, empty module list). Then:

Frontend MCP tools on `scripts/frontend-mcp.mjs` with `--device-socket /tmp/modwerk-share.sock` and `--allow-device-writes`: `device_review` with `moduleIds` including `ringbank`, then `device_trial`, then `device_undo` (see `docs/FRONTEND_MCP.md`).

| Check | Result |
| --- | --- |
| Catalogue package | `8ee6b57e…` (published `.mwrm`) |
| `device_review` | One add, exact undo available |
| `device_trial` | Pass; trial id returned, status `trial` |
| `device_undo` | Pass; base `46a4d71d…` unchanged |
| Inventory after undo | Empty (matches pre-trial `b898ff6f…` active) |

Preflight before remove had hit `BaseUpdateRequired` until the dev twin was RAM-booted again.

## Stock flows

Not tested.
## Limiter helper placement

`peak_limiter.py` and `peak_limiter_gate.py` live under this module folder; `manifest.dsp.subst` still pulls the limiter into the USB program. `verify.py` and Docker `modules:import` cover the substituted build; no separate hardware pass was run for the file move.

Tested on a unit: package `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68`, Octatrack MKII OS 1.40C, dev twin base `46a4d71d…`, `npm run test:procedure` steps 1–10 on 29 Nov 2026, steps 11–12 on 30 Nov 2026 (see procedure table).
