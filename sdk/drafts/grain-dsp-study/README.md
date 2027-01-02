# Grain on the Octatrack DSP

This is an isolated study of [Grain 0.2.0-experimental](../../octatrack/modules/grain/README.md) by [A Force Truly Evil](https://github.com/AForceTrulyEvil). It runs the original ColdFire scheduling code and an assembled DSP56300 voice in emulation. The published machine stays unchanged. There is no installable hardware package yet.

## Listen

On Linux or WSL, use Python 3, NumPy, a host C compiler and the [Octatrack DSP tools](../../octatrack/tools/dsp_gate.py). Set `DSP_ASM`, `DSP_HOST` and `DSP_DISASM` if needed. Run from the repository root.

```sh
python3 sdk/drafts/grain-dsp-study/audition.py /tmp/Grain-AB.wav
python3 sdk/drafts/grain-dsp-study/verify.py
```

**A** runs the original [gran.c](../../octatrack/modules/grain/gran.c) on the host. **B** runs [voice.asm](voice.asm) in `dsp_host` from the same PCM and events. The script checks that the DSP handles every block of B and that both channels match before gain and fade. It generates the four stereo inputs locally. No firmware or recordings are required.

| A start (s) | B start (s) | Window and edge | Listen for | Most voices | DSP peak |
| ---: | ---: | --- | --- | ---: | ---: |
| 0 | 6.5 | NORMAL / CLMP | A plucked chord spreading as POS moves | 4 | 144.6 |
| 13 | 19.5 | TRI / WRAP | A falling drum and rim, retriggered at changing pitches | 3 | 120.9 |
| 26 | 32.5 | PERC / STOP | A two-second bowed sample played around its midpoint, synced | 3 | 114.0 |
| 39 | 45.5 | SQUARE / BNCE | Six grains, high SPRY, random pan, backwards SCAN and reflections | 6 | 183.6 |

Each clip lasts six seconds. The 51.5-second file uses stereo 24-bit PCM at 44.1 kHz, half a second between clips, one gain for all eight clips with a −1 dBFS peak, and a 50 ms fade at each ending. Both channels matched sample for sample in all four pairs. DSP peaks are executed instructions per sample in 16-frame blocks. They include the upload blocks, whose silent output is omitted from the listening file.

## How it works

The ColdFire owns the existing tempo input, SCAN, triggering, grain lifetime and separate random sequences for position, direction and pan. The DSP handles pitch and reverse cursors, edge crossings, window lookup, stereo pan, summing and limiting. It preserves the 32 fractional bits of the original source step. A constant window value is read once per run. Each left-pan product rounds down independently, and STOP keeps advancing the cursor and phase in silence so changing modes mid-grain can bring it back.

Six independent stereo reads per output frame cannot fit in a single stereo input stream. The [producer](bridge.c) preloads a region before playback, in packets of up to 14 stereo frames. It reads through the original page resolver and takes the top 16 bits of 16- or 24-bit PCM just like Grain. The DSP converts to mid/side once at upload. Both mono and stereo inputs consume two Y words per frame.

- **Whole sample in memory.** The DSP keeps the live cursors. The ColdFire only tracks voice lifetimes between births.
- **Long sample.** The cache starts around POS. While all six reads fit, the ColdFire advances a copy of each cursor once per block for a possible handoff. If the next block could leave this region, the original renderer takes over that same block and stays active until reinitialization. A test jumps POS at block 555 of a two-second sample and checks all output before and after the switch.
- **Unavailable cache.** A sample shorter than 64 frames or a failed page load uses the original renderer from the start. The minimum length bounds edge work to one crossing per run at the supported 0.5× to 2× playback steps.

The transport is an offline prototype. Every packet carries 32 unsigned halfwords in the high halves of the stereo lanes. Words 0 and 2 stay zero. Word 1 identifies an upload or voice block. For an upload it includes the number of frames, word 3 is the destination offset, and words 4–31 hold biased PCM. A voice block carries the edge mode and shape in word 1, the cached length in 3, the pitch step in 4–6, six durations in 7–12 and at most one new grain in 13–19. The original spacing exceeds one 16-frame block. Raw audio after a miss requires a separate bypass decision at the source dispatcher.

## ColdFire benchmark

[The benchmark](coldfire.py) uses the [SYNTIZ V4e probe](../../octatrack/modules/syntiz/tools/cf_probe.py), the loader compiler flags, the m68k-elf toolchain and the upstream `ot_emu` ColdFire build. Set `OCTABAM` for a non-default checkout.

```sh
python3 sdk/drafts/grain-dsp-study/coldfire.py
```

| Case | Original mean → producer mean | Reduction | Original peak → producer peak | DSP peak |
| --- | ---: | ---: | ---: | ---: |
| Default, one to two grains | 1,334.7 → 322.3 | 75.9% | 1,855 → 428 | 76.2 |
| Six overlapping grains, pitched stereo, SYNC, SCAN, SPRY and PAN | 4,304.8 → 378.6 | 91.2% | 4,963 → 428 | 184.3 |
| Two-second sample, pitching inside a 4,096-frame region | 3,321.3 → 577.2 | 82.6% | 4,914 → 780 | 194.1 |

ColdFire figures count instructions per 16-frame block over 384 calls, excluding the first 32. Both paths include parameter preparation and output writes. Observation is disabled for timing. Separate runs capture both channels, the upload and control packets, then verify the DSP against the emulated ColdFire output. The benchmark uses a contiguous synthetic stereo sample. These figures exclude the stock reader, UI, bus and cache timing, and any real dispatcher overhead.

Loading 4,096 frames took 293 packets and 100,996 ColdFire instructions including initialization. At one packet per audio block that would occupy 106 ms of transport before playback, or 425 ms for 16,384 frames. Reuse matters. Short notes with a fresh upload each time could cost more than plain Grain.

## Resource limits and hardware testing

The emulator uses 552 code words and 1,024 window words in P per core, 112 X words per track and a configurable Y cache. The test map fits one 16,384-frame cache per core (372 ms of source), or four 4,096-frame caches (93 ms each). Real Parts and effects may leave less space.

[verify.py](verify.py) checks opcode decoding, dirty memory, Y guards, 16-bit mono and 24-bit stereo, page boundaries, all four edges, live mode changes, clipping, missed pages, long samples and pitch changes. Silence took 2.4 instructions per sample. Four simultaneous tracks per core, each playing six grains, peaked at 698.2 and 698.4. All eight streams matched solo output. The 64-frame live edge test reached 218.1 on one track. These are observed costs in the emulator.

Before testing on hardware, integrate the source callback and bypass, handle partial packets and mute-aware trigs, reserve memory on both cores, and keep the waveform display in sync. Upload outside the audio interrupt and invalidate stale pages on sample or recorder changes. Verify safe fallback under the frame guard. Then compare dense pitched stereo, random direction, live EDGE changes and long scans on a unit with AMP and both effects.

## Credits

Grain by A Force Truly Evil, based on the Model-TG engine by TinyGregAudio and roterodamus. The original Octatrack integration draws on Amiga by Jannik Aßfalg. See the [original credits](../../octatrack/modules/grain/README.md#authorship-and-licences) and [MIT notices](LICENSE).
