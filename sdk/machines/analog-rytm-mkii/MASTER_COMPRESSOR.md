# The master compressor's control words

The Rytm MKII's master compressor is analog. Its detector, its sidechain and its VCA are on the analog board. The CPU only sends it control words, once per audio block (32 frames, 0.67 ms), on the SPI link that also carries the voices' controls.

The writer and offsets below were read in OS 1.74. The levels were measured on one unit on 11 December 2026 by a RAM probe that overrode the words for one block at a time and recorded MAIN over USB with a 1 kHz tone injected through the PRE returns. A power cycle undid everything. No sequencer was running, and no module or base change was involved.

## Where the words are

- **Writer.** Stock's `0x4010e20c(frame, params)` is called from the audio interrupt at `0x40121398` (the lean engine's memo site: [Core hooks](README.md#core-hooks)). `params` holds THR, ATK, REL, RAT, SEQ, MUP, MIX and VOL as 8.8 words. Its words go into the control frame at `0x800063c0` and leave at the start of the next interrupt.
- **Words.**

  | Offset | Word | Notes |
  | --- | --- | --- |
  | `+2` | threshold | signed, 128 steps per THR step |
  | `+4` | ratio | signed; stock sends −5632, −12288, −24576 and −32768 |
  | `+6` | wet gain | log domain; carries MUP, MIX and VOL together |
  | `+8` | dry gain | linear, 0 to 16383 |
  | byte `162` | attack and release codes, SEQ | attack code in bits 5–7, release code in bits 0–2 |
  | byte `165` | ratio code | bits 2 and 1 |

- **Overriding them.** A mod writes after the writer has run and before the next interrupt sends the frame. Any site later in the same interrupt works, for example the FX returns call at `0x401213a4`.

## What the words do (measured)

- **The wet word is a clean log VCA.**
  - About 6.4 dB per 1024 steps, or 0.006 dB per step.
  - Straight in dB from −8192 to +2048: about 50 dB of range.
  - Below about −10000 it reaches a floor about 38 dB under word 0.
- **The dry word is linear in amplitude.** Halving it takes 6 dB off. At 0 the dry path is closed.
- **A new word acts in the block it is sent in.** A word change and an audio change made in the same block reached the output in the same block: the VCA adds no lag of its own.
- **Ramp the wet word; do not jump it.**
  - Toggling it by 4 dB on every block left sidebands 31 dB under a 1 kHz tone, at ±1.5 kHz, the block rate.
  - A 12 dB ramp over 0.4 s left nothing above the noise floor.
- **The ratio word and code shape the curve; there is no knee word.**
  - The stock hardest setting (code 3, word −32768, shown as 1:2) knees at about −40 dB of input with a hard knee and reaches about 7.5:1 on a steady tone.
  - Stock MAX (code 0, word −5632) knees near −58 dB and reaches about 2.4:1 with a soft knee.
  - Intermediate words fall between them, with no jumps.
  - Positive words do not give more ratio. With +12288 or +32767 the detector saturates and the output is 1:1 with a fixed −36 dB.
- **Attack code 0 parks the detector.**
  - Stock never sends code 0. Code 7 is the fastest attack.
  - With code 0 there is no gain reduction at any threshold, THR 0 included. Code 7 at THR 0 takes 36 dB off.
  - The output then follows the wet word alone. It held steady through 2 s tones.
  - So a mod can drive the analog VCA from a detector of its own.
- **The mix stage before the compressor squashes from about −18 dB of digital input.** This happens with every wet word and on the dry path too, so it is not the VCA. It is soft compression: 0 dB in came out about 10 dB under linear.

## Not measured yet

- Where the squash starts with the analog voices instead of the PRE returns.
- Release codes.
- SEQ bits.
- The threshold word beyond stock's range.
