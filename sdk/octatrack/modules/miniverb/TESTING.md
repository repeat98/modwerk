# Mini Verb 0.3.1-experimental testing

22 December 2026. This update changes how the reverb is computed, not what it
computes: same controls, same sound, about 40 % less DSP time on the unit
(price runs on T1: 567 cycles a sample for 0.3.0, 335 now). The
[0.3.0 record](evidence/testing-0.3.0.md) holds the LCD, send, audio-audit and
earlier unit results; the [published 0.3.0 source](upstream/miniverb-0.3.0.asm)
is the reference here.

**Not done:** nobody has listened to it. Not tested on an MKI, across a power
cycle or with a saved project loaded back. The test procedure ran
without the unit; its unit steps were run one by one, below.

## What changed

0.3.0 ran the whole reverb once for every sample. 0.3.1 runs each stage over
the whole block of up to 16 samples before the next one starts: control glides,
input diffusers, modulation, four branches, feedback, tone and output. That is
safe because the shortest delay in the reverb is 113 samples, so no stage reads
a value that a later stage of the same block still has to write. The registers
stay loaded between samples, which removes most reloads and pipeline stalls.

| | 0.3.0 | 0.3.1 |
| --- | ---: | ---: |
| Program words | 541 | 902 |
| Modeled cycles/sample, defaults | 565.13 | 284.56 |
| Modeled cycles/sample, dearest setting | 622.75 | 325.88 |
| Of those, stalls | 92.31 | 54.88 |
| Executed instructions/sample, highest observed | 358.125 | 265.25 |
| Program words run per sample (loops) | 397 | 223 |
| Executed instructions/core/block, four moving instances | 23,192 | 17,248 |
| X words per track | 32 | 96 |
| Ring words per track | 15,870 | 15,870 |

The new X words, `r7+$40` to `$7f`, hold this block's control values. Five
short arrays sit in the part of the ring no delay line uses. The last 514 words
of the FX2 slot stay untouched, as before.

The model is `node scripts/cycle-scan.mjs record miniverb`, from the chip
manual. It is not a hardware measurement. `cycle_count.py` takes the stages for
exclusive modes and reports only the dearest loop, so verify.py adds them up.

## On an Octatrack MKII, 22 December 2026

The owner's MKII on OS 1.40C, development twin `3351c9f0` of base 0.8.10. Every
run was a timed trial in RAM and rolled back; the installed module set was the
same afterwards.

Package SHA-256 `80a9524f474f7712e3a6fdab645cde3f104918058594006de0657550d26dbc04`
unless a paragraph says otherwise.

**Instances.** Picked on FX2 of all eight tracks: T1 to T3 and T5 to T7 run,
**T4 and T8 are refused with NO ROOM**. 0.3.0 ran on five. Three on each core
is the most the base allows: it keeps the fourth FX2 delay buffer for stock,
which has live data at its head. All six playing: CPU 38.4 %, DSP peaks 63.6 %
on T1–T4 and 67.9 % on T5–T8. 12 of 12 Part switches ran their own effects. No
crash, stall, freeze or skipped track was logged.

**CPU cost.** 0 % of a frame, installed or in use, on C01 with the DELAY send
open on all eight tracks (without it the bank reads under the 75 % the price
run asks for). On T1, T3, T6 and T7 in turn the longest frame moved by +1.5,
−0.7, −0.9 and −1.7 points: no trend. No dropped render, no stall.

**DSP cost.** Read with `scripts/octatrack-measure.py`'s method on T1 (core 1)
and T5 (core 0), on a development package of this same code (`cfc1f59a…`; the
release package differs in its declared cost). Cycles a sample above NONE:

| | Core 1 | Core 0 |
| --- | ---: | ---: |
| As it starts | 335.9 | 322.2 |
| Dearest of start, all knobs down, all knobs up | 379.2 | 366.7 |
| Highest single frame | 435.6 | 415.7 |
| Stock SPRING REV, dearest, same scene | 382.6 | 370.0 |

The package declares 380 cycles, a hardware figure. It covers three settings,
not every position of every knob, and the highest single frame is above it.
The model is 11 to 15 % under these averages and dearest readings,
so the table in `sdk/cycle-scan/README.md` marks it an outlier. The unit figure is
the one to trust.

**Soak.** 60 s with the effect on T1 and T5, 1,200 operations (starts, stops,
knobs, mutes, scenes, crossfader): passed, CPU meter at most 50.5 %. No pattern
change happened in it.

## Same samples as 0.3.0

Every comparison is on the DSP emulator, sample for sample. None found a
difference.

- `verify_ident.py`, reference stamped from the 0.3.0 source on main: 56 of 56
  settings, on both slots and both DSP payloads, blocks of 15 and 16 samples,
  2-second renders, ramps, stereo input and split calls.
- `verify.py`: all seven controls moving, MIX and SEND included, at every
  trigger split 0 to 15 on both cores; eight instances with all twelve
  parameter slots changing for 2 seconds; and the original gates against 0.2.3,
  0.9 full-scale input among them.

`verify_ident.py` also compares each track's X words after every block. All
that carry over to the next block are the same. The rest are named with
`--scratch`, because each is written again in every call before it is read:

| Word | 0.3.0 | 0.3.1 |
| --- | --- | --- |
| `$2c` | diffused input of the last sample | the caller's `r0` |
| `$34`, `$35` | mean, feedback × mean | the caller's `r1`, `n1` |
| `$38` to `$3b` | four branch taps | the caller's `m1`, `r6`, `n6`, `m6` |
| `$3e` | mix weight | RATE step |
| `$40` to `$7f` | not used | 16 records of send weight, mix weight, feed or feedback, damping |

