# LOOP checks, 17 December 2026

**Experimental build LP12.** Same machine type 9 and module id
`elastic`. Listening and full qualification pending.

## LP12, OS 1.17 on development base 0.3.1

Two independent links produced SHA-256
`0dc73a33330bb540582b49056a77cad29c8655b8ef76868669e46225140cf3d9`.
Development controller `4e5ca12e`, 161,840 bytes. The local package has
7,781 bytes of controller code and data, 1,416 zero-initialized bytes,
6,860 bytes of player code and 28,416 bytes of player data.
The installer and Python sender agreed on all 1,149 USB messages.

| Case | Check and observation |
| --- | --- |
| Host | 20 of 21 tests passed. The new check covers all C labels, both loop settings, both one-shots, custom AHD times and ADSR. The existing `test_native_mode_labels_in_each_rate_bank` still expects the removed rate banks and fails |
| Stereo player | All 24 runs of `reference/playback.py` passed. A generated 9,600-frame ramp played for 12,000 frames per pass at C positions 0, 42, 43, 84, 85 and 127. Both channels followed the correct direction in all four PLAY modes. The one-shots stopped. The loops repeated from the edge even with a nonzero stock loop point |
| Coupled emulator | Selected LOOP in the machine menu. C showed BEAT, FLOW and GRAIN. E held the musical phase at 64 ms and released it. REV moved down from the far end of the sample. The one-shot used 64/127 decay. Both looping modes sent 1.0 at the default AHD settings |
| Key release and stop | Stereo Break_174bpm, 102 BPM project, quarter-bar period of 28,232 output frames. Both FWD.L and REV.L kept producing stereo sound after key release into the fourth pass. The last 6,000 frames after double STOP were silent on both channels. All coupled runs completed without missing blocks or a halt. Peak whole-engine count was 235,520 instructions per block |

The offline procedure stopped at step 1 on the missing pinned browser
package and author-hardware evidence. No automatic qualification or
public release. The checks above ran separately.

### Unit check, LP12

The physical Digitakt II acknowledged all 1,149 USB packets. After
confirmation on the panel and restart it identified as `4e5ca12e`,
161,840 bytes. All five saved modules were live at generation 173 with
the same package hash prefixes. On A01 T1, the first SRC page showed
BEAT highlighted over FLOW and GRAIN. The second showed a stereo
waveform for A17, AUTO, 124.0 BPM and four bars at project tempo 127.

Changed B from FWD to FWD.L. Pressing the AMP encoders showed HOLD
NOTE and DEC INF already set on this track. The waveform kept its
ordinary footer. The NOTE / 64 automatic override and the sound
after releasing a key were verified in the emulator only. Left T1
on SRC with FWD.L and BEAT. No remote trig, transport start, Keep
or explicit project save. Listening, sustained hardware load, saved
kits, removal and the other LP11 hardware cases below remain open.

## LP11, OS 1.17 on development base 0.3.1

Two independent links produced SHA-256
`c8149543faac96fd52874f86e59e5761e6b4998095980d187a9c2f74566d1558`.
Development controller `92b7f99b`, 161,384 bytes. The local package has
7,327 bytes of controller code and data, 328 zero-initialized bytes,
6,532 bytes of player code and 28,416 bytes of player data.
The installer and Python sender agreed on all 1,149 USB messages.
The binding preflight and 39 link tests passed offline.

| Case | Check and observation |
| --- | --- |
| Host timing | All 20 tests passed, including every G label, filename bounds, half and double time, ambiguous durations, the 128-bar cap and 672 power-of-two loop and tempo combinations |
| Sound-chip duration | Digikit isolated player, 19 durations from 1/8 to 128 bars at 1,200, 6,000, 7,058 and 192,000 frames per step. Both channels reached the expected period in all 152 checks |
| Stereo rendering | Short multitrack regression against EL07. Existing HOLD and tap checks passed. Largest player count across 16 stereo tracks was 261,964 instructions in delay2. G at zero exercises the one-bar fallback in this isolated player run |
| Mono | Earlier LP10 coupled emulator. One second at 48 kHz read as half a bar at 120 BPM. Turning A on the waveform page changed the estimate to 122 BPM without moving TUNE |
| Stereo | LP11 coupled emulator with a generated 264,828-frame stereo Break_174bpm in A7, project at 102 BPM. AUTO showed four bars at 174.0. Both sides used a period of 1,806,848 quarter frames. Changing A to 176.0 gave 4.05 bars and a period of 1,827,140 |
| G to 128 and back | With G pressed, the first snapshot during the change showed 120 bars in the player while the page already showed 128. Waiting for the transition gave 57,819,136 quarter frames on both sides. G fully left returned to AUTO at four bars. This checks the selected period, not an entire 128-bar performance |
| HOLD | First unpressed E turn stayed at OFF. Pushing and turning E in GRAIN gave 64 ms, then OFF. Both sides agreed. Both integrated stereo runs had finite nonzero output and no missing blocks |

