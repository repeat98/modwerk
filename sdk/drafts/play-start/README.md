# Play Start

Unlisted development draft under `sdk/drafts/play-start`; not a published or
installable Modwerk module. Source is preserved while the qualification work
in TESTING.md remains pending. Draft release notes are in CHANGELOG.json.

Version: `0.2.0-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

A global sequencer setting: **[PLAY] always starts from the beginning and never pauses.** Turn it on or off in PROJ > MODWERK > SETTINGS. Default **OFF** is stock play/pause, so installing the module changes nothing until you enable it.

**Experimental.** Source is written against original OS 1.40C guards. It has not been run on a unit or in the emulator yet.

## Overview

On the stock OS, [PLAY] starts, pauses, or continues. With PLAY START **ON**, a press of [PLAY] that would have paused or continued instead starts the sequencer from the beginning of the current pattern. [STOP] is still [STOP]. MIDI START / CONTINUE / STOP are unchanged (they do not go through the panel [PLAY] handler). [REC] + [PLAY] still starts live recording.

No effect slot and no extra project bytes. The setting is one row on the base's PROJ > MODWERK > SETTINGS page (the `ot_settings` table): the base keeps the choice through a power cycle and a module update, and it is not a Part or project field, so a saved project reloads unchanged on stock firmware.

## Controls

| Control | Default | Values |
|---|---|---|
| PLAY START | OFF | OFF = stock play/pause; ON = [PLAY] always starts from the beginning |

No knob. On the SETTINGS page, UP/DOWN browse OFF and ON and YES takes the highlighted one.

## Usage

### Quick tutorial: start from the beginning every time

1. Press [PROJ], open MODWERK, then SETTINGS, and select PLAY START.
2. Choose ON with UP/DOWN and press YES. Press NO to go back.
3. Press [STOP], then [PLAY]: the sequencer starts. Press [PLAY] again while it runs: it starts from the beginning instead of pausing. [STOP] still stops.

To restore stock play/pause, set PLAY START back to OFF, or leave the module out of the build.

### What changes in a stock flow

- **What changes and for whom.** While PLAY START is ON, [PLAY] never pauses and never continues from a pause point. Everyone with the module in the build can turn that off in PROJ > MODWERK > SETTINGS.
- **Why.** A live global restart on the same key. It is one instrument-wide switch, so it lives on the base's SETTINGS page rather than a page of its own.
- **What you see and do differently.** With ON, a second [PLAY] restarts; [STOP] is the only pause/stop. With OFF, [PLAY] behaves as on stock.
- **Turning it off.** PROJ > MODWERK > SETTINGS → PLAY START → OFF, or omit the module. OFF is the default.
- **Neighbouring flows.** [REC] + [PLAY] is left to stock (and to Quant Live Rec if that module is also installed). MIDI transport is not taken.

## Compatibility and limitations

- OS 1.40C, MKI and MKII panel paths share this handler. Hardware: not tested.
- Needs a base with the `ot_settings` table. It touches no PERSONALIZE table and no battery word, so it no longer conflicts with Mute Modes.
- Quant Live Rec can sit beside it: that module detours [PLAY] at `0x40061778`; this one detours `0x40061822`, `0x40061848`, `0x4006187c` and `0x4006188a`, all after the [REC]-held branch.
- MIDI START does not follow PLAY START. Not tested: pickup machines, chained patterns, live recording while PLAY START is ON, an MKI panel, USB Keep/Undo.

## Tests and measurements

See [TESTING.md](TESTING.md). No emulator or hardware results yet.

## Authorship and licences

jonathanwardle1992-beep: behaviour, ColdFire source, settings record and documentation. MIT, [LICENSE](LICENSE). No firmware, stock code, built image or card is included.

## Screens and audio

Captures of PROJ > MODWERK > SETTINGS > PLAY START are not made yet. They must be real black-and-white LCD pixels (emulator framebuffer or hardware). The module makes no sound of its own.
