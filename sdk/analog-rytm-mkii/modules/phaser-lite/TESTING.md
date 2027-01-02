# Phaser Lite testing

`sh tests/run.sh` (from inside a Modwerk checkout) runs the module's own host checks under the undefined-behaviour sanitizer: the sine LFO, 300,000 blocks of random settings, silence after the send stops, WIDTH at both ends, the 4POLE fade and REV's handler. The comparisons with PHASER and the instruction counts below come from development scripts kept outside the module, since a module builds on its own.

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

## Host: REV (`tests/run.sh`)

The handler driven as the base drives it: once a block, after a full block's two renders and a light block's none.

- **Off.** REV at 0: over 2,000 blocks of noise, every word of the reverb's send is left as stock wrote it.
- **Level.** REV at 127, over noise and ±65535 squares: each sample's word is the return × 64,516 (the return << 16, REV 127's gain 32,258 doubled), saturated, and the frame between two samples is their mean, in every word of 4,000 blocks.
- **Hot sends.** The same blocks added once to an empty send and once to stock's words within 2^16 of full scale: the second is the first plus stock's, saturated, in every word: nothing wraps.
- **Stopped.** When renders stop (another effect chosen), the handler adds the two returns still kept, then nothing.
- **Moves.** REV jumped between 0 and 127 every 8 blocks on a 200 Hz sine at full scale: the largest change between two frames is 431,007 (in the send's words, >> 8), against 280,368 at REV 127 held and a peak of 8,388,608: the fade is a block long, as stock's own send gains move.
- **Arithmetic.** The 300,000 blocks of random settings above run with REV at random and the handler after every render, on stock's words anywhere in range, under the sanitizer: no overflow (each return times REV's gain fits 32 bits, as a return stays within ±65,535).

Not checked: the level against stock's own reverb sends on a unit (127 is meant to match half of what the tracks send into PHASER LT), and how the reverb sounds with it.

## Resources

Code and data: 3,865 bytes of `.text`, 4 of `.data` and 312 of `.bss`, 280 of them the two kept returns (m68k-linux-gnu GCC 15.2, `-mcpu=54455 -O2`). Work area: none. Stack in the audio interrupt (`-fstack-usage`): `render` 104 bytes, the handler `phaser_lite_rev` 56, `hold` and `reset` none, against the base's 512-byte limit (`audio-stack.json`).

Load: instructions executed inside `render` and the REV handler, on QEMU 10.2's ColdFire core (`qemu-m68k -cpu cfv4e`, one instruction a block, counted from its trace), GCC 15.2, a drum-like send, default settings, the mean of 64 48 kHz blocks (the base's full and light blocks: one render and one handler call a block on average). Every effect below was counted the same way:

| Effect | Instructions a block |
| --- | --- |
| PHASER, STG 2 | 1,778 |
| PHASER, STG 4 (its default) | 2,547 |
| PHASER, STG 8 | 4,083 |
| CHORUS, its defaults | 2,570 |
| CHORUS, SPD, DEP, FDBK and HPF at 127, LPF at 0 | 2,997 |
| PHASER LITE, 2 poles, REV 0 | 1,176 (render 1,167, handler 9) |
| PHASER LITE, 4 poles, REV 0 | 1,644 (render 1,635, handler 9) |
| PHASER LITE, 2 poles, REV up | 1,944 (render 1,314, handler 630) |
| PHASER LITE, 4 poles, REV up | 2,413 (render 1,782, handler 630) |

REV costs the same at any level above 0: render keeps the return (147) and the handler adds it (630); at 0, 21 in all (render 1,623 before REV). WIDTH's multiply costs the same at any setting. On ±65535 squares PHASER LITE counts the same. With GCC 13.2 and QEMU 8 (0.3.0 before REV) the counts were PHASER 1,949, 2,718 and 4,254, PHASER LITE 1,161 and 1,641.

A block in which 4POLE fades runs all four stages, so it costs about a 4-pole block. For scale, from WAVEFOLDER's TESTING.md (rytm-emu cfbench, another input): CHORUS 2,644, FLANGER 5,810; CHORUS above, on this bench, is 2,570. Instructions are not cycles. By the base README's figure for the emulator (one instruction a 48 kHz frame, about 0.023 % of the block), with one render a block on average, PHASER takes about 1.8 % at STG 4 and 2.9 % at STG 8, and PHASER LITE about 1.2 % at 4 poles and 0.8 % at 2, 1.7 % and 1.4 % with REV up. The reading on SEND FX also counts the send bus (the voices' sum, the return, LEV), which this does not change.

**REV and the reverb.** The base rests stock's reverb while its input is zero. With REV up, PHASER LT feeds it whenever it plays, so in a project whose tracks do not send to the reverb, the reverb runs where it rested: its own cost, which the counts above leave out. The base measured stock's send mixer, delay and reverb together at 16.4 points of the block, run in full (perf-effects.s); the reverb's own share is not known.

**Not yet measured on a unit.** To measure: the base's CPU reading on SEND FX (hold FUNC), with every track sending and the pattern playing. Read PHASER at STG 4 and at STG 8, then PHASER LT at 4 and at 2 poles, REV at 0 and at 127, on the same project; then REV at 127 on a project whose tracks send nothing to the reverb, against REV at 0 (the reverb's own cost).

## Sound quality

Not tested on the unit.

## Stock flows

Not tested.

## rytm-emu

In rytm-emu 2ac0f1f (14 December 2026), build PL02 (the base's send-bus variant 9e3a63be and this module's library package 860b0500, linked by `scripts/link-image.mjs` on stock OS 1.74, sha256 `44c8008c…`): the SEND page opens behind AMP on BD, and on the FX track the SRC key (DELAY there) switches between DELAY and SEND FX, which opens on PHASER LT, the build's only send effect, with its controls. Turning E down sets 4POLE to OFF (shown as 2P while it turns), F up redraws WIDTH as two circles, and G shows REV's value while it turns ([media/capture.json](media/capture.json)). The sound is not modelled there.

## Unit

Not run on a unit.
