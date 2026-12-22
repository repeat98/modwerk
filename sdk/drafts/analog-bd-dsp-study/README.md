# Analog BD listening study

This DSP56300 and ColdFire rewrite of [Analog BD 0.1.7](../../octatrack/modules/analog-bassdrum/README.md) runs in the emulator. Its full version ships as [0.1.8](../../octatrack/modules/analog-bassdrum/README.md) with the released ColdFire packet; the direct version and the 808 onset stay here. The direct version is the smallest. It gives the same samples as the full rewrite at neutral mixer settings, adds a short rise to the 909 and lets the 808 rest after its tail.

## Listen

Use Linux or WSL with Python 3.10+, NumPy, a C++17 compiler and the [DSP tools](../../octatrack/tools/dsp_gate.py) built in the Octabam vendor tree. The scripts use the existing `bd909_host` build recipe. If the tools live elsewhere, set `DSP_VENDOR` to the built dsp56300 tree and `DSP_ASM`, `DSP_HOST` and `DSP_DISASM` to the executables. No firmware is needed.

```sh
study=sdk/drafts/analog-bd-dsp-study
python3 "$study/verify.py"
python3 "$study/audition.py" /tmp/analog-bd
```

**Analog-BD-AB.wav** plays the released DSP first (A), then the rewrite (B), with the same control stream, FIXD on and one gain for the whole file. Each excerpt lasts four beats at 70 BPM. Listen for the opening of the 909 at low Attack, the 808's tone at high Attack and the transition between hits as the 909 retriggers.

| Phrase | A start (s) | B start (s) |
| --- | ---: | ---: |
| 909 Attack | 0.00 | 3.86 |
| 909 Tune | 7.71 | 11.57 |
| 808 Tone and Attack | 15.43 | 19.29 |
| 808 Pitch and Decay | 23.14 | 27.00 |
| 909 retriggers | 30.86 | 34.71 |

**Analog-BD-Attacks-AB.wav** isolates a separate, optional 808 experiment. Two hits from the rewrite (A) alternate with two using [onset.asm](onset.asm) (B). The three pairs at 0.00, 4.29 and 8.57 seconds use Tone/Attack 80/64, 100/96 and 127/127. B fades from the preceding sample with a squared sine over 12 samples (0.27 ms). At neutral settings, from sample 12 onward both outputs match exactly. The option adds 34 P words and 11 X table words. It is off in every other comparison.

Both commands optionally accept `--recordings "/path/to/909 70BPM.zip"`. Verification with recordings also uses SciPy. Keep the resulting **909-Recording-vs-Rewrite-AB.wav** private. Each pair starts with two hits from the recording (A) followed by two hits from the rewrite (B). The four comparisons start at 0.00, 4.29, 8.57 and 12.86 seconds, with Tune/Attack at 0/0, 0/127, 127/0 and 127/127. All files are 24-bit mono PCM, 44.1 kHz. A half-beat gap separates takes.

The recording comparison lines up the steepest fall in each hit. The synth has FIXD off, PTCH 64, DCAY 80, TDEP 64 and ACNT 72. Its one gain correction (+0.20 dB) comes from the median Attack sweep tail RMS, 130–500 ms after the edge. A single master gain leaves peak headroom. The sweeps cover one modified instrument at one decay setting. The intermediate physical knob positions are unknown. There is no physical 808 reference in this test.

## What runs

- [ab_voice.asm](../../octatrack/modules/analog-bassdrum/ab_voice.asm) accepts the existing 12 controls and the instrument's trigger offset in a 16-sample block. The test scripts alone set the beat. Both voices share a wrapping oscillator, interpolator addressing, 48-bit amplitude decay and rest handling. Each uses its existing 64-word X record including the controls. Both models retain separate records. The voice writes into the back half of the source buffer before expanding to dual mono in place.
- The 808 folds its measured second harmonic into a periodic wave. Its damped trigger retires after about 36 ms. TONE still filters the combined body and trigger before the clip.
- The 909 starts with a 96-sample charge and discharge. The previous output fades across it. The body opens at sample 96, the pulse fires at 112 and the pitch sweep starts moving at 144. The principal edge thus falls 2.18 ms later than in 0.1.7 at the same trig. The last part of the charge continues under the opening body, then fades through the first 57 samples of the pulse. On a retrigger the old tail keeps its accent until the exact sample of the new hit. The two discharges share excitation with the rise and filtered noise. The fast response ends after 112 rows, followed by two decaying modes. Noise work ends around 75 ms.
- [dsp_engine.py](../../octatrack/modules/analog-bassdrum/dsp_engine.py) uses the released coefficient laws and recorded-cycle harmonic fit. It generates the lead analytically from endpoint measurements, adjusts the two pulse responses and folds six Attack-dependent gains into one trigger loop. Pitch paths retain every control step. Less sensitive controls use 33 knots. No recording samples are embedded.
- The full version adds [ab_mixer.asm](../../octatrack/modules/analog-bassdrum/ab_mixer.asm). It applies EQ before one saturation curve, interpolates the drive and pad and bypasses the mixer at neutral. Driven settings and automation can sound different. The direct build omits SAT, LOW, HIGH and LPF processing. It retains the full control record for comparison.

