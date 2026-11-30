# LAST SLICE

Version 0.1.0-experimental · by @yoric303 · draft; initial track-7 tests confirm slice mapping and silent selection, full qualification remains open.

## Overview

LAST SLICE adds a smiley-marked choice after DELAY CTRL in the Octatrack's trig-mode selector. On a Flex or Static track with a 64-slice sample, pressing a trig key changes the Part's playback START to the matching slice without triggering audio. The selected START stays in place until another slice is chosen; normal sequencer trigs then play from it.

The four 16-step pages address the slices in order: A1–16 = SL1–16, B1–16 = SL17–32, C1–16 = SL33–48 and D1–16 = SL49–64. For example, page B plus trig 9 selects SL25. A START lock on a sequencer trig remains in control for that trig.

## Controls

| Action | Result |
| --- | --- |
| FUNC + DOWN, then DOWN from DELAY CTRL | Select the smiley-marked LAST SLICE mode |
| In LAST SLICE, press a trig key on page A, B, C or D | Change playback START silently |
| Press PAGE | Move to the next 16-slice page, as in stock SLICES mode |
| Open the trig-mode selector and press UP | Return to stock DELAY CTRL mode |

Selection is intended for the PLAYBACK page with GRID REC off. The developer reports that stock grid editing remains in control with GRID REC on.

## Usage

1. On a Flex or Static track, load a sample split into 64 slices and open PLAYBACK.
2. Press FUNC + DOWN to open the trig-mode selector, then DOWN from DELAY CTRL to select the smiley-marked LAST SLICE. The module uses the stock SLICES page navigation and slice indicators while intercepting trig presses to change START silently.
3. Press a trig key: START should change without sounding. Press PAGE to move through all four pages. A normal sequencer trig should play from the selected slice. Press UP in the selector to return to DELAY CTRL. FUNC + PAGE opens SCALE SETUP; it does not change the active 16-slice page.

## Compatibility and limitations

Targets Octatrack MKI and MKII on OS 1.40C with a Modwerk base that provides the `module_key` and `module_draw` hooks. Intended for Flex and Static tracks with exactly 64 slices. Other machine types and slice counts are not supported. It adds no DSP code or effect slot.

Not yet verified: complete operation on either hardware model; the exact START-to-slice mapping at every endpoint; Part/project save and reload; or coexistence with other modules. On an Octatrack MKI with a 64-slice sample on track 7, the developer reports that the corrected page mapping works, trig presses are silent, normal sequencer trigs play from the selected START, GRID REC edits the grid, and START locks take effect. A freeze was reported while the developer was rapidly using Octatrack functions during a Terminal test; the exact action that caused it is unresolved. The active readout still shows DELAY CTRL in one view and SLICES after PLAY.

## Tests and measurements

The guarded ColdFire source compiles and the local development package builds. The developer reports correct slice mapping, silent trig-key selection, playback from the selected START, GRID REC editing and START locks on track 7. A five-minute hands-off trial logged no fault, was kept on the developer's card and survived a power cycle. An earlier freeze during rapid manual controls remains unresolved; the draft is not hardware-qualified. See [TESTING.md](TESTING.md).

## Authorship and licences

Original code and documentation by @yoric303 under MIT. No firmware, extracted stock code or Elektron tables are included. See [LICENSE](LICENSE).

## Screens and audio

No Octatrack screen capture or audio sample is available yet. Publication needs a capture of the trig-mode selector showing LAST SLICE on the exact module build.
