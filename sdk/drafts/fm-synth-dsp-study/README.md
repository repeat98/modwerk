# FM Synth on the Octatrack DSP

This independent listening study runs the sample loop of [FM Synth 0.1.7](../../octatrack/modules/synth/README.md) on the DSP56300 emulator. The existing machine still owns note allocation, pitch, glide, attack, release and index decay. Its published files are unchanged. The study has no installer or hardware build.

## Listen

On Linux or WSL, use Python 3, NumPy, Unicorn 2.1.4 with ColdFire support, m68k-elf binutils on PATH and the Octatrack [DSP tools](../../octatrack/tools/dsp_gate.py) built. The DSP tools can also be named by `DSP_ASM`, `DSP_HOST` and `DSP_DISASM`. Run these commands from the repository root. No stock OS or recorded samples are needed.

```sh
python3 sdk/drafts/fm-synth-dsp-study/verify.py
python3 sdk/drafts/fm-synth-dsp-study/audition.py /tmp/FM-Synth-AB.wav
```

**A** plays the original ColdFire assembly. **B** plays the DSP assembly with the same control stream. Each excerpt lasts four seconds followed by half a second of silence before the next excerpt. The file lasts 35.5 seconds and uses one common gain, 24-bit mono PCM at 44.1 kHz. Both voices produce identical left and right channels before the track effects.

| Phrase | A start (s) | B start (s) | Different samples out of 176,400 | DSP mean | DSP peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mono bass, rising index | 0 | 4.5 | 0 | 43.9 | 63.8 |
| Held mono note, glide and feedback to 127 | 9 | 13.5 | 0 | 60.6 | 63.8 |
| Four-note seventh chords with inversions | 18 | 22.5 | 44 | 195.3 | 232.1 |
| Four-note stabs with changing shapes | 27 | 31.5 | 22 | 74.2 | 232.1 |

The largest difference was one 16-bit source step before the common audition gain. RMS(B − A) relative to RMS(A) was −99.33 dB for the sustained chords and −95.22 dB for the stabs. Both mono phrases nulled exactly. The DSP retains the source headroom and uses a 24-bit summing buffer. Rounding a voice into that buffer can move the final chord sum across a quantization boundary.

## How it works

[reference.py](reference.py) uses the module's [envelope harness](../../octatrack/modules/synth/test_envelope.py), including its synthetic pitch curve and stock call stubs. The harness runs the real frame, note and render code. Mono note-offs use the release event. For chords the test expires each active note's HOLD so the original release path runs. Glide uses LEG MONO and changes PTCH during a held note.

At the entry to `sy_mono` or `po_fill` the harness records control values. It checks the reference's phase and index continuity, then sends only the following halfwords to [voice.asm](voice.asm). No rendered audio, running phase or feedback samples cross the boundary.

| Word | Meaning |
| --- | --- |
| 0, 2 | Reserved for a future dispatcher signature |
| 1 | Ratio in Q8, bit 15 for mono. Zero selects rest |
| 3 | Feedback multiplier |
| 4–19 | Four slots of four halfwords each. Carrier increment high half with bit 15 for cold reset, increment low half, Q15 gain target, signed index step. Zero increment skips that slot |

Each 16-sample call uses the synthetic input buffer for the 20 control words before writing dual mono to it. On a warm retrigger each slot keeps both 32-bit phases, the previous modulator sample, gain and running index. The DSP derives the modulator increment from the ratio. An aligned page of 256 sine values and a second page of scaled forward differences allow one fractional multiply-accumulate per interpolation. Register r2 walks the three adjacent state words during the arithmetic. Both gain and index advance before the affected sample. Rest clears the output and skips the oscillators.

## Measurements and limits

All DSP figures are executed instructions per sample in `dsp_host`, including packet decoding and mixing. [verify.py](verify.py) checks encoding, all four voice limits, ratio changes, feedback toggles, index ramps, resets, tails, dirty state, silent gaps and guard writes. A two- or three-note retrigger can temporarily use all four slots as previous notes fade.

- Four simultaneous four-note tracks on **each** emulated core peaked at 928.2 per core and averaged 866.8. All eight tracks matched solo renders. Rest took 2.4. The fully voiced stress peak for one track was 232.1. For scale, the [stock effects benchmark](../../octatrack/modules/bbd/TESTING.md) reports regular-block peaks of 257.5 for Spring Reverb and 293.38 for DJ EQ in a separate harness.
- One shared image takes 175 program words for code and 512 for the generated tables, with a 256-word aligned table base. Each track takes 64 X words including the mix buffer.
- On a held note with feedback, the ColdFire harness counted 706 of 1,066 instructions per block from oscillator entry to return in mono, and 2,926 of 3,662 with four notes. This includes the return path. These counts describe the existing workload. A future adapter must still advance control state, send the packet and dispatch the voice.

This comparison covers block-aligned starts at a fixed VOIC setting within each phrase. Before integration, review the approach with the author, handle splits and transitions with tails between mono and chords, preserve the instrument's event timing, verify source dispatch, register use and memory placement, and measure complete tracks with AMP and both FX slots on a unit. The emulator results alone cannot establish hardware polyphony or CPU savings.

## Credits

[Tim Hastie](https://github.com/timhastie) wrote the upstream FM engine. See the [original module history](../../octatrack/modules/synth/OCTABAM.md), [upstream licence](../../octatrack/modules/synth/upstream/LICENSE) and [module licence](../../octatrack/modules/synth/LICENSE). The DSP study and comparison harness are by Jannik Aßfalg.
