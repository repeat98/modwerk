# CX OSC on the Octatrack DSP

This listening study moves the sample loop of [CX OSC 0.1.0](../../octatrack/modules/cx-osc/README.md) to a DSP56300 program. It runs in two emulators. The published machine stays unchanged. There is no installer, firmware image or hardware result here.

## Listen

Use Linux or WSL with Python 3, NumPy, Unicorn 2.1.4 with ColdFire support, m68k-elf binutils on PATH and the Octatrack [DSP tools](../../octatrack/tools/dsp_gate.py) built. The DSP tools can also be set with `DSP_ASM`, `DSP_HOST` and `DSP_DISASM`. Run from the repository root. No stock firmware or recordings are needed.

```sh
python3 sdk/drafts/cx-osc-dsp-study/verify.py
python3 sdk/drafts/cx-osc-dsp-study/audition.py /tmp/CX-OSC-AB.wav
```

Each phrase plays twice. **A** runs the checked-in ColdFire `sy_mono` assembly with its own macros and sine table. **B** runs the assembled [DSP voice](voice.asm) in `dsp_host`. Both get the same pitch increments, resets, control changes, decay and synthetic gain targets. One gain scales the entire 29.2 s, 44.1 kHz, 24-bit mono WAV. Each excerpt lasts 3.2 s.

| Listen for | A start (s) | B start (s) | Difference (dB) | DSP mean | DSP peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bass with rising FOLD | 0 | 3.5 | −66.3 | 136.9 | 138.3 |
| FM bell with index decay | 7.5 | 11 | −80.1 | 136.9 | 139.1 |
| Both morphs moving with PWM | 15 | 18.5 | −80.5 | 229.3 | 256.6 |
| Feedback climbing to 127 | 22.5 | 26 | −79.8 | 237.7 | 252.4 |

Difference is 20 log10 of RMS(B − A) divided by RMS(A) before WAV quantization, with no phase alignment or individual level matching. The largest absolute RMS level change here was below 0.001 dB. The DSP retains 32-bit phase, interpolates the clean sine for feedback, differentiates the squared phase for the modulator ramps and holds one pulse sample across a large duty change. It combines the carrier's two ramp slopes once per block, uses reduced precision for the low-note DPW reciprocal and carries extra precision through fold smoothing and gain. Rounding can move a waveform edge.

## Cost and isolation

All DSP counts are executed instructions per sample in 16-sample calls, including the prototype's packet decode. [verify.py](verify.py) checks the assembled instructions, feeds dirty state, guards memory and compares each simultaneous output with its solo render. It also checks phase carry under maximum feedback, DPW startup and low increments against the actual mono kernel.

- Sine FM with feedback at 127 peaked at 108.3. The four moving patches individually peaked at 262.8. The aligned retrigger stress peaked at 262.3 per voice.
- Four voices on **each** of two emulated cores peaked at 1,051.2 per core and averaged 929.7. All eight matched their solo outputs. No stray writes or guard violations were reported.
- For scale, the [stock effects benchmark](../../octatrack/modules/bbd/TESTING.md) reports regular-block peaks of 257.50 for Spring Reverb and 293.38 for DJ EQ. Those use a separate effects harness. A source voice has to coexist with both effects slots.
- One shared image uses 613 P words of code and 832 P words of generated tables. The sine lookup needs 512-word alignment. Each voice uses 44 X words, or 176 for four.
- The reference audio loop executed 1,291–1,298 ColdFire instructions per 16 samples on the sine test and 4,337–4,420 on the heavy patch. The DSP takes over that loop. The ColdFire cost of future control and transport code is still unknown.

These are observed emulator counts. Chip cycles, remaining FX headroom, supported hardware track count and combined firmware load require a full-chain test.

## Integration boundary

[voice.py](voice.py) packs twelve unsigned 16-bit fields into source-record words 8–19. The test harness passes the record in the audio buffer, which the voice reads before writing dual mono. A future adapter would supply a source-record pointer and the real track output separately.

| Record word | Value |
| --- | --- |
| 8–11 | Carrier and modulator phase increments, each high half first |
| 12–13 | Low 16 bits of effective index, then bits 16–18 with feedback in bits 3–9 and reset in bit 10 |
| 14–16 | Target FOLD, slewed MIX and slewed PWM, all Q8 |
| 17 | CAR in bits 0–6 and MOD in bits 7–13 |
| 18–19 | SYMM and target gain in Q15 |

The host supplies synthetic block events. The audition checks the oscillator before the stock AMP and FX chain. It does not exercise pitch mapping, sequencer timing, locks, LFO delivery, a split inside a block, voice allocation, saved Parts or CPU overload handling. Integration needs the author's approval, the instrument's existing controls and timing, a shared source hook, memory placement, a whole-chain cost measurement and unit tests on hardware.

## Credits

CX OSC by [@ilia-murzinov](https://github.com/ilia-murzinov) builds on Tim Hastie's FM engine in the octabam lineage. See the [source notices](../../octatrack/modules/cx-osc/upstream/cxosc/NOTICE), [CX OSC licence](../../octatrack/modules/cx-osc/LICENSE) and [Tim Hastie licence](../../octatrack/modules/cx-osc/upstream/cxosc/LICENSE-TIM). The DSP study and harness are by Jannik Aßfalg. The reference build reads that checkout's MIT-licensed module source into a temporary directory.
