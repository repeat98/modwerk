# MIDI Velocity LFO

A Digitakt mk1 MIDI effect by **grav**, version **0.1.0-experimental**, for OS **1.54**.

## Overview

Give an external synth or drum machine a moving velocity pattern with the Digitakt's MIDI LFO. **VEL REL** scales the velocities already in your sequence; **VEL ABS** replaces them with the LFO's movement. Both use the stock waveform, depth and timing controls.

## Controls

| Control | What it does |
| --- | --- |
| DEST: VEL REL | Scale each trig's velocity. Neutral modulation leaves it unchanged; the LFO can scale it from 0 to 200 percent, clamped to 1–127. |
| DEST: VEL ABS | Set velocity from the LFO instead of the trig. Neutral modulation gives 64; movement raises or lowers it, clamped to 1–127. |
| DEP | Set the amount and polarity of modulation. At zero, VEL REL keeps the trig velocity and VEL ABS gives 64. |
| SPD / MULT / FADE / WAVE / PHAS / MODE | Shape the movement with the existing MIDI LFO controls. |
| TRIG: LFO.T | Allow sequencer trigs to trigger the LFO. MODE on the LFO page determines its response; LFO.T is not a general LFO on/off switch. |

VEL REL and VEL ABS follow CC8 Value in the destination list. Selecting another destination bypasses velocity modulation. The default destination and all existing LFO controls are unchanged.

## Usage

Try this with a repeating MIDI phrase and a receiving sound that responds to velocity.

### Make a moving velocity phrase

1. Hold TRK and press trig 9–16 to select MIDI track A–H. Match its MIDI channel to your receiving instrument and use a sound that responds to velocity.
2. On TRIG, set H — LFO.T to ON so sequencer notes can trigger the LFO. Enter a repeating note pattern with the same velocity on each trig.
3. Press LFO. Push D to open DEST, turn D to VEL REL after CC8 Value, then push D to close.
4. Choose a triangle waveform and FRE mode. Start playback, raise DEP from zero and adjust SPD to hear the phrase grow louder and softer.
5. Try VEL ABS to replace the trig velocities. At zero depth, VEL REL keeps your trig velocities and VEL ABS gives 64.
6. Select NONE to bypass velocity modulation and restore your sequence's own velocities. Press STOP to end playback.

**Depth changes the level but nothing moves over time?** Check **TRIG → H → LFO.T**, especially after Stop/Play. Set it to ON, then check the waveform, speed, depth and MODE on the LFO page.

## Compatibility and limitations

- Digitakt mk1, OS 1.54 only. Works independently of MIDI Expression, MIDI Retrig or any other module.
- VEL REL keeps the dynamics of your velocity locks; VEL ABS replaces the resolved trig velocity. Sounding velocities stay between 1 and 127; note-offs are unchanged.
- MIDI channels and output routing remain the instrument's own. This module adds no MIDI messages or input-processing controls.
- Opening a saved project in stock OS 1.54 without the module resets these two destinations to NONE. Choose the destination again after reinstalling the module.
- The MIDI LFO destination adapters are owned by this module while it is the only module extending that list. A second destination-adding module needs a shared core hook first, not another patch at the same sites.

## Tests and measurements

See [TESTING.md](TESTING.md) for the exact builds, test commands, emulator results and outstanding qualification work. Software and emulator checks do not establish hardware sound, timing or persistence.

## Authorship and licences

Original implementation by **grav**, under **GPL-3.0-or-later**, with the complete licence in [LICENSE](LICENSE). Built using Modwerk's documented module interface and local OS 1.54 analysis. Firmware bytes, stock code and tables, dumps and complete images are not included.

## Screens and audio

These are unmodified emulator LCD captures from the browser-built OS 1.54 image; they show the controls, not audible output or hardware qualification.

![MIDI A TRIG page with LFO Trig=ON and the LFO.T switch enabled.](media/lfo-trigger.png)

On MIDI TRIG, turn H to set LFO.T ON so sequencer notes can trigger the LFO.

![MIDI A LFO destination chooser with VEL REL highlighted and VEL ABS directly below.](media/velocity-chooser.png)

Push D on the LFO page, select VEL REL after CC8 Value, then push D to close.

![MIDI A LFO page showing the two-row VEL REL destination label and positive depth.](media/velocity-relative.png)

With VEL REL selected, raise DEP to scale your trig velocities; try a stronger depth while the phrase plays.

![MIDI A LFO page showing the two-row VEL ABS destination label.](media/velocity-absolute.png)

Choose VEL ABS to replace the trig velocities; at zero depth, every note has velocity 64.

![MIDI A LFO page with the destination cleared to dashes.](media/velocity-bypass.png)

Select NONE with D to restore the sequence's own velocities; press STOP when you finish.

The thumbnail is an original conceptual signal diagram, not an instrument screen or measured output. See [capture provenance](media/capture.json), [capture rights](media/LICENSE.md) and [TESTING.md](TESTING.md). No audio preview is included.
