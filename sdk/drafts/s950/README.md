# S950

Version 0.1.0-experimental · by Jannik Aßfalg (@repeat98) · a parked draft: it ran as a RAM trial on one MKII on 10 November 2026 ([TESTING.md](TESTING.md)); nothing else is qualified.

## Overview

S950 is a track machine modelled on an early 12-bit sampler. It plays the track's Static or Flex sample and, before the Octatrack repitches it, stores it at a lower rate and word length, plays it through a steep lowpass and can stretch it in time the cyclic way. Because all of that happens on the stored sample, the grain, the aliasing and the filter drop with the pitch, as on a variable-rate sampler.

The track's filter, AMP, LFOs and effects follow as for any sample.

## Controls

PTCH, STRT, LEN and RATE on SRC (knobs A to D) and LOOP, SLIC, LEN and RATE on SRC SETUP are stock's.

| Page, knob | Control | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| SRC E | SRR | 0-127 | 0 | Storage rate. 0 keeps every sample; 16 stores every second one, 127 about one in nine. The input is averaged first, so low rates get dull, not fizzy. |
| SRC F | FILT | 0-127 | 110 | A 36 dB/octave lowpass without resonance, 150 Hz to 11 kHz; 127 is open. It follows PTCH. |
| SRC SETUP E | BITS | 16, 12, 10, 8 | 12 | Word length. |
| SRC SETUP F | STRH | 50-200 | 100 | Time-stretch: the note's length in percent, at the same pitch. It repeats or skips 11.6 ms cycles, which is where the metallic sound comes from. A change is heard from the next trig. |

SRR, FILT and STRH take parameter locks, LFOs and scenes as the stock knobs in those places do (not tested).

## Usage

1. Double-tap a track key (or open SRC SETUP), move to S950 in the machine list and press YES.
2. Double-tap the track key again: choose STATIC or FLEX, press YES, and pick a sample in that pool's list.
3. SRC: knob E is SRR, knob F is FILT. SRC SETUP: knob E is BITS, knob F is STRH.

## Quick tutorial

1. Put a drum loop on an S950 track and play it. At the defaults it is the loop at 12 bits through a filter near 6 kHz.
2. Turn PTCH down a few semitones, SRR to about 30 and FILT to about 60: darker and grainier, and it follows PTCH.
3. On SRC SETUP turn STRH to 150 and trig the loop again: one and a half times as long at the same pitch, with the stretch's metallic edge.

## Compatibility and limitations

- No RTRG or RTIM, and no stock timestretch, on an S950 track: SRR, FILT, BITS and STRH take their places. A loop no longer follows the tempo by itself.
- A STATIC pool needs a base with the STATIC renderer entry (branch improvement/static-machine-render, not merged). On today's base an S950 track on a STATIC slot plays as plain STATIC.
- A project opened without the module plays S950 tracks as FLEX or STATIC and reads the four controls as RTRG, RTIM, TSTR and TSNS. Set SRR to 0 before you go back to the stock OS.
- Leaving S950 for another machine puts the track's SRC settings back to stock defaults.
- The filter costs about 10 CPU points for each playing stereo track on an MKII (one reading); the frame guard drops renders it cannot afford.
- It patches no stock code and takes no key gesture or stock screen. It subscribes to `ev_play_increment` and contributes to `ot_machines` and `ot_machine_starts`.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by Jannik Aßfalg, MIT ([LICENSE](LICENSE)). No firmware, stock routines or tables, samples or third-party code.

Zac Kyoti built a 12-bit sampler playback mode for the Octatrack first, in his own firmware, and agreed to this separate machine. It shares no code with his.

"S950" names the discontinued sampler whose storage this models. The module is not affiliated with or endorsed by its maker.

## Screens and audio

None yet.

## Develop

- Edit `s950.c`, then `python3 -B generate.py` writes `s950_core.s`, the unit the build links. `python3 -B verify.py` tests the engine on the host.
- Hear it: `npm run module:dev -- s950` builds it and tries it on your unit over USB.
- Check it: `npm run module:doctor -- --draft s950`.
