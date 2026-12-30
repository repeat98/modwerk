# Scat Johnson testing

## 0.3.0-experimental

The FX2 page draws the repeat pattern and a live cursor. The DSP returns one halfword per stream lane, with the position in the low byte and ticks already occupied at the cycle boundary in the high byte. Setup F is bounded on edits in step modes. Loading an older Part leaves its original F value alone.

The private package is `d9212fbcab1619a57695ed44033ba7469aae3263135e5ec9fac90b44c9792928`. Rebuild with `python3 -B generate.py` and check with `python3 -B generate.py --check`. The package needs 5,836 bytes of ColdFire code and data with no BSS, 1,566 shared DSP program words, 96 state words per slot and the slot's own 15,870-word FX2 buffer. The budget remains 180 executed instructions per sample.

`python3 -B verify.py` matched 133,434 LCD decisions to the audio model over three cycles for all six slice sizes, three placement styles and lengths 1 to 64 plus four older lengths. A DSP render checked the actual position word and carry over 37 steps of four-step repeats against a three-step cycle. Existing bit-exact and compatibility tests passed. This checks predictions for constant Part settings and active input. It cannot predict future locks or silence.

`python3 -B perf.py` peaked at 159.9 executed instructions per sample with both stream legs active, moving controls and a split at sample 9 at 300 BPM. With no lane the same test peaked at 158.0. The independent eight-instance stress run had zero clobbers and stray writes, with host peaks of 590.7 and 567.9 per core.

### 20 December 2026 on the Octatrack MKII, OS 1.40C

On development twin c958a69785bc82e2 of 0.8.9, the first prototype 3dd8b9d1 corrected the Part too late after large encoder turns. SETUP could briefly show 125 and the DSP could keep a different length. The new build d9212fbc bounds the detents before dispatch to stock. No polling and no writes to the Part from module code. The redraw uses the previous positions until the next DSP block.

A second timed trial of d9212fbc on C02 Part 1 showed 1 and 64 immediately after large turns. At 1, the cursor read 01/01. T1 kept 64 in F.STP when T5 used E.STP with 39. Switching from EVEN to F.STP changed SWAP 127 to STPS 64 and 0 to 16. R.STP showed the playback cursor at 14/15 and 23/64. Main F still reached MIX 0. Turning LEN to 3 changed the predicted starts. Triple STOP cleared the cursor. The guard showed no waited entries or skipped tracks. The timed trial rolled back and the working Part matched the saved copy.

All gallery shots use the second trial. The owner approved this experimental version subject to automated checks with personal listening, project recall and persistence through a power cycle still unverified. No MKI result is claimed.

The four-track cost run used C01 with T1, T3, T6 and T7. The mean frame interrupt was 43.8% with DELAY, 43.9% with Scat installed at rest and 45.5% with Scat in use on T1. The CPU meter changed by +3.3 percentage points. One slot changed its DSP meter by +3.6 points. At 159.9 instructions per sample with the stream active, the host peak was about half the recorded Spring benchmark. The admission runs on C02 and C01 had no skipped renders or stalls. See the JSON records under evidence/.

### Release package

The target for `npm run test:procedure -- scat-johnson --published` is SHA-256 `05f52a537978cda807508106b6c249d18863175ac030af6f0820d0478623d789`. The ABI 9 header adds the program area requirement. All 12,532 bytes after it match the private MKII build.

#### Release run for the repeat map

On the Octatrack MKII, OS 1.40C, RAM twin c958a69785bc82e2 of 0.8.9, revision 4d48f7481a4b, `npm run test:procedure -- scat-johnson --published` used package `05f52a537978cda807508106b6c249d18863175ac030af6f0820d0478623d789`. The software checks, cost model, self-test, FX2 picks on both cores, 12 Part switches, soak, price and rollback passed. The soak completed 1,200 operations in 62 seconds. It recorded zero MIDI pattern changes, so those remain unverified. We omitted the optional emulator and destructive crash testing.

On C02, T1, T2, T3, T5, T6, T7 played together. T4, T8 were refused. Peak CPU was 55.6%, DSP T1–4 50.6% and DSP T5–8 51.5%. These are whole-device readings on a light pattern. On C01, placing one instance on T1 in place of DELAY changed mean frame time by +1.3 percentage points, CPU by -0.2 and its DSP by +3.7. The longest frames at rest and on one to four tracks were 91.3%, 89.7%, 89.3%, 91.4%, 90.7%. The empty and medium admission trials had no dropped renders or stalls. The inventory and working Part matched the start after rollback.

