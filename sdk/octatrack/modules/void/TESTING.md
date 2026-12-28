# Void testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

**Unit authority:** [evidence/unit-runbook.md](evidence/unit-runbook.md) — every Stage 1/2/3 pass/fail.  
**Tick sheet:** [evidence/unit-results.md](evidence/unit-results.md) · **Commands:** [evidence/unit-commands.sh](evidence/unit-commands.sh) · **Screenshots:** [media/capture-plan.json](media/capture-plan.json) · **Qual fill-in:** [evidence/qualification-fillin.md](evidence/qualification-fillin.md)

## 0.1.2 against 0.1.1, 26 December 2026: the same sound for less DSP time

Everything up to the unit table ran in the DSP emulator on a Mac. Every unit result further down is of 0.1.0 or 0.1.1, and so is `evidence/hardware.md`; `evidence/cpu-price.json`, `evidence/frame-cost.json` and the pictures in `media/` are of 0.1.2.

What changed: each stage (noise, filters, DRV, AM, WID, BAL) runs over the whole block instead of one long loop with a branch per stage per sample, and only the FDBK loop goes sample by sample. The three scratch buffers of 16 words lie in the instance's own block. The code for AB, CD, EXT and the physical input, which no setting could reach, is gone; it is still in `upstream/modules/void/void.asm`. r1 to r5 are set to step linearly at the start of every call, and init sets r5 so before it clears the state: 0.1.1 did not, and an r5 left wrapping by another effect would have kept part of the state uncleared. Knobs, tables, defaults and latency are unchanged.

| | 0.1.1 | 0.1.2 |
|---|---|---|
| Program words a core | 1,274 (629 code, 645 table) | 1,042 (397 code, 645 table) |
| State words | declared 132 | 68 ($00 to $43), most of them scratch |
| Chip model, whole block, cycles a sample | 537.3 | 162.1 |
| Chip model, a trig inside the block | 554.4 | 189.1 |
| Executed instructions a sample, a trig inside the block | - | 141.1 |

Dearest setting: SRC TRCK, MODE 2, HPF and COLR closing, DRV and WID up, over loud noise; the model ran all 48 branch combinations. The package should declare **142 executed instructions**, which the base books at 7/4: 249 cycles, so eight copies take 1,992 of the 3,120 it has on T5 to T8.

| Check, all in `dsp_host` | Result |
|---|---|
| `identity.py` (part of `verify.py`): 36 cases, 376 renders against pins taken from 0.1.1. Every knob at both ends, every MODE and SRC, knobs that jump and ramp, LFO dirt, a trig split after 1 to 15 frames, address registers left wrapping before init and before every call, both cores, eight copies on one core, silence, full scale, -1.0, clicks, DC, the state filled from two seeds | every sample equal |
| 40 one-line faults planted in the new source, `identity.py` on each | 39 caught; the last sets init's m5 to $fffdff instead of $ffffff, which clears the same words in the emulator |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.1 | 49 of 49 renders equal; it still ends with DIFFERS because the state words moved |
| 120 more random stereo renders, output and the kept state after every block (mapped to the new cells) | equal |
| `verify.py` | all pass, as before. Its two-seed check now fills the instance's own block; until 0.1.1 it filled words VOID never uses |
| `perf.py bench`, now with trig splits | worst 141.0 instructions a sample, 0.51 of LO-FI's 275.44 |
| `perf.py stress`, now eight copies on a core with trig splits, 3 s | no stray write, no clobber, no hang; peak 1,085.2 instructions a sample |

A shared-table variant exists as a trial: 551 program words fewer. It is not in this version, because its cutoffs move by up to 0.22 % and its LFO rates by up to 0.33 %, so it is not the same sound sample for sample.

### Instruction forms new to the chip in VOID

Compared with stock's DSP code, 32 other modules of this repository and 0.1.1, by operation, registers and parallel move. Every operation and every move below runs somewhere already; these pairs are new.