The procedure `npm run test:procedure -- digitakt-ii:elastic --package
<lp11.syx> --no-unit` stopped at step 1 on the missing browser pin and
author-hardware evidence. No automatic release qualification. The tests
above ran independently. The linked player needs a sound-chip update.
The USB link acknowledged all 1,149 packets up to the physical prompt.

### Unit check, LP11

After confirmation on the instrument, USB identified controller
`92b7f99b` with 161,384 bytes. All five modules were live at generation
173 with unchanged package hash prefixes. On A01 T1, the selected
stereo A17 sample showed its waveform on a second SRC press. The
existing G position came up as MAN 128. Pushing and turning G left
gave AUTO, 124.0 BPM and four bars at a project tempo of 127 BPM.
A small turn of A changed the readout to 124.4 BPM and 4.01 bars.
G left returned to AUTO, 124.0 BPM and four bars. Left there for
listening. No transport start, audio capture, Keep or explicit project
save on LP11. These are panel observations, not a listening report.

**Still open.** Developer listening, saved projects, removal, other
machines alongside LOOP, linked voices, sample locks, song changes,
cropped and reverse loops, fades, sustained multi-track load and long-run
sync on hardware. Check old Elastic kits with G fully left before playing.

## Previous Elastic checks, 17 December 2026

Elastic 0.1.0-experimental. **Single-track hardware check only.**
The owner listening report and full hardware qualification are pending.

## EL09 on a Digitakt II, 17 December 2026

**Agent observations.** Private OS 1.17 build from `cde639af8590` with
the 0.3.1 development controller. Two builds matched. The sound-chip
section and emulated DSP image were byte-identical to EL08. The different
controller permits panel input and adds TESTGRAIN to the SRC list.

| Item | Identity |
| --- | --- |
| Development base | `a108eedbc72eb55455b7599eee06800f984fc09e29ab1ce7bd6b88738d310fe6` |
| EL09 image | `15b29882e58282f6dff020658baa7a018141c8cdf4e0f42ff3b7b8ede125b767` |
| USB controller after restart | `631317fb`, 155,872 bytes, flash boot, remote enabled |
| Original 0.3.1 controller | `94259076`, 147,276 bytes |

The same procedure as EL08 stopped at step 1 after seven seconds. No
browser package pin or author qualification. Independent checks passed
for the USB bindings, 39 link tests and the coupled emulator. The panel
test reached type 9 and paused and resumed GRAIN with no missing blocks.
The Python and site senders produced the same 1,146 USB messages.

After the owner requested installation, USB acknowledged the complete
transfer to the physical upgrade prompt. The link cannot confirm a flash.
After restart the controller reported EL09's expected identity and the
same five enabled, live modules with matching package hash prefixes at
generation 173. The image hash identifies the local file sent. USB
reports the controller identity, not a readback of the whole OS.

| Case | What ran | Observation |
| --- | --- | --- |
| Find Elastic on the panel | On T16, hold FUNC, hold SRC, release FUNC, move down to ELASTIC, press YES and release SRC | Releasing SRC early closed the list. ELASTIC followed TESTGRAIN. The page showed MODE, HOLD and BARS |
| Catch a grain in flight | A01 at 120 BPM, T16, sample A15, GRAIN, hold TRIG 16 and push and turn E up, then back | The screen showed 11 ms, then OFF. Across the held interval the left channel correlated at 1.00000 to five decimals at 512 frames (10.67 ms). After release it fell to 0.47092 in the measured window |
| Output and short-term load | Dedicated 48 kHz stereo USB input, 192,512 frames during that gesture | Both channels peaked at 0.095 full scale. No nonfinite samples or stream warnings. Whole-engine peak since boot at handoff was 331,657 of 666,667 DSP cycles (49.75%) and 67.3% controller audio load |
| Handoff | Recheck USB identity, inventory and SRC | EL09 remained on flash, all five restored modules live. T16 left on Elastic with GRAIN, sample A15 and HOLD off |

