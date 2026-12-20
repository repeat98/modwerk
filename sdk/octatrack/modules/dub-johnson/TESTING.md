# Dub Johnson 0.1.0-experimental

## Build and host checks

- Rebuild the ColdFire source with `python3 -B generate.py`. Check with `python3 -B generate.py --check`.
- Run `python3 -B verify.py` from this folder. The native test compiles the clock and map logic, compares all hashes, exercises all 4,096 track and effect length pairs, seven scales, swing, clock wrap, tempo and PLAY resets. The synthetic DSP render covers stale state, five echo times, odd splits, bypass, stopped input, the FX1 and missing-stream fallbacks, seed 80, FILL and two cores under changing controls. It does not emulate stock's sequencer.
- This build peaked at 146.6 executed instructions per sample unsplit and 167.0 with trig splits in the moving-control test on each simulated core. These are execution counts, not measured hardware cycles. The FX2 package reserves 170, 56 state words, 15,870 buffer words and 1,370 shared program words including the tables.
- Private package command from the repository root is `npm run module:dev -- dub-johnson --build-only --slots fx2 --state 56 --cycles 170 --cycles-kind executed --buffer 15870`.
- Experimental doctor and cross-compatibility passed. See the offline audit below for aliasing, level, idle and DC. The listening report applies to the first build.
- The last host check taps the gain decision before any audio processing and compares it with the same C function that draws each event. All 49,920 positions matched across the three modes, eight seed and density pairs, and lengths from 1 to 64.


- Run `python3 -B perf.py` and `npm run perf:audit -- check sdk/octatrack/modules/dub-johnson/evidence/performance.json --stamp`. The worst loop spans 262 words, with 221 skipped on alternate samples, for 152 words a sample rounded up. The moving controls and splits peaked at 167 instructions a sample against the reference Spring benchmark of 314.19. Eight simulated slots under guard peaked at 668 and 623.8 per core with zero clobbers and zero stray writes. The synthetic allocator shares a ring between instances, so this is a stress test only.
- Each instance reuses 15,870 Y words of its own FX2 buffer and uses 56 X words. The revised shared program is 1,370 words per active core. Its private package contains 8,856 bytes of ColdFire code and data with no BSS. Names and cases are in `verify.py`.
- A 440 Hz decaying burst through the first tap at 120 BPM with default sweep and feedback off measured −7.30 dB relative to dry at MIX 64. At 127 it measured −1.35 dB. The return stage gained 5.95 dB above centre. The gain is outside the feedback path. The sample-zero impulse, short-to-long TIME transition before fill, ramped MIX, tail kill and exact zero after a single return passed in the host.

## Octatrack MKII OS 1.40C, 20 December 2026

### Initial package e637a12c

The first hardware run used revision 0274c7da5 and SHA-256 `e637a12c2c75d11527e55dc51ee52ea557fd47225abec7092dc0bc87b0dc79e1`. The development twin c958a69785bc82e2 of 0.8.9 ran from RAM. `npm run test:procedure -- dub-johnson` passed the software, device, 60-second soak, price and restore checks. The optional emulator handshake timed out before it loaded a package. On the first UI trial the name lookup in MIDI mode failed. After switching to audio, the live FX2 handle 10 ran on T1. The first captures showed that build. The current gallery shows 48dc16f5. We checked 1, 15, 16, 27, 39 and 64 steps, both FX2 pages, control readouts, play and stop.

C02 played with six slots, three on each core. T4 and T8 were refused and stayed on DELAY. The CPU meter peaked at 51.7%, the two DSPs at 50.6% and 56.1%. The 12 Part switches passed. On C01, with T1 replacing DELAY, one instance added 1.6 points of the mean frame interrupt, 3.8 on the CPU meter and 5.1 on its DSP. The longest frames at rest and on one to four tracks were 93.2%, 89%, 90.5%, 92.6% and 91.6%. There were no dropped renders or stalls in the admission tests. The original C02 Part and all 20 release modules were restored.

### Developer report

The owner reported listening on the physical Octatrack and liked the effect. The owner found the wet end quiet and approved the louder offline comparison. That listening report predates the new hardware build. The owner approved this experimental version subject to automated checks with project save and reload and power-cycle persistence unverified. No MKI, physical restart or external sync result is claimed.

### Revised package 48dc16f5

SHA-256 `48dc16f5dcd238a829031c74c5c15e34094d4146353e5aebaa38a0a32a5807ff`. The wet gain, MIX ramps, initial tap, TIME transition, triple STOP and live speed edits changed. This is the chosen release sound. An alternate table in a separate trial (181d0aea) reduced the folded harmonics. The owner preferred the original curve with the high-frequency behaviour disclosed. No results from that alternate package qualify this release.

### Offline sound audit on the chosen build

`npm run fx:audit -- plan` and `check`, 44.1 kHz dsp_host with the assembled effect, synthetic step 0 held open, SEED 80, DENS 127, TIME 1/16 at 120 BPM, FILT 64, MIX 127, EVEN, VARY 0, GATE 127, RES 0, AGE 0, STPS 1. This isolates the tape path. It does not measure live modulation, high resonance or runaway feedback. Limits are the audit defaults.

