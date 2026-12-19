# Track Mutes

Version: `0.2.1-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

A global panel setting: **T1-T8 mute and unmute (several at once); FUNC + a track button selects that track for editing.** Turn it on in PROJ > MODWERK > SETTINGS. The default, **OFF**, is stock (T selects, FUNC+T mutes), so installing the module changes nothing until you enable it.

**Experimental.** `0.2.1` has had one clean 20-minute trial on a MKII, then was kept on it and loaded after a power cycle. **Do not use `0.2.0` or older with TRACK MUTES ON:** FUNC+T wrote the track number over the current Part, which is likely behind freezes seen on one MKII. `0.2.1` selects through the stock function instead.

## Overview

On the stock OS, T1-T8 select the track for editing, and FUNC+T mutes or unmutes. With TRACK MUTES **ON**, a press of T1-T8 mutes or unmutes that track on the **current** page (audio tracks, or MIDI tracks after MIDI) — including holding several T keys together — and FUNC+T1-T8 selects it so the knobs and pages edit that track. Audio mutes and MIDI mutes stay separate. CUE+T is unchanged.

No effect slot and no extra project bytes. The choice is not a Part or project field, so a saved project reloads unchanged on stock firmware. The base keeps it through a power cycle.

## Controls

| Control | Default | Values |
|---|---|---|
| TRACK MUTES | OFF | OFF = stock T=select / FUNC+T=mute; ON = T=mute / FUNC+T=select |

No knob. It is one row in PROJ > MODWERK > SETTINGS.

## Usage

Set TRACK MUTES to ON when you want T1-T8 to mute and FUNC+T to select. Leave it OFF for stock T=select / FUNC+T=mute. The setting is global, not a Part or project field.

### Quick tutorial

1. Press [PROJ], open MODWERK, then SETTINGS, and scroll to TRACK MUTES.
2. Set it to ON and close the menu.
3. Press T1, or several T keys together: those tracks mute or unmute. Hold FUNC and press T3: track 3 is selected for editing. Hold FUNC and double-tap T3: browse and assign a sample on an audio track.

To restore stock T=select / FUNC+T=mute, set it to OFF, or remove the module.

### What changes in a stock flow

- **What changes and for whom.** While TRACK MUTES is ON, T1-T8 mute instead of selecting, and FUNC+T selects instead of muting. Everyone with the module installed can turn that off in SETTINGS.
- **Why.** Live mute on the track keys without holding FUNC. A new page would cost more presses than one setting.
- **What you see and do differently.** With it ON, tap a track button to mute; hold several to mute them together; hold FUNC and tap to edit that track; hold FUNC and double-tap T to browse and assign a sample on an audio track (with the audio editor open, that closes the editor, as on stock). With it OFF, the keys behave as on stock.
- **Turning it off.** PROJ > MODWERK > SETTINGS, TRACK MUTES, OFF, or remove the module. OFF is the default.
- **QUICK MUTE latches trig presses.** While TRACK MUTES is ON, trig keys pressed together in QUICK MUTE are gathered into one chord, so the tracks they name mute or unmute together, where stock acts on each press. With CUE or FUNC held, the trig keys behave as on stock. Set TRACK MUTES to OFF for stock QUICK MUTE.
- **FUNC+REC1/REC2 on the MIDI TRACKS page.** While TRACK MUTES is ON, FUNC+REC1 and FUNC+REC2 open the recorder buffers from the MIDI TRACKS page too; stock skips them there. On the audio tracks nothing changes. Set TRACK MUTES to OFF for stock.
- **Neighbouring flows.** CUE+T is left to stock. Play Modes, Track Solo and Pattern Mute cannot be chosen together with Track Mutes, because they act on the same track keys. Mute Modes and Play Start work beside it.

## Compatibility and limitations

- OS 1.40C and a Modwerk base with the SETTINGS page. `0.2.1` has run on one MKII; `ot_emu` is untested.
- **Conflicts with Play Modes** (`playmodes`), **Track Solo** (`track-solo`) **and Pattern Mute** (`pattern-mute`): they use the same track-key gestures.
- CUE+T is not taken. Audio-page mutes and MIDI-page mutes are independent. USB Keep and a power cycle passed on one MKII. Not tested: MKI panel, Undo, removal, `ot_emu`.
- Versions before `0.2.0` were card builds with a PERSONALIZE checkbox ([#931](https://github.com/repeat98/modwerk/pull/931)).

## Tests and measurements

See [TESTING.md](TESTING.md). Same-unit cards of `0.1.0`–`0.1.31` failed as listed there. The `0.1.32` card reported FUNC+T AED follow. `0.1.33` was not flashed. `0.2.1` has one clean hand trial, a Keep and a power cycle. Static ColdFire size/cycle bounds are in TESTING; they are not chip wall-clock.

## Authorship and licences

jonathanwardle1992-beep: behaviour, ColdFire source, settings row and documentation. MIT, [LICENSE](LICENSE). No firmware, stock code, built image or card is included.

## Screens and audio

No captures of the SETTINGS row yet. Photographs of the older PERSONALIZE checkbox are in [#931](https://github.com/repeat98/modwerk/pull/931). The module makes no sound of its own.
