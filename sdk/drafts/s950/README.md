# S950

Version 0.1.0-experimental · by Jannik Aßfalg (@repeat98) · a draft: the engine passes its host test, the machine has not run in the emulator or on a unit yet.

## Overview

S950 is a track machine modelled on how early 12-bit samplers store sound. It plays the track's Flex sample and reduces its word length and its storage rate before the Octatrack repitches it. So when you pitch a sample down, the grain and the aliasing drop with it, as on a variable-rate sampler. A bit-crusher after the track cannot do that.

The track's filter, AMP, LFOs and effects follow as for any sample.

## Controls

On the SRC page. PTCH, STRT, LEN and RATE (knobs A–D) are stock FLEX's.

| Knob | Control | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| E | SRR | 0–127 | 0 | Storage rate. 0 keeps every sample; 16 stores every second one, 127 about one in nine (near 5 kHz for a 44.1 kHz sample). |
| F | BITS | 4–16 | 12 | Word length. 16 leaves the sample untouched. It moves one step every few detents. |

Both take parameter locks, LFOs and scenes, and a turn is heard at once on a playing note.

With SRR 0 and BITS 16 the track plays exactly as FLEX.

## Usage

1. Double-tap a track key (or open SRC SETUP), move to S950 in the machine list and press YES.
2. Pick a sample from the Flex pool, as for a Flex track.
3. Open SRC: knob E is SRR, knob F is BITS.

## Quick tutorial

1. Put a drum loop on an S950 track and play it. At the defaults it is the loop at 12 bits.
2. Turn PTCH down a few semitones, then SRR up to about 30: the top end folds and gets grainy, and it follows PTCH as you move it.
3. Turn BITS down to 8 for a harder, noisier tail on quiet sounds. BITS 16 and SRR 0 bring the clean sample back.

## Compatibility and limitations

- No RTRG or RTIM on an S950 track: SRR and BITS take their knobs.
- A project opened without the module plays S950 tracks as FLEX and reads SRR and BITS as RTRG and RTIM. Set SRR to 0 before you go back to the stock OS.
- Leaving S950 for another machine puts the track's SRC settings back to FLEX defaults.
- It has no time-stretch of its own. Stock TSTR on an S950 track is not tested.
- It needs a base with `ot_machine_starts` (the START dispatch) and patches no stock code. It takes no key gesture and no stock screen.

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
