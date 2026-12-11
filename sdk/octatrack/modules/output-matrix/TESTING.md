# Output Matrix testing

Nothing has been run on hardware. Every result below comes from the headless ColdFire emulator (octabam's `ot_emu`) with `--mkii --dsp`.


**Names.** On 9 Oct 2026 the module was renamed from Phones Routing (key PHONES ROUTING) to Output Matrix, the box title from ROUTING to OUT CFG and the third mode from ROUTED to MATRIX. Records below that predate the rename are written with the new names; the images PHNROUTE3, PHNSTAT8 and PHNSTAT9 showed the old labels. Behaviour is unchanged.

## Setup

**Image.** Built with Modwerk's vendored octabam tools (`make bus REMIX=output-matrix`):
- built in a scratch copy of `sdk/octabam`, with this folder linked in as `modules/output-matrix`;
- the remix is the stock effects plus OUTPUT MATRIX.

**Base OS.** The developer's own OCTATRACK_OS1.40C. Its MAIN OS SHA-256 is `164f3122…0a84e`.

**Project.** A copy of the developer's template project, staged with `stage_card.py`.

## Stage 1: CUE CFG row and project load

| Check | Method | Result |
| --- | --- | --- |
| AUDIO page draws MATRIX | PROJ, CONTROL, AUDIO, RIGHT, DOWN×2; LCD capture | Three rows inside the CUE CFG box; TRACK 8 keeps two |
| YES on MATRIX | write watch on `0x80000037` | `<- 2` from the module's `set_mode` |
| Project with `CUE_STUDIO_MODE=2` | load, write watch | module image stores 2; stock 1.40C stores 1 (STUDIO) |

## Stage 1: CUE + LEVEL and the LEV box

| Check | Method | Result |
| --- | --- | --- |
| MATRIX, CUE + LEVEL +2 on a track whose cue level is 108 | write watch on `0x80000c51..` | `0x80000c55 <- 2` (108 counts as MAIN, then +2 = PHNS), at the stock store `0x4004ea90` |
| Then +6 | same | `<- 8` (MNR) |
| LEV box while turning | LCD captures | PHNS, MNR, MAIN, MNL, M+P and OFF all fit the box |
| LEV box with CUE held, no turn | LCD capture | label OUT |
| NORMAL, CUE + LEVEL −5 (regression) | write watch | `0x80000c55 <- 0x67` (108 → 103) at `0x4004ea90`, the same as stock 1.40C |

## Stage 2: the level page

These checks read the 512-byte page ring at `0x80005460` (`--mem-dump`) and peek the copies core 0 reads (`--dsp-peek 0:X:0x4800,64;0:X:0x2800,64`).

| Check | Result |
| --- | --- |
| MATRIX, T3 set to PHNS, template MAIN 127 and MIX 64 | All four ColdFire pages and both DSP banks: `$29 = 0040` (unity), `$37 = 007f`, `$38 = 0040`, `$39 = 0020` (T3 = 2), `$3a = 0000`, `$3b = 0001`. On the DSP each word carries the transfer's `03` tag byte. |
| NORMAL, the same project | The first page is byte-identical to stock 1.40C's (128 bytes) |

## Stage 3: the DSP mixdown

**Setup.** The fixture is octabam's one-THRU card (`stems_fixture.py --thru1`, built from a copy of the template project):
- T1 plays inputs A/B; the input is `stems_in4.wav`, or a 4-channel 1 kHz tone with L = R for the mono checks.
- `--main-level 64`; the fixture's own levels are MAIN 127 and CUE 64; MIX is 64.
- Track mutes are cleared (`0x8000000a = 0`).
- CUE CFG is poked to 2. T1's destination is poked into `0x80000c51` 20 frames after the transport start.

**Measurement.** RMS over the last 2,000 samples of core 0's eight TX0 ring words: w0/1 CUE, w2/3 MAIN, w4/5 PHONES.

| Case | w0 w1 (CUE) | w2 w3 (MAIN) | w4 w5 (PHONES) |
| --- | --- | --- | --- |
| Stock path (NORMAL), MASTER off | 0 0 | 1,569,687 1,519,988 | 1,022,356 992,087 (the MIX blend) |
| MAIN | 0 0 | 1,569,659 1,519,960 | 0 0 |
| CUE | 398,619 385,998 | 0 0 | 0 0 |
| PHNS | 0 0 | 0 0 | 398,619 385,998 |
| M+C, M+P, C+P, ALL | each routed pair as above, the rest 0 | | |
| OFF | 0 0 | 0 0 | 0 0 |
| MNL, MNR, CUL, CUR, PHL, PHR, with L = R and every level at 127 | 1,901,365 on the one jack named, 0 elsewhere (stereo MAIN: 1,901,363 on each side) | | |
| MKII (`--mkii`), PHL | | | 0 / 280,921 (left on word 5, as stock's MKII swap) |
| MASTER on, MAIN | 0 0 | 1,545,956 1,499,461 (stock's master path: 1,545,960 1,499,465) | 0 0 |
| MASTER on, PHNS | 0 0 | 0 0 | 1,595,264 1,544,774 (T1 direct; MAIN carries T8, which T1 no longer feeds) |

**What the numbers show**
- MAIN in MATRIX matches stock MAIN to within 28 LSB.
- CUE and PHONES sit at MAIN ÷ 3.936. That is (127/64)², because MAIN is set to 127 and CUE and MIX to 64: the stock MAIN/CUE level law.

**NORMAL and STUDIO against a control image**
- The control is the same remix built without the module.
- CUE and MAIN are bit-identical once the two captures are aligned (0 LSB over about 3,090 samples).
- PHONES differs by about −65 dB of peak. Stock's MIX ramp settles to a value that depends on its whole history (STEM_REC.md 18.3), and the two images run a different number of frames before the transport starts.

**Cost**, `--dsp-stopwatch 0:0x257:0x2d5`, instructions per 16-sample frame:

| Case | First version | Lists | Now | Stock |
| --- | --- | --- | --- | --- |
| MATRIX, every track to MAIN | 3,534 | 1,987 | 1,166 | 825 |
| MATRIX, T1 to ALL, the rest MAIN | 3,846 | 2,752 | 2,527 | 825 |

In the common case, where tracks go to MAIN, the module costs core 0 about 21 more instructions per sample than stock. With all three buses in use it costs about 106 more. The phones hook costs 118 against stock's 191.

What the optimisation does:
- **Lists:** each bus has stereo, mono-left and mono-right lists. A stereo destination is two adds; a mono one is two multiply-accumulates by ½.
- **Skips:** these parts are skipped when not needed:
  - CUE when no track goes there and the inputs aren't cued;
  - PHONES when no track goes there;
  - the inputs' cue and DIR terms when their gains are 0 at both ends of the frame;
  - empty mono lists;
  - the bus ramps while no level moves.
- **Fast path:** when every track goes to MAIN in stereo and nowhere else, with MASTER TRACK off, MAIN sums straight from the audio blocks, as stock does.
- **Pipelining:** the per-track scaling stores one value while loading the next, at 3 instructions a track.
- **Rebuilds:** the lists are rebuilt only when a destination or MASTER TRACK changes.

The full routing table was re-run on each build. All 20 captures are bit-identical between the last two builds.

| Extra check | Result |
| --- | --- |
| DIR AB 127 (`0x80000031`), fast path and general path | MATRIX MAIN 4,868,309 / 4,790,252 against the stock path's 4,868,316 / 4,790,260 in the same image |
| MAIN level stepped 127 → 40 at frame 100 | MATRIX MAIN 790,742 / 735,284 against 790,754 / 735,295. Largest sample-to-sample step 5,208,734 against stock's 5,208,823: the ramp adds no click. |

**Found on the way**
- `move #1,x0` loads `$010000`: a short immediate into a data register lands in its top byte. With MASTER on, track 8's one-entry loop ran 65,536 times and the frame never finished.
- `dsp_asm` refuses a backward `bsr`, and writes `brset`'s target as an absolute address.

## Stage 4: converting cue bytes on a mode switch

Each check dumps the (LEVEL, cue) pairs in several places: bank 1's working Parts 1 and 2, bank 1's saved Part 1, bank 16's saved Part 4, bank 10's saved Part 2, the current bank's CS1 copy, the live bytes `0x80000c50`, and the per-bank save longs (`B + 0x9b332`). The card is read back with `--card-out` and `emu_card.extract_image`.

| Switch | Result |
| --- | --- |
| NORMAL → MATRIX (template, nothing cued) | Every cue byte becomes 0 (MAIN) in every dumped Part, the CS1 copy and the live bytes. Every bank's save long becomes 1. |
| MATRIX → STUDIO, with T3 first set to CUE by CUE + LEVEL | T3's cue byte = its LEVEL (127); every other track 0. The saved Parts convert alongside. |
| STUDIO → MATRIX (template with `CUE_STUDIO_MODE=1`) | Every track has a LEVEL and a cue level, so all become M+C (3): bank 1, bank 10's saved Part 2, the live bytes |
| Card after each switch | The other banks' `.work` files are rewritten in the background with the converted bytes (bank 8: `00`, then `03`). The current bank and `project.work` stay in RAM and CS1 until the project is saved, as stock keeps any unsaved edit. |

## The CUE click in ot_emu and on the unit (2 Dec 2026)

**In ot_emu, CUE loses a click sample now and then; on an MKII it does not.** Documentation only: no code changed.

- **Emulator.** At the measured 4,532 instructions a sample, with MATRIX, the metronome on and nothing routed to CUE, 52 click samples came out as 0 on CUE in a 3,000-frame run, every one the first sample of a 16-sample block, at moments that moved with load timing; MAIN and PHONES kept every sample (0.1.1 and 0.2.0 alike). At 6,000 instructions a sample nothing is lost, and NORMAL loses nothing at 4,532.
- **Why.** The frame starts when the output DMA is two samples from its ring half (DSR2 `$8070`/`$80f0`, P:$4b) and the mixdown runs first. The module mixes all 16 samples before stock packs the recorder and adds the click (P:$2d5, P:$2fe–$309), and the emulated DMA fetches a sample's word 0 one slot early, so on a late frame sample 0's CUE words go out before the click is added.
- **Unit.** MKII, the six outputs recorded on an audio interface (48 kHz, 40 s, clicks only: all tracks muted, MATRIX, PHONES, CUE and MAIN VOLUME 47). CUE L fitted from PHONES L by a 64-tap filter leaves −50.5 dB inside the clicks, the worst 1 ms −39 dB; a lost sample near the click's peak would leave about −16 dB. 0.2.0 on the author's flashed base `d98e1b35` and a build that finishes each sample in the loop (below) measured the same (−50.6 / −39.1 dB): the unit's frames have the margin the emulator's lack.
- **Not shipped.** A version that finishes each sample before the next (recorder pack as P:$55a, then the click, then the ring) removed the emulator's losses and matched 0.2.0 bit for bit where 0.2.0 is on time, but cost about 34 more instructions a sample on core 0 (5,449 against 4,908 a frame at the worst). With nothing to gain on the unit it was not released.
- **For the gate.** `verify.py` compares click peaks, not samples, on CUE: a sample-exact comparison of CUE with PHONES fails in ot_emu on this emulator timing, not on the unit.

## PHONES VOLUME (0.2.0, 1 Dec 2026, emulator only)

**What was read.** From the stock 1.40C image: the CONTROL > METRONOME page (draw `0x40066ce8`, keys `0x40067028`, LEVEL `0x40066fd4`, entry `0x40066fb8` with eight rows), its label, getter and setter tables (`0x400b2850`, `0x400b2870`, `0x400b28f4`, each referenced only by the immediates the manifest repoints), the bytes `0x8000005b..62` (CUE VOLUME `0x5e`, MAIN VOLUME `0x5f`), the project parser and writer for the `METRONOME_*` keys, the defaults routine (CUE VOLUME 32, MAIN 0), and the level page: stock writes up to word `$36`, its DSP reads none above `$36`, so `$3c` is free. The project loader refuses a project holding an unknown key (`-51` at `0x40086d3a`) and skips a line starting with `#`.

**Image.** OUTPUT MATRIX with the stock effects, SPRING REV given up, built with octabam's tools in a scratch checkout (the vendored tree's own native images did not start the DSP under either available `ot_emu`, baseline 0.1.1 included, so the older checkout that built the earlier records was used); `verify.py` runs against it. A 0.1.1 image built the same way is the control.

| Check | Method | Result |
| --- | --- | --- |
| The page | LCD captures, NORMAL then MATRIX | Nine rows; PHONES VOLUME between PREROLL and CUE VOLUME; N/A outside MATRIX and LEVEL leaves it; in MATRIX it reads the value and LEVEL +5 turns 32 into 37; the list scrolls to PITCH |
| Clicks per output | MATRIX, MASTER off, T1 OFF, click on, CUE and MAIN VOLUME 127; peaks over 3,000 frames | PHONES VOLUME 127: all three outputs peak at 8,258,048; 64: PHONES 2,097,152 = (64/127)²; 0: PHONES silent, CUE and MAIN unchanged; CUE VOLUME 0 with PHONES 127: CUE silent, PHONES clicks |
| No valid record | the check byte cleared | PHONES clicks at CUE VOLUME, as 0.1.1 did |
| Outside MATRIX | NORMAL and STUDIO, silent inputs, against the 0.1.1 control | All six outputs bit for bit the same; PHONES VOLUME 0 and 127 play the same |
| MATRIX MAIN | the same | Bit for bit as 0.1.1 |
| Load, no line | the fixture's project with METRONOME_CUE_VOLUME=100 | PHONES VOLUME 100 |
| Load, with the line | `#METRONOME_PHONES_VOLUME=10` after MAIN VOLUME | PHONES VOLUME 10; stock 1.40C and 0.1.1 load the same file (LOAD PROJECT handled, CUE VOLUME 100) |
| Save | PROJECT > SAVE with PHONES VOLUME 77 | `project.work` and `project.strd` hold `#METRONOME_PHONES_VOLUME=77` right after `METRONOME_MAIN_VOLUME`; 0.1.1 writes no such line |
| Reload | that saved card, a fresh boot | PHONES VOLUME 77 |
| Power cycle | CS1 of a run with 55, then `--cs1-in --no-post` | 55 kept, MATRIX kept |

`verify.py` checks 12 and 13 run these; the whole gate passed on the final 0.2.0 source (1 Dec 2026, every check from 1 to 13, under the same `ot_emu`). The independent code review found the battery-RAM record missing from `battery-ram.json` (added), the record's two bytes written one at a time while the frame interrupt reads them (now one word), and two checks in `verify.py` that could fail by chance (fixed).

**Found on the way, not from this change.** In MATRIX, with nothing routed to CUE, CUE sometimes drops the first sample of a 16-sample block during a click (48 samples over 3,000 frames in 0.1.1, about as many in 0.2.0, at moments that move with load timing). Not yet traced.

**On the unit (1 Dec 2026, MKII, OS 1.40C).** Tester: Nathaniel Pavel, on their own Octatrack MKII. A private test base 0.8.6 (identity `d98e1b35…`, this branch's sources with the base's pins moved to them) was RAM-booted over USB from the flashed base `eb667962…`; it restored 13 of the 14 kept modules (the base-bound ones stay with their base). The 0.2.0 package (`1e692d54…`, 4,870 B, 30 sites) ran as a trial in RAM that was never kept. The project loaded was in MATRIX. Reported by the tester, by ear and on screen:
- PHONES VOLUME is the row above CUE VOLUME and reads N/A when OUT CFG is not MATRIX.
- In MATRIX, PHONES VOLUME sets the click in the headphones.
- CUE VOLUME and MAIN VOLUME still set the click on CUE and MAIN, independently of PHONES VOLUME.

The trial's own verdict: no crash, DSP stall, frozen UI or skipped track. The unit's log for that boot: CPU at most 100% and one UI pause of about a second (2,809 frames) in the first five minutes, the window the install ran in; 43% otherwise. When the 2-minute trial ended, its rollback was asked while the pattern played: the base pressed STOP itself and refused it as unsafe (its documented answer to a change asked while playing), so the module stayed until the power cycle. PLAY started the sequencer again.

**Not run on the unit.** Saving and reloading the project, and a power cycle with the value kept (the emulator covers both); a flashed base; CPU price and performance records for 0.2.0.

### Test procedure: output-matrix 0.2.0-experimental, 2026-12-08

The package relinked against base 0.8.6 (`e05aee5b`, the release build), which moves its bytes; the unit results above were for earlier links of the same source.

Build: revision `05cdd98be0f0` (the cycle-scan table regenerated, not yet committed), package `0.2.0-experimental.mwrm` SHA-256 `6218e4bf134ebb0cb7875a4cf71f885045a5d9fffe6edff786800b648583b007`. `npm run test:procedure -- output-matrix --package public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm --no-unit --no-emulator --out ~/.cache/modwerk-local/om-086`, 80 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- output-matrix` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- output-matrix` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | not run: left alone with --no-unit | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-local/om-086/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` |  |
| 7 | Scripted unit pass | unit | not run: left alone with --no-unit | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-local/om-086/device-test.md ~/coding/modwerk/.claude/worktrees/release-086/public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm` |  |
| 8 | Soak | unit | not run: left alone with --no-unit | `node scripts/device.mjs try ~/coding/modwerk/.claude/worktrees/release-086/public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --log ~/.cache/modwerk-local/om-086/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/om-086/part-start.json` |  |
| 9 | Cost on the unit | unit | not run: a base-bound package: device:price leaves it out, since a development twin does not trust it |  |  |
| 10 | Put back | unit | not run: left alone with --no-unit | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-local/om-086/part-start.json` |  |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- boot and restore: PROJ held at power-on; the restore held back; a RAM boot back to the flashed base (docs/OCTATRACK_MODULE_EDGE_CASES.md#boot-and-power)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Relinked against base 0.8.6 `e05aee5b` | the package is base-bound: only its `requiredBase` and linked base addresses moved, its authored code did not | host steps 1-4 on the shipping package | passed; unit steps not run |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Not tested on a unit: left alone with --no-unit.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

### Test procedure: output-matrix 0.2.0-experimental, 2026-12-02

Build: revision `72fea6b1936a`, package `0.2.0-experimental.mwrm` SHA-256 `ffbdef92560ee1335c916fe21812319127362e5e7a8d42595fe8eaa198898224`. `npm run test:procedure -- output-matrix --package public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm --no-unit --no-emulator --out ~/.cache/modwerk-personal/om-procedure`, 7 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- output-matrix` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- output-matrix` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | not run: left alone with --no-unit | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-personal/om-procedure/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` |  |
| 7 | Scripted unit pass | unit | not run: left alone with --no-unit | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-personal/om-procedure/device-test.md ~/dev/modwerk/.claude/worktrees/qperf-take-extend-4ef63c/public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm` |  |
| 8 | Soak | unit | not run: left alone with --no-unit | `node scripts/device.mjs try ~/dev/modwerk/.claude/worktrees/qperf-take-extend-4ef63c/public/octatrack-modules/output-matrix/0.2.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --log ~/.cache/modwerk-personal/om-procedure/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-personal/om-procedure/part-start.json` |  |
| 9 | Cost on the unit | unit | not run: a base-bound package: device:price leaves it out, since a development twin does not trust it |  |  |
| 10 | Put back | unit | not run: left alone with --no-unit | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-personal/om-procedure/part-start.json` |  |
| 11 | Agent by hand | unit | done separately: the METRONOME page by its steps in ot_emu (LCD captures in media/), and on the MKII the author's trial below |  |  |
| 12 | Submitter's own stage | unit | done by the author on an MKII, 1 Dec 2026 ("On the unit" above): the row, N/A, the three clicks set independently; then the base flashed with 16 modules kept |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Project without the `#METRONOME_PHONES_VOLUME` line | must keep 0.1.1's sound | ot_emu, verify.py check 13 | pass: takes METRONOME_CUE_VOLUME |
| Project with the line on stock 1.40C and on 0.1.1 | stock refuses unknown keys | ot_emu, LOAD PROJECT on both images | pass: loads, the line ignored |
| Save, reload, power cycle | the writer and loader seams; battery RAM | ot_emu, verify.py check 13 | pass; on the unit not run (emulator only) |
| NORMAL and STUDIO | must stay stock | ot_emu, bit for bit against 0.1.1 with silent inputs | pass |
| The row outside MATRIX | must not act | MKII, by the author | pass: N/A, LEVEL leaves it |
| CUE and MAIN VOLUME beside PHONES VOLUME | independence | MKII, by ear | pass |
| Beside the author's 15 other modules | the set restored around it | MKII: the trial beside 13 restored modules, then 16 kept on the flashed base | pass: clean verdicts |
| Module pool, DSP, loader, USB edge cases | unchanged DSP; ColdFire unit +636 B | not run: the DSP code runs the same instructions and the pool grows by 636 B | not run |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: the author's MKII run recorded above (base d98e1b35, package 1e692d54), and the CPU price on a development twin of base-next (f0e8ff53); the scripted steps 6 to 10 were left out on purpose (the author's call: only the tests this change needs).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Metronome and power cycle

| Check | Method | Result |
| --- | --- | --- |
| Metronome on PHONES | MASTER off; `0x80000060 = 1` (the byte FUNC + MIX sets) with both metronome volumes at 127; T1 set to OFF; 4,500 frames playing | MATRIX: the click peaks at 8,258,048 on CUE, MAIN and PHONES alike (PHONES takes the CUE volume), on the MKII too. NORMAL: PHONES peaks at full scale (the blend of both clicks). |
| FUNC + TRACK mute and solo in MATRIX | T1 routed to ALL; `0x8000000a = 1` (T1 muted), or `0x8000000b = 2` (T2 soloed), 60 frames in | CUE, MAIN and PHONES all silent: a mute or solo acts on every output a track uses |
| CUE + TRACK in MATRIX | read from the image | the cue toggle at `0x4007d600` returns when `0x80000037` is not 0, as in STUDIO (not driven by keys) |
| Power cycle after switching to MATRIX and routing T3 to PHNS, unsaved | Run 1 dumps CS1 and the card; run 2 boots from them with `--cs1-in` and `--no-post` (the firmware's own power-up load) | First build: CUE CFG came back as 1 and the current bank as default bytes. The power-up check at `0x400100b8` counts a CS1 mirror above 1 as damage, and the bank's CS1 copy is then not restored. With the check widened to 0..2 (two pokes), CUE CFG comes back 2, the current bank keeps T3 = PHNS and the other banks stay converted. The stock control image restores a STUDIO edit the same way. |

## Declick on a destination change

**Method.** A 1 kHz tone, identical on L and R, with every level at 127. T1 starts on MAIN and switches to PHNS 100 frames in. The table gives the largest step from one sample to the next on each jack, after the switch.

| Output | Without declick | With declick | The tone's own steady maximum |
| --- | --- | --- | --- |
| MAIN L | 754,637 (a hard cut) | 382,237 | 382,237 |
| PHONES L | 1,112,948 (a hard start) | 405,698 (a 16-sample fade-in) | 382,237 |

**How it works.** On a change, the first frame keeps the old code and sends the track's gain as 0. The next frame switches to the new code at full gain. Both moves use stock's 16-sample gain ramp.

**Regression.** The full routing table still puts signal on exactly the same outputs in all 20 captures. RMS moves by up to 0.24%, because the new ColdFire code shifts load timing and so the measurement window. MATRIX MAIN is within 27 LSB of the stock path in the same build.

### The rules rewritten (8 Oct 2026), and track 8 as the master (9 Oct)

The first rules lost a CUE-only track on a round trip (hardware: MATRIX → STUDIO → MATRIX turned CUE into M+C) and ignored NORMAL's cue settings. The rules now in README.md "Where the routing is stored" were agreed with the user: PHONES-only stays on MAIN outside MATRIX; M+C takes LEVEL. The gate checks each rule with the keys (the cursor on the CUE CFG box starts on NORMAL; the PROJECT menu reopens on CONTROL's list, so a second visit takes one YES), against a Python model of the rules, in bank 1's working Parts 1 and 2, its saved Part 1, bank 16's Part 1 and the live bytes:

| Run | Fixture | Result |
| --- | --- | --- |
| MATRIX → STUDIO | Part 1 codes 0–7, Part 2 codes 8–13, a stray cue level 100, MAIN at 0; levels 40 + code | Every pair as the table; e.g. CUE (0, 41), PHN (42, 0), ALL (46, 46), OFF (0, 0) |
| MATRIX → NORMAL | the same | The same pairs; NORMAL's cue bits (and their CS1 copy `0x100b14d4`) are `01101010`, Part 1's destinations with CUE |
| MATRIX → STUDIO → MATRIX | the same | Part 1 back as (40, MN), (41, CUE), (42, MN), (43, M+C), (44, MN), (45, CUE), (46, M+C), (47, MN) |
| MATRIX → NORMAL → MATRIX | the same | Part 1 as above; Part 2's CUR on T3 (not cued by Part 1) comes back as MAIN at 0, the limit NORMAL's single set of cue settings sets |
| STUDIO → MATRIX | (50, 0), (0, 60), (50, 60), (0, 0), (70, 30), (0, 127), (127, 0), (5, 5) | (50, MN), (60, CUE), (50, M+C), (0, MN), (70, M+C), (127, CUE), (127, MN), (5, M+C) |
| NORMAL → MATRIX | five tracks cued, CUE MUTES TRACK off | Not cued → MN; cued with both levels → M+C; cued at LEVEL 0 → CUE at the cue level |
| NORMAL → MATRIX | the same, CUE MUTES TRACK on | Cued with a cue level → CUE at it; cued at cue level 0 → OFF, LEVEL kept |

| MATRIX → STUDIO, MASTER on | T8 (the master) on CUE at 77 | (77, 0): LEVEL kept, no cue level; the others as without MASTER |
| MATRIX → NORMAL, MASTER on | T8 on ALL | (77, 0) and never cued: the cue bits are `01101010`, T8's bit clear |
| STUDIO → MATRIX, MASTER on | T8 with LEVEL 90 and cue 60 | (90, MN) |
| Cue CC on a switch into NORMAL | AUDIO CC OUT on, nothing cued before | CC 51 = 1 on the channels of T2, T4, T6 and T7 (the newly cued tracks), nothing else |
| Every run | the current bank's power-cycle copies (CS1) of Part 1, working and saved | Equal to Part 1 in RAM |

The master rule follows the manual (cue output is not available on track 8 as the master) and stock's STUDIO LEV box, which shades the master's cue bar. The cue CC is stock's `0x40033e3c(track, 0x33, 1)`, the call CUE + TRACK makes, so it sends only when AUDIO CC OUT is on.

Stock's level builder (`0x40004db8`) confirms the NORMAL model: with `0x8000009c` set it adds the cue bits to the mute bits, so cued tracks leave MAIN; the cue level is independent of LEVEL.

## The gate: verify.py

`modules/output-matrix/verify.py` is an image gate, run from the octabam root after `make bus` with a remix that includes the module. It uses:
- the port, `out/emu/ot_emu` (`OT_EMU` overrides);
- the image, `out/mainos_bus.bin` (`MATRIX_IMAGE` overrides);
- octabam's one-THRU fixture (`out/stems_fixture_thru1.json`, from `tools/verify/stems_fixture.py --thru1` in octabam; `MATRIX_FIXTURE` overrides).

It SKIPs without them.

It replays everything above in about 30 port runs:
- all 14 codes;
- MAIN against the stock path, and the CUE/PHONES level law;
- the six mono jacks with L = R;
- the MKII swap, MASTER on, mute, DIR inputs and the declick;
- NORMAL → MATRIX with the keys, then a power cycle from that run's CS1 and card;
- every conversion rule (above), seven keyed runs.

Last run, 9 Oct 2026, on the renamed build with the stock DSP code built in: **PASS**, 117 checks (the 76 above, plus track 8 as the master in three directions, the power-cycle copies of the current bank's Parts in every conversion case, and CC 51 out).

## Code review (7 Oct 2026) and what it changed

| Finding | Change | Check |
| --- | --- | --- |
| The DSP trusted the page: any word with bit 0 set meant MATRIX, and a 4-bit code could index past the 14-row table into the module's own code (dirty RAM before the first page) | MATRIX only when `$3b` is exactly 1; codes above 13 are OFF | `--dsp-dirty 7` and `--dsp-dirty 11` boots run all 200 frames, NORMAL and MATRIX. With T2-T8 OFF, MATRIX MAIN is exactly 0 under dirty RAM; the residue seen with T2-T8 on MAIN comes from their dirty effect state. |
| The steady-level test could see a0's leftover bits | The step is tested after a clean reload | No change in practice: the targets are (v·2^16)², whose low 24 bits are 0. A peek shows steps 0 and the steady flag set. Kept as insurance, 3 instructions a frame. |
| The declick ignored the ramp's split (4t+3) | The fade frame also sends the split as 0 | the gate's declick check |
| A mode switch marked all 16 banks for saving | Only banks where a cue byte changed are marked (and CS1's edited flag only for the current bank when it changed) | the gate (bank 1 is marked); a bank left unchanged is not separately tested |
| `verify.py` was the failing scaffold | Replaced by the gate above | PASS |
| The manifest docstring and the matrix.s header were stale | Rewritten | — |
| In MATRIX the FUNC-held MAIN display drew a second bar | The bars copy the level only on the plain and CUE-held displays | LCD capture: the MAIN view is stock |

Cost after the fixes, instructions per frame: every track to MAIN 1,170, T1 to ALL 2,531 (stock 825).

## Hardware feedback, first look (7 Oct 2026, MKII, PHNROUTE3)

**What was seen.** PHNROUTE3 flashed from the card and booted. MATRIX selects, LEVEL works, and CUE + LEVEL steps through the destinations. No outputs were checked yet. Three requests came out of it.

**What changed**, checked under the port:

| Request | Change | Check |
| --- | --- | --- |
| One detent per destination is too fine; stock selects give each choice more of the knob | Stepped as stock steps a select with few choices (3.2 detents a step: 32768 / max(choices, 40) = 819 against 256 a detent), on LEVEL's stock accumulator, push flag (×7) and display-loop decay (1/32 a frame). Kept in plain LEVEL's units (80 a detent, a step at 256), because plain LEVEL steps the same accumulator at 256: what a turn leaves behind stays under 256 | The same detent pattern on stock INAB (T1 THRU, knob A) and on CUE + LEVEL in MATRIX: six fast detents (40 ms apart) step once, at the 4th; six back step once, at the 4th; four slow ones (300 ms apart) don't step. Both runs step on the same detents. Three fast CUE + LEVEL detents (no step), CUE released, LEVEL +1 at once: the level moves by 1 |
| Names of three letters at most | MAIN → MN, PHNS → PHN | LCD capture: PHN fits |
| Holding CUE should show the track's routing without a turn, centred | The LEV box's label, OUT until now, is the track's destination; a two-letter name starts 2 pixels in, where stock centres it while turning | LCD captures with CUE held, no turn: MN on a fresh switch to MATRIX; PHN after routing T1 there, releasing CUE and holding it again. Pixel columns: held MN starts at x 47, as MN does while turning; PHN at 45, as LEV |
| The MIXER's MIX still drew as a MAIN-CUE blend | In MATRIX it reads PHN, and the slider's ends read - and + | LCD capture of the MIXER |

The gate passes on this build. PHNROUTE4 had a 4-detent count instead of stock's rule; PHNROUTE5 has stock's rule.

## Hardware: MKII, OS 1.40C base (7–9 Oct 2026)

**Tester and unit.** npp1993, on their own Octatrack MKII, OS 1.40C base, in interactive sessions on 7, 8 and 9 October 2026; durations were not timed. Images were flashed from the card (PROJECT > SYSTEM > OS UPGRADE). No image was shared; each is identified by its SHA-256.

| Date | Image | What happened |
| --- | --- | --- |
| 7 Oct | PHNROUTE3 | Booted; MATRIX selects; LEVEL and CUE + LEVEL work. Feedback: the knob too fine, names too long, MIX still drawn as a blend (all changed, table above) |
| 8 Oct | PHNSTAT8 (stock DSP code built in, SPRING REV harvested) | The routing checks below |
| 8 Oct | PHNSTAT9 (the same build, source `de1f89b`, SHA-256 `0e0d1507…c40e`) | The rewritten conversion, the box title and the solid master bar |
| 9 Oct | OUTMTX10 (source `d98a254`, SHA-256 `fa05f59f…ec11`; the rename only) | The AUDIO page reads OUT CFG with NORMAL, STUDIO and MATRIX; the tester reported everything looked good |
| 9 Oct | OUTMTX11 (source `707bf7a`, SHA-256 `b8ff149b…2448`; the review fixes) | Track 8 as the master, routed to M+C: after switching to NORMAL it is not cued and the master plays on MAIN; back in MATRIX it shows MN. A track on PHN plays only in the headphones. CC 51 out not checked (no controller connected) |
| 9 Oct | OUTMTX12 (source `c75ef30`, SHA-256 `71d6c359…74b6`; the 12-word trim) | In MATRIX with several tracks playing: MN, CUE and PHN on the right outputs, several tracks on one output, the mono jacks, M+P and ALL, the master track, destination changes during playback; all as before |
| 9 Oct | OUTMTX13 (this source `a118cf1`, SHA-256 `3e883adb…e514`; the AUDIO page tables moved into `.text`, below) | OUT CFG lists NORMAL, STUDIO and MATRIX; track 8 as the master shows its MASTER and NORMAL rows and works; MATRIX to NORMAL and back converts the routing; routing changes are kept over a power cycle |

Other development images were built in between; only those above were flashed for these results.


On PHNSTAT8, by the user, ✅ unless noted:

| Area | Checks |
| --- | --- |
| Stock (NORMAL, STUDIO) | MIX blends MAIN and CUE; CUE + TRACK cues; CUE + LEVEL sets the cue level; STUDIO's LEVEL and CUE + LEVEL |
| The AUDIO page | MATRIX selects; the TRACK 8 cursor stays on its rows |
| Routing | Tracks reach the separate outputs; MAIN and CUE sides as named; PHL/PHR land where stock puts BAL hard left (and PHN with BAL hard left agrees) |
| Levels | Mono level on MAIN; LEVEL on every output; MIXER MAIN, CUE and PHN; the headphone knob; no zipper noise |
| Load | A semi-busy project with tracks on PHONES: no dropouts heard |
| Everyday flows | Mute and solo; CUE + TRACK does nothing; SRC page resets keep routing; Parts carry routing; Part reload restores it (an unsaved Part has nothing to reload, as stock); patterns follow their Part; XVOL on MN, CUE, PHN; metronome on CUE and PHONES; DIR on MAIN, CUE + REC on CUE; master track |
| Saving and power | Saved project, unsaved changes over a power cycle, project reload |
| Leaving MATRIX | MATRIX → STUDIO as the first rules said; STUDIO → MATRIX turned a CUE-only track into M+C, which led to the rewrite above (not yet re-run on hardware) |
| Leaving MATRIX, PHNSTAT9 (rewritten rules) | T1 MN, T2 CUE, T3 PHN, T4 M+C at different levels: into STUDIO T2 on CUE only (LEVEL 0, cue level = its level), T3 on MAIN, T4 on both; back to MATRIX as MN, CUE, MN, M+C with the levels kept; into NORMAL T2 and T4 cued, T2 on CUE only; back to MATRIX T2 is CUE. With the user's CUE MUTES TRACK on, T4 played on CUE only in NORMAL: stock mutes every cued track on MAIN, as the rules expect |
| The AUDIO page and the LEV box, PHNSTAT9 | The box reads OUT CFG; the master track's LEV bar is solid in MATRIX |

Reported on the unit, as heard (not measured):
- **Headphone sides:** PHL first seemed to come out of the right ear; the tester then noticed they wear their headphones reversed. PHN with AMP BAL hard left comes out of the same ear as PHL, which is where stock puts a left-panned sound (emulator: stock and the module both land BAL hard left on the MKII's second phones word).
- **Mono level** was compared on MAIN only (MNL against MN); not on CUE or PHONES.
- **AMP BAL:** slight artifacts while turning BAL; not compared with stock on the unit (emulator below).
- **Destination changes during playback** click slightly (emulator below).
- **Load:** no CPU meter exists on the unit; a semi-busy project was judged by ear. No stress project was run.
- **CUE MUTES TRACK** was on in the tester's settings during the NORMAL checks.

Asked on the unit and answered in the emulator:
- **AMP BAL artifacts:** a BAL sweep by MIDI (CC 8, 64 → 0 → 127 → 64, a value a frame) on stock and on MATRIX MN gives the same per-64-sample envelope steps (median 18,880 against 18,943) and envelopes within 0.6%: BAL is stock's, ahead of the mixdown.
- **Clicks on a destination change:** stock's mute ramps over 14 samples (0.32 ms), the destination change over 15 out and 15 in; stock smooths LEVEL over about 11 ms. The switch is stock's on/off ramp, so it stays.
- **Track copy:** FUNC + REC, FUNC + STOP in grid recording copies LEVEL and the cue byte, so the routing travels with it.
- **A flashing "!" on track 3:** also in NORMAL, so not the module; it cleared after macOS's `._` files were removed from the card.

The master track's second LEV bar was shaded (stock STUDIO's mark for no cue); it is now solid in MATRIX (emulator capture: the six-pixel bar of every other track, with and without CUE held; FUNC held keeps stock's MAIN display).

## Measurements for the qualification record (8 Oct 2026)

Image: the static build (`static_stock=True`, SPRING REV harvested) of the source before the rename (`de1f89b`, whose code differs from today's only in names, the track-8 master rule and the cue CC on a switch into NORMAL, none of which runs per frame), MAIN OS SHA-256 `0b4cb651…fbc24`; the tested card image PHNSTAT9 is `0e0d1507…c40e`. Port runs of octabam's one-THRU fixture, 200 frames, sequencer running, MAIN/CUE/MIX levels changed every other frame from frame 60 to 120, and at frame 130 all eight tracks switched to PHN (list rebuild and declick for every track).

**DSP core 0**, `--dsp-stopwatch 0:0x257:0x2d5` (the mixdown), executed instructions per 16-sample frame:

| Routing | MASTER | Mean | Max |
| --- | --- | --- | --- |
| Every track ALL | off | 2,416 | 3,995 |
| Every track ALL | on | 2,722 | **4,336** |
| ALL, MNL, CUL, PHL, ALL, MNR, CUR, PHR | off | 2,280 | 3,552 |
| the same | on | 2,578 | 3,888 |
| Every track MN | off | 1,140 | 1,570 |
| Stock (NORMAL) | off | 835 | 880 |
| Stock (NORMAL) | on | 879 | 880 |

The headphone crossfade (`0:0x30a:0x35a`): at most 192 per frame in MATRIX (stock 191). Worst case: (4,336 + 192) / 16 = 283 instructions per sample against stock's (880 + 191) / 16 = 67. These are executed instructions; cycles and bus stalls are not modelled. `tools/build/cycle_count.py` and `dsp_host` measure effects run through the dispatch table and do not apply to these hooks; not run.

**ColdFire**, `--watch-pc` on `page_levels` entry and its `rts`, 241 calls per run: 189 executed instructions typical, 229 at most (the frame where all eight tracks change destination). The mode conversion runs once per switch in the UI task.

**Memory**, from the runtime ELF and the placement report of OUTMTX13: `.text` 1,464 B and `.data` 146 B in DRAM; DSP core 0 program 727 words at P:$127c..$1553 and the 42-word table at P:$1252, both in SPRING REV's span; DSP Y $c00..$cc0 (193 words). Total 4,496 bytes. (Earlier records gave `.text` 1,272 B and `.data` 226 B, a figure from before the review fixes; the table move below shifts 80 bytes from `.data` to `.text`.)

## Screenshots (9 Oct 2026)

`scripts/capture-module-ui.py` with the renamed static build (`--image-sha256 4bba4736…8176f`; the later track-8 and CC changes draw nothing), emulator SHA-256 `23ba6f6c…2b152b28`, empty disposable card, MKII panel, 150 ms keys. The plan dismisses the date prompt, opens PROJECT > CONTROL > AUDIO, selects MATRIX, then on T1 holds CUE (MN), turns LEVEL +8 (PHN), releases CUE and opens the MIXER. Each image was opened and checked; hashes in `media/capture.json`. The capture tool gained a `MIXER` key for this.

## Not run
- MKI key paths.
- The rewritten rules in Parts other than the current one and in other banks, on hardware (emulator only).
- A stress run of core 0 at its limit (heavy effects on T5–T8 with every bus in use).
- Hardware timing of the forms with no stock site: absolute Y moves from address registers, `btst` on x0. Character and BusDelay run absolute Y moves from data registers on hardware.


## The 12-word trim (9 Oct 2026, emulator only)

Each of the twelve routing-list loops loaded its length with `move y:>$c1x,x0` then `move x0,n7`; they now load it with `move y:>$c1x,n7` (`7ff000`). P code 739 → 727 words. `x0` is not read after any of these loops before it is written.

- **Form.** Stock 1.40C has no long-absolute Y move. Its X twin `move x:>$20d,n7` (`77f000`) occurs 61 times. OUTMTX11, run on the unit, already uses `move y:>$c11,x0` and `move y:(r7)+,r4`. The trimmed form differs from both only in the field that each of them has already proved. OUTMTX12 and OUTMTX13 run it on the unit (timeline above).
- **Gate.** `verify.py` on the Output Matrix image (SPRING REV harvested): 117/117, and all 117 lines are identical to the untrimmed image's, including every measured level.
- **Beside Analog BD, Mini Verb, TapeHead and Sidechain.** 117/117. The untrimmed gate reproduces itself exactly, and four lines move by at most 0.012%. A control build with a `nop` in place of each removed instruction restores the two stock-path lines; the two MASTER lines stay moved. These are attributed to frame timing (the PHONES level of "T1 → PHNS" moves, and its path does not run the changed loops), not proved.
- **Cost.** `--dsp-stopwatch 0:0x257:0x2d5`, one run per case: fixture as the gate, 200 frames, CUE CFG and every destination poked at load, levels static. Executed instructions per 16-sample frame, mean / max:

| Routing | MASTER | Before | After |
| --- | --- | --- | --- |
| Every track ALL | off | 2,936 / 3,995 | 2,898 / 3,947 |
| Every track ALL | on | 3,187 / 4,336 | 3,109 / 4,240 |
| ALL, MNL, CUL, PHL, ALL, MNR, CUR, PHR | off | 2,708 / 3,568 | 2,592 / 3,424 |
| the same | on | 2,946 / 3,904 | 2,791 / 3,712 |
| Every track MAIN | off | 1,115 / 1,570 | 1,115 / 1,570 |
| Every track MAIN | on | 1,911 / 2,598 | 1,859 / 2,534 |

The maxima before the trim equal the qualification table's (3,995 and 4,336), so the worst case becomes (4,240 + 192) / 16 = 277 instructions per sample, from 283. The means differ from that table's because these runs hold the levels still.

## Builder integration (9 Oct 2026)

Modwerk's packager and browser builder had no path for DSP code reached only through hooks with no FX menu entry. `scripts/build-module-packages.py` now compiles Output Matrix as a requested ColdFire module and as a hooked DSP module; a hooked package with no menu entry has no effect id or stock key. `src/engine/static-dsp.ts` places hooked code only on the payloads its packages name, as native `build_bus.py` does (core 0 here), and the loader path refuses the module.

- **Other modules unchanged.** Every package in `src/engine/assets` is byte-identical apart from provenance labels; the only additions are Output Matrix's DSP package (core 0) and its ColdFire object and patch group. `npm run module:verify -- --all --os <1.40C> --check` gives the same results for every other module on this branch as on untouched main.
- **The table move.** The first comparison matched native in every DSP word and ColdFire detour but not in seven stock pointers: the AUDIO page's label, getter and action tables and the OUT CFG title were in `.data`, and the browser's runtime places `.data` after the logger it links, so they landed 0x4b8 bytes from native's. They are constants, so they moved into `.text`, which starts at the same address in both. `sent_codes` and `fading` stay in `.data`.
- **Native comparison** (`sdk/native-comparisons/output-matrix.json`): 126 selections, 44 builds matching native outside the platform writes, 82 matching refusals, 0 mismatches. Beside Analog BD it is refused in both, as for every DSP module not on Analog BD's companion list.
- **Gate.** `verify.py` on the OUTMTX13 build: 117/117.

## Stress run (9 Oct 2026, emulator)

`dsp_host -guard -dirty` renders dispatched effect instances on their own and does not run the core-0 mixdown these hooks are in, so the stress run is the whole image under the ColdFire port (`stress.harness: "ot_emu"` in `evidence/performance.json`; `perf-audit` accepts that only for code reached through stock hooks).

- **Project.** octabam's `tools/harness/stress_project.py`, with DJ EQ on every FX1 and LO-FI on every FX2 (the dearest stock effects left in the image; the generator places custom effects only, so a local driver supplied that layout): eight FLEX tracks, three active LFOs per track, 15 locked slots per step (14 on the probed tracks), 1,024 trigs and 20,944 lock bytes in bank A, 120 BPM.
- **Run.** `ot_emu --dsp` on the OUTMTX13 MAIN OS (`eca1152f…ae16`): CUE CFG = MATRIX, MASTER TRACK on, every track on ALL (re-poked every 1,000 frames, since each pattern loads its Part). The firmware's pattern select queued A01 → A02 → A03 → A04 → A01; the playing-pattern byte, dumped every 5,000 frames, shows each.
- **Result.** 90,000 frames (32.65 s): run ended REACHED; 0 of 69,120,000 DSP read-back words late; MAIN, CUE and PHONES ring words all carry audio; the mixdown at most 4,240 instructions per 16-sample frame, the qualification worst case.


## The destination as the LEV box's label (13 Oct 2026, emulator only)

**Request.** Show each track's destination all the time, not only while CUE is held.

**Change.** A detour at `0x4004dcfa`, the push of the plain LEV label in stock's STUDIO path, draws the track's destination name (MN, PHN, …) there in MATRIX, centred as with CUE held (`dest_label`, shared with the CUE-held path). The value shown while turning LEVEL is still the level. XLV (`0x460d1694` set, which pushes its label at `0x4004dcf2` and skips this site), FUNC's MAIN view, NORMAL, STUDIO and MIDI tracks are untouched.

**Checks**, `scripts/capture-module-ui.py` on a static build (OUTPUT MATRIX + the stock effects, SPRING REV given up), MKII panel, empty card:

| State | LEV box label |
| --- | --- |
| NORMAL, T1 | LEV (stock) |
| MATRIX, T1, fresh switch | MN |
| CUE held | MN; after LEVEL +8, PHN |
| CUE released, LEVEL −10 | the level while turning (98), as stock |
| FUNC held | +0 (MAIN level), as stock |
| T2 | MN |
| back to T1 | PHN |
| SCENE A held | XLV, as stock; MN again on release |
| T8 | MN |

- **Gate.** `verify.py` on this build: 117/117 (it does not read the LCD).

Not tested: hardware, MKI.

## Smaller core-0 code (15 Oct 2026, emulator only)

P on core 0 goes from 727 words of code + a 42-word table (769) to 657 + 14 (671), with the same output, sample for sample.

- **Changes.** The three bus-ramp routines are one, run through Y pointers; the first-frame start is a second pass of it, which stores the targets as the current values. The per-sample bus ramps and the end-of-frame copy use Y pointers instead of absolute moves. The inputs' cue and DIR gain tests OR the four words together. Address registers move straight to and from Y. Each bus level takes `mpy y0,x0,a b,x0` (the parallel move writes x0 after the multiply reads it). The destination table packs each code's three list numbers into one word (bits 3..0 CUE, 7..4 MAIN, 11..8 PHONES). Hooks, patch sites, Y layout and the phones hook are unchanged.
- **Same output.** One ot_emu run per scenario on the static build before (`77415bac…5757`) and after (`2ce3d977…32c8`), every core-0 ring word compared from transport start: all 14 codes, five codes with MAIN, CUE and PHONES levels moving, MASTER on with T1 on ALL and with T8 on PHL, MKII with PHL and with levels moving, DIR with levels moving, and destination changes during playback (26 runs). 0 differing samples in all of them. The worst-case runs below also capture identical audio files.
- **Cost.** `--dsp-stopwatch 0:0x257:0x2d5`, the qualification's worst case (every track on ALL, MAIN/CUE/MIX changed every other frame from frame 60 to 120, all eight tracks to PHN at frame 130), executed instructions per frame:

| MASTER | Before mean / max | After mean / max |
| --- | --- | --- |
| on | 2,651 / 4,240 | 2,589 / 4,194 |
| off | 2,386 / 3,947 | 2,350 / 3,933 |

  The headphone crossfade (`0:0x30a:0x35a`) is unchanged, at most 192. The first frame and a frame that rebuilds the lists run a few more instructions, inside the maxima above.
- **Gate.** `verify.py` on the new build: 117/117.

Not tested: hardware.

## 0.1.1 over USB (16 Oct 2026, MKII)

The label and the smaller core-0 code on the beta base: a RAM-booted base built from this source (identity `3e3e3de1…`, MAIN.raw `5ca0afbf…`) with the 0.1.1 package (`e2df2fbf…`). The author checked the switch into MATRIX and back to NORMAL, the always-on LEV label, CUE + LEVEL routing to MAIN, CUE, PHONES, a mono jack and OFF on a playing track, and MIX as the PHONES level: all passed. The first trial's rollback was refused once (`needs-recovery`) and completed by the base on its own. Then flashed: a power cycle with MATRIX and a track on MNL kept the mode, the routing and all seven installed modules; the LEV box first showed stock's split bars until CUE redrew it (likely the restore after the first draw; not confirmed). No project or Part reload or MASTER TRACK on this version. Details: [evidence/usb-hardware.md](evidence/usb-hardware.md).