The original 0.8.9 base and inventory of 20 modules were verified after the temporary trials. The site builder saved and read back a 12,800-byte card set. This set was never installed.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Cycle boundaries | A new hit may be blocked by a previous repeat | Compare 133,434 LCD decisions with the audio model and 37 positions from a synthetic DSP stream | Pass including a 4-step repeat on a 3-step cycle. |
| Large turns | A transient value can leave the LCD and playback out of sync | Turn setup F past both ends on the MKII | The first prototype missed the bounds. The corrected build showed 1 and 64 immediately. |
| SWAP and old Parts | Sharing F can change saved values | Compare old modes and lengths in the reference tests. Turn SWAP and return to step modes | Pass. EVEN reached 0 and 127. F.STP received 16 and 64. |
| Separate tracks | A second track could borrow the first one's playhead | Set T1 to 64 and T5 to 39 | Pass on opposite DSPs. No skipped tracks in the guard. |
| Page controls | F must still reach wet-only and dry on FX2 | Turn MIX and LEN during playback | Pass. MIX reached 0 and the bars followed LEN. |
| Six tracks and full slots | An extra pick could interrupt the other instances | Try all eight tracks, play, change Parts and check inventory | Pass. T4 and T8 refused. All 12 switches worked. |
| Removal | Changes to the test bank or installed set could survive a trial | Compare C02 and the starting inventory after rollback | Pass. Part and inventory matched. |
| Project and cold start | Settings could change on recall | Save the project, reload and power cycle with Scat installed | Not run. Owner approved these gaps for this version only. |

## 0.2.0-experimental

Private FX2 package `43a2150f520991758a51c8a410897aa2b8162199bff0161bceddcdda94bf90f7` built with a budget of 180 executed instructions per sample, 96 state words and 15,870 buffer words. No hardware qualification is inherited from 0.1.4.

`python3 -B verify.py` passed on the assembled code. It compared all six modes with the independent reference, checked STPS 0 and 16 against the corresponding original modes with SWAP 0, and exercised F.STP with 1, 7, 15, 23, 64 and 127 steps. All previous command and audio gates remain in place. The normal mode indices 0, 1 and 2 and the saved value of setup F are unchanged. A new pick uses E.STP, 16 steps. Its timing, VARY and LEN match the original default.

### 20 December 2026 on the Octatrack MKII

The private build above ran over USB on OS 1.40C, development twin c958a69785bc82e2 of 0.8.9. The host code is in 109e7e186. The measurement tools and captures are in eb3147eb4. The first automatic name lookup failed. The live inventory identified Scat as 38, and a pick by that id was confirmed on T1 and T5. On FX2 SETUP, A changed from E.STP to EVEN and FILL, with F changing from STPS to SWAP. T1 kept R.STP at 15 through a change to 39 on T5 in E.STP. Both values held during C01 playback, with no waited entries or skipped tracks. The timed trial rolled back and C02 Part 1 reloaded byte for byte.

The four-track cost run on C01 replaced stock DELAY on T1, T3, T6 and T7. The frame interrupt averaged 43.3% before and at rest and 43.6% in use on T1. The CPU meter rose 0.9 points, its DSP 3.2 points. The longest frames at rest and with one through four instances were 91.7%, 92.0%, 87.7%, 87.3% and 87.9%. Admission on the empty and medium patterns passed without a dropped render or stall. See the JSON records under evidence/.

The host performance run used `python3 -B perf.py` and `npm run perf:audit -- check sdk/octatrack/modules/scat-johnson/evidence/performance.json --stamp`. The worst loop spans 98 words. With setup and splits the peak was 157.6 instructions per sample. Eight synthetic instances under guard produced no stray writes or clobbers. Each instance has 96 state words and reuses the FX2 ring of 15,870 words. The program shares 1,527 words per active core. The private ColdFire payload is 1,348 bytes plus zero BSS.

The first `npm run test:procedure -- scat-johnson` stopped at the release doctor because the catalog, measurements, screen captures and packages named 0.1.4. The new evidence above was measured independently. The owner approved this release with project save and reload, a physical power cycle and personal listening to this update unverified. The earlier listening report was for Dub Johnson. No reboot persistence is claimed.

### USB release package

The target for `npm run test:procedure -- scat-johnson --published` is SHA-256 `b571fa0ed8e6e234f94d1bfdc4b7f10e7fdd9ab24623f0b5ea2473d41f89ff24`. The ABI 9 header adds the program area requirement. All 7,744 bytes after it match the private build above.

On the Octatrack MKII, OS 1.40C, RAM twin c958a69785bc82e2 of 0.8.9, revision 965abc9074f3, `npm run test:procedure -- scat-johnson --published` used package `b571fa0ed8e6e234f94d1bfdc4b7f10e7fdd9ab24623f0b5ea2473d41f89ff24`. The software checks, cost model, self-test, FX2 picks on both cores, 12 Part switches, 60-second soak, price and rollback passed. We omitted the optional emulator and destructive crash testing.

On C02, T1, T2, T3, T5, T6, T7 played together. T4, T8 were refused. Peak CPU was 48.1%, DSP T1–4 43.1% and DSP T5–8 45.9%. These are whole-device readings on a light pattern. On C01, placing one instance on T1 in place of DELAY changed mean frame time by -0.1 percentage points, CPU by -2.4 and its DSP by +2.5. The longest frames at rest and on one to four tracks were 93.6%, 85.6%, 87.6%, 89%, 88.9%. The empty and medium admission trials had no dropped renders or stalls. The inventory and working Part matched the start after rollback.