The peak includes other work since boot. It cannot measure the cost of
Elastic alone or establish a track limit. No Keep or explicit project
save. Working-kit recall, removal and restoring 0.3.1 remain untested.


## Reproduce the host checks

From this directory run `python3 -B test_elastic.py` with a C11 compiler available.
Nineteen tests passed with NumPy and the Digitakt II headers available. All audio inputs are generated by the tests.

| Risk | Host check | Result |
| --- | --- | --- |
| A rate bank shows the wrong mode | Compile the controller descriptor and enumerate C | All 128 labels matched |
| HOLD label disagrees with E | Enumerate all 121 values, including both endpoints | OFF and all eight durations matched |
| Benchmark misses an error | Measure the input, then detune it and omit one attack | Eight hits at 1 kHz, then seven at 850 Hz. Short or mismatched logs rejected |
| Comparison hides a missed start or altered tail | Move one attack or change the last right sample | Both caught. Unequal lengths and NaN rejected |
| Unity or a partial final block changes samples | Two identical passes through all three modes | Exact |
| Drums move or double | Six off-grid hits on alternating sides, three repetitions at 75, 95, 123 and 170 BPM | Every hit once on the correct side within 32 frames |
| A click appears just before a drum hit | Repeated 63 Hz kick with a smooth tail, two passes at 75, 95 and 170 BPM including ±7 semitones | Both channels stayed within 1.5 times the pitch-adjusted input slope. All four settings failed on the previous player |
| Pitch drifts or channels collapse | Anti-phase 220 Hz tone at 95 and 155 BPM, TUNE −7, 0, +7 | Within 1 Hz, opposite polarity retained |
| An out-of-phase join changes pitch | 1 kHz at 7,058 frames per step, with a 987.5 Hz negative control | Passed |
| Treble loss and aliasing | Sinc interpolation at ±12 semitones with an 18 kHz stereo tone | Down an octave tracked 9 kHz with peak error below .001. The up-octave alias stayed below .001 |
| A hit leaks into the preceding tail | Sinc interpolation on a one-sided impulse and one-frame regions | Silence before the hit and on the other side. Constant short loops preserved |
| Extra modes or misplaced controls | Check the mode list and invalid combinations | Only BEAT, FLOW and GRAIN. GRN and crossfade are exclusive to GRAIN |
| Changing the fade changes the cycle | Half-speed ramp, original interval and GRN 64, both fade lengths | Smooth full-cycle fade by default. Both settings kept their 256 or 1,219 frame interval |
| GRAIN jumps or changes cycle time with pitch | Stereo ramps at half speed, GRN 0, 64 and 127, TUNE 0 and +12 | Linear fades over half of each 104, 1,219 or 4,493 frame cycle. The first frame continues the previous read |
| GRAIN drifts near unity | 25 cycles at 99% speed over three loop wraps | Small offsets waited a cycle, then returned to the tempo target |
| GRAIN freeze loses the chosen cycle | Cropped stereo ramp, zero rate, GRN 0 and invalid settings | Repeated every 104 frames after the first cycle. Invalid GRN rejected |
| Freeze creeps | Contrasting regions, frozen near the first frame | First region held |
| Reverse swaps channels or overwrites a file | Double speed and a cropped stereo WAV | Exact output, second write refused |
| Short sample at extreme pitch | 1–1,951 frames at ±60 semitones | Constant signal retained |

## EL08 performance and HOLD, 17 December 2026

**Agent checks on a private build.** OS 1.17 and base 0.3.1 (`7747115e`),
from `ddbaf6bcb` with the EL08 changes. Two independent links produced SHA-256
`275aae27cb173a6b4bb0330ec19020959d4387c4a8ca9b1a81dcc748bddbb442`.
Controller CRC `a167e09c` over 149,112 bytes. Elastic occupies 36,736 bytes
(1,832 controller, 6,488 player code, 28,416 data). The extra 1 KiB of data
is one smoothstep curve shared by all tracks. The 64-frame history now
works in either direction at unity pitch.

### Isolated player cost

Digikit `70102087e`, 16 stereo tracks, summed instructions per 32 frames.
Same generated inputs and method as EL07 below. These figures exclude the
mixer, effects and other engine work. They cannot establish hardware load.

