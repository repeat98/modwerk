# SYNTIZ on the Octatrack DSP

This independent study runs all six audio models of [@stigmagit's SYNTIZ 0.1.1](../../octatrack/modules/syntiz/README.md) on the DSP56300 emulator. The published machine stays unchanged. There is no installer, firmware image or change to the three-track limit.

## Listen

From the repository root on Linux or WSL, use Python 3, NumPy, a host C compiler and the [Octatrack DSP tools](../../octatrack/tools/dsp_gate.py). The tools can also be named by `DSP_ASM`, `DSP_HOST` and `DSP_DISASM`. No OS file or recorded audio is required.

```sh
python3 sdk/drafts/syntiz-dsp-study/verify.py
python3 sdk/drafts/syntiz-dsp-study/audition.py /tmp/SYNTIZ-AB.wav
```

**A** is the original [engine.c](../../octatrack/modules/syntiz/engine.c) compiled for the host. **B** is the assembled [voice.asm](voice.asm) in `dsp_host`. The two renders start from reset with identical notes and control changes. Each phrase plays for four seconds with half a second between clips. The 53.5-second mono file uses 24-bit PCM at 44.1 kHz. A common external envelope shapes the notes and one gain sets the loudest peak to −1 dBFS across all twelve clips. There are no track effects.

| Model | Listen for | A (s) | B (s) | Difference (dB) | DSP mean | DSP peak |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| SAW | Detuned stack, two subs and increasing drive | 0 | 4.5 | −68.55 | 156.6 | 189.4 |
| PULSE | Swept width and detuned pair | 9 | 13.5 | −69.70 | 153.5 | 179.6 |
| ENS | Four-note chords, changing shape and chorus | 18 | 22.5 | −66.72 | 219.7 | 245.1 |
| TABLE | Two table regions, swept crossfade and hard sync | 27 | 31.5 | −64.73 | 118.5 | 124.3 |
| MORPH | Moving mix, pitch spread, bit reduction and timed table changes | 36 | 40.5 | −69.35 | 112.9 | 155.6 |
| CHOIR | Four voices moving between vowel tables with chorus | 45 | 49.5 | −73.95 | 184.2 | 205.3 |

Difference is 20 log10(RMS(B − A) / RMS(A)) on the raw source before the audition envelope and gain. DSP columns count executed instructions per sample over 16-sample blocks, including the packet read and dual-mono output. Peaks describe these phrases only.

## Where the work went

[bridge.c](bridge.c) uses the original pitch ratios, parameter laws and block-rate modulation. Its control path never calls the original sample renderer. The DSP keeps the 32-bit oscillator phases, corrects saw discontinuities, sums unison pairs and chords, reads the 32 original cycles, runs both subs, applies emphasis and anti-aliased drive, removes DC and interpolates both chorus taps.

- The saw and pulse loops correct only samples next to an edge. At high pitches a single reciprocal per oscillator block replaces repeated divisions. Inactive subs advance without rendering.
- The cubic's integrated mean factors into a polynomial when both samples lie inside the knee. A segment entirely on one flat top needs only its sign. Crossings use the divided difference of the antiderivative.
- Each pair of 12-bit table samples occupies one 24-bit program word. The study keeps the original nearest-neighbor indexing, including its high-note aliasing. MORPH skips the old pair and interpolation when no transition is running.
- Differences come from finite precision at the saw edges, combined gains, rounding of the crush factors, the drive calculation and the chorus mix. Compare high DRIVE, narrow pulses and high notes by ear.

The emulator places 986 code words at P:0x2000 and 8,192 shared wavetable words at P:0x4000 on each core. The rig reads the module's own MIT-licensed tables at runtime. Each track needs 64 X words and an aligned 1,024-word Y line. The Y line is cleared at init. None of these addresses is a hardware reservation.

### Block format

The host fills the synthetic stereo input with 32 unsigned halfwords. High half comes first for 32-bit values. The DSP overwrites that buffer with audio after consuming the controls.

| Words | Contents |
| --- | --- |
| 0, 2 | Reserved for source dispatch |
| 1, 3–7 | Model 1–6 (0 rests), retrigger, drive gain, chord voice count, sub gains |
| 8–17 | Up to five phase increments in turns scaled by 2³² |
| 18–19 | Pair gains, chord level and shape, table mix and sync, or MORPH mix and width flag |
| 20–21 | Second edge offset, or current table offsets |
| 22–27 | Chorus dry and tap gains and two integer/fraction delay pairs, or MORPH previous tables and crush masks/gains |
| 28–31 | CHOIR table offset, or MORPH remaining fade and step in Q24 |

## ColdFire comparison

With the module's [ColdFire probe](../../octatrack/modules/syntiz/tools/cf_probe.py) dependencies installed (m68k-elf GCC and binutils, C++ and the upstream ot_emu build), run the following command.

```sh
python3 sdk/drafts/syntiz-dsp-study/coldfire.py
```

The same `wave_render_track` handles a held C3 on the emulated V4e. Each value is the average executed instructions per frame after warmup, with calls for [0,0) and [0,16) across 63 frames. The original renders PCM. The prototype calculates the packet using the machine's normal parameter cache. The existing probe requires identical channels, so two separate runs expose even and odd halfwords. We count the slower run and recombine the words to check the DSP against the original ColdFire audio. Heavy MORPH changes a table every frame.

| Model | Default original → controls | Heavy original → controls | DSP peak default / heavy |
| --- | ---: | ---: | ---: |
| SAW | 1,773 → 523 | 3,779 → 523 | 72.4 / 172.8 |
| PULSE | 2,268 → 589 | 3,952 → 589 | 84.3 / 184.7 |
| ENS | 2,995 → 587 | 5,943 → 617 | 92.9 / 238.2 |
| TABLE | 1,967 → 493 | 3,193 → 509 | 96.4 / 145.2 |
| MORPH | 2,106 → 567 | 3,509 → 1,008 | 104.2 / 147.9 |
| CHOIR | 2,872 → 587 | 4,610 → 617 | 90.6 / 190.1 |

This is 70.5–89.6% fewer ColdFire instructions in these callback tests. The numbers omit actual source dispatch, bus and cache costs. Hardware CPU savings remain unknown.

## Without a wave table on the DSP

`voice.asm` keeps all 32 cycles in program memory, 8,192 words the base's shared pool does not have. [engine.asm](engine.asm) and [send.c](send.c) keep the tables in the ColdFire image. Holding whole waves on the DSP would take 256 words a wave, up to four waves for a MORPH transition, and several blocks to send each. The sender instead looks up the samples a block reads and sends those: 16 a cycle, two cycles for TABLE, two or four for MORPH, one a voice for CHOIR. A wave change needs no upload, so nothing has to keep playing meanwhile. The ColdFire also owns every phase, so either side can render the next block.

`engine.asm` is written for the base's per-track source hook (site 5): it reads the track's own source record, handles a frame split by a trig, and leaves the stock registers as it found them.

| | `voice.asm` | `engine.asm` |
| --- | ---: | ---: |
| P, code + tables | 986 + 8,192 | 977 + 0 |
| X a core | 64 a track | 101 for all four tracks |
| Y | 1,024 a track | 552 for each ENS or CHOIR track, at most three a core |
| Record, halfwords of 168 | 32 | 22 to 92, 116 with a trig inside |

[verify_site.py](verify_site.py) compares it with `voice.asm` sample for sample: all six models, a new wave on every block, TIME from 0 to 127, retriggers, random settings each block and model changes. Then it splits frames at trigs against the original engine, refuses the write lease for a while, and interleaves three chorused tracks and a MORPH on one core. [coldfire_site.py](coldfire_site.py) counts the sender. Both need [source_engine.py](../../octatrack/tools/source_engine.py)'s emulator build.

| Model | Original → sender, default | Original → sender, heavy | DSP peak default / heavy |
| --- | ---: | ---: | ---: |
| SAW | 1,773 → 409 | 3,779 → 447 | 80.8 / 186.3 |
| PULSE | 2,268 → 457 | 3,952 → 478 | 91.2 / 195.9 |
| ENS | 2,995 → 646 | 5,943 → 691 | 166.7 / 305.8 |
| TABLE | 1,967 → 753 | 3,193 → 789 | 72.8 / 124.6 |
| MORPH | 2,106 → 736 | 3,509 → 1,304 | 87.9 / 131.5 |
| CHOIR | 2,872 → 790 | 4,610 → 1,294 | 158.7 / 233.2 |

ENS and CHOIR peak on the block that clears a new chorus line. Packing that line three samples to two words costs about 33 instructions a sample. A track handed between the ColdFire and the DSP inside a note starts its output stage and chorus from rest: a step that has settled below −45 dB after 80 ms.

It is not wired into the module. Site 5 is served by an eight-bit feature mask whose bits are all spoken for, and the chorus lines need Y claims the packaged-engine builder does not write yet. Nothing here ran on an instrument.

## Stress tests and limits

[verify.py](verify.py) checks the assembled product forms and opcodes, silent blocks, reset flags, dirty memory, changing models, extreme pitches and controls, hard sync, crush and transitions. Rest took 2.6 instructions per sample. Four simultaneous ENS tracks per core, each playing four notes with both subs and chorus, peaked at 922.6 and 928.0. All eight streams matched solo renders from a different memory seed. The Y guards reported no stray writes. Settings changing every block across 2 Hz to 21.8 kHz reached 353.9 on one ENS track. These are observed costs in an interpreter. They cannot establish a worst case or safe hardware polyphony.

Before integration, agree on the sound with the author, reserve memory on both payloads, preserve the source dispatcher's registers, budget the line clear and handle partial blocks and mute-aware trig timing. The current 32-word format assumes whole blocks. Test live changes, saved Parts and full tracks with AMP and both FX on an Octatrack before considering a higher track limit.

## Credits

Original engine, cycle tables and machine by [stigmagit](https://github.com/stigmagit), under the [MIT license](LICENSE). DSP study and measurement harness by Jannik Aßfalg.
