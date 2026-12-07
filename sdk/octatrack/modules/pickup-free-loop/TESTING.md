# Pickup Free-Loop testing

Record only observed results with exact build, machine, and test conditions.

## On the unit

- **Test procedure (`npm run test:procedure` on Octatrack MKII, OS 1.40C, 2026-12-07):**
  - Package: `pickup-free-loop.mwrm` (SHA-256 `6096ae94b44f885cacde63aa1d05f3be97fe42d989fa4537694a0ec379b59419`) built from `sdk/drafts/pickup-free-loop` (`module 9b8547d4`, `296` bytes code/data, `0` bss, `11` stock-code sites).
  - Base: development twin `117eb07f2ebc8040` of release base `0.8.5` (`ddb56b72d1ac0b60`), MKII, OS `1.40C`, scratch bank `B01`, Part 1 (`working = saved`).
  - Steps `1` (software checks), `3` (build), `4` (`cycle-scan check`), `5` (adapted `ot_emu` rehearsal: 12/12 Part switches, rollback clean), `6` (read unit), `7` (`device:test`), `8` (MIDI soak: `2,400` operations over `122 s`, `19.7/s`, health median `12 ms`, p95 `13 ms`, max `39 ms`, CPU max `41.3%`, `0` crashes/stalls/freezes), `9` (`device:price`), and `10` (put back: inventory `[]`, Part 1 `working = saved`) all **passed**.
- **20-cycle playing stress & UI toggle timing on MKII (`2026-12-07`):**
  - Matched 2-token USB timing pairs (`encB+1 screen` vs `encA+8 screen` on Track 1 `PICKUP SRC SETUP`): `95.54–104.94 ms` baseline vs `92.73–93.87 ms` action (`0.0 ms` max positive delta, bounded conservatively as `<= 1.0 ms` = `266,000` cycles at 266 MHz).
  - 20 playing cycles (`PLAY -> FUNC+SRC -> encA+8 encE-12 -> reset -> NO -> gap -> STOP -> part2 -> part1`): every cycle answered, frame gaps `399–418 us`, `health` `errors: 0 -> 0`, `crash: 0 -> 0`, `stall: 1 -> 1` (0 new).
- **Pre-packaging functional MKII runs (OS 1.40C, identical 11-site ColdFire implementation prior to rename from `pickup-tempo`):**
  - Prototype `v0.4` (`ae06f7df3cf1283a854d66c996275a20a812543046bda7e2a24ab76c3cb78005` on base `34fe3dd966ef8c41…`): verified `TMPO = OFF` leaves project BPM untouched, `TSTR = OFF` plays unstretched and overdubs cleanly without `P%d DUB ABORTED`, plus TEMPO/nudge, `LEN`, `DIR`/`GAIN`, `QREC`/`QPL`/`RLEN`, `OP` (`ONE2`, `HOLD`), `PLAY`/`STOP`, and `TMPO = GRAB` stock parity (`0` refusals).
  - Prototype `v0.4.1` (`7edecf222c229b17bf2e78cef599f61f718c6822356fbd082038a3b7ba45cecd`): verified selector widget `0x40046F10` (`TMPO GRAB/OFF`), `Keep --accept` on base `ddb56b72d1ac0b60…`, overnight play session, and power-cycle persistence by `bgeorge77`.
- **Not tested:**
  - **Octatrack MKI:** Not tested.
  - **`OP = ONE` mode:** Not tested on hardware (`ONE2` and `HOLD` verified).
  - **Unity-pitch (`PTCH != 0.0`) overdub abort edge check:** Not explicitly triggered in isolated test (stock guard jump to `0x40006ca8` preserved by inspection).
  - **Sustained MAIN/CUE USB audio dropout recording (`rec`):** Not run.

## Stock flows

Compared on MKII against stock Pickup behaviour (`TMPO = GRAB`, `TSTR = AUTO`):

- Recording, overdub, `PLAY`/`STOP`, `LEN`, `DIR`, `GAIN`, `QREC`, `QPL`, `RLEN`, and `OP` (`ONE2` and `HOLD`) match stock behaviour when `TMPO = GRAB`.
- `OP = ONE`: Not tested.

## Performance

- **Static ColdFire footprint (`pickup_free_loop.s`):** `296` bytes code/data, `0` bytes `.bss`, `0` relocations, `0` hooks, `11` stock-code sites.
- **At-rest unit cost (`npm run device:price -- --share /tmp/modwerk-share.sock ...`):**
  - Before: frame `26.8%` (`max 37.6%`), CPU `39.1%`, DSP `34.7%` / `45.6%` (`67,201` frames, `0` skipped, 3 readings × 8 s).
  - At rest (installed, unused): frame `26.8%` (`max 36.4%`), CPU `39.0%`, DSP `34.7%` / `45.6%` (`67,266` frames, `0` skipped).
  - Delta at rest: **`+0.0%` frame interrupt**, **`-0.1%` CPU**, `0%` DSP (`resources.cpuPrice.value = 0`).
- **Performance audit (`npm run perf:audit -- check sdk/drafts/pickup-free-loop/evidence/performance.json --stamp`):**

| Check | Result | Detail |
|---|---|---|
| `record` | `✓` | key-press coldfire record for `pickup-free-loop@0.1.0-experimental` |
| `cycles` | `✓` | worst event `266000` of `26600000` cycles (`1%`) |
| `stock benchmark` | `✓` | none: a key-press module adds nothing to the frame interrupt, so there is no flood to compare under |
| `stress` | `✓` | `20` presses of the dearest event while playing, no hang |