| EL07 to EL08 | Blocks | Mean | Peak |
| --- | ---: | ---: | ---: |
| BEAT, 120 to 102 BPM | 3,528 | 140,764 → 139,812 | 342,016 → 330,096 |
| FLOW, 120 to 102 BPM | 3,528 | 141,890 → 140,568 | 161,495 → 160,614 |
| GRAIN, 120 to 102 BPM | 3,528 | 197,523 → 194,730 | 263,744 → 261,152 |
| BEAT, 120 BPM | 96 | 129,660 → 130,298 | 129,922 → 130,562 |
| GRAIN, 120 BPM | 96 | 144,309 → 138,828 | 147,712 → 143,840 |
| GRAIN, 120 to 144 BPM | 96 | 240,221 → 188,062 | 260,384 → 259,040 |
| Mixed modes, pitch changes and retriggers | 96 | 145,219 → 144,745 | 177,112 → 176,693 |
| GRAIN, 120 to 144 BPM | 2,500 | 250,404 → 193,730 | 260,384 → 259,040 |
| GRAIN, 120 BPM | 3,000 | 146,360 → 140,357 | 260,320 → 257,120 |
| Mixed modes, pitch changes and retriggers | 3,000 | 152,883 → 152,015 | 216,866 → 211,848 |

Over the entire faster GRAIN bar, mean work fell 22.6% and peak work
fell 0.5%. At matching tempo BEAT cost about 0.5% more in the short test.

All 17 original short runs and three 102 BPM bars matched EL07 exactly
for audio and playback positions. For the last three rows run each
player's `render` separately with (`fast`, 2500), (`grain1`, 3000) and
(`mixed`, 3000). Sum across voices for each block. Positions matched
throughout. Both 3,000-block runs were bit-identical. In the 144 BPM bar
the largest absolute float difference was 8 × 10⁻¹⁷, with identical
samples rounded to signed PCM16.

In two additional forward runs with noise on alternating tracks, check
each even advance from 2 to 64 frames, then change pitch during the fade.
The previous and new players agreed exactly until the pitch changes.
Restoring the outgoing interpolator produced differences up to 3.66 × 10⁻⁷
full scale (below 1/32 of one 16-bit step). All positions still matched.
The original comparisons continue to require exact samples.

### Panel and player checks

Cold boot the linked image with Digikit's one-second test tone card. Choose
Elastic on T1, press YES twice and open SRC. The images in `media/` are
the emulated screen. The coupled controller and DSP returned no missing
blocks or halts in the following takes. Each had finite audio on both sides.

| Risk | Check | Result |
| --- | --- | --- |
| E still moves the sample start | Trigger BEAT, move E through 2.7 and 11 ms, then OFF | Both sides paused at 52,608 quarter-frames. After release both advanced to 157,184 and 179,072 |
| A pitch turn moves the grain | Trigger GRAIN, move E through 2.7 and 5.3 ms, turn A and release E | Both sides held at 54,272 quarter-frames and advanced together after release |
| E near maximum causes a silent trig | Retrigger with HOLD at 11 and 64 ms | Both sides played at phase zero, including with E at 120 |
| A held repeat drifts | Isolated player, start with E active, alternate T1 and T16, compare two settled cycles at each length | All eight periods repeated exactly on both sides. OFF restored phase advance |
| Changing length while playing breaks release | Catch after note-on, shorten 64 to 2.7 ms, move TUNE, release | Isolated GRAIN test kept a common nonzero anchor. Additional sweeps across the eight C slots included tempo changes and deferred transitions |

The test procedure and the developer's outstanding checks are recorded
at the end. The EL08 runs were emulator-only.

### Reproduce the EL08 comparison

Use Node 24 and a local Digikit checkout with NumPy and its native SHARC
library built. Use the packed DSP image from stock OS 1.17 and a matching
`coupled-run --dump-dsp` state with track 1 playing a forward SAMPLE at
zero tuning. The run here used Digikit's one-second test tone card,
NO, then trig 1 held for 39 million controller instructions after a
58 million instruction wait. Keep both inputs outside the repository.
From the Elastic folder, with `DK` pointing to Digikit, run

```sh
git show ddbaf6bcb:sdk/digitakt-ii/modules/elastic/src/player.sharc > /tmp/elastic-el07.sharc
PYTHONPATH="$DK" "$DK/.venv/bin/python" -B reference/multitrack.py \
  --image "$IMAGE" --state "$STATE" --baseline /tmp/elastic-el07.sharc --full-bar
```

Omit `--full-bar` for the short comparisons. The script assembles both
sources with the repository assembler, loads their own initialized data,
and replaces the test voice's sample with generated audio. It stops on
a failed return, silence, nonfinite output, stereo drift or an unexpected
change in audio or positions. For the historical EL07 comparison, use
its checkout and the EL06 baseline from `25f36ae6b`.

