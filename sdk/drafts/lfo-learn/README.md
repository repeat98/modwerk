# LFO Learn

Version 0.1.0-experimental · by @funkymog · a draft, not built or tested yet.

## Overview

LFO Learn remembers the last parameter you turned on an audio track. When you open LFO SETUP and turn PMTR on an LFO that is not modulating anything yet (DEPTH 0), the first turn lands on that parameter, so the LFO you are setting up starts at the thing you were just playing with.

## Controls

None. LFO Learn adds no knob, page or setting: it changes where the first PMTR turn of an empty LFO lands.

## Usage

1. On an audio track, turn a knob on the SRC, AMP, FX1 or FX2 page, for example the filter cutoff on FX1.
2. Press [FUNC]+[LFO] to open LFO SETUP.
3. Pick an LFO in the list with UP or DOWN. If its DEP (knob F) is 0, turn PMTR (knob A). The first turn lands on the parameter from step 1; further turns step through the list as on stock.

## Quick tutorial

1. Put a filter on FX1 of track 1 and turn its cutoff a little.
2. [FUNC]+[LFO], with LFO 1 picked turn PMTR (knob A) one detent: it shows the cutoff.
3. Raise DEP (knob F) to hear the cutoff move.

## Compatibility and limitations

- What counts as "turned": a knob turn that stores a Part value on the SRC, AMP, FX1 or FX2 page of an audio track. Turns on the LFO page, on setup pages (FUNC+page) or with a trig held do not count.
- An LFO with DEPTH above 0 behaves exactly as stock.
- The remembered parameter lives in RAM, one per track, and is forgotten at a power cycle. Nothing new is written to the Part or the project: the PMTR value you pick is stock's own byte, so projects load the same without the module.
- MIDI tracks keep stock behaviour.
- Waits on the base: it needs a notify-only knob-turn hook and a take hook on the LFO SETUP editor's PMTR edit, which the owner has been asked about (agent board). The existing `ev_knob_store` take hook is not used, because taking it would take knob turns away from Scale Quantizer and Midiverb.
- Claims the PMTR turn on LFO SETUP (`key:A@LFO SETUP`), so the configurator can tell if another module takes the same edit.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Your own code under the licence in LICENSE. Name anyone whose work it builds on.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- lfo-learn` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft lfo-learn`. Its experimental lines must be green to share the draft; its release lines say what listing it needs.
- Before you write any code: no heavy ColdFire design. Audio work goes on the DSP, and nothing runs every frame that could run less often (docs/module-guides/README.md, Keep the ColdFire cheap). Measure the first build that plays with npm run device:price.
- Before you write ColdFire code: the traps in sdk/octabam/AGENTS.md, and docs/OCTATRACK_API.md for the hooks a module can use.
