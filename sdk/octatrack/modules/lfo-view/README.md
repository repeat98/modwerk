# LFO View

Version 0.1.1-experimental · by @obbiie.

## Overview

On the stock Octatrack you can't see which knobs an LFO moves, or by how much, without opening LFO SETUP. LFO View draws an LFO dial on every knob an LFO modulates, right on the Track Parameter pages, and lets you set the speed and depth of those LFOs from the knob they move. It is a port of the author's elekloader mod LFO VIEW (OBBIIE-OS), on the Modwerk base, with no stock code patched.

## Controls

| Control | Where | Range and default | What it does |
| --- | --- | --- | --- |
| LFO VIEW | PROJ > MODWERK > SETTINGS | OFF, ON; OFF | OFF leaves every page, key and knob to stock. ON turns on everything below. The unit keeps the choice through a power cycle. |
| UP + knob A-F | A Track Parameter page | hold | Turns the speed (SPD) of the LFOs that modulate that knob, all by the same step, each within 0-127. |
| DOWN + knob A-F | A Track Parameter page | hold | Turns their depth (DEP) the same way. |
| Trigs 11, 12, 13 | While UP or DOWN is held | all on | Switch LFO 1, 2 or 3 on (red) or off (green) for UP/DOWN. Only LFOs on this page light. |
| Tap UP or DOWN | A Track Parameter page | — | A short press (under 0.3 s, nothing turned) keeps it on until the next tap: the knobs, the dials and the LFO selection on trigs 11-13. |
| YES | LFO SETUP, LFO 1-3 chosen | — | Closes LFO SETUP and opens the page of the parameter that LFO modulates; its name flashes. |

**The dial.** On the SRC, LFO, AMP, FX1 and FX2 pages, each knob an LFO modulates shows the LFO numbers ("1", "1.2", "1.2.3") under its name and a dial with three rings: the outer ring spans the range the LFOs reach (by depth and waveform direction; dotted when their depths are 0), a 3-pixel mark on the middle ring is the knob value, and a pixel on the inner ring is the value you hear now (scenes and locks included). That pixel flashes when it is held at the end of the knob's range. While you turn the knob, the dial moves up into stock's raised place with stock's value below it. With DOWN held, the outer ring shows only the LFOs switched on.

## Usage

1. PROJ > MODWERK > SETTINGS > LFO VIEW > ON.
2. Pick an audio track in TRACKS trig mode.
3. Open the page of a parameter an LFO modulates.
4. Hold DOWN or UP and turn that knob.

## Quick tutorial

1. Turn LFO VIEW ON in PROJ > MODWERK > SETTINGS, and pick an audio track playing a sample.
2. Press FUNC + LFO for LFO SETUP, set LFO 1's PMTR to FILTER FREQ (FX1 with a filter) and close it with NO.
3. Open the FX1 page: the FREQ knob shows a dotted dial and "1" under its name. Hold DOWN and turn FREQ to the right: LFO 1's depth goes up, and the dial's outer ring opens over the range it sweeps.
4. Hold UP and turn FREQ to change the LFO's speed. Watch the inner pixel follow what you hear.
5. To get back to where you started, hold DOWN and turn FREQ fully left (depth 0), or set LFO VIEW to OFF.

## Changes to stock flows

These apply only while LFO VIEW is ON. With it OFF, as installed, every stock flow is unchanged.

- **The Track Parameter pages draw a dial in place of stock's** on knobs an LFO modulates. Needed to show the LFO; considered instead: a page of its own, which would take you away from the knob you are adjusting. Stock's knob value still shows while you turn it.
- **UP and DOWN on a Track Parameter page** are taken only when pressed first. With any other key already held (FUNC, TRACK, CUE, a trig and so on) they stay stock's or another module's until let go, also while LFO View is latched; so do UP/DOWN in lists and windows. FUNC + UP/DOWN ends a latch, other combinations keep it. While latched, trigs 11-13 still pick LFOs. Considered instead: FUNC + knob, which stock uses for fine steps.
- **YES in LFO SETUP** on LFO 1-3 jumps to the parameter. On DESIGN, and on a destination another module added, YES stays stock's.
- **Trig LEDs** show the LFO selection while UP or DOWN is held or latched, then stock's come back. In another trig mode the page shows TRACKS while the key is held or latched, and the trig mode comes back on release or the second tap.

Neighbouring flows to check on a unit: parameter locks with a trig held, FUNC + UP/DOWN, scenes, Part reload, LFO SETUP and LFO DESIGN.

## Compatibility and limitations

- OS 1.40C. Audio tracks in TRACKS trig mode; MIDI tracks are left alone.
- Patches no stock code: it runs on the base's draw, key, encoder and tick hooks, and its OFF / ON row in SETTINGS.
- It takes UP/DOWN + knobs A-F, UP/DOWN + trigs and YES in LFO SETUP, and draws on the Track Parameter pages (`compatibility.uiClaims`). A module that wants the same gestures cannot be chosen with it. A module that uses UP/DOWN with another key held first works beside it, such as Play Modes' TRACK + UP/DOWN.
- Stock's default puts all three LFOs on PITCH at depth 0, so with LFO VIEW ON the PITCH knob shows a dotted dial until you move those LFOs elsewhere. That dial is where DOWN + PITCH brings an idle LFO in.
- Which LFOs UP/DOWN change (trigs 11-13) is kept in memory only: after a power cycle or a reinstall all three are on again. A new destination for an LFO also switches all three back on for that track.
- Destinations other modules add to PMTR (past FX2's last knob) show no dial.
- No NONE value for PMTR in this version (the elekloader original has one).
- The base tells no module before it removes it. Removing LFO View over USB (an Undo or a sync) while UP or DOWN is held or latched leaves the trig LEDs dark until a power cycle, and the trig mode on TRACKS (switch back with FUNC + UP/DOWN as usual). Unlatch before an Undo or a sync.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Mikemo (@obbiie): the module, its design and code, first released as the elekloader mod obbiie-lfoview 0.8 (OBBIIE-OS LV8). MIT licence, see [LICENSE](LICENSE). Stock code is referenced by address only.

## Screens and audio

Captured on the developer's MKII over USB, LCD pixels as read from the unit ([capture record](media/capture.json)). No audio preview.

![LFO VIEW dialog with ON selected](media/ot-setting-on.png)
![SRC page: PTCH reads 2.3 and draws an LFO dial](media/ot-src-dial.png)
![FX2 DELAY page after YES in LFO SETUP: SEND reads 1 and draws an LFO dial](media/ot-yes-jump.png)

## Develop

- Hear it: `npm run module:dev -- lfo-view` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- lfo-view`.
- Host gate: `python3 -B sdk/octatrack/modules/lfo-view/verify.py` runs `lfo_view.c` against a model of the memory it reads (`LV_HOST`).