## EL07 multitrack cost, 17 December 2026

The largest saving came when the loop already fit the tempo. On 16 stereo
tracks at 120 BPM, GRAIN took 40% fewer player instructions on average.
At 102 BPM the saving was under 1%. BEAT still had the busiest single
block when the drum attacks lined up.

These are isolated **player instructions per 32 frames** in Digikit
`a9ac81377`, including the linked call and stock sample reader. They
exclude the mixer, effects, controller and other engine work. Do not add
these figures to the whole-engine numbers below or use them to set a
hardware track limit.

| 16 stereo tracks, EL06 to EL07 | Blocks | Mean | Peak |
| --- | ---: | ---: | ---: |
| BEAT, 120 to 102 BPM | 3,528 | 141,176 → 140,764 | 355,008 → 342,016 |
| FLOW, 120 to 102 BPM | 3,528 | 142,358 → 141,890 | 162,129 → 161,495 |
| GRAIN, 120 to 102 BPM | 3,528 | 199,135 → 197,523 | 263,712 → 263,744 |
| BEAT, 120 BPM | 96 | 137,981 → 129,660 | 140,421 → 129,922 |
| FLOW, 120 BPM | 96 | 135,883 → 126,140 | 159,251 → 129,598 |
| GRAIN, 120 BPM | 96 | 240,075 → 144,309 | 260,160 → 147,712 |
| GRAIN, 120 BPM with pitch changes | 96 | 240,041 → 168,233 | 260,160 → 261,144 |
| GRAIN, 120 to 144 BPM | 96 | 240,075 → 240,221 | 260,160 → 260,384 |
| Mixed modes, pitch changes and retriggers | 96 | 153,606 → 145,219 | 195,894 → 177,112 |

For each block, call voices 0 through 31 in order and sum their costs
before taking the peak. The 1, 4 and 8 track rows in the script use
the first 2, 8 and 16 calls of the same block. In the mixed run the
peaks for those groups were 19,356 → 8,767, 60,532 → 60,340 and
98,106 → 92,315. The 96-block excerpts cover 64 ms from note-on.
They miss later peaks such as BEAT at block 2,300 of the full bar.

All 17 short runs and three full bars matched EL06 bit for bit on
every voice before mixing. The two sides stayed together in fractional
position, whole position and playing flag after each block. This checks
for changes relative to EL06. It cannot catch a fault common to both.

- On a coincident read, moving TUNE can make the old and new heads
  diverge. The mixed test alternates the stereo probe with seeded noise,
  changes the pitch for two blocks out of 24 and retriggers tracks one
  at a time with a different mode. Some pitch changes raise the peak
  even when the average falls.
- Short and long delays use different parts of the history buffer.
  Two 34-block runs assigned each even delay from 2 to 64 frames to a
  stereo pair and checked the tap before moving TUNE. Cutting the two-block
  warm-up changed the first samples after the next join, so both blocks
  remain. G64 and G112 retain the original reciprocal calculation.
- The tempo test changed the step length three times. G24 ran for
  96 blocks and G64 and G112 for 180 each. The 18 host tests also passed.

EL07 linked twice with the same SHA-256
`2cf2aaae5ca37bc95ac9de3cd2352c21dde0d0a115ca04cb05d97f5c11de1c85`
on base 0.3.1 (`7747115e`), OS 1.17. Total allocation is 34,266 bytes
including 1,282 controller bytes, 5,592 player code bytes and the same
27,392 data bytes as EL06. The manifest fingerprints the compact JSON
map of SHA-256 digests keyed by `build.json`, `src/main.c` and
`src/player.sharc` in that order.

In a separate coupled controller and DSP run, cold-boot EL07 with the
one-second tone on track 1. Select Elastic via FUNC + SRC, then trig 1.
From the saved boot point, repeat with C changed before triggering.
The leading voice latched BEAT, FLOW, GRAIN and G24 in separate takes.
Both sides ended each excerpt at matching read positions. Each take
produced audio with zero missing blocks, halts or nonfinite samples.
These short single-track runs check the link and panel path only.

## EL06 processing cost

Local OS 1.17 builds. EL06 adds 8,192 bytes of private delay memory
and 1,384 bytes of code over EL03. Total 33,950 bytes including the
1,282-byte controller section, 5,276 bytes of player code and 27,392
bytes of data for the sound chip. The controller section is unchanged.

