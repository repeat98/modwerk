# Play Start

Version: `0.2.0-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

A global sequencer setting: **[PLAY] always starts from the beginning and never pauses.** Turn it on or off in PROJ > MODWERK > SETTINGS. Default **OFF** is stock play/pause, so installing the module changes nothing until you enable it.

**Experimental.** Tested on an Octatrack MKII with OS 1.40C and the Modwerk base 0.8.5 (TESTING.md).

## Overview

On the stock OS, [PLAY] starts, pauses, or continues. With PLAY START **ON**, in pattern mode a press of [PLAY] that would have paused or continued instead starts the sequencer from the beginning of the current pattern. [STOP] is still [STOP]. MIDI START / CONTINUE / STOP are unchanged (they do not go through the panel [PLAY] handler). [REC] + [PLAY] still starts live recording.

- **Arranger mode:** [PLAY] stays stock, ON or OFF. The module does not touch the arranger's start, pause or continue.
- **While live recording:** [PLAY] does what stock does, ON or OFF: it ends the recording and the pattern plays on. It does not restart.

No effect slot and no extra project bytes. The setting is one row on the base's PROJ > MODWERK > SETTINGS page (the `ot_settings` table): the base keeps the choice through a power cycle and a module update, and it is not a Part or project field, so a saved project reloads unchanged on stock firmware.

## Controls

| Control | Default | Values |
|---|---|---|
| PLAY START | OFF | OFF = stock play/pause; ON = [PLAY] always starts from the beginning |

No knob. On the SETTINGS page, UP/DOWN browse OFF and ON and YES takes the highlighted one.

## Usage

PLAY START is one switch for the whole instrument, set once on the SETTINGS page.

### Quick tutorial: start from the beginning every time

1. Press [PROJ], open MODWERK, then SETTINGS, and select PLAY START.
2. Choose ON with UP or DOWN and press YES. Press NO to go back.
3. Press [PLAY] to start, and [PLAY] again while it runs: it starts from step 1 instead of pausing. [STOP] still stops; set OFF to get stock [PLAY] back.

To restore stock play/pause, set PLAY START back to OFF, or leave the module out of the build.

### What changes in a stock flow

- **What changes and for whom.** While PLAY START is ON and the arranger is off, [PLAY] never pauses and never continues from a pause point (a [PLAY] that ends live recording stays stock). Everyone with the module in the build can turn that off in PROJ > MODWERK > SETTINGS.
- **Why.** A live global restart on the same key. It is one instrument-wide switch, so it lives on the base's SETTINGS page rather than a page of its own.
- **What you see and do differently.** With ON, a second [PLAY] restarts; [STOP] is the only pause/stop. With OFF, [PLAY] behaves as on stock.
- **Turning it off.** PROJ > MODWERK > SETTINGS → PLAY START → OFF, or omit the module. OFF is the default.
- **Neighbouring flows.** [REC] + [PLAY] is left to stock (and to Quant Live Rec if that module is also installed). [PLAY] while live recording and every [PLAY] in arranger mode stay stock. MIDI transport is not taken.

## Compatibility and limitations

- OS 1.40C. Tested on an MKII; MKI and MKII panel paths share this handler, but an MKI is not tested.
- Needs a base with the `ot_settings` table. It touches no PERSONALIZE table and no battery word, so it no longer conflicts with Mute Modes.
- Quant Live Rec can sit beside it: that module detours [PLAY] at `0x40061778`; this one detours `0x4006187c` and `0x4006188a`, both after the [REC]-held branch, on the pattern-mode branch only.
- MIDI START does not follow PLAY START. Not tested: pickup machines, chained patterns, an MKI panel. [REC] + [PLAY] with ON was reported working on 8 December 2026; [PLAY] while live recording and [PLAY] in arranger mode with this revision are still to test on a unit.

## Tests and measurements

See [TESTING.md](TESTING.md). On an MKII, OS 1.40C: the test procedure passed on the unit; at rest it costs 0 % of a frame, and a [PLAY] press takes at most 12 ms. The author reported OFF and ON, [STOP], [REC] + [PLAY], save and reload, Mute Modes beside it, and ON kept through a power cycle, a USB sync and an Undo.

## Authorship and licences

jonathanwardle1992-beep: behaviour, ColdFire source, settings record and documentation. MIT, [LICENSE](LICENSE). No firmware, stock code, built image or card is included.

## Screens and audio

![SETTINGS page listing PLAY START](media/ot-settings-list.png)

Open PROJ > MODWERK > SETTINGS.

![PLAY START options with ON selected](media/ot-play-start-options.png)

Turn PLAY START to ON.

Captured from the LCD of an MKII over USB. The module makes no sound of its own.
