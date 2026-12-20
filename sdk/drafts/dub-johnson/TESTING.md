# Dub Johnson 0.1.0-experimental

## Build and host checks

- Rebuild the ColdFire source with `python3 -B generate.py`. Check with `python3 -B generate.py --check`.
- Run `python3 -B verify.py` from this folder. The native test compiles the clock and map logic, compares all hashes, exercises all 4,096 track and effect length pairs, seven scales, swing, clock wrap, tempo and PLAY resets. The synthetic DSP render covers stale state, five echo times, odd splits, bypass, stopped input, the FX1 and missing-stream fallbacks, seed 80, FILL and two cores under changing controls. It does not emulate stock's sequencer.
- This build peaked at 146.6 executed instructions per sample unsplit and 167.0 with trig splits in the moving-control test on each simulated core. These are execution counts, not measured hardware cycles. The FX2 package reserves 170, 56 state words, 15,870 buffer words and 1,370 shared program words including the tables.
- Private package command from the repository root is `npm run module:dev -- dub-johnson --build-only --slots fx2 --state 56 --cycles 170 --cycles-kind executed --buffer 15870`.
- Experimental doctor and cross-compatibility passed. The offline sound audit is below. No analogue noise-floor measurement.
- The last host check taps the gain decision before any audio processing and compares it with the same C function that draws each event. All 49,920 positions matched across the three modes, eight seed and density pairs, and lengths from 1 to 64.


- Run `python3 -B perf.py` and `npm run perf:audit -- check sdk/drafts/dub-johnson/evidence/performance.json --stamp`. The worst loop spans 262 words, with 221 skipped on alternate samples, for 152 words a sample rounded up. The moving controls and splits peaked at 167 instructions a sample against the reference Spring benchmark of 314.19. Eight simulated slots under guard peaked at 668 and 619.1 per core with zero clobbers and zero stray writes. The synthetic allocator shares a ring between instances, so this is a stress test only.
- Each instance reuses 15,870 Y words of its own FX2 buffer and uses 56 X words. The revised shared program is 1,370 words per active core. Its private package contains 8,856 bytes of ColdFire code and data with no BSS. Names and cases are in `verify.py`.
- A 440 Hz decaying burst through the first tap at 120 BPM with default sweep and feedback off measured −7.21 dB relative to dry at MIX 64. At 127 it measured −1.26 dB. The return stage gained 5.95 dB above centre. The gain is outside the feedback path. The sample-zero impulse, short-to-long TIME transition before fill, ramped MIX, tail kill and exact zero after a single return passed in the host.

## Octatrack MKII OS 1.40C, 20 December 2026

### Initial package e637a12c

The first hardware run used revision 0274c7da5 and SHA-256 `e637a12c2c75d11527e55dc51ee52ea557fd47225abec7092dc0bc87b0dc79e1`. The development twin c958a69785bc82e2 of 0.8.9 ran from RAM. `npm run test:procedure -- dub-johnson` passed the software, device, 60-second soak, price and restore checks. The optional emulator handshake timed out before it loaded a package. On the first UI trial the name lookup in MIDI mode failed. After switching to audio, the live FX2 handle 10 ran on T1. The hardware captures show that build. We checked 1, 15, 16, 27, 39 and 64 steps, both FX2 pages, control readouts, play and stop.

C02 played with six slots, three on each core. T4 and T8 were refused and stayed on DELAY. The CPU meter peaked at 51.7%, the two DSPs at 50.6% and 56.1%. The 12 Part switches passed. On C01, with T1 replacing DELAY, one instance added 1.6 points of the mean frame interrupt, 3.8 on the CPU meter and 5.1 on its DSP. The longest frames at rest and on one to four tracks were 93.2%, 89%, 90.5%, 92.6% and 91.6%. There were no dropped renders or stalls in the admission tests. The original C02 Part and all 20 release modules were restored.

### Developer report