| Base and set | Image SHA-256 |
| --- | --- |
| Published 17ba7bc2 and Elastic, link only | `00b625eb4b5da64d15480c6f8f617b667acddb9710c555601bd9fc9d6f4608b1` |
| Audio grouping candidate 9e34f3de and Elastic, rebuilt identically | `3a28a2da1782a29a1eadd913b98efd867f4b0e24e4e109385e355a101dfdcd54` |
| Candidate plus Mute Latch, Euclidean Scale and Track Names, link only | `aee10831242c22acffa56e0d93a068943da96da621307dbb4a740fe2d4897c1b` |

In Digikit 70102087e, cold boot each sound image on each test card.
For the direct comparison, replay the same EL03 controller snapshot
from before machine selection against each build's own booted DSP
state. This holds the panel timing constant. Repeat the one-track
procedure below, with the same TUNE zero, one bar, 120 to 102 BPM
and matching note-on and release times. Compare both complete stereo
renders including the tails, without shifting or scaling.

```sh
python3 -B reference/benchmark.py compare el03.f32 el06.f32
```

Mean and peak are estimated **whole-engine** instructions per 32 frames
over 3,528 complete blocks per take. One run per row. Peak difference is
absolute audio error at full scale. Exact means the raw audio files have
identical SHA-256 hashes. The emulator checks idle every 1,024 instructions.
Small mean changes near that resolution need caution.

| Input and mode | Mean EL03 → EL06 | Peak EL03 → EL06 | Peak difference |
| --- | ---: | ---: | ---: |
| Probe BEAT | 220,218 → 219,914 | 237,568 → 233,472 | Exact |
| Probe FLOW | 219,806 → 219,642 | 237,568 → 232,448 | Exact |
| Probe GRAIN | 226,716 → 223,537 | 228,352 → 228,352 | 4.66e-10 |
| Nightline BEAT | 219,695 → 219,678 | 237,568 → 233,472 | Exact |
| Nightline FLOW | 219,803 → 219,639 | 236,544 → 233,472 | Exact |
| Nightline GRAIN | 226,712 → 223,527 | 228,352 → 228,352 | 3.73e-09 |

Against the unmodified stock STRETCH run below, mean probe cost on
EL06 was BEAT +3.23%, FLOW +3.11%, GRAIN +4.94%. All eight hits,
worst timing offsets and dominant frequencies matched the EL03 probe results. Rounding
raw samples to 16-bit PCM (nearest integer after multiplying by 32,768)
gave identical audio for each of the six comparisons. No missed
blocks or processor halts. These figures do not establish device load
or a safe track count.

### Regression cases

- Moved TUNE by +30/256 semitone during GRAIN and retriggered. The
  fallback restores interpolation history. Peak busy across this short
  run was 233,472 versus 228,352 on EL03. The audio matched
  EL03 byte for byte, including the separate test that switched from
  BEAT to FLOW to GRAIN on successive triggers.
- With EL06's own controller and DSP snapshots, repeated the TUNE
  test and played G64 without lost blocks. The controller timing varied
  across boots, so these runs were excluded from waveform comparisons.
- Isolated Digikit runs of the assembled player with synthetic data,
  no stock image. Passed 180 mono and stereo searches against the
  unpruned two-pass score, including ties, silence and extreme samples.
  Tested the delay with ramps on voices 0, 1, 30 and 31, interleaved
  for eight blocks at offsets of 1–64 frames. All 65,536 samples and
  adjacent buffer guards matched. Actual playback uses even offsets.
- The delay applies only to the default GRAIN overlap at unity pitch
  on eligible forward reads. Other GRAIN settings, large offsets and
  sample boundaries retain both reads. Testing all tracks playing at
  once, modulation bursts and real processor headroom remain open.

## Earlier EL03 builds

Links used a private OS 1.17 file and version EL03. Only the second image was run in the emulator.

| Base and set | Image SHA-256 |
| --- | --- |
| Published 17ba7bc2 and Elastic | `33c44611ee5ac8f4877ae3624289e9c9265213414a1751e0bff2e7d606659bb8` |
| Audio grouping candidate 9e34f3de and Elastic | `45c533a609dc582724c1e9c6e71e26f2ef0235764cac997fb84410ad8fae6642` |
| Same candidate plus Mute Latch, Euclidean Scale and Track Names | `4188a03784f793ae2ff3a13d0c1bbec7c3eca201565a8ef312f9ca7c939664b6` |

