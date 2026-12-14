# Phaser Lite testing

`sh tests/run.sh` (from inside a Modwerk checkout) runs the module's own host checks under the undefined-behaviour sanitizer: the sine LFO, 300,000 blocks of random settings, silence after the send stops, WIDTH at both ends and the 4POLE fade. The comparisons with PHASER and the instruction counts below come from development scripts kept outside the module, since a module builds on its own.

Version 0.3.0-experimental.

## Host: against PHASER's own source

`src/phaser_lite.c` and PHASER 0.1.0-experimental's `src/phaser.c`, built for the host with the base's tables (`fx-tables.h`), the send at 24 kHz in blocks of 16. Built with `-fwrapv`, so that a product past 32 bits wraps as it does on the ColdFire.

- **The chain.** With the same coefficient (FREQ 81 here, FREQ 73 on PHASER: both table index 172), no sweep and no feedback, over 20,000 blocks of noise: the largest difference from PHASER at STG 2 is 20, and at STG 4 it is 38 (of ±65535), from rounding the products towards zero. With PHASER's rounding (0.2's code before that change), both are the same samples.
- **PHASER wraps.** ±(amp − 1) squares at 400 Hz for 16 s each, PHASER at SPD 50, DEP 127, FREQ 80, WDTH 64, its LFO's phase running on from one case to the next: the blocks (of 24,000) in which one of PHASER's stage products passes 32 bits (its `mul15` instrumented, the result still wrapping as on the unit).

  | | FDBK 0 | FDBK +63 | FDBK −64 |
  | --- | --- | --- | --- |
  | STG 4, ±16383 | 0 | 0 | 0 |
  | STG 4, ±32767 | 0 | 319 | 0 |
  | STG 4, ±65535 | 3,413 | 3,259 | 4,175 |
  | STG 8, ±32767 | 0 | 46 | 150 |
  | STG 8, ±65535 | 3,752 | 8,935 | 7,105 |

  PHASER LITE, 2 and 4 poles, RES 0 and 127, the same squares under `-fsanitize=undefined`: no overflow (`tests/run.sh` covers it in its random settings).
- **Arithmetic.** 300,000 blocks of random settings, a new set every 97 blocks, every knob at an end every 997, 4POLE flipped at random about every 50 blocks, over full-scale noise, ±65535 squares, clicks, quiet noise and silence, under `-fsanitize=undefined -fno-sanitize-recover`: no overflow, no bad shift. Largest output 65,534.
- **Idle** (`tests/run.sh`). After 16 s of ±65535 squares and a second of full-scale noise, then silence, at FREQ 80, RATE 50, DEPTH 127, WIDTH 127: the last half second's largest sample, on either side, is 0 at RES 0 (2 and 4 poles), 4 at 4 poles RES 127 and 12 at 2 poles RES 127 (about −75 dBFS, held by the feedback's rounding). Before the stages rounded towards zero: 80 to 818 (−38 dBFS). PHASER at STG 8, FDBK +63, FREQ 30, DEP 127: 690 (at STG 4: 0).
- **Sine LFO.** Against `32767 sin`, over the whole cycle: the largest error is 3.7 (0.011 %).
- **WIDTH.** At 0, the same samples as 0.2 (no WIDTH) on both sides, over 20,000 blocks of random settings and noise. At 127, left plus right equals the send (2 × (x >> 1)) in every sample of 20,000 blocks: a mono sum hears no phasing. The fuzz above with WIDTH at random: clean, largest output on either side 65,534.
- **The switch.** A 200 Hz sine at half scale, 4POLE flipped every 250 blocks: the largest change from one sample to the next within 4 blocks of a flip is 2,378, and elsewhere 2,327 (the sine's own slope). Without the fade it was 10,721.

## Resources

Code and data: 3,583 bytes of `.text`, 4 of `.data` and 32 of `.bss` (m68k-linux-gnu GCC 13.2, `-mcpu=54455 -O2`). Work area: none. Stack in the audio interrupt (`-fstack-usage`): `render` 104 bytes, `hold` and `reset` none, against the base's 512-byte limit (`audio-stack.json`).

Load: instructions executed inside `render`, on QEMU 8's ColdFire core (`qemu-m68k -cpu cfv4e`, one instruction a block, counted from its trace), the mean of 64 blocks, default settings. The counts are the same on a drum-like send and on ±65535 squares:

| Effect | Instructions a render |
| --- | --- |
| PHASER, STG 2 | 1,949 |
| PHASER, STG 4 (its default) | 2,718 |
| PHASER, STG 8 | 4,254 |
| PHASER LITE, 2 poles | 1,161 |
| PHASER LITE, 4 poles | 1,641 |

WIDTH's multiply costs the same at any setting: 0.2, without it, took 1,069 and 1,534.

A block in which 4POLE fades runs all four stages, so it costs about a 4-pole block. For scale, from WAVEFOLDER's TESTING.md (rytm-emu cfbench, another input): CHORUS 2,644, FLANGER 5,810. Instructions are not cycles. By the base README's figure for the emulator (one instruction a 48 kHz frame, about 0.023 % of the block), with one render a block on average, PHASER takes about 2.0 % at STG 4 and 3.1 % at STG 8, and PHASER LITE about 1.2 % at 4 poles and 0.8 % at 2. The reading on SEND FX also counts the send bus (the voices' sum, the return, LEV), which this does not change.

**Not yet measured on a unit.** To measure: the base's CPU reading on SEND FX (hold FUNC), with every track sending and the pattern playing. Read PHASER at STG 4 and at STG 8, then PHASER LT at 4 and at 2 poles, on the same project.

## Sound quality

Not tested on the unit.

## Stock flows

Not tested.

## Unit

Not run on a unit.
