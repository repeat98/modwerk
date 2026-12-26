# Tape Echo on the Octatrack DSP

This bench asks whether the DSP can carry Tape Echo's sound and its full delay range without running a ColdFire audio callback. It renders a separate DSP56300 program for each fixed setting. The published module stays at [0.1.9](../../octatrack/modules/tapeecho/README.md). Nothing here installs on a unit.

## Listen

Run from the root of a Modwerk checkout on Linux or WSL with a C compiler, Python 3, NumPy and the [Octatrack DSP tools](../../octatrack/tools/dsp_gate.py) built. The tools can also be named by DSP_ASM, DSP_HOST and DSP_DISASM. No stock image, device or sample pack is needed.

```sh
bash sdk/drafts/tapeecho-dsp-study/benchmark.sh
```

Open `Tape-Echo-A-B.wav` in the printed work folder. Each pair plays the native C reference first and the assembled DSP second. The pair shares the same synthesized input, gain and end fade. The reference runs the host path of the published cpu.c. The comparison runs in dsp_host. All files are stereo 44.1 kHz, 24-bit PCM. The sequence uses three different gains, one per pair. For a DAW, align `A-original.wav`, `B-DSP.wav` and `Dry-input.wav` at zero. The input file contains the source before the audition gain.

| A starts | B starts | Listen for | TIME / FDBK / WOW / AGE / SYNC / MIX |
| --- | --- | --- | --- |
| 0 s | 5 s | Short repeats on keys and rim hits | 64 / 76 / 44 / 64 / FREE / 64 |
| 10 s | 17 s | Dotted quarter at 120 BPM, 750 ms | 126 / 76 / 25 / 64 / BEAT / 92 |
| 24 s | 30 s | Worn tape on sustained chords, wet only | 127 / 75 / 92 / 127 / FREE / 127 |

## Two experiments

**DSP voice.** `dsp.py` specializes the knobs and tempo into constants outside the render. The DSP runs both oscillators, fractional reads, the 106 Hz high-pass, TIME/AGE biquad, feedback, hiss, record FIR, interpolated saturation and stereo mix. Its 128 flutter targets repeat. The original PRNG keeps going. Each instance has 32 X words and uses at most 15,808 Y words from the FX2 buffer, below the key bus window. The tape holds 15,744 mono words. The remaining 64 are a circular FIR history. The storage stride goes from one through nine based on delay, with room for modulation. Filtering before decimation and compensating for the FIR group delay let a dotted quarter stay three seconds at 30 BPM. The dry path stays at 44.1 kHz.

**History across changes.** `probe.c` and `study.py` separately model an alternative for live edits. The host writes two 12-bit floating-point samples per 24-bit word. It keeps 10,800 recent samples at 44.1 kHz, then filters older samples down to 7.35 kHz for a 20,800-sample archive. The overlap blends the two reconstructions. The packed history would occupy 15,800 words. The host expands it into a full-size shadow buffer for the original C reader. Its 65-tap analysis and 12-tap reconstruction costs have yet to be measured on DSP. Only the first experiment generates the listening files.

## Measurements and limits

On the bench against main 0f5be3923, the short and worn auditions each peaked at 165.9 executed DSP instructions per sample. The 750 ms pair peaked at 200.9. RMS difference relative to the reference was −60.3, −56.5 and −45.5 dB respectively. The 3 s wet-only case in `cases.py` showed the largest tonal change, −0.274 dB in level and −25.8 dB relative residual. Its stored sample rate is 4.9 kHz. Both voices reached full scale under the hot feedback test.

The same local tools reproduced [Dub Johnson](../../octatrack/modules/dub-johnson/TESTING.md) at 167 instructions per sample with moving controls and splits. That effect halves long times and also uses its own pattern logic. These are different workloads. The [0.1.9 hardware record](../../octatrack/modules/tapeecho/TESTING.md) saw one active slot add 9.7 ColdFire meter points in one scene. The new bench cannot measure how many of those points come back or how many simultaneous slots the base can admit.

- `verify.py` checks impulse timing on all twelve divisions at 30, 120 and 300 BPM, dirty initialization, guard writes, selected trigger splits, ring wrap and exact dry on both simulated cores. A 64-word stride once escaped the 64-word FIR history in the longest case. Reducing the advance modulo 64 fixed it.
- `measured.json` contains the separate wet-only renders. `timing.json` reports the location of each impulse peak. `audition.json` reports the listening pairs before the common gain and fade. `results.json` covers the host history model. Relative error is 20 log10 of RMS(B − A) divided by RMS(A), with no time or gain correction.
- The next problem is live control. Use the stock FX2 tempo word as [Flanger](../../octatrack/modules/flanger/engine.asm) does. Keep the six existing control slots, the FREE motor, the 512-sample BEAT crossfade and valid history through rate changes. Test transitions, aliasing, silence, automation and simultaneous tracks before choosing the final storage layout. Package placement, mixed projects, saves, device load and listening on hardware remain untested.

The reference and the design of Tape Echo and Dub Johnson are Jannik Aßfalg's (@repeat98). The native reference uses the octabam work credited in the [module licence](LICENSE). The new test signals are synthesized entirely in audition.py and study.py.
