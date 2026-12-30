# Verberation testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.1-experimental: the same sound for less DSP (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator (`dsp_host`) or the cycle model (`sdk/cycle-scan`). Older unit results below are 0.1.0's.

What changed is `verberation.asm` only. The sample loop is the author's faster one (sambanks/octabam #1539): four pointers step from line to line and one table holds what is fixed for the block. Modwerk shortened the setup around it: constants written once at init, values written straight into the table, shared routines, a smaller state. The ring, controls, defaults, the effect id, saved values, `stopkill.s` and `runtime.json` are 0.1.0's.

| Check | Result |
|---|---|
| `python3 -B verify.py` | all 55 gates pass: the 50 of 0.1.0 and five new ones |
| Against 0.1.0, bit for bit: `ident`, 40 instances of 2,600 blocks, eight at a time (four a core, each on the buffer stock gives its slot): every TYPE, knobs held at their ends, turning every 1 to 400 blocks and in long loud tails, an LFO's fraction bits in the knob words, the stop kill, no split and a trig split at each of 1-15, noise, a full-scale square, bursts, near silence and silence | 40 of 40 identical |
| The same with the state blocks and all eight buffers filled from a second seed | 40 of 40 alike |
| 16 faults planted one at a time in the DSP code (a sign turned, an operation dropped) | each one seen by `ident` |
| `sdk/cycle-scan/verify_ident.py` | sound bit-identical in all 56 FX2 settings; the two that differ render it in an FX1 slot, where it is never offered (the ring does not fit) |
| Eight instances for 2 s and a 2 s tail, every knob moving every block, trig splits on six, a stop kill every 1,000 blocks on two, `-guard 0x381e -guard-shared -dirty 0x5a` | output equal to 0.1.0's; 0 stray writes, 0 clobbers; per-core peaks 822.6 and 771.1 instructions a sample (0.1.0: 1,121.6 and 1,074.3) |
| Words written, from two memory fills (`extent`) | 14,366, +$0..+$381D, on both cores |
| The ring in the shared block of T3 and T7, whose first 72 (T5-T8) or 16 (T1-T4) words stock's frame code uses, with stock 1.40C's own frame code run before each of 3,000 blocks | bit-identical on both cores; with stock's restore cut out it differs, so the test can fail |
| Program words | 822 to 677 |
| Executed instructions a sample, worst (`cost`) | 280.5 to 205.8 |
| Cycle model, dearest block | 473 to 256 cycles a sample with a trig split, 430 to 211 without |

The model is not a measurement: on the owner's MKII 0.1.0 read 443 cycles a sample, 3 % above the model.

34 whole instruction words of the loop have run neither in stock's code nor in a released module; each half (the arithmetic, the move) has, but for the pair `b,x0 b,y:(rN)+nN`, whose siblings with `x1` or `a` have. They come unchanged from the author's loop, which he reports running on his MKII (read upstream, not checked here). Still to do on a unit: the stop kill while playing, a project saved with 0.1.0 and listening.

### Test procedure: verberation 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `eb870262af652d99f167b698bd06912c5f3941d725db35130527abf6a535da98`. `npm run test:procedure -- verberation --package public/octatrack-modules/verberation/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Four on a core on FX2 with a FILTER on every FX1, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 8 played; with all tracks at once, DSP peak 53 % on T1-T4 and 61 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (void and verberation) | no stop, no skipped frame, both Parts unchanged |
| On every FX2 with Sidechain Compressor keying T1 from T5 and T5 from T1 | 8 of 8 played, no skipped frame |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 30.4 dB below the signal; two takes of the old version: 11.6 dB (its modulation runs freely); no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## Host gates (dsp_host)

6 December 2026, macOS, this draft: `python3 -B verify.py` passes all 50 gates. These are upstream's `verify_verberation.py` gates on the shared harness (`sdk/octatrack/tools/dsp_gate.py`): the clear, dry and MIX laws, the float model of Clouds' reverb (left and right about 57 dB), the tail and runaway at TIME 120 and 127, the gate and its release, page 2 against the model, PRE's onset (within one sample of 24 × PRE), the stop kill's mark (TYPE 127: the output is the input exactly, and the tank and state are clear after it), each TYPE against the model, `-guard 14366` (no write outside the ring), and the state filled from two seeds.

What it cannot see: the real allocator, the chip's non-power-of-2 modulo with (Rn+Nn) addressing, the ColdFire subscriber on the base, the panel and the sound on a unit.

The ColdFire subscriber `stopkill.s` assembles with `m68k-elf-as -mcpu=5475`; it has not run.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package cfd77ecd, built with `npm run module:dev -- verberation --build-only --cycles 295 --cycles-kind executed --state 132 --slots fx2 --buffer 14366`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: verberation 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `verberation.mwrm` SHA-256 `cfd77ecd1d37b96d7ded457554c712ebc6d8a88c047989f678b9b8f9952a0a28`. `npm run test:procedure -- verberation --package pkgs/verberation.mwrm --share /tmp/modwerk-share.sock --no-emulator --out verberation`, 565 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft verberation` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out verberation/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry verberation/device-test.md pkgs/verberation.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/verberation.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log verberation/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start verberation/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out verberation/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/verberation.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start verberation/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: picked by keys on T2 FX2 in a 150 s trial (8 December 2026); the SETUP page with the module selected and its page captured from the LCD on each slot; 6 s of playing on each with health read, no new crash or stall record; the trial rolled back and the Part was put back. MAIN and CUE over USB not recorded |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX2 only | it declares FX2 only | step 11: picked on T2 FX2, both pages captured | passed |
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: VERBERATION, VERBERATION, VERBERATION, refused, VERBERATION, VERBERATION, VERBERATION, refused (a refusal is the DSP budget saying no) |
| Part switches while playing | the loader swaps code with the Part | step 7: 12 Part switches; step 8: soak with program changes and CCs | passed: 12 of 12 ran their own effects within 3 s; soak passed |
| Admission on a medium pattern | its frame cost beside stock | step 9: alone on C02 (empty) and C05 (medium, built by device:price, unsaved) | passed: admitted, 0 dropped, 0 stalls |
| A trial that expires | rollback with the page open | step 11: the 150 s trial ended with the effect still picked | passed: rolled back, Part put back |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package cfd77ecd1d37, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Sound quality

Not tested (npm run fx:audit: aliasing, DC, clipping, idle).

## Performance

`evidence/performance.json` holds the figures (0.1.1, 26 December 2026, emulator). The unit readings of 0.1.1 (28 December 2026) are in `evidence/cpu-price.json` and `evidence/frame-cost.json`.

```
✓ record          dsp record for verberation@0.1.1-experimental
✓ cycles          4 x 154 = 616 of 3120 per sample per core (20%), measured 205.8 per instance
✓ stock benchmark 205.8 vs PLATE REV 218.25 (0.94x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```
