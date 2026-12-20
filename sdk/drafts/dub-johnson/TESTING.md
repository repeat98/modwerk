# Dub Johnson 0.1.0-experimental

## Build and host checks

- Rebuild the ColdFire source with `python3 -B generate.py`. Check with `python3 -B generate.py --check`.
- Run `python3 -B verify.py` from this folder. The native test compiles the clock and map logic, compares all hashes, exercises all 4,096 track and effect length pairs, seven scales, swing, clock wrap, tempo and PLAY resets. The synthetic DSP render covers stale state, five echo times, odd splits, bypass, stopped input, the FX1 and missing-stream fallbacks, seed 80, FILL and two cores under changing controls. It does not emulate stock's sequencer.
- This build peaked at 133.6 executed instructions per sample unsplit and 153.6 with trig splits in the moving-control test on each simulated core. These are execution counts, not measured hardware cycles. The FX2 package reserves 170, 56 state words, 15,870 buffer words and 1,327 shared program words including the tables.
- Private package command from the repository root is `npm run module:dev -- dub-johnson --build-only --slots fx2 --state 56 --cycles 170 --cycles-kind executed --buffer 15870`.
- Experimental doctor and cross-compatibility passed. No aliasing, noise-floor or listening qualification yet.
- The last host check taps the gain decision before any audio processing and compares it with the same C function that draws each event. All 49,920 positions matched across the three modes, eight seed and density pairs, and lengths from 1 to 64.

## Hardware

The draft has no release qualification. Open checks include the four-track load curve, menu and screen, Part restore, stereo audio capture, an MKI, external sync, swing, independent step lengths and behaviour on a crowded Part. No saved installation or cold boot is claimed.
