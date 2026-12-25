# Improved Machine Browser

An Analog Rytm MKII mod by Nathaniel Pavel (@npp1993). Version 0.2.0-experimental, OS 1.74 with core-ar2 0.7.

## Overview

Browse the machine list without changing the track's sound, and jump between its sections. On stock, every machine the list's outline passes loads at once: the voice and the SRC page change while you scroll, and NO puts the old sound back. Here:

- **UP**, **DOWN** and the knobs **A-H** move the outline only. The header asks Confirm? Y/N, as on stock, but the track keeps its machine and its SRC page.
- **FUNC + DOWN** jumps to the first machine of the next section: the list's own groups, drawn with a dotted line and an icon between them (BD, SY, SD, UT and so on).
- **FUNC + UP** jumps to the first machine of the current section, or of the section above when the outline is already there.
- **YES** loads the outlined machine, and stock confirms and closes the list.
- **FUNC + YES** loads the outlined machine and leaves the list open: play it, move on, load the next.
- **NO** closes the list and changes nothing: the track keeps the machine it has, the one FUNC + YES loaded last included.

Stock has no section jump: FUNC + UP or DOWN moves one machine, as UP or DOWN alone does. Its FUNC + YES does what YES does.

## Controls

| Gesture | What it does |
| --- | --- |
| SRC pressed twice, or FUNC + SRC | Opens the machine list, as on stock. |
| UP / DOWN | Outline one machine up or down. Nothing loads. Held, it repeats. |
| Any knob A-H | Outline one machine per detent, right for down, left for up. |
| FUNC + DOWN | First machine of the next section. In the last section it stays. |
| FUNC + UP | First machine of this section; pressed there, the first of the section above. |
| FUNC + knob A-H | As FUNC + DOWN (right) or FUNC + UP (left). |
| YES | Loads the outlined machine; stock shows Confirmed! and closes the list. |
| FUNC + YES | Loads the outlined machine and leaves the list open: Confirmed! shows, and the machine's row is the filled one. It loads as YES goes down. |
| NO | Closes the list; the track keeps the machine it has. The page keys (TRIG, SRC, SMPL, FLTR, AMP, LFO) and selecting another track close it the same way, as on stock. |

There are no settings, no pages, and nothing is saved.

## Usage

Open the list, find the machine with the arrows or a knob, using FUNC to skip whole sections, and press YES. To compare a few machines by ear, load one with FUNC + YES, play the track's pad or let the pattern run, move the outline and load the next. YES or NO closes the list when you have the one you want: YES loads the outlined machine first, NO keeps the last one loaded.

Every load sets the machine's SRC knobs to their defaults, as on stock. NO does not bring back the machine or the knobs from before a FUNC + YES; reload the kit for that.

FUNC + YES loads nothing, shows no Confirmed! and leaves the list as it was in two cases: a kit load or a program change gave the track another machine while the list was open, or the track sends its parameters to MIDI only. In that last case the machine change goes out over MIDI, as on stock, the track keeps its own machine, and NO sends the track's own machine again.

### Quick tutorial

1. Press SRC twice to open the machine list on the BD track.
2. Press DOWN a few times: the outline moves and the header asks Confirm? Y/N, but the BD keeps its machine and its SRC page.
3. Press FUNC + DOWN: the outline jumps to SY DUAL VCO, the first machine of the next section. FUNC + UP goes back to the top of the BD section.
4. Press YES: the outlined machine loads and the list closes. Open it again, scroll and press NO: nothing changed.
5. Open it again, outline a machine and press FUNC + YES: it loads, its row fills and the list stays. Tap the pad, move on and press FUNC + YES again; NO closes the list and keeps the last one.

## Changes to stock flows