EL03 occupied 24,374 bytes. The controller's .run section
is 1,282 bytes before alignment. The SHARC allocations are 3,892 bytes of code
and 19,200 bytes of data including the state for all 32 voices and serial scratch.
Shared base and sample storage are excluded. The module owns no stock sites.
The full set above with Chord Arp added exceeded controller RAM in the earlier
link check. The same set without Elastic was already over budget.

## EL03 emulator procedure

On the second build above, Digikit panel showed GRID, ELASTIC, the divider
and MIDI. Selecting Elastic with YES twice set the kit type to 9. Two SRC
presses showed MODE and BARS. See [the capture record](media/capture.json).

## EL03 compared with stock

Digikit 70102087e, coupled ColdFire and SHARC, interpreter only. Cold-boot each
image separately. Use stock 1.17 (SHA-256 `26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5`) and EL03 with base 9e34f3de. Build the card with the probe as the only WAV.
Wait for sample transfer to finish before taking a paired snapshot.

```sh
python3 -B reference/benchmark.py make probe.wav
python3 -B reference/benchmark.py measure take.f32 --busy take.busy
```

The two-second stereo probe is one 4/4 bar at 120 BPM. Eight percussive
bursts on the left test timing while a sustained 1 kHz sine on the right
reveals pitch errors. On track 1 choose the machine through FUNC + SRC,
set BARS to 1 (stock started at 4), leave TUNE at zero and trigger once.
The project runs at 102 BPM. WERP uses its default 1/16 segments.
On Elastic use C values 0, 10, 18 and 26 with G at zero.
Capture the 48 kHz float stereo mix and FrameStat.busy for every 32 frames
starting just before the trig, through the end of the bar.

| Player | Strongest tone | Worst peak offset | Mean busy | Peak busy |
| --- | ---: | ---: | ---: | ---: |
| Stock STRETCH | 991 Hz | 4.98 ms | 213,023 | 214,016 |
| Stock WERP | 997 Hz | 1.73 ms | 215,343 | 218,112 |
| Stock REPITCH | 850 Hz | 1.96 ms | 216,430 | 218,112 |
| STRETCH on EL03 | 991 Hz | 5.31 ms | 215,065 | 216,064 |
| Elastic BEAT | 1,000 Hz | 0.81 ms | 220,218 | 237,568 |
| Elastic FLOW | 1,000 Hz | 4.19 ms | 219,806 | 237,568 |
| Elastic GRAIN | 1,038 Hz | 0.81 ms | 226,716 | 228,352 |
| Elastic G64 | 1,008 Hz | 3.77 ms | 222,411 | 228,352 |

Each row is one run. All eight eighth-note windows had a detectable peak.
No missing blocks, processor halts or blocks failing to reach idle in the
measured takes. All four Elastic runs showed matching left and right read
positions at the sampled checkpoints. Changing C during playback held the
existing mode until the next trigger. Both voices switched together from
BEAT to FLOW to GRAIN. A separate FLOW run with TUNE at +30/256 of
a semitone measured 1,006.792 Hz on the right, matching the target
over the last 24,800 frames of a short capture. Short G24 and G112
checks selected both sides on the same trig. G112 reached the second
half of its cycle with the crossfade complete.

- Timing uses the strongest 1 ms RMS window around each grid point, measured
  from the first right-channel crossing of 2% of its peak. The grid uses
  7,058 frames per sixteenth. Treat sub-millisecond differences cautiously.
  This metric does not rule out doubled attacks or clicks.
- Tone is the peak FFT bin in the middle second with a Hann window.
  REPITCH changes pitch by design. GRAIN deliberately skips phase matching
  and can emphasise a sideband. EL02 (`61b8e2935ef5`) matched only the left
  channel. Its BEAT peak was 1,037 Hz and FLOW was 991 Hz. Including both
  channels in the score restored the 1 kHz peak for both on this input.
- Busy counts are estimated instructions for the **whole sound engine**
  per block, averaged or maximised over 3,528 complete blocks. The emulator
  checks for idle in chunks of 1,024. The STRETCH control on EL03 includes
  the base overhead. These figures cannot establish hardware cycles,
  polyphony limits or a safe load budget.

Against unmodified STRETCH, the mean counts increased by 3.4% for BEAT,
3.2% for FLOW and 6.4% for GRAIN. Against STRETCH on the same linked
base the differences were 2.4%, 2.2% and 5.4%. GRAIN overlaps throughout
the cycle and calls both readers most often. BEAT and FLOW have higher
individual peaks during searches.

