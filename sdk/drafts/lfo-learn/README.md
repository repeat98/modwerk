# LFO Learn

Version 0.1.0-experimental · by @funkymog · a draft: host-tested and run in the emulator, not yet on a unit.

## Overview

LFO Learn remembers the last parameter you turned on an audio track. When you open LFO SETUP and turn PMTR on an LFO that is not modulating anything yet (DEPTH 0), the first turn lands on that parameter, so the LFO you are setting up starts at the thing you were just playing with.

## Controls

None. LFO Learn adds no knob, page or setting: it changes where the first PMTR turn of an empty LFO lands.

## Usage

1. On an audio track, turn a knob on the SRC, AMP, FX1 or FX2 page, for example the filter cutoff on FX1.
2. Press [FUNC]+[LFO] to open LFO SETUP.
3. Pick an LFO in the list with UP or DOWN. If its DEP (knob F) is 0, turn PMTR (knob A). The first turn lands on the parameter from step 1; further turns step through the list as on stock.
4. To reuse an LFO that already modulates something, turn its DEP to 0 first: its next PMTR turn lands on the remembered parameter. You don't need to turn that parameter again.

Each LFO of a track takes the remembered parameter once. Turning a parameter again on SRC, AMP, FX1 or FX2 arms all three LFOs of that track again. Setting SPD or DEP on the LFO page doesn't replace what is remembered.

## Quick tutorial

1. Put a filter on FX1 of track 1 and turn its cutoff a little.
2. [FUNC]+[LFO], with LFO 1 picked turn PMTR (knob A) one detent: it shows the cutoff.
3. Raise DEP (knob F) to hear the cutoff move.

## Compatibility and limitations

- What counts as "turned": a knob turn that stores a Part value on the SRC, AMP, FX1 or FX2 page of an audio track. Turns on the LFO page, on setup pages (FUNC+page) or with a trig held do not count.
- An LFO with DEPTH above 0 behaves exactly as stock.
- The remembered parameter lives in RAM, one per track, and is forgotten at a power cycle. Nothing new is written to the Part or the project: the PMTR value you pick is stock's own byte, so projects load the same without the module.
- MIDI tracks keep stock behaviour.
- Needs a base with the hooks `ev_knob_turned` and `ev_lfo_setup_store`. They are in the base draft (`base/octatrack-next`, #2940) but in no released base yet. It patches no stock code itself. The existing `ev_knob_store` take hook is not used, because taking it would take knob turns away from Scale Quantizer and Midiverb.
- Takes only the PMTR turns it changes: the first one of an LFO at DEP 0 after a parameter was turned. It declines every other turn of LFO SETUP in its claims, so another module subscribed to `ev_lfo_setup_store` after it still gets them, and without one they store as on the base. It declares `key:A@LFO SETUP` so the configurator can tell if another module changes the same edit.
- Learned values are stock destinations 0-29 only; destinations past 29 (`ot_lfo_pmtr_dest`) stay reachable by turning on as usual.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @funkymog under the MIT licence in LICENSE. No firmware or stock code is included; stock addresses (OS 1.40C) are named in the sources.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- lfo-learn` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft lfo-learn`. Its experimental lines must be green to share the draft; its release lines say what listing it needs.
- The decision is C (`lfo_learn.c`), compiled to `lfo_learn.s` with the reviewed GCC 16.2 (`m68k-elf-gcc -mcpu=5475 -O2 -ffreestanding -fno-builtin -fno-common -fno-pic -fno-late-combine-instructions -S lfo_learn.c`); `unit.s` holds the take record and the entry. `python3 verify.py` runs the host test (`test_lfo_learn.c`) and checks that `lfo_learn.s` matches.
- It needs the hooks above: build its package on a branch that has them (`base/octatrack-next`).
- Cost: it runs only on a knob turn and a LFO SETUP turn, a few dozen instructions each; nothing runs per frame or per tick.