## Native DSP regressions

All 110 gates of verify.py passed, 0 failed, and so did the 20 of
`--send-only` and the three host tests. Besides the comparisons above: exact dry at
MIX 0 and SEND 0, half the send level at 64, the ring guard with its 0.2.2
control, silence from dirty memory, eight tracks against the same tracks
rendered alone, tone endpoints, and a 30-second render of eight moving
instances with no write outside the ring and no clipping.

Its raw-wet reference removes the mixer by matching the source text, so the
pattern now names the four mixer copies of the block version (left and right,
with and without tone). The limits are unchanged. At 0.9 full scale the mix
stays within 468.25 LSB of the exact blend; the limit is 512.

benchmark.py peaks at 265.25 executed instructions a sample on both cores, at
TONE 0 with split 1. SPRING REV reaches 314, so Mini Verb now executes fewer.

```sh
M=sdk/octatrack/modules/miniverb
python3 -B "$M/test_controls.py"
python3 -B "$M/verify.py" --sdk "$OCTABAM_ROOT" --stock "$STOCK" --output "$WORK/verify"
python3 -B "$M/verify.py" --sdk "$OCTABAM_ROOT" --stock "$STOCK" --output "$WORK/routing" --send-only
python3 -B "$M/benchmark.py" --sdk "$OCTABAM_ROOT" --output "$WORK/benchmark" --asm "MINIVERB=$PWD/$M/miniverb.asm"
OCTABAM_ROOT="$TRUSTED" python3 sdk/cycle-scan/verify_ident.py miniverb ref   # then copy the reference across
python3 sdk/cycle-scan/verify_ident.py miniverb check \
  --scratch "2c,34,35,38,39,3a,3b,3e,$(python3 -c 'print(",".join("%x" % i for i in range(0x40, 0x80)))')"
node scripts/cycle-scan.mjs record miniverb
```

The identity gate and the scan build an image with every module's effect id in
stock's 32-entry table. Three modules now use an id past it and one shares Mini
Verb's, which breaks that image, so `ringbank`, `verberation`, `void` and
`flanger` were left out of the two private trees. That also explains the scan
note in the 0.3.0 record.

## Sound quality

I did not run the audio audit again. The samples are the same as 0.3.0's, so
its result carries over, its one failure included: a sustained 2,701 Hz tone at
−1 dBFS misses the −60 dBc aliasing limit (MIX −30.4 dBc, SEND −49.0 dBc). At
−12 dBFS all four tones pass. Keep some headroom, above all with SEND. The THRU
noise in #428 is still unverified.

## Package

`scripts/build-modules-isolated.sh` on commit `c3e4df4c1`, then
`npm run modules:import -- DIR --development`. Every compiled package came out
as committed; only the build record's source hashes changed, because verify.py
and the 0.3.0 reference count as module source. The release package is still
`80a9524f…`, the one the unit ran.

## Emulator LCD

The controls did not change. I repeated the 0.3.0 capture sequence with the
0.3.1 release package on the MKII panel, OS 1.40C: the RATE sweep, the MIX and
SEND switch and the way back. All four published screens came out byte for byte
the same ([capture record](media/capture.json)). As with 0.3.0, the emulator
trial logged no fault and then refused the rollback with `needs-recovery`; on
the unit every rollback worked.

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Split calls and short blocks | Stages now run per block, so a block cut in two must join without a seam | Every split 0 to 15 on both cores with moving controls, against 0.3.0 | pass |
| Memory left dirty | The new X words are not cleared at the start | X filled with two values and the buffers from two seeds, eight outputs compared with a clean start | pass |
| Registers handed back | The stages use registers the caller owns | `dsp registers` in module:doctor, and eight tracks against the same tracks alone | pass |
| Switch MIX and SEND while playing | The send ramp now runs ahead of the reverb | MODE moving with the other controls, against 0.3.0 | pass |
| Three on a core | Room for the third is the point of the release | All eight tracks picked on the MKII | pass: six run, T4 and T8 refused |
| Part, project, reboot, locks and scenes by ear | Needs a unit and a listener | 12 Part switches only | not run |

## Test procedure: miniverb 0.3.1-experimental, 22 December 2026

`npm run test:procedure -- miniverb --published --no-unit --no-emulator`

Package `80a9524f…`, 11 s. Steps 1 to 4 ran in this command; the unit steps were
run one by one with the same tools, on the unit named above.

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks (`module:doctor`) | passed |
| 2 | Beside every other module (`modules:compat`) | passed |
| 3 | Name the build | passed: `80a9524f` |
| 4 | DSP cost model (`cycle-scan.mjs check`) | passed |
| 5 | Emulator rehearsal | not run: left out with `--no-emulator` |
| 6, 7, 10 | Read the unit, scripted pass, put back (`device:test`) | passed: T1-T3 and T5-T7 admitted, T4 and T8 refused for memory; 12 of 12 Part switches |
| 8 | Soak | passed, but shortened to 60 s by the owner and without pattern changes |
| 9 | Cost on the unit (`device:price`) | passed: +1.5 points on the longest frame, 0 dropped renders, 0 stalls |
| 11 | Agent by hand | not run: Keep, a power cycle and recall of saved projects |
| 12 | Submitter's own stage | not run: the owner approved the release without listening |