### Musical loop

A second cold boot of EL03 used the first 96,000 frames of an original
120 BPM stereo loop, Nightline, in place of the probe. Same bar count,
102 BPM and TUNE zero. The first 3,528 full blocks after signal onset
gave these whole-engine counts. No missed blocks or halts in these takes.

| Player on EL03 | Mean busy | Peak busy |
| --- | ---: | ---: |
| STRETCH | 215,055 | 216,064 |
| BEAT | 219,695 | 237,568 |
| FLOW | 219,803 | 236,544 |
| GRAIN | 226,712 | 228,352 |

The local listening comparison trims the lead-in, uses the same short edge
fades for each take and matches levels with one gain per stereo pair.

### Earlier mono regression

For the earlier mono check, cold-boot the linked controller and sound chip together
with a generated one-second mono 1 kHz, 48 kHz sample in slot 1. Select the
machine through the panel, trigger track 1 and capture the stereo mix.
Use a fresh cold boot for each changed player. A previous ready snapshot
contains the previous sound code. The comparison command takes a PCM16 WAV
trimmed to end on the steady part of the note.

```sh
python3 -B reference/check_tone.py capture.wav --frames 24800 --hz 1000
```

The check reports interpolated rising crossings and residual power outside
the expected sinusoid on each side. It fails above 1 Hz error or 5% residual.
The first grain player measured 987.415 Hz. Matching the waveform at the joins
corrected that error. A second run with G set to two bars exposed different
timing between the voices. Both now read G from the leading voice. A +18.28 semitone test also revealed
that clearing the fractional sample position at grain joins lowered the pitch
by 3.6 Hz. The player now changes only the whole-word part of that position.

### Coupled results for player revision `baf353dc8`

The simulated track supplied 7,058 frames per step. No missing blocks or
processor halts in these runs. Each run used the same generated mono tone.
The frequency measurements below were the same on both output channels.

| Setting | Observation |
| --- | --- |
| 1 bar at 1x | 112,946 audible frames for a 112,928-frame target, within one 32-frame block. 1,000.000 Hz over 24,800 steady frames |
| 2 bars at 1/4 | Both voices agreed in position and phase at all 20 snapshots. 1,000.000 Hz over 11,000 frames. Short excerpt only |
| 1 bar at 1x, TUNE +18.28125 | 2,874.751 Hz over 15,000 frames against 2,874.752 expected. Residual power 0.015% |

Duration counts from the first to last absolute sample above 0.005 on the
left mix channel. The check includes the filter and fade tail. The default
frequency window ends 960 frames before that tail. The other windows end
at the end of their captures. This measures a simple input on one track.

## Test procedure and remaining work

### Test procedure: elastic 0.1.0-experimental, 2026-12-17

`npm run test:procedure -- digitakt-ii:elastic --package <EL08.syx> --no-unit`
stopped in step 1 after five seconds. The manifest and board checks passed.
`npm run module:doctor -- elastic` found no pinned browser package and the
publication check requires author hardware evidence. Steps 2–12 did not
run. The EL08 image identification, measurements, emulator runs and edge
cases above were checked independently.

On 17 December, a separate read-only USB check found base 0.3.1,
controller `94259076`, five restored modules and generation 173.
The USB package builder rejected `core_machines`. A controller-only RAM
boot cannot install the sound-chip player. Rebuilding the original 0.3.1
image locally reproduced the saved installer byte for byte.

### Developer listening and hardware checks

**Listening report pending for EL09.** Use the README's
planned check only after confirming the running build. In particular,
listen for a click when catching a transient or shortening a held grain,
and check whether release and retrigger feel predictable.

| Remaining case | Risk | Status |
| --- | --- | --- |
| Drum attacks, complex stereo recordings and pitched trigs | Flams, phase changes and audible seams | Desktop and emulator only |
| Shortened LEN, reverse and repeated loop endpoints | Native seeks use the full sample | Unsupported in this prototype |
| Tempo changes, swing, track speed, parameter locks and retriggers | Timing moves or resets | Not tested on the unit |
| Multiple tracks at the busiest setting and alongside other modules | Peak cycle cost and dropouts | Isolated 16-track player comparison only. Full mix and hardware pending |
| Kit reload, project reload, removal while selected and restart | Saved tracks lose their machine | Not tested |
| USB trial, interrupted transfer, reconnect, Undo, soak and restart | Restore the starting inventory and project | Blocked by the machine registration limit |

The EL09 installation and live gesture checks above do not qualify a release.
