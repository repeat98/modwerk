# DJ Xfade

Version 0.1.0-experimental · by @ivanfrency · a draft: host-tested, not run under the ColdFire port or on a unit.

## Overview

The crossfader fades between two groups of audio tracks and inputs, as on a DJ mixer. Put each of tracks 1-8 and the inputs AB and CD in group A, group B or neither. At one end of the crossfader group A plays and group B is silent, at the other the reverse, and in between both blend on the chosen curve. The fade acts on each track's MAIN level after its effects; the scene morph runs as stock beside it.

## Controls

All on PROJ > MODWERK > SETTINGS > DJ XFADE, kept for the whole instrument through a power cycle.

| Row | Choices | Default | What it does |
| --- | --- | --- | --- |
| TRACK 1 - TRACK 8 | NONE, GROUP A, GROUP B | NONE | Puts the track in a group. A track in neither group is never faded. |
| INPUT AB, INPUT CD | NONE, GROUP A, GROUP B | NONE | The same for the inputs' direct path to MAIN. |
| CURVE | EQUAL POWER, LINEAR, CUT | EQUAL POWER | EQUAL POWER: both groups at -3 dB in the middle, constant loudness. LINEAR: -6 dB each in the middle. CUT: both groups full until the last four fader steps, then a fast cut. |

The crossfader itself is the fader: the A end plays group A.

## Usage

Press PROJECT, open MODWERK, then SETTINGS, and open DJ XFADE with YES. The list shows each row with its value (A, B or - for the groups, EQP, LIN or CUT for the curve). Open a row with YES, choose with UP and DOWN, take it with YES; NO goes back.

## Quick tutorial

1. Put a loop on track 1 and another on track 4, and start both.
2. In PROJ > MODWERK > SETTINGS > DJ XFADE set TRACK 1 to GROUP A and TRACK 4 to GROUP B.
3. Move the crossfader to the A end (track 1 alone), then slowly to the B end: track 1 fades out as track 4 comes in, at constant loudness in between.
4. Set CURVE to CUT and flick the fader near the ends for quick cuts.
5. Set both tracks back to NONE: the module rests and the crossfader only morphs scenes again.

## Compatibility and limitations

- Needs a Modwerk base with the call hook `ev_level_page`, proposed on the agent board and not yet in a base. Until then it cannot be built for a unit.
- The groups and the curve hold for the whole instrument, not per project or Part.
- The crossfader still moves the scene morph. A grouped track that also has scene locks gets both: the locked parameters blend as stock and its level fades on top. For a plain level fade, leave the grouped tracks' scenes unlocked.
- Post-FX only: delay and reverb tails fade with their track. A pre-FX fade, where tails ring out, needs another stock site and is not built.
- What it leaves alone: CUE sends and the CUE level (a cued track stays audible on CUE while faded out), the recorders' track sources (taken before the level), the MAIN and CUE bus levels, and every ungrouped track.
- A track muted by stock or by Mute Modes stays silent; the fade only scales what is left.
- Beside Output Matrix both act at the same stock point through the shared hook; not tested together.

### Changes to stock flows

None while no slot is in a group. With a slot grouped, the crossfader also sets that slot's MAIN level; stock's crossfader only morphs scene locks. This is the module's job, chosen on its own settings page, and setting every row to NONE turns it off.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

ivanfrency: design and code, with Claude Code. MIT, see [LICENSE](LICENSE). Stock addresses and behaviour come from octabam's firmware notes (LEVEL_LAW.md, STEM_REC.md, MIDI.md) and Output Matrix's source; no Elektron firmware, extracted routines or tables are included.

## Screens and audio

None yet.

## Develop

- `python3 -B verify.py`: the curve header, the generated unit and the host test. `python3 -B gen_tables.py` and `python3 -B generate.py` rebuild `xf_tables.h` and `dj_xfade_core.s`; edit `dj_xfade.c` and `gen_tables.py`, never the generated files.
- `npm run module:dev -- dj-xfade` builds it and tries it on a unit over USB, once the base carries `ev_level_page`.
- `npm run module:doctor -- --draft dj-xfade` checks the draft.