- Moves: `x:(r5)+,b b,y1` (stock has `x:(r1)-,b b,y1`), `x:(r5),x0 a,y1` (Phaser has `x:(r1)+,x0 a,y1`), `p:(r5),x1` (Resonator).
- With a parallel move: `asr a x1,x:(r)+`, `mac -y0,x0,b a,x1`, `mac x0,y1,a b,x0`, `mac x1,x0,b x:(r)+,a`, `mac y0,x0,a x:(r)+,b`, `mac y0,x0,b x:(r)+,a`, `mpy -x0,y1,a x:(r),x0`, `mpy y0,x0,a x:(r),x1`, `sub a,b x0,x:(r)+`, `sub x0,b x0,x:(r)+n`, `sub x1,b y1,x:(r)+`, `sub y1,b a,x:(r)+`, `tfr a,b x0,x:(r)+`, `tfr b,a x:(r)+,b`, `tfr x0,a a,y1`, `tfr x0,b x:(r)-,x0`, `tfr x1,a x:(r)+,x1`.

### Test procedure: void 0.1.2-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `6d9b5883939760a1443806ca20dc26fb2f2f6b470fc836bb60b7dda9d85b6d31`. `npm run test:procedure -- void --package public/octatrack-modules/void/0.1.2-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.2, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 32 % on T1-T4 and 41 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (void and verberation) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.1, two takes of each | closest pair of bars 3.3 dB below the signal; two takes of the old version: 3.4 dB (its noise is new in every take, the level is the same); no gap, no skipped frame |
| A Part set up with 0.1.1 and still in memory when 0.1.2 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.1; a power cycle with it installed; an MKI | not tested |

## Build under test

| | |
|---|---|
| Version | `0.1.0-experimental` |
| USB package | `public/octatrack-modules/void/0.1.0-experimental.mwrm` |
| SHA-256 | `333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c` |
| Native source SHA-256 | `0e489bf772ed79b0623d8c23b5e2c7430392ce0322f37eecf8bdbd052fb82550` |
| Perf stamp | `c534edb6bf36…` |
| Session / share | `/tmp/modwerk-dev.sock` · `/tmp/void-modwerk-share.sock` |

## 0.1.1-experimental — 4 December 2026 (BAL clip fix, #2610)

| | |
|---|---|
| Version | `0.1.1-experimental` |
| USB package | `public/octatrack-modules/void/0.1.1-experimental.mwrm` |
| SHA-256 | `6a12608622c77e3d60d06be8faf6c0b2004cdfa6b726f0b351431e35d2998cff` |
| Twin | `0c8b6906b80812ae` (pr2352-hooks-audio-exact-b-20261130) on MKII; flashed base `ddb56b72` |
| Tester | agent (ilia-murzinov session) |

Host (`dsp_host`) before the unit pass:

| Check | 0.1.0 | 0.1.1 |
| --- | --- | --- |
| `verify.py` BAL 1 / 64 / 127, dry 0.95 sine at 55 Hz vs `void_ref.py` | FAIL, max 27,970 / 1,772,173 / 3,544,348 LSB | PASS, max 1 / 7 / 15 LSB |
| `verify.py` other gates | all pass | all pass |
| `perf.py bench` worst (dear LFO), instructions/sample | 289.1 | 293.1 |
| `perf.py stress` four instances, per-core peak | 1156.6 | 1172.6, no clobber, guard clean |
| Static loop span (cycle_count) | 375 | 383 (+8 words) |

### On the unit — 2026-12-04