### Test procedure: pickup-free-loop 0.1.0-experimental, 2026-12-07

Build: revision `d85b0e3e7861` with uncommitted changes, package `pickup-free-loop.mwrm` SHA-256 `6096ae94b44f885cacde63aa1d05f3be97fe42d989fa4537694a0ec379b59419`. `npm run test:procedure -- pickup-free-loop --emulator /Users/ben/.cache/modwerk-upstream/ot-emu-adapted/ot_emu --twin /Users/ben/.cache/modwerk-upstream/dev-twin-085 --share /tmp/modwerk-share.sock --dev-socket /tmp/modwerk-dev.sock --price-base 'development twin 117eb07f2ebc8040 of base 0.8.5 (ddb56b72d1ac0b60), MKII, OS 1.40C' --scene 'MKII scratch bank, Part 1, stopped' --out /tmp/pickup-free-loop-hw-proc`, 399 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft pickup-free-loop` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- pickup-free-loop --build-only --out /tmp/pickup-free-loop-hw-proc/pickup-free-loop.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal (emulator) | emulator | passed: the development twin 117eb07f2ebc8040 in ot_emu, not hardware evidence; Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs status --socket /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock --out /tmp/pickup-free-loop-hw-proc/emulator/part-start.json`<br>`node scripts/device.mjs do inventory --socket /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock`<br>`npm run device:test -- --share /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock --testing-entry /tmp/pickup-free-loop-hw-proc/emulator/device-test.md /tmp/pickup-free-loop-hw-proc/pickup-free-loop.mwrm`<br>`node scripts/device.mjs do inventory --socket /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /var/folders/gp/n3vnpdt14jlcthg_78lbthqr0000gn/T/mw-emu-39470/share.sock --start /tmp/pickup-free-loop-hw-proc/emulator/part-start.json` | logs/05-emulator.log |
| 6 | Read the unit | unit | passed: Part 1 on B01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /tmp/pickup-free-loop-hw-proc/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /tmp/pickup-free-loop-hw-proc/device-test.md /tmp/pickup-free-loop-hw-proc/pickup-free-loop.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B01: nothing to put back; working = saved | `node scripts/device.mjs try /tmp/pickup-free-loop-hw-proc/pickup-free-loop.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log /tmp/pickup-free-loop-hw-proc/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /tmp/pickup-free-loop-hw-proc/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /tmp/pickup-free-loop-hw-proc/price.json --scene 'MKII scratch bank, Part 1, stopped' --write --base 'development twin 117eb07f2ebc8040 of base 0.8.5 (ddb56b72d1ac0b60), MKII, OS 1.40C' /tmp/pickup-free-loop-hw-proc/pickup-free-loop.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /tmp/pickup-free-loop-hw-proc/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Control toggling (`TMPO`, `TSTR`) while playing + Part switches | Setup writes and `Part` changes during playback could glitch frame timing or stall UI | MKII `hw_perf.py` 20 cycles (`PLAY`, `FUNC+SRC`, toggle/reset, `STOP`, `part2`, `part1`) | pass (`gap` 399–418 us, 0 new stalls/crashes) |
| Idle frame-interrupt overhead on non-Pickup tracks | `pt_dub_check` and hooks touch playback code paths | `npm run device:price` (3 × 8 s readings at rest) + 122 s 2,400-op MIDI soak on MKII | pass (`+0.0%` frame, `-0.1%` CPU, 0 stalls) |
| Part/inventory rollback after trial expiry | Patch sites (`11` stock sites) must restore cleanly on Undo | `test:procedure` steps 7, 8, 10 on `dev-twin-085` | pass (`inventory: []`, Part 1 `working = saved`) |
| `TMPO = GRAB` stock parity (`ONE2`, `HOLD`, `LEN`, `DIR`, `GAIN`, `QREC`/`QPL`, `RLEN`) | Detours wrap `recorder_finish_tempo` and `pickup_sync_tempo` | By-hand Pickup sessions on MKII (`v0.4` pre-rename build) | not run on packaged build (verified on pre-rename MKII prototype v0.4) |
| `TMPO = OFF` + `TSTR = OFF` overdub across BPM / nudge changes | Bypassing `set_tempo24` and tempo-sync checks must avoid `P%d DUB ABORTED` | By-hand Pickup overdub sessions on MKII (`v0.4` / `v0.4.1` pre-rename builds) | not run on packaged build (verified on pre-rename MKII prototypes v0.4 & v0.4.1) |
| `TSTR = OFF` overdub with `PTCH != 0.0` | `pt_dub_check` jumps to `0x40006ca8` to keep stock pitch guard | By-hand check with pitch shifted | not run: stock unity-pitch guard jump preserved by inspection |
| `OP = ONE` Pickup trigger mode | Alternate Pickup recording mode was skipped during prototype runs | By-hand MKII `OP = ONE` test | not run: untested on hardware |
| Octatrack MKI | Only MKII unit was tested | MKI hardware | not run: no MKI available |
| `Keep` and power-cycle persistence on listed package | Card-set restore must preserve Pickup settings across power cycles | `Keep` + physical power cycle on flashed release base | not run on listed package (verified on pre-rename MKII prototype v0.4.1 on base `ddb56b72d1ac0b60`) |
