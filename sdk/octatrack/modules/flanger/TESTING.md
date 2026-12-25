# TZ Flanger testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.1: fewer DSP cycles, the same sound (24 December 2026)

Its last part ran on a unit; the rest comes from the emulator and the chip's cycle model on a Mac. Everything after this section is
0.1.0's.

`engine.asm` now takes a block (at most 16 frames) one stage at a time, the control first and then one channel after the other, instead of
one sample at a time. The delay lines are walked with modulo pointers instead of masked addresses: every buffer the base hands out starts on
a multiple of 1,024, an FX1 slot's $1c00 included (0.1.0's notes below call that one unaligned; it is not).

| A sample | 0.1.0 | 0.1.1 |
| --- | ---: | ---: |
| Executed instructions, defaults | 177.1 | 97.1 |
| Executed instructions, dearest | 177.9 | 97.9 |
| Worst case with a trig split, and what the package books | 183.8, 190 | 113.8, 114 |
| Cycles in the chip model, defaults and dearest | 292 and 294 | 110 and 112 |
| Program words on each core | 366 | 403 |

Compared bit for bit with 0.1.0:

- 200 random renders in `dsp_host`, audio and state after every block: random knobs and knob moves, blocks of 16, 15, 8, 5 and 1 frames,
  trig splits, both cores, FX1 and FX2 state blocks, garbage before `init`, LFO fraction bits, 20 to 320 BPM and five kinds of input. None
  differs, and nothing above X:(r7+$83) is written.
- `sdk/cycle-scan/verify_ident.py` on the composed image: 40 of 40 settings identical on both DSP cores' payloads.
- The comparison notices small faults. Planted on purpose, one step of the tap's start and one unit in the DC blocker's constant each showed in every render.
- `verify.py` passes all 31 gates against the unchanged [reference.py](reference.py), and `perf.py`'s stress run ends with no clobber and no
  hang (455.0 and 423.2 instructions a sample a core, four instances each).
- **Instruction forms.** Address-register numbers aside, every operation, every parallel move and every other instruction also occurs
  in the original OS's DSP code or in a released module that has run on a unit. Only code reached from an entry point counts; a table
  read as code proves nothing. Taken whole, 21 different instructions are new to the chip, and the emulator cannot prove them; the recordings
  below are their test on the chip.

`engine.asm` is `835d3fa1279a972f…` (SHA-256).

### On a unit, 25 December 2026

The owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `ca3f8750` of base 0.8.11. The release package (`91b197e53e12`) ran in unsaved trials with every track muted. None of them left a crash or stall record.

- **DSP load.** One TZ Flanger on T1 FX2, beside a sample on every track, took 2.4 points of the DSP that T1–T4 share. 0.1.0 took 6.9 (8 December 2026, an older base). Three readings of 8 s each ([record](evidence/cpu-price.json)).
- **CPU.** Installed and unused, or in use on one track, it added no measurable time to the audio frame. The longest frame with one to four instances read -1.0, -0.9, -0.7, -1.4 points, which is the scatter of single readings ([record](evidence/frame-cost.json)).
- **Part changes.** 150 Part changes with this release and the new Phaser, Mackity, TZ Flanger, Resonator, Midiverb and Repitch on different tracks: no stop, no skipped frame, longest frame 101.7 %.
- **Sound.** 0.1.0 and 0.1.1 were recorded over USB one after the other, the sweep held still (DEP 0) at three settings and time-stretch off. The best-matching bars differ by -42 to -63 dB; two bars of 0.1.0 differ by -51 to -63 dB. A moving sweep starts somewhere else at every take, so it was compared in the DSP emulator only, where it is bit-identical.

Not done: listening by ear, a saved Part or project with it, a power cycle with it installed, an MKI and the unit steps of the test procedure (6 to 11).

### Test procedure: flanger 0.1.1-experimental, 25 December 2026, software steps