Both refusal screens showed NO ROOM and FX2 ON T1–4 FULL or FX2 ON T5–8 FULL. T4 and T8 remained on DELAY. The guard showed zero waits and no skipped tracks with six playing. The site builder saved and read back an 8,192-byte card set for release base d1255bc3df8791f4. It was not installed.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Saved modes | F used to control SWAP | Compare the three original modes to the reference and switch modes on the MKII | Pass. Original indices and SWAP retained. |
| Step limits | Odd wraps could skip a repeat | Run the assembled DSP at 0, 1, 7, 15, 16, 23, 64 and 127 | Pass. Zero recalls 16. |
| Track isolation | Changing one track could change the other | Change FX2 on T5 while T1 uses 15 steps on the opposite core | Pass. T5 showed 39, T1 kept 15. |
| Full core | An extra pick might interrupt the other slots | Try all eight tracks, read the display and the audio guard | Pass. Six slots ran. T4 and T8 refused with FX2 full and retained DELAY. |
| Recall and removal | A trial can leave settings behind | Switch Parts, run the 1,200-operation soak and compare inventory and working Part after rollback | Pass. All 12 switches and restore passed. |
| Project and cold start | Settings could change on recall | Save the project, reload and power cycle with the module installed | Not run. Temporary trials only. Owner approved these gaps for this version. |
| Listening and timing | A different length may feel different under swing | Personal listening to 0.2.0 | Not run. The owner listened to Dub only. |

## 0.1.4-experimental

**Private timing test, 16 December 2026.** On an Octatrack MKII running OS 1.40C, the repeats stayed in time for a 96-second USB recording at 134 BPM. The owner reported a successful listening test after Keep. The owner approved release of 0.1.4 with the missing hardware checks disclosed.

The tested package SHA-256 is `35690729fba9e330d68df624efb6fddb973d65ba90328d4a2c2948a59c088ac4`. The private package was built with `npm run module:dev -- scat-johnson --build-only` from local changes to `60b8c6f8402c`. A second build after adding the regression cases was byte-identical.

See [timing measurements, edge cases and checks](evidence/2026-12-16-timing.md). All 26 isolated transitions were within 0.07 ms of the kick attack grid after a pattern-specific +1/192 shift of the loop trig. The DSP gate, host stress and compatibility checks passed. The MKII timing test used private package 35690729. The USB release package dc38e26a has the same code and data. Its cost and admission tests ran on the MKII. The scripted pass, soak, isolation with different settings, Part and project recall with the effect installed, and a cold restart after Keep are unverified on this version. The owner waived the outstanding hardware checks for 0.1.4 only.

## 0.1.2-experimental

Two fixes, both reported by the owner on the unit (7 December 2026): the pattern changed after stop and PLAY, and the gate clicked often.

**The defects.** (1) After 4 s of silence the cycle is set to step 15, and the first hit only became step 0 when it landed in the second half of a step of the free-running grid; otherwise it played as step 15 and the pattern started a step late. (2) A unit's gate release (64 samples) is checked once a call, and a trig can end a step early (swing, micro timing), so the next pass often started with the gate still open: the read head jumped mid-sound. In `reference.py`, a 90 Hz sine at the defaults with a trig every step: 32 of 49 restarts with the gate 12 to 30 % open.

**The default.** LEN starts at 1 (was 4) when the effect is picked, at the owner's request; saved projects keep their LEN.

**The fixes.** (1) The first trig while the silence count is past 4 s is always a step boundary. (2) A unit due while its gate is open closes the gate and waits (x:$22); it starts once the gate reads 0, at most about 1.5 ms late. An event's end clears the wait.

**The stream fix (package `ca5ae03d`).** The owner's trial of package 2a526e68 still changed the pattern after a STOP shorter than 4 s: the cycle kept running while stopped. 0.1.2 now learns of the transport through the base's stream channel, as Euclid reads it on the ColdFire: `stream.s` contributes an `ot_dsp_effects` record whose `fill()` writes a halfword every frame, 1 while the transport word 0x800065b8 says stopped. STOP ends a repeat, and PLAY starts the cycle at step 0 on the first hit, or as the transport runs. The package requires the base's program areas (ABI 9) and so installs over USB only.

**0.1.3: a hit while stopped (package `55391fe6`, 7 December 2026).** In 0.1.2 a hit under the stream's flag latched the clock as running, so after the track was played by hand during a stop the next PLAY was no step 0. The latch is now a countdown of 8 calls.