## Measurements

[verify.py](verify.py) runs the assembled programs in the same [source host](../../octabam/tools/harness/bd909_host/bd909_host.cpp). Values are executed instructions per sample for one hit, default controls with FIXD on, over a 70 BPM beat rounded up to whole blocks. Tail covers 200–500 ms. Idle is a separate silent run. Initialization, the source dispatcher, ColdFire, AMP and track effects are outside these counts.

| Engine | 909 mean | Peak | Tail | Idle | 808 mean | Peak | Tail | Idle | P code | X tables |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.1.7 | 178.73 | 183.62 | 178.75 | 2.81 | 158.51 | 181.88 | 156.12 | 156.19 | 916 | 3,234 |
| Full, neutral | 64.41 | 101.88 | 61.44 | 2.56 | 74.15 | 101.69 | 73.06 | 2.56 | 920 | 2,359 |
| Direct | 63.29 | 100.75 | 60.31 | 2.56 | 73.03 | 100.75 | 71.94 | 2.56 | 744 | 2,227 |

With moving knobs and retriggers every 2,048 samples, the full 909 averaged 158.22 and peaked at 167.56, down from 181.18 and 186.94. The first version of this study peaked at 209.69; its loop was rescheduled for 0.1.8 without changing a sample. The full 808 measured 150.10 and 158.00, down from 180.76 and 183.56. With the mixer removed and the remaining controls moving, the direct 909 reached 93.29 mean and 102.62 peak, the direct 808 92.17 and 100.56.

[forms.py](forms.py) takes your own OS file and lists instruction forms that neither it nor 0.1.7 runs on the chip; there are none.

The sound comparison reports 20 log10 of RMS(error) / RMS(reference). Lower is closer. At defaults with FIXD on, the 808 differed from the released engine by −74.77 dB in the first 25 ms and −72.68 dB from there to 750 ms. After accounting for the new rise, the 909 measured −36.10 and −65.00 dB respectively.

Against the supplied sweeps, the test compares endpoint medians with one fixed hit at each setting, with the same tail-level method as above. The first six complete low hits and final four high hits provide the medians. These endpoints also informed the fit. A 0 dB error in the lead means that 0.1.7 is silent in that window.

| Tune / Attack | 0.1.7 lead | Rewrite lead | 0.1.7 first 25 ms from edge | Rewrite first 25 ms from edge |
| --- | ---: | ---: | ---: | ---: |
| 0 / 0 | 0 | −11.12 | −23.34 | −23.50 |
| 0 / 127 | 0 | −16.45 | −21.94 | −22.05 |
| 127 / 0 | 0 | −10.87 | −21.80 | −21.77 |
| 127 / 127 | 0 | −10.87 | −20.36 | −20.42 |

The largest sample step at full Attack measured 0.2021 and 0.2022 against recording medians of 0.2024 and 0.2006. At minimum Attack it measured 0.0868 against 0.0827 and 0.0811. A third-order Butterworth bandpass measures the click from 2–8 kHz over 132 samples centred on the steepest drop. Across these four settings its RMS level was within 0.34 dB of the per-hit median.

The gates check assembly, dirty initialization from two seeds, all 16 trigger offsets, retriggers during the rise, silent gaps, FIXD, knob extremes and moving controls. A separate guarded `dsp_host` run with a test adapter plays four different tracks per emulated core. All eight streams matched solo output exactly and both cores peaked at 601.4 instructions per sample including the adapter.

## ColdFire

[packet.inc](packet.inc) packs the six live SRC high bytes and six setup bytes directly. It reserves the same space in groups of four words plus an optional pair. It keeps the published write lease, signed-track checks, counters and legacy FIXD handling. There is no control cache.

Run `python3 "$study/cpu.py"` with the repository's `m68k-elf-` tools on PATH and Unicorn 2.1.4 in that Python environment. The script compiles both versions from the reviewed USB adapter and binds the test fixture in an emulator. It compares all 336 bytes of each slot and the cursor against an independent model across eight tracks, two buffer halves and 16 offsets. Extra cases cover the first record, an early segment, fallback on unsigned tracks, rejected Begin and failed End.

| GCC 16.2, successful final segment | Mean instructions in ab_render | Range | Mean inside lease | Function bytes |
| --- | ---: | ---: | ---: | ---: |
| 0.1.7 with USB adapter | 399.5 | 324–475 | 370.5 | 556 |
| Direct packing | 182.5 | 153–212 | 152.5 | 622 |

The candidate takes 54% fewer instructions in the measured function at a cost of 66 extra code bytes. Callees, stock rendering, hardware lease costs, cache behaviour and the rest of the OS are outside that count. The fixture is for local measurement only.

**Hardware untested.** Before release, measure full tracks and chip timing on both cores, exercise model changes, test saved projects and listen on a unit. These figures cannot set a hardware admission price.

## Credits

Jannik Aßfalg (repeat98) wrote the original models and this study. Thanks to Skee Mask for the private direct-out TR-909 sweeps and to Sam Banks for Octabam. See the [original attribution](../../octatrack/modules/analog-bassdrum/README.md#authorship-and-licences) and [licence](LICENSE). The recordings remain private and outside the source licence.
