# Ringbank testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is valid. Keep emulator runs separate from hardware runs.

Source pin: `sambanks/octabam` `fb2e276616b2cebef5a38e9b0281566166b82b2c` (`modules/resonator`). Modwerk id `ringbank`, panel **RINGBANK**, FX2 preference id **0x20**.

**Shipped package:** `public/octatrack-modules/ringbank/0.1.0-experimental.mwrm`, SHA-256 `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68` (571 DSP program words with `peak_limiter` substitution, 132-word r7 state, 400 modeled cycles in the USB loader).

**Package `ce870d04…` → `8ee6b57e…`:** Only the FX2 catalog descriptor and slot id moved from Vibrato **0x0b** to **0x20**; the substituted DSP program, r7 layout, and static 431 cycles/sample are unchanged (`evidence/performance.json` stamped on source `0f37034d…`). USB trials and `device:test` on `ce870d04…` (29 Nov 2026) still cover behaviour until `device:qualify` records `8ee6b57e…`.

**UI screens** (`media/*.png`): hardware LCD over USB on dev twin `46a4d71d…`, package `ce870d04…` in trial, Part 1 T2 FX2 (29 Nov 2026; provenance in `media/capture.json`). Not emulator frames.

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

`build-module-packages.py` applies `subst` for this module only (not `dsp_packages.py` in the base tree).

## Sound quality

Not tested on this revision. `npm run fx:audit` (aliasing, DC, clipping, idle) has not been run. `verify.py` only checks render gates and the limiter block in `dsp_host`; it does not judge timbre or aliasing on hardware.

## Emulator cost (static)

`tools/build/cycle_count.py` on substituted `ringbank.asm`: **431** cycles/sample in the main loop with LIM armed (`evidence/performance.json`). USB loader budgets **400 modeled** cycles (under the static figure). Four instances per core: 4 × 431 = 1724 of 3120 usable static cycles.

`perf.py stress` eight-instance soak is **not run** in this revision; the record states the target.

## On the unit (MKII, dev twin)

**Development twin** `46a4d71d…` config hash `46a4d71dd9654e67cb892c36e2b960c7cae48939b95ac0a87c8dc293fb158007` (RAM boot, not flashed). Scene: bank A pattern A01 medium (six tracks, samples on T2 and T5) / A02 empty, Part 1 stopped.

**Price and admission** (`evidence/cpu-price.json`, `evidence/frame-cost.json`, 29 Nov 2026, package `ce870d04…`, trials rolled back):

- Frame interrupt at rest **+0**; in use on T1 FX2 **+0.1** (three readings of 8 s on A01 medium).
- CPU meter: **−0.2** at rest, **+0.9** in use; DSP T1–4 **+14.5** (peak **+14.6**).
- Curve T1, T3, T6, T7: rest **0**, first **2.7**, each **0** (percent of a frame).
- Admission on empty A02 (longest frame **48.3 %**) and medium A01 (**75.9 %**): admitted, 0 dropped, 0 stalls.

**Informal USB trial** (29 Nov 2026, tester ilia-murzinov, ~300 s `--accept` then listening; see `evidence/hardware.md`):

- Same shipped hash `ce870d04…` as the committed catalog package (not the emulator UI image `d8bc579f…`).
- Earlier 471-word trial without `subst`: LIM did not act on hardware.
- Current build: rings and overall level judged good; LIM on SETUP checked by ear when LIM > 0.

**Not run on hardware:** `device:qualify --keeps-ok`, Part/project reload matrix, power cycle persistence, eight instances per core in one soak, locks and LFOs, MAIN/CUE USB recording, Vibrato installed beside RINGBANK on the card.

Prior octabam (not this package): Ilia's MKII, remix `resonator` BUILD RR, 19 Oct 2026.

### Test procedure: ringbank 0.1.0-experimental, 29 November 2026

`npm run test:procedure -- ringbank --published --share /tmp/modwerk-share.sock --no-emulator --out /tmp/ringbank-procedure-unit-spotless --soak-seconds 120 --pick-pattern 2 --measure-pattern 1 --price-base 46a4d71dd9654e67cb892c36e2b960c7cae48939b95ac0a87c8dc293fb158007 --scene 'MKII, dev twin 46a4d71d; bank A A01 medium (6 tracks) / A02 empty, Part 1 stopped'`

Build revision `311f70fd4` after Docker package import; package SHA-256 `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68`, dev twin `46a4d71d…` (RAM boot `/Users/iliamurzinov/modwerk-builds/rezzonator-dev-083-20261129`). Step 9 needs bank A pattern 1 at about 75 to 90 % frame load before price; use A02 for picks (`--pick-pattern 2`).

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
| 11–12 | by hand | not run in this session; informal trial 28–29 Nov; checklist below |

Step 9 failed if pattern 1 is light (stock under 75 %). Prepare bank A A01 medium (about 85 to 90 % frame max), pick on A02, then price with `--measure-pattern 1`.

Edge cases (catalog and informal USB where noted):

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| FX1 and FX2, both cores | insert on any audio track; id `0x20` on FX2 | `device:test` FX2 on T1–T8; informal USB on T1 FX2 | pass |
| LIM via `dsp_packages.subst` | package without subst did not limit | USB trial of `8ee6b57e…`, SETUP LIM > 0 | pass (informal) |
| Beside **Vibrato** in one set | separate ids (`0x20` vs `0x0b`) | `npm run modules:compat -- ringbank` | pass |
| Old stock projects | saved id `0x0b` may label DARK REV | load stock project on twin | not run |
| Pool / admission at 85 % line | 571-word program + 400 modeled cycles | `device:price --curve T1,T3,T6,T7` on bank A medium pattern | pass: admitted, 0 dropped |
| Persistence: Part save, reload, power cycle | new effect id in Parts | save Part with RINGBANK, reload, power cycle | not run |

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

The limiter helper now lives beside `manifest.py` as `peak_limiter.py`, loaded by its module-local path. Its contents are unchanged by the move. No new hardware evidence is claimed; tests and the source rebuild are left to CI.