Build: revision `de24494ae`, package SHA-256 `91b197e53e12f296091a826bf37ec07859ead85c0f245782178c20d7edd76fd8`. `npm run test:procedure -- flanger --package public/octatrack-modules/flanger/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day is listed under "On a unit, 25 December 2026".

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package 0ee84035, built with `npm run module:dev -- flanger --build-only --cycles 190 --cycles-kind executed --state 132 --slots both --buffer 2048`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: flanger 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `flanger.mwrm` SHA-256 `0ee84035b568a6171e9c2a1bfe10d3c28a403a153d4e0dae55b57db5de0ec32f`. `npm run test:procedure -- flanger --package pkgs/flanger.mwrm --share /tmp/modwerk-share.sock --no-emulator --out flanger`, 561 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft flanger` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out flanger/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry flanger/device-test.md pkgs/flanger.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/flanger.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log flanger/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start flanger/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out flanger/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/flanger.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start flanger/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: picked by keys on T2 FX1 and FX2 in a 150 s trial (8 December 2026); the SETUP page with the module selected and its page captured from the LCD on each slot; 6 s of playing on each with health read, no new crash or stall record; the trial rolled back and the Part was put back. MAIN and CUE over USB not recorded |  | LCD captures (kept on the tester's computer) |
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
| Both FX slots | one engine on two slot layouts | step 11: picked on T2 FX1 and FX2, both pages captured | passed |
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: TZ FLANGER, TZ FLANGER, TZ FLANGER, refused, TZ FLANGER, TZ FLANGER, TZ FLANGER, refused (a refusal is the DSP budget saying no) |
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

Tested on a unit: package 0ee84035b568, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested. The module patches no stock code and declares no UI claims; it is reached through the base's FX list only.

## Host and render gates (6 December 2026, macOS, Python 3.14, octabam's dsp_asm and dsp_host)

| File | SHA-256 |
| --- | --- |
| `engine.asm` | `df310fd3c94cf482490afece74b7a48ed453dcc6b5e59cc0898e3dd7bcde8d22` |
| `reference.py` | `b6104d56837105d5aefdedabe83622857043d86c60fa0609c6aae5f0e44a02e4` |
| `verify.py` | `1e39acd7e2cd81de0125ef68c6509cf16e690f1ba16327cd5b7711178e067072` |
| `perf.py` | `2244b2473b9c417863fa3d5e6a8f1e7880fdeca9d105ff78675aec8073219f70` |
| `sdk/octatrack/tools/dsp_gate.py` | `4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96` |

`python3 -B verify.py`: every gate passes (31 lines).

- Decodes as written: signed `mpy`/`mac` x0,y1 only, no `rep`, no `mpysu`; state inside X:(r7+$00..$3f) (highest $1f).
- Bit for bit `reference.py` at the defaults; the dearest setting at 120 BPM; every SYNC value at 120 BPM; SYNC 1/16 at 20, 87.5, 300 and 400 BPM (clamped to 30-300; a word under 30 BPM reads as 120); every knob swept 0, 127, 64 and SYNC/POL stepped; a 5-frame trig split every block; knob words with LFO fraction bits; an FX1 slot (allocator base $1c00, not 1,024-aligned, tempo at r6+$19, `-alloc 0 -r7 1`); garbage state before init; state and Y buffers filled from two seeds; two instances on their own buffers ($4000, $8000).
- Through zero (MAN 0, DEP 0, MIX 127): POL NEG cancels a −1 dBFS 440 Hz tone to 59 LSB (about −103 dBFS; MIX 127 is h = 0.49999, not exactly a half); POL POS returns the tone exactly, 128 samples late.
- Exact silence out for silence in at the defaults and at every knob 0. A noise burst's tail at the dearest free setting (FB 120) is at most 1 LSB after 2.5 s.
- `-guard 0x800` with two instances at the dearest setting: no write outside each instance's 2,048 words.
- Cycle meter: 177.1 executed instructions a sample at the defaults, 177.9 at the dearest setting.

## Performance

`python3 -B perf.py` (48 cases: defaults, dearest and a moving pattern, unsplit and split at 1-15), then `npm run perf:audit -- check sdk/drafts/flanger/evidence/performance.json`:

```
✓ record          dsp record for flanger@0.1.0-experimental
✓ cycles          4 x 187 = 748 of 3120 per sample per core (24%), measured 183.8 per instance
✓ stock benchmark 183.8 vs FLANGER 131.06 (1.40x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

Unsplit 177.10-177.90; worst 183.80 (a 1-frame split, the setup twice a block). Stress: eight instances, four a core on stock's buffer layout, all twelve parameter words changing every block, splits 1-15, `-guard -dirty`: exit 0, no stray write, no clobber, peaks 735.0 and 723.2 a sample per core. The stock FLANGER, SPRING REV and DJ EQ figures are Vibrato's record on the original 1.40C image, not re-run here. Executed instructions in dsp_host, not chip cycles; the CPU price on a unit is not measured.

## Sound quality

`npm run fx:audit -- plan PLAN`, renders with `python3 -B verify.py --fx-audit PLAN RENDERS`, then `npm run fx:audit -- check PLAN RENDERS`.

With the sweep off (DEP 0, SYNC FREE, FB 120, MAN 127, MIX 127, POL NEG: a fixed comb at its strongest feedback), as effects.md asks so sidebands do not read as aliasing:

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -15.4      <-140    -127.6    -116.6     <-140       0  ok
tone-1100hz-1db             -4.4      <-140    -127.7    -117.4    -139.5       0  ok
tone-2701hz-12db           -12.8      <-140    -129.3    -116.8     <-140       0  ok
tone-2701hz-1db             -1.8      <-140    -138.7    -127.0     <-140       0  ok
tone-5301hz-12db           -16.6      <-140    -135.0    -111.0     <-140       0  ok
tone-5301hz-1db             -5.6      <-140     <-140    -118.7     <-140       0  ok
tone-9102hz-12db            -3.9      <-140     <-140    -124.3     <-140       0  ok
tone-9102hz-1db              0.2      <-140     -18.7     -67.8     <-140    5080  FAIL
idle                    after the input stops: idle activity of 1 LSB value(s), peak -138.5 dBFS  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC none after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -79.1 dBFS after 1.5 s (limit -45)  OK
```

The one FAIL: the 9.1 kHz tone at −1 dBFS sits on a comb peak, where FB 120 lifts it by about 13 dB and the line's store limits it, a hard clip (5,080 samples on the rail). Below that level, or with less feedback, there is no clipping. It is listed as a limitation in the README; a soft limit in the loop is the fix if it matters on a unit. The idle note is one LSB of truncation in the feedback loop.

With the sweep on (`--swept`, the dearest setting: SPD 127 at 10 Hz, DEP 127), every tone FAILs aliasing at −3.7 to −11.1 dBc with residuals of +1.6 to +7.0 dBc: those are the sweep's own sidebands (±2.9 ms at 10 Hz is a deep pitch wobble), which the audit cannot tell from folds. The same run clips 86 to 1,140 samples at −1 dBFS at FB 120. Not judged further; listen on the unit.

Not run: `verify_knob_clicks.py` (needs a remix), the MIX-sweep `compare`, scenes and the crossfader.