| Change | For whom | Why | Neighbouring flows |
| --- | --- | --- | --- |
| In the machine list, UP, DOWN and the knobs A-H no longer load the machine they reach; YES does. Tapping the track's pad there plays the machine the track has, not the outlined one. | Anyone with the module installed; leave it out of the set to have stock's list. | The purpose of the module: scrolling past machines changed the sound being played, which stock only undoes with NO. A preview on the pad was considered and left out at the author's choice, so nothing loads before YES or FUNC + YES. | The pads and the SRC page's own UP, DOWN and knobs stay stock's; FUNC + YES and NO: the next two rows. Checked in rytm-emu: NO after scrolling leaves the machine; YES with the outline on the loaded machine only confirms. |
| FUNC + YES in the machine list loads the outlined machine and leaves the list open, instead of closing it as YES does. | The same. | Comparing machines by ear took opening the list again after every load. Stock's FUNC + YES there does the same as YES, so the gesture was free. | YES alone. Temp Save's FUNC + YES (save pattern and kit) works on the main screen and the sound pages; while the list is open the list has it, and had it before. The sample lists' FUNC + YES preview stays stock's. |
| NO, the other page keys and a change of track no longer write back the SRC knobs as they were when the list opened. | The same. | Stock writes them back because it loads while you scroll. Nothing loads here before YES or FUNC + YES, and after FUNC + YES the write would undo a load the musician asked for; a knob turned over MIDI while the list was open was undone too. | If a kit load or a program change gives the track another machine while the list is open, NO still does what stock's does. |
| FUNC + UP and FUNC + DOWN in the machine list jump between sections instead of moving one machine. | The same. | Stock's FUNC + UP or DOWN there does the same as UP or DOWN, so the gesture was free; the Sound browser's FUNC + UP or DOWN scrolls faster, which a section jump matches. | FUNC + SRC (opening the list) and FUNC with the other keys stay stock's. |

## Compatibility and limitations

It subscribes to the core's `ev_key` and `ev_enc` and acts only while the machine list is the screen on top (popups above it pass these keys on, as on stock). It patches no stock code and needs nothing else from the base. Claims `ui:UP and DOWN in the machine list`, `ui:FUNC + UP and FUNC + DOWN in the machine list`, `ui:knobs A-H in the machine list`, `ui:YES in the machine list` and `ui:FUNC + YES in the machine list`.

The outline moves through stock's own routine, and YES and FUNC + YES load with the same call stock's step makes, so a machine loads exactly as it does on stock, its MIDI out included. The sections are the list's own dotted lines. On the Modwerk base, whose machine list sections file a mod machine under its section, a mod machine is reached with the others of its section; on a build without them it sits above BD. A track's list ends with machines for other tracks' voices and those all tracks share (UT, DISABLE); each of their sections is a jump stop too.

## Tests and measurements

0.2.0 ran on the author's Analog Rytm MKII, loaded to RAM and driven by the author's test rig: alone on this repository's development base, and in a private set of 45 modules. In rytm-emu on OS 1.74 it ran alone and beside Dice Lock, Quick Mod Assign and Temp Save ([TESTING.md](TESTING.md)). Memory: 1,524 bytes in the shared mod area on the published plain base, 1 of them state (YES held). Load: UI only, on key and knob events while the machine list is open; nothing runs in the audio path.

## Authorship and licences

Original code by Nathaniel Pavel (@npp1993), GPL-3.0-or-later ([LICENSE](LICENSE)). The OS 1.74 addresses were read by the author from their own stock firmware; the build carries addresses only, no stock bytes. No Elektron firmware is included.

## Screens and audio

Screenshots are rytm-emu captures of build BP02 ([media/capture.json](media/capture.json)). No audio preview.

![The outline on BD SHARP while BD PLASTIC stays loaded](media/browse.png) ![FUNC + DOWN: the outline on SY DUAL VCO, past the dotted line](media/section-jump.png)

![FUNC + YES: SY DUAL VCO loaded, the list still open](media/load-stay.png) ![YES: Confirmed! and BD SILKY's SRC page](media/confirmed.png)
