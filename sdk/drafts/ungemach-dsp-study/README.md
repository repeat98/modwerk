# Ungemach on the Octatrack DSP

This is a listening and performance study of [@GnocchiBalboa’s Ungemach 0.1.0-experimental](../../octatrack/modules/ungemach/README.md). The published machine and its one-track limit stay unchanged. There is no installer or firmware in this draft.

## Listen

On Linux or WSL, use Python 3, NumPy, a host C compiler and the [Octatrack DSP tools](../../octatrack/tools/dsp_gate.py). The tool paths can also be supplied through `DSP_ASM`, `DSP_DISASM` and `DSP_HOST`. Run from the repository root.

```sh
python3 sdk/drafts/ungemach-dsp-study/audition.py /tmp/Ungemach-AB.wav
python3 sdk/drafts/ungemach-dsp-study/verify.py
```

**A** runs the original [C engine](../../octatrack/modules/ungemach/engine.c) on the host. **B** runs the assembled [DSP voice](voice.asm) in `dsp_host`. Both start with the same free phases and receive the same controls. The 51.5-second file plays each pair in stereo at 44.1 kHz, 24-bit PCM. Each clip lasts six seconds with half a second of silence between clips. A common gain sets the loudest peak to −1 dBFS. Only the last 50 ms fade out. There is no external AMP envelope or track FX.

| Listen for | A start (s) | B start (s) | DSP mean | DSP peak |
| --- | ---: | ---: | ---: | ---: |
| Default drone and slow beating | 0 | 6.5 | 204.0 | 236.6 |
| Mono to full width with a DISS sweep and moving WAVE | 13 | 19.5 | 217.3 | 236.6 |
| DIRT rising to 127 and staying there | 26 | 32.5 | 204.0 | 236.6 |
| Synced pulse and PNCH with pitch changes | 39 | 45.5 | 204.0 | 236.6 |

Both channels matched sample for sample in all four examples before gain and fade. The last example supplies a test sequence of phase values and trigs at 120 BPM. The voice has no transport clock. The DSP columns count executed instructions per sample in the emulator.

## What moved

The DSP advances all sixteen voices, four subs and the FM sine. It draws one 32-sample slice of the changing waveforms per block, including cubic interpolation on short mips. It also runs the stereo spread, noise filter, resonant low-pass, saturation, DC removal, soft bend and half-rate interpolation.

Small errors in the left channel can change the next phase lookup on both sides. The feedback tap therefore stays before DC removal and the bend. Paired X and Y words preserve 32-bit phase and detune precision. Filter coefficients still take effect one block after the level update. The original signed shifts, noise draw order and sub ramp timing matter for the same reason.

The [ColdFire producer](bridge.c) retains the slow control laws, drift, punch, gain, slice selection and the four random draws shared with the control generator. [rig.py](rig.py) extracts the control portion of `ug_frame` into a temporary header to leave the author’s files untouched. An integrated port should share these control functions directly. The harness reads the original module’s authored tables at build time and drops repeated endpoints. It checks cubic headroom over the whole bank before omitting the sample clamps.

Each block carries 32 unsigned halfwords in the high halves of the stereo lanes.

| Words | Contents |
| --- | --- |
| 0, 2 | Reserved zeros |
| 1 | Active, pitch update, width, destination slice plus one, short mip |
| 3–9 | Three filter coefficients, FM and feedback amounts, packed WAVE fraction and drive, gain |
| 10–13 | Biased random draws |
| 14–15 | Two source offsets into the waveform bank |
| 16–19 | Root increment and both ratios on a pitch update |
| 20–31 | Sixteen biased detune corrections packed four per three words |

## ColdFire measurement

The [ColdFire benchmark](coldfire.py) uses the existing [SYNTIZ probe](../../octatrack/modules/syntiz/tools/cf_probe.py), the loader compiler flags, the m68k-elf toolchain and the upstream `ot_emu` ColdFire build. Set `OCTABAM` if the upstream checkout is outside its default cache.

```sh
python3 sdk/drafts/ungemach-dsp-study/coldfire.py
```

| Patch | Original mean → producer mean | Reduction | Original peak → producer peak |
| --- | ---: | ---: | ---: |
| Default | 3,841 → 376.9 | 90.2% | 4,929 → 1,391 |
| PTCH 96, moving WAVE, full DIRT, TONE and PNCH | 5,042.2 → 587.6 | 88.3% | 6,051 → 1,512 |

Counts are executed ColdFire instructions per 16-sample block including writes to a synthetic buffer. Each run skips the first 64 of 256 blocks when measuring. The heavy case alternates WAVE endpoints and triggers every 64 blocks. A separate replay reads both channels and the two packet halves, then checks the DSP output against the original ColdFire render. The figures exclude real dispatch, bus timing and cache costs.

## Without the waveform bank on the DSP

A block reads at most 64 words of the 24,576-word bank (32 of each of two waves, or 11 of each on a short mip), eight of the sine, and the bend only above three quarters of full scale. [engine.asm](engine.asm) and [send.c](send.c) leave the bank in the ColdFire image and send those samples with the block's controls. The sine is exactly symmetric, so a quarter is kept. The bend keeps every second point with the step to the next in the same word. The long moves became separate X words, since no address is free in both X and Y.

| | `voice.asm` | `engine.asm` |
| --- | ---: | ---: |
| P, code + tables | 727 + 26,669 | 877 + 814 |
| X, one track | 69 + 40 | 157 |
| Y, one track | 1,024 + 40 | 1,024 |
| Record, halfwords of 168 | 32 | up to 96 |

`engine.asm` is written for the base's per-track source hook (site 5) and one track. [verify_site.py](verify_site.py) finds every sample of both channels equal to the original engine and to `voice.asm`, whole frames and frames split at trigs, over the cases of `verify.py`. The DSP takes 255 to 285 instructions a sample, 310 at its peak and 385 on a voice's first block, against 204 to 225 and 247. [coldfire_site.py](coldfire_site.py) counts 3,842 → 432 ColdFire instructions a frame by default and 5,043 → 805 with WAVE moving and PNCH.

If the base refuses the write lease, the ColdFire plays on from the phases it last had and makes its waveforms again over 32 frames: heard as a break in the drone. It is not wired into the module, for the reasons in [SYNTIZ's study](../syntiz-dsp-study/README.md), and its waveforms and SYNTIZ's three chorus lines a core do not fit in Y together. Nothing here ran on an instrument.

## Limits and checks

[verify.py](verify.py) checks opcode decoding, dirty memory, Y write guards, silence, automation, skipped control frames, repeated punch through the bend and pitch extremes. Silence cost 2.4 instructions per sample. Randomized controls peaked at 246.8. Four tracks per core moving WAVE together peaked at 966.8 and 987.0. All eight stereo streams matched their solo runs. These are observations on specific inputs. They leave little margin against a 1,000-instruction target and do not establish safe hardware polyphony.

The emulator places 727 code words and 26,669 table words in P per core. Per track it reserves 69 X words at r7, 1,024 Y waveform words and **40 additional paired X and Y words** for the long moves. Reserving Y alone would overwrite unrelated X state. The study addresses are synthetic. Confirm placement on both payloads and budget the initial clear before integrating.

The producer assumes whole 16-sample blocks and a pitch packet after reset. A hardware port still needs source dispatch, split blocks, mute-aware trig delivery and the instrument’s sequencer phase. Test saved Parts, live modulation and timing with AMP and both effects on the device before considering any track-limit change.

Original engine, waveforms and machine by [GnocchiBalboa](https://github.com/GnocchiBalboa), under the [MIT license](LICENSE).