| Check | Result |
| --- | --- |
| Trial load / rollback | PASS — clean verdict, rolled back (also evening re-run on tip `4fcb1e500`) |
| `pickid:T1:FX2:33` on empty A02 | PASS (`pick:VOID` still MEM-blocked, #2519) |
| CPU price | PASS — `evidence/cpu-price.json`; `resources.cpuPrice.value` **0.1** |
| Frame curve | PASS — `evidence/frame-cost.json` first/each **0/0** after curveFit on noise-bound adds; admission empty+medium admitted, 0 dropped |
| OT UI captures | moduleVersion set to 0.1.1 on existing chooser/page1/setup shots (pages unchanged); replaced for 0.1.2 on 28 December 2026 |
| Step 7 scripted `device:test` | Trial clean; chooser name scan then fails MEM at `0x40d498a9` (#2519). Place via `pickid` for the rest. |
| Step 8 soak | PASS — `octatrack-soak.mjs` 120 s / 2400 ops, seed `442974154`, profile mix; `evidence/procedure-2026-12-04/soak.json` |
| Step 11 MAIN/CUE rec | PASS — 8 s on A01 with VOID on T1 FX2 (`rec`); USB ch 8/9/16/17 peaked; longest exact-zero run ≤8 samples; no dropouts |
| `test:procedure -- void` | Step 1 blocked: board claim `octatrack/void` still held by @repeat98 on #2617 (asked to move to #2635) |

Edge cases for this change:

| Case | Why | How run | Result |
| --- | --- | --- | --- |
| BAL 127 on a loud track | opposite-polarity near full scale clipped | host `verify.py` BAL 127 vs `void_ref.py` | pass (15 LSB) |
| Middle BAL on loud dry | mid-range also clipped before | host BAL 64 | pass (7 LSB) |
| Soft BAL | near-dry still mixed wrong | host BAL 1 | pass (1 LSB) |
| BAL 127 / 64 / 1 by ear on a loud track | hear the clip fix (pure noise at 127, no peak crunch at 64) | person at the panel, same package `6a126086…` | pass (ilia-murzinov, 2026-12-04) |
| Fourth instance / core | +1.4 % instructions may shrink the refuse margin | not re-run this pass | not run: keep maxInstances 3 from 0.1.0 |

## On the unit — 2026-12-01 Stage 1 (agent)

| | |
|---|---|
| Model | MKII |
| Flashed base | `eb6679620d0c9ed7` |
| RAM twin | `0c8b6906b80812ae` (`pr2352-hooks-audio-exact-b-20261130`) |
| Scene | Empty project, Part 1, bank A, transport stopped unless measuring |
| Tester | agent (ilia-murzinov session) |

### Stage 1A scripted `device:test`

**FAIL (harness):** after trial start, `chooser_names` / `pick:VOID` reads stock FX name bytes at `0x40d498a9` outside this twin's MEM window (`0x40000400–0x40cfffff`). Same block hits `device:price` when it calls `pick:VOID`.

Workaround for the rest of Stage 1: long `try` trial + FX2/FX1 **id2pos + encLEVEL** place (VOID id `0x21` → FX2 row 15, FX1 row 11).

### Stage 1B (manual during trial)

| ID | Result |
|---|---|
| P1 T1 FX2 VOID | PASS (live id 33) |
| P2 T1 FX1 VOID | PASS |
| P3 T5 FX2 VOID | PASS |
| P4 T1+T5 FX2 | PASS (both live 33) |
| S3 every track FX2 | PARTIAL — T1–T3 and T5–T7 PASS; T4/T8 not VOID (see Stage 2 recheck: base refuse ~+18%) |
| D/W knob sweeps | PASS (no crash; BAL/DRV/FDBK/SETUP moved; screenshots) |
| Loader | PASS — accepted 74/74, rejected 0, errors 0 |
| Crash / stall | PASS — none recorded |
| A1–A3 USB rec | PASS with note — `/tmp/void-rec.wav` 6 s MAIN+CUE, scrape audible (rms ~0.25), **0 dropouts**; click detector fires heavily on noise (expected) |
| Screenshots | PASS — `media/ot-chooser.png`, `ot-page1.png`, `ot-setup.png` |
| C1 cpu price | PASS — `evidence/cpu-price.json`; `resources.cpuPrice.value` **0** (frame interrupt unchanged 24.4 %; DSP T1–4 +7.6 points in use) |
| C2 frame curve | PASS — remeasured on medium A01 (stock alone 84.4 %); `first` 4.6 / `each` 0.9; admitted empty A02 + medium A01, 0 dropped / 0 stalls |
| Undo | PASS — `recover` → inventory `[]`, Part reload+savepart |

### Test procedure: void 0.1.0-experimental, 1 December 2026

`npm run test:procedure -- void --published --share /tmp/void-modwerk-share.sock --no-emulator --out /tmp/void-procedure --soak-seconds 120 --pick-pattern 2 --measure-pattern 1 --price-base 0c8b6906b80812ae --scene 'MKII, twin 0c8b6906; bank A A01 medium / A02 empty, Part 1 stopped'`

Package SHA-256 `333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c`. Twin MEM window blocks scripted `pick:NAME` / `device:test` chooser scan; Stage 1 covered the same gates by hand with id2pos LEVEL jumps and the medium test bank above.

| # | Step | Result |
| --- | --- | --- |
| 1 | module:doctor | passed (every integration point green after package import) |
| 2 | modules:compat | passed |
| 3 | name the build | `333dd706` (published `.mwrm`) |
| 4 | cycle / perf stamp | passed (`evidence/performance.json`, stamp `c534edb6…`) |
| 5 | emulator rehearsal | not run (`--no-emulator`) |
| 6 | read the unit | passed (empty project; Part saved; A01 medium / A02 empty prepared) |
| 7 | `device:test` | harness FAIL (MEM `0x40d498a9`); replaced by manual trial: FX1/FX2, T1/T5, three/core, sweeps, screenshots, USB rec, recover |
| 8 | soak | not run as scripted MIDI soak; multi-track place + play during Stage 1B instead |
| 9 | `device:price` | passed manually: rest 0, first 4.6, each 0.9; admission empty+medium (`evidence/cpu-price.json`, `evidence/frame-cost.json`) |
| 10 | put back | passed (recover → inventory `[]`, Part DELAY) |
| 11 | by hand (README / captures) | passed: chooser, page1, setup PNGs; MAIN+CUE rec 0 dropouts |
| 12 | submitter | Stage 2: Keep, power cycle, listening — not run |

### Stage 2 (person) — 2026-12-02

Package SHA `333dd706…`. Tester: developer (ilia-murzinov). Keep accepted that day; post-cycle inventory VOID handle 33 on base `eb667962`.

| ID | Do | Result |
|---|---|---|
| H1 | Listen BAL 0→127 LFO, then SRC TRCK | pass |
| H2 | DRV / FDBK / COLR / HPF / WID sweeps | pass |
| H3 | Two instances (T1+T5 FX2) while playing | pass |
| H4 | SAVE Part with VOID, RELOAD Part | pass |
| H5 | SAVE project, reload project | pass |
| H6 | Keep this package, power cycle | pass |
| H7 | Beside one other module you use | pass |

**Fourth instance (review follow-up, same package, flashed `eb667962`, 2026-12-02):** T1–T3 and T5–T7 FX2 VOID by hand OK; **T4 base-refused** (unit asked for about **+18%** — not an id2pos miss). Listing `maxInstances` set to **3** per DSP core.

### Stage 3 `device:qualify --keeps-ok` — not run

Needs explicit Keep OK after Stage 2.

## Stock flows

Not tested.

## Sound quality

`npm run fx:audit` on 1 Dec 2026, TRCK scrape (BAL 100, SRC TRCK, REL 20, mild DRV/FDBK; renders in `out/fx-void-renders-trck`):

| Check | Result |
|---|---|
| Idle after input stops | OK (digital silence) |
| DC alone / DC+tone | OK (about −73 dBFS) |
| Rails / clipping | 0 on every tone |
| Aliasing (−60 dBc limit) | FAIL on every tone (~−17 to −19 dBc) |

Aliasing fails on purpose: BAL above 0 mixes free-running noise into the tone. LFO at BAL 127 also fails idle by design. Hardware listening is Stage 2.

## Performance

0.1.0, before `evidence/performance.json` was measured again for 0.1.2: static 375 · measured 289.1 · vs LO-FI 1.05× · stress 4×/core 3 s guard/dirty clean. Stock SHA `164f3122…af0a84e`.

Unit CPU price 2026-12-01: frame interrupt +0; DSP core with VOID +7.6 points vs before.

## Render gate

`verify.py` (LFO/TRCK + two_seeds): all gates passed.
