# Dub Johnson 0.1.0-experimental

## Build and host checks

- Rebuild the ColdFire source with `python3 -B generate.py`. Check with `python3 -B generate.py --check`.
- Run `python3 -B verify.py` from this folder. The native test compiles the clock and map logic, compares all hashes, exercises all 4,096 track and effect length pairs, seven scales, swing, clock wrap, tempo and PLAY resets. The synthetic DSP render covers stale state, five echo times, odd splits, bypass, stopped input, the FX1 and missing-stream fallbacks, seed 80, FILL and two cores under changing controls. It does not emulate stock's sequencer.
- This build peaked at 146.6 executed instructions per sample unsplit and 167.0 with trig splits in the moving-control test on each simulated core. These are execution counts, not measured hardware cycles. The FX2 package reserves 170, 56 state words, 15,870 buffer words and 1,370 shared program words including the tables.
- Private package command from the repository root is `npm run module:dev -- dub-johnson --build-only --slots fx2 --state 56 --cycles 170 --cycles-kind executed --buffer 15870`.
- Experimental doctor and cross-compatibility passed. No aliasing, noise-floor or listening qualification yet.
- The last host check taps the gain decision before any audio processing and compares it with the same C function that draws each event. All 49,920 positions matched across the three modes, eight seed and density pairs, and lengths from 1 to 64.


- Run `python3 -B perf.py` and `npm run perf:audit -- check sdk/drafts/dub-johnson/evidence/performance.json --stamp`. The worst loop spans 262 words, with 221 skipped on alternate samples, for 152 words a sample rounded up. The moving controls and splits peaked at 167 instructions a sample against the reference Spring benchmark of 314.19. Eight simulated slots under guard peaked at 668 and 623.8 per core with zero clobbers and zero stray writes. The synthetic allocator shares a ring between instances, so this is a stress test only.
- Each instance reuses 15,870 Y words of its own FX2 buffer and uses 56 X words. The revised shared program is 1,370 words per active core. Its private package contains 8,856 bytes of ColdFire code and data with no BSS. Names and cases are in `verify.py`.
- A 440 Hz decaying burst through the first tap at 120 BPM with default sweep and feedback off measured −7.30 dB relative to dry at MIX 64. At 127 it measured −1.35 dB. The return stage gained 5.95 dB above centre. The gain is outside the feedback path. The sample-zero impulse, short-to-long TIME transition before fill, ramped MIX, tail kill and exact zero after a single return passed in the host.

## Octatrack MKII OS 1.40C, 20 December 2026

### Initial package e637a12c

The first hardware run used revision 0274c7da5 and SHA-256 `e637a12c2c75d11527e55dc51ee52ea557fd47225abec7092dc0bc87b0dc79e1`. The development twin c958a69785bc82e2 of 0.8.9 ran from RAM. `npm run test:procedure -- dub-johnson` passed the software, device, 60-second soak, price and restore checks. The optional emulator handshake timed out before it loaded a package. On the first UI trial the name lookup in MIDI mode failed. After switching to audio, the live FX2 handle 10 ran on T1. The hardware captures show that build. We checked 1, 15, 16, 27, 39 and 64 steps, both FX2 pages, control readouts, play and stop.

C02 played with six slots, three on each core. T4 and T8 were refused and stayed on DELAY. The CPU meter peaked at 51.7%, the two DSPs at 50.6% and 56.1%. The 12 Part switches passed. On C01, with T1 replacing DELAY, one instance added 1.6 points of the mean frame interrupt, 3.8 on the CPU meter and 5.1 on its DSP. The longest frames at rest and on one to four tracks were 93.2%, 89%, 90.5%, 92.6% and 91.6%. There were no dropped renders or stalls in the admission tests. The original C02 Part and all 20 release modules were restored.

### Developer report

The owner reported listening on the physical Octatrack and liked the effect. The owner found the wet end quiet and approved the louder offline comparison. That listening report predates the new hardware build. The owner approved this experimental version subject to automated checks with project save and reload and power-cycle persistence unverified. No MKI, physical restart or external sync result is claimed.

### Revised package 48dc16f5

SHA-256 `48dc16f5dcd238a829031c74c5c15e34094d4146353e5aebaa38a0a32a5807ff`. The wet gain, MIX ramps, initial tap, TIME transition, triple STOP and live speed edits changed. Hardware retest pending.