The original half-rate record curve colours bright sounds. At full wet, three of eight steady tones exceeded the advisory −60 dBc aliasing threshold both with and without feedback. There were no clipped tone samples. DC and idle checks passed after allowing the feedback tail to decay. We kept the original sound with the owner's explicit approval and documented the limitation in the README and library.

Single return at FDBK 0, standard warm-up and three seconds of silence.

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -12.2      -45.4     -89.7     -44.2    -138.1       0  ok
tone-1100hz-1db             -2.3      -31.0     -83.5     -43.9    -138.2       0  ok
tone-2701hz-12db           -14.2      -54.3     -70.8     -28.4    -138.4       0  ok
tone-2701hz-1db             -4.3      -39.9     -76.1     -28.3    -138.3       0  ok
tone-5301hz-12db           -19.7      -57.7     -69.3     -16.1    -138.1       0  ok
tone-5301hz-1db             -9.8      -43.4     -57.3     -15.9    -138.1       0  FAIL
tone-9102hz-12db           -31.2      <-140     -47.6      -4.8    -138.1       0  FAIL
tone-9102hz-1db            -20.9     -137.8     -33.4      -4.8    -138.2       0  FAIL
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC none after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -80.7 dBFS after 1.5 s (limit -45)  OK
```

FDBK 76. The ordinary short window also captured the feedback building up. It flagged seven aliasing checks and −68.3 dBFS remaining after three seconds. Here each tone plays ten extra 32,768-sample periods before the standard analysis window, so the echo reaches steady state. The tail has twelve seconds to decay. The residual includes the imaging of the half-rate wet path, especially near 9 kHz.

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -16.5      -53.8     -91.1     -44.2    -138.3       0  ok
tone-1100hz-1db             -5.9      -39.0     -78.9     -44.2    -138.1       0  ok
tone-2701hz-12db           -16.6      -56.1     -78.9     -28.4    -138.3       0  ok
tone-2701hz-1db             -6.2      -41.6     -73.3     -28.4    -138.2       0  ok
tone-5301hz-12db           -20.8      -60.1     -66.4     -16.1    -138.3       0  ok
tone-5301hz-1db            -10.6      -45.8     -57.6     -16.0    -138.2       0  FAIL
tone-9102hz-12db           -31.8      <-140     -42.8      -4.8    -138.0       0  FAIL
tone-9102hz-1db            -21.4      <-140     -30.3      -4.7    -138.3       0  FAIL
idle                    after the input stops: low-level tail -119.4 dBFS, still decaying or noisy  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC -158.3 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -81.4 dBFS after 1.5 s (limit -45)  OK
```

### MKII run on the release candidate

On the Octatrack MKII, OS 1.40C, RAM twin c958a69785bc82e2 of 0.8.9, revision 5230933c8eb9, `npm run test:procedure -- dub-johnson --package dub-johnson.mwrm` used package `48dc16f5dcd238a829031c74c5c15e34094d4146353e5aebaa38a0a32a5807ff`. The software checks, cost model, self-test, FX2 picks on both cores, 12 Part switches, 60-second soak, price and rollback passed. We omitted the optional emulator and destructive crash testing.

On C02, T1, T2, T3, T5, T6, T7 played together. T4, T8 were refused. Peak CPU was 55.4%, DSP T1–4 59.2% and DSP T5–8 62.0%. These are whole-device readings on a light pattern. On C01, placing one instance on T1 in place of DELAY changed mean frame time by +1.2 percentage points, CPU by +2.8 and its DSP by +5.2. The longest frames at rest and on one to four tracks were 91.2%, 89.1%, 90.1%, 91.4%, 90.4%. The empty and medium admission trials had no dropped renders or stalls. The inventory and working Part matched the start after rollback.

A second temporary trial on 48dc16f5 supplied the current gallery. With playback running, T1 showed steps 9 of 15 and 33 of 64. T5 showed 14 of 39. The independent settings survived track changes. The stop mask reached ff after triple STOP. We isolated T5 on C01 with feedback off and moved MIX from 0 to 127. The audio recorder could not open the device on this twin. The wet level figures above are offline measurements.

After the timed trial rolled back, C02 Part 1 matched its saved copy and the transport was stopped. The separate return from the development base to the original 0.8.9 release hung on Restarting after the RAM transfer. The owner power-cycled the MKII. Base d1255bc3df8791f4 and all 20 modules in card set 6 matched the starting inventory. Dub was no longer loaded when this happened. The cause is unknown. This restart does not test Dub persistence.

### Listed package

The published-format package has SHA-256 `89570d593d7ceab953236f353d79bf618a4c070fbbfcec27cd343e5b6b8becb5`. It declares the ABI 9 program area requirement. All 14,784 bytes after the header match the payload of 48dc16f5 used by `npm run test:procedure -- dub-johnson` on the MKII. The private file had the 76-byte ABI 8 header. The new header is 80 bytes. Run `npm run test:procedure -- dub-johnson --published --no-unit --no-emulator` for the software checks on the packaged release.