- `python3 -B verify.py`: all 70 lines passed, bit for bit with the model. New: a hit 0.1, 1.5 and 2.9 s into a 3 s stop, then PLAY, gives the same output as no hit.
- On the unit (the owner's MKII, OS 1.40C, twin `17abd3e0` in RAM, the package and USB Audio as a timed trial that rolled back, bank A pattern 01, T4 FX2 picked again after the install, the stream's `sent` counter rising, defaults, MAIN over USB): nine PLAYs after stops of 1.3 to 3.7 s, two of them after T4 was played with TRACK+PLAY 1.5 s and 2.5 s before PLAY. Every gate edge of the first 300 ms falls at the same time in all nine, but for the first gate's close: 31.3 ms after stops of 3.7 s and more, 31.7 ms after shorter ones (one frame).
- An install onto a slot whose Part already names the effect (MISSING after the twin's RAM boot) gives it its stream lane: read in the base right after a timed trial installed the package, with no pick (slot T4 FX2 let in, lane 0 live, `sent` rising, nothing refused or failed), then seven PLAYs after stops of 0.6 to 5 s at the owner's knobs gave the same pattern (5 ms envelopes within 0.000 to 0.009; two PLAYs at 0.105 from two single gate edges one bin apart). An earlier note here said such a slot had no lane: wrong. The counter stood still because the first trial had rolled back and left T4 on NONE. The three takes discarded on that reading were not looked at again.
- `verify.py` has two more lines (72): a silent 4.7 s stop, past the 4 s rule, then PLAY, bit for bit with the model.
- Not run on `55391fe6`: the test procedure, `perf.py`.

**The PLAY fix (package `c9cb34ac`, 7 December 2026).** With `ca5ae03d` the owner still heard another pattern on every PLAY. Cause: the first step after PLAY depended on how long the input had been silent (under 1 s, 1 to 4 s, over 4 s: three patterns), and a hit ahead of the stream's flag gave a second step 0. PLAY now clears the silence count and SWAP's marks, and such a hit runs the clock.

- `python3 -B verify.py`: all 69 lines passed, bit for bit with the model. New: a silent 1.4 s stop then PLAY with SWAP (no trigs; a trig word every frame); the same output after silent stops of 0.3, 1.5 and 5 s with the first hit 3 frames before, with and 3 frames after the flag.
- On the unit (the owner's MKII, OS 1.40C, twin `17abd3e0`, bank A pattern 01, T4 FX2, MAIN recorded over USB, 10 ms envelopes): `ca5ae03d` gave two groups 0.80 to 0.98 apart (stops of 1.2 s against 6 and 9 s); `c9cb34ac` gave six PLAYs after stops of 0.3, 1.5, 6, 2.5 and 9 s within 0.002 to 0.025 (stock alone 0.002), and with another sample and the owner's settings four 9 s PLAYs within 0.01. No loader stall or error.
- The owner's own PLAYs (90 s recorded, plain and double stops): four at DENS 47 and two at DENS 20 within 0.00 to 0.01; the PLAYs that differed followed a turn of DENS or SEED. He then said "Release it".
- Not run on `c9cb34ac`: the test procedure (owner waiver, as for `ca5ae03d`), `perf.py` ("let's not rerun cost model": the record below is `ca5ae03d`'s, stamped on this source; the change adds about ten instructions on the call after PLAY), PLAY-pause-PLAY, PLAY on a track with no trig on its first step (model only).
- The repeats start on the sequencer's 16ths (within 0.02 of a step). A break whose own hits sit off the grid is cut between its hits.

**In dsp_host for `ca5ae03d`** (7 December 2026): `python3 -B verify.py`: all 64 gates passed, bit for bit with the model. New: STOP and PLAY twice with no trigs and with a trig word every frame; the output after PLAY is the same at three stop points (1.0, 1.37, 1.81 s), with no trigs and with a trig every step and a stream 3 frames late (without the stream the same case differs in about 70,000 of 88,200 samples). `python3 -B perf.py`: worst 155.4 executed instructions a sample (moving pattern at 300 BPM, split 1), unsplit 129.6 to 141.6; the stress run's figures are in evidence/performance.json.

**On the unit for `ca5ae03d`** (7 December 2026, the owner's MKII, OS 1.40C, a development twin of main's base with the stream channel and `--dev`, without the sample editor, RAM-booted as `17abd3e0`): picked on T6 FX2 (core 0) and on T4 FX2 (core 1), each pick was given a stream lane, and the base filled it every frame (`mw_stream_sent` rising with the frame count, nothing refused, lost or skipped); `health` read no loader stall or error. Five PLAYs after runs of 3.3 to 5.6 s and stops of 1.2 s, recorded over USB on T4 with its drum loop: with 0.1.1 the 10 ms envelope after each PLAY differed from the next by 0.45 to 0.80 (the owner's report), against 0.002 for stock alone. The same take was not run on `ca5ae03d`: the owner asked to stop testing. Takes on T6 showed nothing, because T6 had no sample in that pattern.

**The owner's trial of `ca5ae03d`** (bank A, his pattern, T4 FX2, the package in RAM on the twin), as he reported it: "ok fixed". The owner then waived the test procedure on this exact package (`sdk/approvals/scat-johnson-build-approval.json`). The procedure's record below ran on the earlier package 2a526e68; the stream read and the ColdFire fill were not in it.

**In dsp_host for 2a526e68** (7 December 2026, macOS, `dsp_gate.py` 4c33a6ac):
- `python3 -B verify.py`: all 59 gates passed, bit for bit with the model. New: a trig word every frame through 5 s of silence and back; gate 3, the first hit after 4 s of silence is step 0 at 14 phases of the grid (failed on 0.1.1 at 7 of them: step 15); gate 3, with a trig every step and swing +0, +600 and +1,500 samples, the defaults and RAND DENS 127 LEN 8, every repeat starts with the gate closed.
- `python3 -B perf.py`: worst 153.1 executed instructions a sample (152.7 in 0.1.1), unsplit 127.0 to 140.4; stress 8 instances, core peaks 565.5 and 549.2, exit 0, 0 clobbers, 0 stray writes. `npm run perf:audit -- check … --stamp` passed.

**The package.** `npm run module:dev -- scat-johnson --build-only --cycles 160 --cycles-kind modeled --state 96 --slots fx2 --buffer 15870`: DSP 1,362 words, no hooks, no stock-code sites.

**On the unit** (7 December 2026, the owner's MKII, OS 1.40C; after a power cycle confirmed the flashed base 0.8.5 `ddb56b72`, a development twin of main's base (`build_core.py` with the beta flags but the controller rows, the sample editor and the stream channel, plus `--dev`) RAM-booted as `5ac74d69`; the owner's project, bank C, Part 1, 150 BPM). The project had no medium pattern (C01, C02 and C04 read 34 to 35 % of a frame with stock alone), so one was built on the empty C05 by grid recording: T1-T6 a trig on steps 1, 5, 9 and 13, 78.1 % with stock alone, left unsaved.

The LCD captures were taken in a trial of the package (T2 FX2 picked by keys: the twin cannot read chooser names above its MEM window), removed afterwards.

The procedure's record:

### Test procedure: scat-johnson 0.1.2-experimental, 2026-12-07

Build: revision `b2ea0d63592a`, package `0.1.2-experimental.mwrm` SHA-256 `2a526e68189d4c7daf87710d7d6162471da6ed6d8bb38798d47fa9f6213864fb`. `npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.2-experimental.mwrm --no-emulator --share /tmp/modwerk-share.sock --scene 'the owner'\''s project, bank C, Part 1, 150 BPM, stopped; C05 built as the medium pattern (T1-T6 a trig every four steps, 78.1 % of a frame with stock alone), C02 empty' --measure-pattern 5 --pick-pattern 2 --price-tracks T1,T5,T6,T7 --price-base 'development twin 5ac74d6943c7ff7c of main'\''s base 0.8.5 (ddb56b72), RAM boot, without the sample editor; MKII, OS 1.40C' --out ~/.cache/modwerk-local/ot/scat-012/procedure`, 551 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure scat-johnson` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- scat-johnson` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C01: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-local/ot/scat-012/procedure/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-local/ot/scat-012/procedure/device-test.md public/octatrack-modules/scat-johnson/0.1.2-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C01: Part 1 on C01 reloaded, mutes back to T3, T6 focused again; working = saved | `node scripts/device.mjs try public/octatrack-modules/scat-johnson/0.1.2-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log ~/.cache/modwerk-local/ot/scat-012/procedure/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/ot/scat-012/procedure/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out ~/.cache/modwerk-local/ot/scat-012/procedure/price.json --scene 'the owner'\''s project, bank C, Part 1, 150 BPM, stopped; C05 built as the medium pattern (T1-T6 a trig every four steps, 78.1 % of a frame with stock alone), C02 empty' --write --base 'development twin 5ac74d6943c7ff7c of main'\''s base 0.8.5 (ddb56b72), RAM boot, without the sample editor; MKII, OS 1.40C' --curve T1,T5,T6,T7 --pick-pattern 2 --measure-pattern 5 public/octatrack-modules/scat-johnson/0.1.2-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C01: back on C01 from C05, T6 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/ot/scat-012/procedure/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: both pages captured from the LCD in a trial of the package (T2 FX2, picked by keys), LEN at its new minimum default; the trial was removed. MAIN and CUE over USB not recorded |  |  |
| 12 | Submitter's own stage | unit | the owner's hands-on trial on his bank A, T4 FX2 (package installed in RAM on the twin): see below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| The first hit after 4 s of silence is step 0 | the change moves where the cycle starts | dsp_host: verify.py gate at 14 phases of the grid, bit for bit with the model; on the unit: the owner's trial (stop more than 4 s, PLAY, the same beats each time) | dsp_host passed; unit: see the owner's trial |
| A repeat starts only with its gate closed | the change holds a unit until its gate reads 0 | dsp_host: verify.py gate with a trig every step, swing +0, +600, +1,500 samples; on the unit: the procedure's soak (picks, Part changes, program changes while playing) and the owner's trial at GATE 127 by ear | dsp_host passed; soak passed with no stall or drop; by ear: see the owner's trial |
| LEN defaults to 1 | a pick sets the knobs | the LCD capture after a pick: LEN at its minimum | passed |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 2a526e68189d, <model and OS>, test:procedure steps 6, 7, 8, 9, 10; the developer's stage <done or not yet>.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## 0.1.1-experimental (#2756)

Record what you ran, on which build and which unit, and what you saw. Emulator and dsp_host results are kept apart from hardware ones.

**The defect.** A unit lasts its ticks (SIZE 1/4: four steps), but its source is at most 15,822 samples, so past the source the read head runs on with the gate closed. At SIZE 1/4 under about 167 BPM, 1/8 under about 84, or any pitched-up repeat at slow tempos, its offset from the anchor passed the ring's 15,870 words: `reference.py` with the wrap taken out read 33,073 words at 160 BPM unpitched and 50,689 at 120 BPM an octave up (1/4, DENS 127, LEN 16). The model reads modulo the ring, but the DSP56300's modulo addressing wraps an offset larger than the modulus only once, so the engine read outside its ring: into the next slots, and from a low slot ($4000) a reversed head far enough back wraps below address 0 into the top of Y memory, where the peripheral registers are (Y:$FFFF80 and up; reading a receive register takes its word). The output could not show it, the gate being closed by then, so `verify.py` passed bit for bit.

**The fix.** Once a call, before the per-sample loop, the head moves by one ring length when it is past 15,742 words either way (128 words of margin: a 16-frame call at twice the speed). The model does the same; the word read is the same, so the sound is unchanged.

**In dsp_host** (7 December 2026, WSL, Octabam's `dsp_asm` and `dsp_host` from `~/.cache/modwerk-upstream`, `dsp_gate.py` 4c33a6ac):
- `python3 -B verify.py`: all 51 gates passed, bit for bit as before, plus the new gate 3: the read head stays within one ring length of its anchor at SIZE 1/4 (120 and 160 BPM unpitched, 120 BPM with PTCH 127 and REV 0, 127 or PTCH 0), 1/8 at 60 BPM and 1/16 at 30 BPM: furthest 15,745 to 15,766 of 15,870. The same cases without the wrap read 28,276 to 50,689 (scratch run of the model).
- `python3 -B perf.py`: worst 152.7 executed instructions a sample (151.8 in 0.1.0), unsplit 126.6 to 140.2; stress 8 instances, core peaks 563.4 and 547.6, exit 0, 0 clobbers, 0 stray writes. `npm run perf:audit -- check … --stamp` passed. Cycle meter: EVEN 136.2, RAND 134.2, FILL 134.9, dear 128.1/128.1/134.2, listen 35.7.

**The package.** `npm run module:dev -- scat-johnson --build-only --cycles 160 --cycles-kind modeled --state 96 --slots fx2 --buffer 15870`: SHA-256 `2dc763f81cae4984…`, DSP 1,332 words (1,306 in 0.1.0), no hooks, no stock-code sites; the same bytes with Ubuntu's m68k GCC and the pinned GCC 16.2.

**On the unit** (7 December 2026, the owner's MKII, OS 1.40C; flashed base 0.8.4 `34fe3dd9`; a development twin of main's base, `build_core.py` with the beta flags but the controller rows and the sample editor (which did not fit a flash slot with `--dev`), plus `--dev`, RAM-booted as `17abd3e0`; the owner's project on bank C pattern 04, 125 BPM, Part 2, which matched its saved copy; T2 and T4 play samples, T1 a kick, muted at the mixer):
- 0.1.0 (the published package, `4f834c3e`), timed trial: picked on T2 FX2 (SIZE 1/16, defaults) and played 10 s; SIZE 1/4 for 20 s; DENS 127, PTCH +63, REV 40 for 16 s; the same on T4 and T1, REV 127, 40 s; then on T5, T6 and T7 too (T3 and T8 were refused: the base keeps those blocks) with five loader picks; at 80 BPM 30 s and four stock picks on T3; at 60 BPM 24 s and two picks. `health` every 2 s: DSP frames advancing, 0 loader stalls, 0 errors, no new stall or crash record. **The reported DSP STOPPED did not happen on this unit**: the cause above is a defect in the code, not a reproduced failure.
- 0.1.1 (`2dc763f8`), timed trial of 240 s: T2, T4 and T1 at SIZE 1/4, DENS 127, PTCH +63, REV 127, played 24 s at 60 BPM, two stock picks on T3, 16 s at 125 BPM. Verdict: "no crash, stall, freeze or skipped track logged during the trial"; rolled back. A second 150 s trial took the screenshots (`media/capture.json`); same verdict.
- Then the full test procedure on the same unit and the shipped package (below): steps 1-4 and 6-10 passed, step 9 priced it at 0.1 % of a frame at rest (CPU meter -0.2), the curve first 0.8, each 0, admitted on the empty and the medium pattern (C04 medium on this project, longest frame 90 %). An earlier standalone `device:price` read 0 at rest and a curve of 0/0 (C04/C02, T1 T5 T6 T7); a first try on C01 was refused, since C01 is no medium pattern here (stock alone 39.7 %).
- Not tested: an MKI (the report's), the reporter's set (Tape Echo 0.1.9, Euclid 0.1.5, USB Audio Out 0.4.3, Direct Jump Kyoti 0.2.0), a Keep, a Part save or reload or a power cycle with it saved, listening (nobody listened during the trials), recording over USB.
- During this session a hand-navigated FUNC+PART menu saved Part 2 of bank C once by mistake (the popup kept its cursor); it was put back from Part 3, byte-identical, and saved again: the Part hashes equal those read at the start. The `reload` step avoids this.

### Test procedure: scat-johnson 0.1.1-experimental, 2026-12-07

Build: revision `63896f710be1`, package `0.1.1-experimental.mwrm` SHA-256 `2dc763f81cae4984b3be2286575437e3ae4249777a24da5f7c24b3a867e1e73d`. `npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.1-experimental.mwrm --no-emulator --share /tmp/modwerk-share.sock --scene 'bank C test bank, C01-C04 played on Part 2 for this run (Part 2 = Part 1'\''s saved copy), stopped, 125 BPM' --measure-pattern 4 --pick-pattern 2 --price-tracks T1,T5,T6,T7 --price-base 'development twin 17abd3e0dc9f9dbb of main'\''s base 0.8.5 (ddb56b72), RAM boot, without the sample editor; MKII, OS 1.40C' --out ~/.cache/modwerk-local/ot/scat-2756/procedure`, 550 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- scat-johnson` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- scat-johnson` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 2 on C01: working = saved, saved once so that RELOAD works at the end; T1, T5, T7, T8 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-local/ot/scat-2756/procedure/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-local/ot/scat-2756/procedure/device-test.md ~/modwerk/.wrangler/fix-scat-2756/public/octatrack-modules/scat-johnson/0.1.1-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 2 on C01: Part 2 on C01 reloaded, mutes back to T1, T5, T7, T8; working = saved | `node scripts/device.mjs try ~/modwerk/.wrangler/fix-scat-2756/public/octatrack-modules/scat-johnson/0.1.1-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log ~/.cache/modwerk-local/ot/scat-2756/procedure/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/ot/scat-2756/procedure/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out ~/.cache/modwerk-local/ot/scat-2756/procedure/price.json --scene 'bank C test bank, C01-C04 played on Part 2 for this run (Part 2 = Part 1'\''s saved copy), stopped, 125 BPM' --write --base 'development twin 17abd3e0dc9f9dbb of main'\''s base 0.8.5 (ddb56b72), RAM boot, without the sample editor; MKII, OS 1.40C' --curve T1,T5,T6,T7 --pick-pattern 2 --measure-pattern 4 ~/modwerk/.wrangler/fix-scat-2756/public/octatrack-modules/scat-johnson/0.1.1-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 2 on C01: back on C01 from C04; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/ot/scat-2756/procedure/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| SIZE 1/4, pitched up and reversed, at 60 and 125 BPM | the head's wrap is the change; these settings take it furthest past the ring | 0.1.1 timed trial, T1, T2, T4 at DENS 127, PTCH +63, REV 127, played 24 s at 60 BPM and 16 s at 125 | no DSP stall, verdict clean |
| Loader picks while repeats play | DSP STOPPED is reported when a host transfer to a core never completes | two stock picks on T3 FX2 during the 60 BPM run; step 7's picks | every pick ran within 120 ms, 0 loader stalls |
| Both DSP cores, several instances | the wrap runs per instance on either core | T1, T2, T4 by hand; T1, T5, T6, T7 in step 9's curve | admitted, nothing dropped |
| A low FX2 block (Y:$4000) with the head far behind | before the fix a reversed head could wrap below address 0 | verify.py gate 3 in dsp_host (the model's reach), and the 60 BPM run above on the unit | within 15,766 of 15,870 words; no stall |
| Saved in a Part, Part reload, project reload, power cycle | unchanged by this fix (no state or ColdFire change) | not run: every trial rolled back | not tested |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 2dc763f81cae, MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").
## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

6 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host` from `~/.cache/modwerk-upstream`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`); no label is a prefix of another; state inside X:(r7+$00..$5f); proc returns with m4 and m5 linear again. Bit for bit against `reference.py`: every MODE at a dense setting at 120 BPM, the defaults at 90, 120 and 174 BPM, every SIZE at 140 BPM with DENS 127, every LEN at 160 BPM, every knob swept while events play, a tempo change while playing, a 5-frame trig split every block with a trig word every frame, a trig word without a split, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every MODE at the dearest setting; DENS 0 and MIX 0 leave the track bit for bit; every MODE falls silent within 6 s after the input stops (LEN 16 at 60 BPM).
- perf.py (`evidence/performance.json`): worst 151.8 executed instructions a sample, with a trig split at every position 1-15, every MODE's dearest setting, the defaults and a moving pattern at 120 and 300 BPM; unsplit at most 139.8. Stress: eight instances, four a core, every knob moving every block, trig splits, `-guard 0x4000 -guard-shared -dirty`: exit 0, 0 clobbers, 0 stray writes, core peaks 559.9 and 544.9.
- Cycle meter in verify.py, executed instructions a sample, unsplit: EVEN 135.7, RAND 133.6, FILL 134.4 at a dense setting at 120 BPM; 127.6 to 134.4 at the dearest setting of each MODE at 300 BPM; 35.2 while listening. SPRING REV is 314.19 on the same stock image.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## The package

Built with `npm run module:dev -- scat-johnson --build-only --cycles 160 --cycles-kind modeled --state 96 --slots fx2 --buffer 15870`: 160 against perf.py's worst 16-frame block of 151.8 executed instructions a sample (a trig split every block, every knob moving, 300 BPM), 96 state words. The emulator runs below used an earlier package built at 150, `--slots both` and buffer 0 (f8ba7e07): the same DSP code, a different recipe.

## In octemu (an emulator, not a unit)

6 December 2026, `~/coding/octemu` (QEMU ColdFire + dsp56300, octemu a31e912 plus the DTIM audio-clock fix), MKII panel, OS 1.40C, RAM twin of base 0.8.4 (guard build 470342f3), the package `module:dev -- scat-johnson --cycles 150 --state 96` built (SHA-256 d0c2aff7…).

- Trials: before the emulator fix octemu's host-time timers read about 30,000 frame entries a minute as late and the base rolled every trial back. After it, two `module:dev --pick T1:FX2` trials still logged 46 and 2 late entries (the emulator falling behind real time) and were rolled back; a `device try` through `serve` then passed ("no crash, stall, freeze or skipped track logged") and was kept. The kept module survived a restart and was restored on T1 FX2.
- Pick by keys (T1, FUNC + FX2, LEVEL to SCAT JOHNSON, YES): the base's price box read DSP +7 %, MEM +27 %, then the SETUP page showed EVEN, VARY, PTCH, REV, FILT and SWAP and the FX2 page SEED, DENS, SIZE, LEN, GATE and MIX (`media/ot-setup.png`, `media/ot-controls.png`, `media/capture.json`).
- Played by the owner in octemu's window, who then asked for the release. The emulator's audio falls behind real time on this Mac, so this is no judgement of timing on a unit.
- Test procedure with `--target emulator` on the package f8ba7e07 (the review fixes in): steps 1 (software checks), 3 (build), 4 (DSP cost model), 6 (read the unit) and 10 (put back) passed. Step 7, the scripted pass: picked on T1 FX2 (frame peak 715 per mille, admitted in 270 ms) and T5 FX2 (891, 112 ms); on all eight tracks at once, playing, CPU 685 per mille, T1-4 peak 752, T5-8 peak 897, none refused; 12 of 12 Part switches ran their own effects within 3 s; the inventory was unchanged at the end. The base's self-test failed with "a frame late" (longest frame 4,817 µs) and 100 late frame entries. Control on the same emulator session: the released Glitchbox 0.1.0-experimental failed the same self-test ("a core over 90 %, a frame late", 57 late entries, the brake on), so this is octemu not keeping up with the self-test's load, not evidence about either module. Steps 8 (soak: octemu has no USB MIDI port) and 9 (cost: emulator load figures are not the unit's) were not run.
- `device:price` in octemu (emulator figures, not the unit's; every run listed): on the fixture pattern (stock 54 % frame, 68.8 % longest frame) at rest +0.1, +0 and -0.3 points, in use +0.3, +0.1 and -0.4. With a trig every four steps on T1-T6 (stock 81 % longest frame) at rest +1.3 and +0.8, in use -0.5 and +3.1; the last run's 3.1 is the listed price. The instance curve on T1, T3, T6, T7 read -12.4, -12.4, +0 and +3.4, booked first 3.4, each 3.4 (`evidence/frame-cost.json`); admitted on the empty and the medium pattern, nothing dropped. The cost at rest over 0.2 points is excused by the owner's `release-cost` waiver for this version.
- `pick:` by name could not read the chooser's names (the module's descriptor sits above this twin's 0x40d00000 MEM window); the key pick works.

## On the unit

Not tested: the owner waived the hardware run for 0.1.0-experimental on 6 December 2026 (sdk/approvals/scat-johnson-build-approval.json). Aliasing: not tested (pitched repeats read the ring linearly interpolated at 2, 1.5, 0.75 or 0.5 times speed with no anti-alias filter).

## Test procedure on the shipped package (4f834c3e)

`npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --no-unit --no-emulator` (no unit: owner waiver; the octemu emulator runs above used package f8ba7e07, the same DSP code with an earlier recipe). Steps 1-4 passed; 5-10 not run; 11-12 by hand: the owner played it in octemu.

### Test procedure: scat-johnson 0.1.0-experimental, 2026-12-06

Build: revision `fdbe9a72b05f`, package `0.1.0-experimental.mwrm` SHA-256 `4f834c3e022514b63a96784ad58c5149132d1f7a2bcdbee2fcc56aa772f6665f`. `npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --no-unit --no-emulator --out DIR`, 31 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- scat-johnson` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- scat-johnson` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | not run: left alone with --no-unit | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out DIR`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` |  |
| 7 | Scripted unit pass | unit | not run: left alone with --no-unit | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry DIR /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm` |  |
| 8 | Soak | unit | not run: left alone with --no-unit | `node scripts/device.mjs try /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --log DIR`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start DIR` |  |
| 9 | Cost on the unit | unit | not run: left alone with --no-unit | `npm run device:price -- --share /tmp/modwerk-share.sock --out DIR --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm` |  |
| 10 | Put back | unit | not run: left alone with --no-unit | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start DIR` |  |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| | | | |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Not tested on a unit: left alone with --no-unit.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").