The owner reported listening on the physical Octatrack and liked the effect. The owner found the wet end quiet and approved the louder offline comparison. That listening report predates the new hardware build. The owner approved this experimental version subject to automated checks with project save and reload and power-cycle persistence unverified. No MKI, physical restart or external sync result is claimed.

### Revised package 48dc16f5

SHA-256 `48dc16f5dcd238a829031c74c5c15e34094d4146353e5aebaa38a0a32a5807ff`. The wet gain, MIX ramps, initial tap, TIME transition, triple STOP and live speed edits changed. This intermediate build did not run on the unit. With a steady 9.1 kHz tone at −1 dBFS and FDBK 76 its aliasing reached −30.3 dBc. The release candidate below replaces these table values.

### Release candidate 181d0aea

SHA-256 `181d0aeab729af57454e9d9fbb45a70d7177b493acef4c2f1a836ed88932564f`. The saturation table now has a straight section and a smooth knee. There is no new processing in the loop. The comparison loop measured −26.55 dBFS RMS at full wet, 0.17 dB below 48dc16f5. The same default sweep burst test and peak instruction counts above are for this candidate.

### Offline sound audit

`npm run fx:audit -- plan` and `check`, 44.1 kHz dsp_host with the assembled effect, synthetic step 0 held open, SEED 80, DENS 127, TIME 1/16 at 120 BPM, FILT 64, MIX 127, EVEN, VARY 0, GATE 127, RES 0, AGE 0, STPS 1. This isolates the tape path. It does not measure live modulation, high resonance or runaway feedback. The right channel receives the same signal as the left. Limits are the audit defaults.

Single return at FDBK 0, standard warm-up and three seconds of silence.

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -12.4     -132.2    -131.2     -44.2    -138.2       0  ok
tone-1100hz-1db             -1.4      -57.8     -97.1     -44.2    -138.2       0  ok
tone-2701hz-12db           -14.4      <-140    -129.2     -28.4    -138.2       0  ok
tone-2701hz-1db             -3.4      -66.6     -87.1     -28.4    -138.2       0  ok
tone-5301hz-12db           -19.9      <-140    -123.2     -16.1    -138.2       0  ok
tone-5301hz-1db             -9.0      -73.4     -70.9     -16.1    -138.3       0  ok
tone-9102hz-12db           -31.5      <-140    -108.6      -4.8    -138.3       0  ok
tone-9102hz-1db            -20.5      <-140    -120.8      -4.8    -138.2       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC none after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -80.9 dBFS after 1.5 s (limit -45)  OK
```

FDBK 76, twelve seconds of silence for the tail. For the tones the input repeats ten extra 32,768-sample periods before the standard analysis window, so the echo reaches steady state. A short render also measures the build-up of the repeats. At twelve seconds the tail was below −119 dBFS. The residual includes the imaging of the half-rate wet path, especially near 9 kHz. A pass here does not mean a full-bandwidth return.

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -16.7     -126.3    -124.6     -44.2    -138.4       0  ok
tone-1100hz-1db             -5.7      <-140    -136.0     -44.2    -138.1       0  ok
tone-2701hz-12db           -16.8     -134.9    -123.5     -28.4    -138.2       0  ok
tone-2701hz-1db             -5.8     -122.6    -111.5     -28.4    -138.1       0  ok
tone-5301hz-12db           -21.0      <-140    -119.6     -16.1    -138.2       0  ok
tone-5301hz-1db            -10.0      -92.6     -80.6     -16.1    -138.2       0  ok
tone-9102hz-12db           -32.1      <-140    -107.6      -4.8    -138.2       0  ok
tone-9102hz-1db            -21.1      <-140    -119.5      -4.8    -138.1       0  ok
idle                    after the input stops: low-level tail -119.4 dBFS, still decaying or noisy  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC -163.0 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -81.8 dBFS after 1.5 s (limit -45)  OK
```
