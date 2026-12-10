# Echo Hall testing

Only what was run is recorded, with where it ran. Results in dsp_host and the emulator are not hardware evidence.

## 0.1.0

### In dsp_host (no firmware, no unit)

10 December 2026, Windows, Docker image `modwerk-dsp-host` (Octabam's `dsp_asm` and `dsp_host`), source after commit 629074d35 (TIME in six zones); the stress gate was added after ee97c8be3 and run on its own.

`python3 -B verify.py`: all 34 gates passed, and the stress gate passed on its own run.

- source: echohall.asm is generate.py's output; init leaves r1/n1/m1 alone; cycle_count.py prices the loop at 342 cycles a sample at its dearer arm.
- dry: REV and DLY at 0 are the input sample for sample, static, with every knob moving, and with a trig split (0 of 48,000 words differ).
- echo: the first repeat lands where TIME's note says at 120 BPM for every note, and at 90, 174, 60, 300 and 133.33 BPM, both sides together; the echoes are mono; an 8 kHz tone on the slowest tape comes out 14.3 dB down; a held 440 Hz stays clean while the tape slows (-49 to -52 dB of residue); each repeat is quieter than the one before.
- hall: higher DCY rings longer (to -30 dB: 0.60 s at DCY 30, 5.15 s at DCY 110); left and right are decorrelated (+0.005).
- feedback: FDBK 110, DCY 127 and full drift decay; FDBK 127 rings on and never grows. FDBK 127 into the hall at DCY 127 with both sends open touches full scale on 3 samples in 29 s and never grows (the author heard nothing of it on the unit and accepted it, 3 December 2026).
- sends: DLY 0 has no echoes and REV 0 no hall, exactly; a send turned to 0 lets its tail ring out as if it stayed open.
- drift: an impulse a second later rings differently; a held tone at the defaults stays within 16 dB over 14 s.
- fx: BLUR at 127 never grows or reaches the limit.
- idle: after a burst the output settles to exact silence.
- isolation: eight instances, four a core, under -guard and -dirty: no stray write, no clobber; each alone renders bit-identically.
- stress: eight instances, four a core, each on its own loud stem, all twelve parameter words new every block, a trig split of 3 frames, -guard and -dirty: 0 stray regions, 0 clobbers, no hang in 11,024 blocks.
- garbage: from a garbage instance block, silence in is silence out (4 fills, 2 knob sets).
- zipper: no block-rate step above -70 dBFS on any continuous knob; TIME is left out (its notes are zones).
- splits: a trig split in every block keeps the level (worst 0.00 dB).
- window: on T7 and T3 it never writes or reads Sidechain Compressor's key window.

Cost (E-Verb's perf.py method, `benchmark_reverbs.run`, one instance on each core, 4,096 blocks, the null stub's peak subtracted, 33 cases): worst 202.56 executed instructions a sample with a trig split, 198.56 unsplit at the dearest setting.

`npm run perf:audit -- check evidence/performance.json --stamp`:

| Check | Result |
|---|---|
| record | dsp record for echohall@0.1.0 |
| cycles | 3 x 342 = 1026 of 3120 per sample per core (33%), measured 202.6 per instance |
| stock benchmark | 202.6 vs SPRING REV 314.19 (0.64x); the dearest stock effect is 330.94 |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

### Resources

From the header of the USB package 48875484 (ABI 6) and the source:

| Region | Space | Words | Bytes | Scope |
|---|---|---|---|---|
| DSP program | P | 1,077 (24-bit) | 3,231 | each core it runs on |
| State | X | 68 (24-bit) | 204 | per instance |
| Delay and hall ring | Y | 15,870 (24-bit) | 47,610 | per instance, in the 16K block the base allocates |
| ColdFire code and data | RAM | | 1,788 | shared |

Three instances a core, six in all: 6 x 47,814 + 5,019 = 291,903 bytes. No stock block is reused and there is no other scratch; the DSP stack is the dispatcher's (one bsr level). The ring stops short of Sidechain Compressor's key window on T3 and T7.

### Sound quality

Not run: `npm run fx:audit` needs renders this module's verify.py does not write yet. What the gates cover: exact silence at idle, no DC path (LCUT high-passes all that enters the delay and the hall), no growth at the top of FDBK and DCY, and the slow tape's aliasing (an 8 kHz tone 14.3 dB down). The hall runs at 22.05 kHz and the delay stores 12 bits: both darken and roughen the wet sound by design.

### On the unit, during development

The author's Probe-Octa (MKI, OS 1.40C), Modwerk base 0.8.3, then the site-built base ddb56b72 from 3 December 2026. Builds were loaded as trials with `npm run device -- try PKG --seconds 30 --accept`, run by the author, who listened and played them.

- 8 November 2026, a second MKI with base `9680e9ac`: package `7983ae08` from `52163fef`, installed over USB with Mini Verb, E-Verb and Mute Modes, all accepted; after a power cycle the inventory listed the same four modules.
- 9 November 2026, reported by the author: a native card build from `52163fef` ran Echo Hall on all four FX2 slots of T1-4 "problemlos".
- November to 4 December 2026: the sound, layout and defaults were tuned by ear over many builds (git log). 3 December, on base ddb56b72, reported by the author: a third Echo Hall on T1-4 FX2 beside two others was refused with NO ROOM (board question 1c2ad1b4).
- 9 December 2026, reported by the author: with a Faderfox PC4, TIME as a six-value select reached only its end notes; TIME was changed to six zones over 0..127 (629074d35).

### Test procedure on the unit

10 December 2026, the author's Probe-Octa (MKI, OS 1.40C), RAM-booted on development twin `638fe388` of base ddb56b72 (`build_core.py --dev` with the beta flags but `--usb-input`, `--stream-channel` and the controller rows; its MAIN image `eec1167f`), the author's test project, bank A, transport stopped. `npm run test:procedure -- echohall --package echohall.mwrm --share SOCKET --no-emulator --soak-pc-channel 1`: package `4887548419aaa2f643e7ca0b721a6fba632a50a33a506f702d46acd440570bc4`, built from `570d520e3` with `npm run module:dev -- echohall --build-only --slots fx2 --cycles 203 --cycles-kind executed --state 68 --buffer 15870`. The checkout carried one uncommitted change, none in the module: the soak's MIDI bridge address taken from `MODWERK_SOAK_MIDI` in `scripts/test-procedure.mjs` and `scripts/octatrack-soak.mjs`, since Windows reserves port 50124 on this computer. 580 s.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- --draft echohall`) |
| 2 | Beside every other module | in step 1's compatibility line |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no emulator session on this computer |
| 6 | Read the unit | passed: Part 1 on A04, working = saved |
| 7 | Scripted unit pass | passed: self-test passed; FX2 alone on T1 (peak 42.2 % of a frame, admitted in 122 ms) and T5 (50.0 %, 124 ms); all eight FX2 slots at once, playing: three on each core admitted, the fourth of each refused by the base; CPU 38.0 %, T1-4 peak 59.0 %, T5-8 peak 67.2 %; 12 of 12 Part switches ran their own effects within 3 s; the inventory as before |
| 8 | Soak | passed: 2,400 operations in 122 s, 269 pattern changes, no crash, stall or frozen frame; the Part put back |
| 9 | Cost on the unit | passed: at rest frame -0.1, CPU -0.1 (no cost); in use on T1 FX2 frame +0, CPU +0.3, DSP T1-4 +8.6 points; curve on T1, T3, T6, T7 first 3.5, each 3.5; admitted alone on the empty (longest frame 48.5 %) and the medium pattern (78.4 %), 0 dropped, 0 stalls |
| 10 | Put back | passed: inventory as at step 6, Part 1 on A04, working = saved |
| 11 | Agent by hand | in a RAM trial of the same package: T1, FUNC+FX2, LEVEL to ECHO HALL, YES; the FX2 page and EFFECT 2 SETUP match the README; captured as `media/echohall-main.png` and `media/echohall-setup.png`; rolled back, Part reloaded, inventory empty as at the start. MAIN and CUE were not recorded over USB |
| 12 | The author's own stage | on the same twin, a RAM trial of the same package started by the author (`device try --seconds 1800`). The agent asked the author to check the sound and timing, TIME swept from a Faderfox PC4, scenes, two instances on T1-4 and T5-8 and a Part reload. Reported by the author: "funktioniert alles" (all works). Nothing was kept. Then on the flashed base ddb56b72: the author freed T3 and T4 FX2 of an earlier ECHO HALL build and kept package `48875484` (`device try --seconds 10 --accept`, verdict clean, generation 1), put ECHO HALL on T3 FX2, set some knobs, saved the Part and the project, power-cycled, checked that ECHO HALL and its knob values were still there, reloaded the Part and the project and listened. Reported by the author: "alles noch da nach dem neustart, klingt gut" (all still there after the restart, sounds good). After the power cycle the agent read the unit: normal start from the kept set, ECHO HALL (`577d0d15`) installed and in use on T3 FX2 |

Edge cases:

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Three and four instances a core | each takes a 16K FX2 buffer block | device:test, all eight FX2 slots at once, playing | three a core admitted, the fourth refused by the base without a fault |
| Both DSP cores | its own buffer and window on each | device:test on T1 and T5; verify.py's window gate on T3 and T7 | passed |
| Part switches and pattern changes | the ring must start clean on a new Part | device:test's 12 switches; the soak's 269 pattern changes | passed |
| TIME from a MIDI controller | TIME is a 0..127 knob in six zones | verify.py's echo gate at each zone's middle; the author's stage | passed; reported fine |
| Every knob moving every block | the knobs are worked out in quarters | verify.py's stress and dry gates (dsp_host only) | passed, 0 clobbers |
| Saved in a Part, power cycle | persistence of the effect id | the author's stage on the flashed base: kept, saved in a Part and the project, power-cycled, reloaded; the inventory read after it | reported fine; installed and in use on T3 FX2 |

Not tested: an MKII; MAIN and CUE recorded over USB.
