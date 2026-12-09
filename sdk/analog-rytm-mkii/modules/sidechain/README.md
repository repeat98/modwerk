# Sidechain Shaper

An Analog Rytm MKII mod by chevyone. Version 0.1.0-experimental, OS 1.74 with the Modwerk base.

## Overview

Sidechain Shaper pumps the tracks you pick, and AUDIO IN, with a volume shape you draw yourself. The shape runs in time with the sequencer (1/32 to four bars, a quarter note by default) or restarts on every hit of a key track or of AUDIO IN. Its page, SC SHAPER, sits behind the compressor page on the FX track: the shape takes the whole width, as stock's SMPL page draws a sample, and each knob's name sits where the knob is.

While any track is picked, every voice leaves the analog main bus and comes back through the DAC, so the picked ones can be turned down a sample at a time; the others pass at their own level and pan. With no track picked the mod touches no audio.

## Controls

| Control | Where | Values |
| --- | --- | --- |
| A (rate) | SC SHAPER page, top left | The shape's length: 1/32, 1/16, 1/8, 1/4, 1/2, 1/1, 2/1, 4/1 (bars). 1/4 by default. Shown as its value; a step every two detents. |
| B INV | Top row | A list: 0:OFF, 1:HORIZONTAL (the shape backwards), 2:VERTICAL (upside down), 3:BOTH. Turning opens it; YES or a press of B takes the row, NO leaves it unchanged. |
| C PHS | Top row | Phase, 0 to 127: moves the shape later in its length. 127, the default, is the whole way round, the same place as 0. |
| D KEY | Top row | A list: 0:OFF (the sequencer's tempo), 1:BD to 12:CB (each hit of that track), 13:AUDIO IN (each hit on the input). Taken as B's list. The label reads KEY while OFF, else the key's name. |
| E SHP | Bottom row | Shape, -64 to 63: + stays low and rises late, - rises early and flattens. 0, a straight ramp, by default. |
| F SYM | Bottom row | Symmetry, -64 to 63: where the ramp gets back to full level, early (-) or late (+). |
| G SMO | Bottom row | Smooth, 0 to 127: rounds the whole loop, the jump on the beat included. 0 by default. |
| H MIX | Bottom row | Depth, 0 (no effect) to 127 (the shape itself). |
| Trig keys 1-12 | SC SHAPER page | Pick the tracks that pump: lit full, the others dim. The key track blinks and never pumps; its key does nothing. |
| Trig key 13 | SC SHAPER page | AUDIO IN into the mix, pumped with the tracks. A gate leaves the input out while nothing above about -66 dBFS comes in. |

A turned knob shows its value in place of its name for about a second. The settings are kept with the project: one pump setup a project, whatever kit plays. They take no kit storage, so the module fits beside the send effects and Improved FX Routing.

## Usage

Select the FX track and press COMP (the AMP key) twice. With KEY at OFF the shape needs the sequencer running; with a key, it needs that track (or the input) to play. A muted or silent key leaves every track at its own level.

### Quick tutorial

1. Select the FX track and press COMP (the AMP key) twice: the SC SHAPER page opens.
2. Press the trig keys of the tracks to pump (2 for SD, 9 for CH...) and play a pattern: with KEY at OFF they pump every quarter note.
3. Turn D, choose 1:BD and press YES: the shape now restarts on every kick. Draw it with E to H, and set its length with A.

### What it overrides and how it hooks in

- `ev_fx_sends` (the base's send hook, once an audio block): sets stock's main-disable mask to every voice and adds each voice, at stock's VCA level and pan, to the PRE return pair; the picked voices and AUDIO IN through the shape's gain.
- `core_view_pages` and `core_page_fns`: page 14, behind the compressor page.
- `ev_draw`, `ev_tick`, `ev_enc`, `ev_key`: the page, its knobs and keys, the trig LEDs.
- One stock site: the compressor view's LED slot (0x401e146c), which stock leaves empty, so the page can light the trig keys.

### Changes to stock flows

- **COMP pressed again** on the FX track goes on to SC SHAPER instead of staying on the compressor page; the compressor page is one press away as before. The base's page list is how several mods share a page key.
- **Trig keys on the SC SHAPER page** pick tracks instead of placing trigs. FUNC + trig, MUTE, CHRO and a held PLAY pass to stock as usual, and the trig LEDs show stock's there.
- **Voice routing:** while a track is picked, every voice reaches MAIN through the DAC instead of the analog bus (see limitations). With nothing picked, stock's routing is untouched.

Checked with and without the module on the unit: menus (SETTINGS, PROJECT) over the page, MUTE, CHRO, held PLAY, project save and reload, a power cycle.

## Compatibility and limitations

- OS 1.74 only, on the Modwerk base with `ev_fx_sends`.
- Not beside Voice DAC, which takes the same voice routing (`compatibility.conflicts`).
- While a track is picked the voices go through the converters instead of the analog main bus: the drums' level matches stock's within what was heard on the unit, not measured.
- The trig keys show brightness and blinking only: their colour cannot be chosen from this path.
- Settings are per project, not per kit or pattern, and not parameters: no parameter, scene or performance locks.
- About 5 % of the audio block while tracks are picked (measured on the author's unit); 11,028 bytes of the shared mod memory.

## Tests and measurements

See [TESTING.md](TESTING.md). Run on the author's unit from RAM builds; the shape's arithmetic has host tests in `tests/host_test.c`.

## Authorship and licences

Original code by chevyone, GPL-2.0-or-later ([LICENSE](LICENSE)). Stock firmware is referred to by address only; nothing of it is copied.

## Screens and audio

![The SC SHAPER page](media/page.png)

The SC SHAPER page, captured on the author's unit (SCDN): the shape full width, the knobs' names where the knobs are.

![KEY's list](media/key-list.png)

Turning D opens KEY's list; YES or a press of D takes the row, NO leaves it.

![INV's list](media/inv-list.png)

Turning B opens INV's list.

Capture provenance: [media/capture.json](media/capture.json); licence: [media/LICENSE.md](media/LICENSE.md). No audio recordings yet.
