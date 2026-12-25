# Kits

255 Kits per project: each pattern plays its own.

## Overview

On a stock Octatrack each bank has four Parts, and a pattern can only play one of its own bank's four. Kits keeps a library of 255 Kits per project instead. A Kit is a saved Part with a name: machines, sample slots, effects, track and MIDI settings, LFOs and the LFO designer shapes, and the 16 scenes. Each pattern plays the Kit assigned to it, whatever its bank.

The stock Part engine still does the playing. Before a pattern plays, Kits copies its Kit into one of the bank's four Part slots that nothing is using and points the pattern at that slot. When all four hold unsaved edits, the edits of one are put aside in a pool and come back when its Kit plays again. The pool is kept with the project, as stock keeps unsaved Parts.

A Kit holds what a Part holds, and no more. Samples are referred to by slot number, so Kits belong to one project. The pattern keeps its trigs, locks, lengths and scale, and the project keeps its tempo, arrangements and recorders.

## Controls

| Keys | MKII | MKI |
|---|---|---|
| The Kit list (YES loads a Kit) | PART | FUNC+MIDI |
| The Part Edit window: SAVE KIT, SAVE AS NEW, DUPLICATE KIT, RELOAD KIT, RENAME KIT | FUNC+PART (Kits' rows in PART's place) | FUNC+BANK in the Kit list |
| Reload the pattern's Kit as saved (KIT RELOADED) | FUNC+CUE | FUNC+CUE |
| After a pattern paste: the pasted pattern plays a copy of its Kit in the next empty Kit | PART while STOP is still held | FUNC+MIDI while STOP is still held |
| Save the Kit, copy it and the pattern to the next empty ones and play the copy | PTN+FUNC+RIGHT | PTN+FUNC+RIGHT |
| Copy, paste or clear another pattern of the current bank (the same paste or clear again, with no other copy, paste or clear between: undo) | hold PTN, FUNC and its TRIG; REC, STOP or PLAY | the same |

In the Kit list:

- UP, DOWN and the LEVEL encoder move the cursor.
- CUE+LEFT moves the Kit under the cursor up one row, CUE+RIGHT down one row; the cursor goes with it.
- FUNC+REC copies the Kit under the cursor, FUNC+STOP pastes onto it, FUNC+PLAY clears it. The same paste or clear again on the same Kit undoes it.
- On the MKI, FUNC+BANK opens the Part Edit window; in the Kit name editor it cancels.

## Usage

- **Patterns of one bank that share a Kit play the same edits**, saved or not, as patterns sharing a stock Part do. Patterns in different banks each play their own copy until SAVE KIT.
- **Save shared edits first.** If two patterns share a Kit, use SAVE KIT on the pattern you edited before loading a different Kit on either pattern. Otherwise the first pattern can lose its unsaved sound.
- **The Kit list** lists the 255 Kits: `NNN name`, a `*` after a Kit no pattern plays, `NNN ---` for an empty one. It opens on the current Kit. YES on a Kit: the current pattern plays it, at once.
- **SAVE KIT** saves the current Part into the Kit its slot holds, at once, as stock's Part SAVE (`KIT SAVED`). With no Kit there it works as SAVE AS NEW.
- **SAVE AS NEW** opens the name editor on the current Kit's name (`NEW KIT` without one), as stock's SAVE AS NEW does for a project. Confirming saves the current Part into the first empty Kit, and the pattern plays it. `NO EMPTY KIT` when all 255 hold a Part.
- **DUPLICATE KIT** copies the current Part, unsaved edits included, as a stock Part copy does, into a new Kit right after the current one, under the same name (`KIT DUPLICATED`). The Kits after it, up to the first empty one, move one row down. The pattern keeps playing its own Kit, and its edits stay unsaved there. Assign the copy to another pattern from the Kit list. `NO EMPTY KIT`, and nothing changes, when no Kit after the current one is empty.
- **RELOAD KIT** brings the pattern's Kit back as saved (as FUNC+CUE). **RENAME KIT** renames it, and the Part while its slot holds that Kit.
- **UNDO KIT**, the last action, goes back to the Kit this pattern had before its last load, as that Kit was saved. Again: back to the one it undid. Each pattern has its own undo, until another project is loaded, another pattern is pasted there or the unit is switched off. With nothing to undo, or that Kit cleared, the row is not shown.
- **Moving a Kit** (CUE+LEFT/RIGHT) swaps it with its neighbour, empty or not, so the Kits of neighbouring patterns can sit together. Kit numbers change, but everything that names a Kit follows it: the patterns, the Part slots (and their battery-RAM copy), the set-aside edits, UNDO KIT and the clipboards. Every pattern keeps playing the same Kit.
- The status line shows the current pattern's Kit as `NNN name`, or `NNN ---` when it has none.
- Part Save and SAVE ALL also update the Kits in the slots they save. Copying and pasting a pattern carries its Kit.
- A project without Kits is migrated the first time Kits reads it: each of the 64 Parts becomes a Kit (bank × 4 + Part) and its patterns keep playing it. A project with Em's Octakit files (kits3a.work, kits3b.work) and no kits.work is imported from them; her files stay on the card.
- Kits are saved in kits.work in the project folder (written beside the bank files whenever stock writes them: SAVE, SYNC TO CARD, CHANGE) and in kits.strd with SAVE PROJECT. RELOAD PROJECT brings back kits.strd. Which Kit each slot and each pattern holds also survives a power cycle.
- Unsaved edits put aside in the pool are saved in kitsedit.work beside kits.work (406 KB) and in kitsedit.strd with SAVE PROJECT, so they come back after a project load or a power cycle, and RELOAD PROJECT brings back the saved ones. A project saved before Kits 0.1.2 has no kitsedit.strd: RELOAD PROJECT then empties the pool.
- A saved, new, renamed, moved, pasted or cleared Kit, and an edit put aside in the pool, reach the card by themselves: once the sequencer is stopped, no list or message is open and no key or knob was touched for 5 seconds, Kits writes only what changed since kits.work was last written, with no message and no SYNC TO CARD. Loading a Kit or changing pattern writes nothing.
- These changes go to kitslog1.work and kitslog2.work in turn, beside kits.work. The next SAVE or SYNC TO CARD writes kits.work whole and the logs no longer count. Copy a project with all of its files.
- Before those 5 seconds, or while playing, the change is not on the card yet: a power-off then loses the last changes, but every pattern keeps the Kit it had, also after a move or DUPLICATE KIT. SYNC TO CARD or SAVE writes at once.
- When the card refuses a Kits file, KITS NOT SAVED opens once the sequencer is stopped, with the instrument's own reason, such as CARD FULL. YES or NO closes it. The Kits stay in the instrument until it is switched off or another project is loaded: make room on the card, then use PROJECT > SAVE, or change a Kit again.

### What changes in a stock flow

- PART (MKI: FUNC+MIDI) opens the Kit list instead of stock's Part window. FUNC+PART (MKI: FUNC+BANK in the Kit list, as stock's FUNC+BANK in its Part window opens the same window) opens the base's Part Edit window with KITS in PART's place: SAVE KIT, SAVE AS NEW, DUPLICATE KIT, RELOAD KIT, RENAME KIT and, when there is a load to undo, UNDO KIT. Stock's RENAME, RELOAD, SAVE and SAVE ALL act on the slot a Kit plays from, so they are left out while Kits is on. With another module's row there too, the window has two columns, KITS first under where PART was; with Kits' row alone it is drawn as stock's popup.
- FUNC+CUE reloads the pattern's Kit from the library even when stock would see no change.
- CUE+LEFT and CUE+RIGHT move Kits in the Kit list; everywhere else they are stock's.
- A pattern's Part byte is rewritten when its Kit is put into another slot. Removing Kits leaves each pattern playing the slot Kits last gave it.

### When you press PART at startup

The base can show **MODULES LOADED** while Kits is still starting. PART (MKI FUNC+MIDI) and MKII FUNC+PART tell you what is happening.

- **KITS WAITING** means the base has yet to offer sample memory. Stop playback and let startup finish.
- **KITS LOADING** means Kits is reading the project. Give it a moment, then press the same keys again. There is no menu to close with NO.
- **KITS NO RAM** means the sample pool could not lend 331 pages. Stock Parts are available. On base 0.8.11 or newer, switch the unit off and on: the base sets the memory aside at power-up, before the project's samples load. On an older base, free sample memory first.
- **KITS FILE ERROR** means Kits refused `kits.work`. The project plays its stock Parts. Back up the entire project folder before saving, reloading or syncing. Check the library on a copy or restore a known good backup.

## Quick tutorial

1. Install Kits into a project and press PART (MKI: FUNC+MIDI). The list shows the project's Parts as Kits 001 to 064.
2. Change a sound on the current track, press FUNC+PART (MKI: FUNC+MIDI, then FUNC+BANK), choose SAVE AS NEW, change the name and confirm: `KIT SAVED`, and the status line shows the new Kit.
3. Select another pattern, open the Kit list, choose the Kit you saved and press YES: that pattern now plays it. Switch between the two patterns while playing; each plays its own Kit.
4. In the Kit list, hold CUE and press LEFT or RIGHT to move a Kit next to the Kits of its neighbouring patterns.

## Compatibility and limitations

- During a USB trial, PART shows KITS WAITING and stock Part switching is unavailable. Kits starts after Keep. Rolling back restores the previous controls.

- OS 1.40C on the Modwerk base with the sample-memory loan (`ot_sample_memory`), installed over USB. Card firmware cannot include it.
- Kits borrows 331 pages of sample memory (2,033,664 bytes) while it is installed: about 23 s less of 16-bit mono sample time (11.5 s of stereo). When the sample pool cannot spare them, PART reports KITS NO RAM and opens stock Parts.
- Needs Modwerk base 0.8 or newer (the Part Edit menu's record version that leaves PART out, `ot_part_menu`).
- While Kits is on, stock's Part Edit rows (RENAME, RELOAD, SAVE, SAVE ALL) are not in FUNC+PART: use KITS' actions. While Kits is off (no sample memory) its row is left out and the window is stock's.
- FUNC+YES in the Kit list does what stock or Temp Save does elsewhere (octabam's FUNC+YES quick save is not here: SAVE KIT in the Part Edit window saves at once).
- A Kit carries no MIDI scene locks. MIDI Scenes keeps its locks with the Part slot, so they stay with the slot when a Kit is copied into it. A kits.work written by an octabam image with MIDI SCENES (version 2) is not read.
- Kits leaves a damaged or incompatible kits.work untouched. A missing file starts an import or creates Kits from stock Parts. Keep the original file with your backup. RELOAD PROJECT checks kits.strd first: when it is damaged, your current Kits stay as they are and `KITS FILE ERROR` shows. It also ends UNDO KIT and the list's undo.
- Keep Kits installed while you save, reload or copy a project that uses it: without it, kits.work and kitsedit.work are not saved or reloaded with the project. If you edit Parts without Kits and install it again, it reads the older kits.work.
- The first time Kits reads a project without kits.work, it writes one (1.6 MB), also when you install it into a running project.
- The arranger and pattern changes made from the sequencer's tick play the Kit already in the slot. PTN+FUNC+TRIG works on the current bank only, and its clear clears the audio tracks' trigs and locks, not the MIDI tracks'.
- Close the Kit list and the name editor before you remove Kits.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Em ([emuyia](https://github.com/emuyia)) designed Kits on the Octatrack in [Octakit](https://github.com/emuyia/ems-octakit) (MIT, Copyright (c) 2026 June Kiff): Kits per project, LOAD KIT and SAVE KIT on PART and FUNC+PART with its key map, the list copy, paste, clear and undo, the pattern clipboard carrying the Kit, the `NNN name` status line and the pool that keeps a slot's edits. bkkbrls-del ([bkkbrls-del](https://github.com/bkkbrls-del)) found and fixed the slot cases the edit pool and the unassigned-pattern rule cover. Sam Banks wrote this implementation in octabam (modules/kits, MIT); none of Octakit's code is in it. Modwerk ported it to the base's hooks (16 November 2026). See [LICENSE](LICENSE).

## Screens and audio

![The status line names the Kit the pattern plays](media/ot-status-kit.png)

With Kits installed the status line names the pattern's Kit: here 013 ONE.

![PART opens the Kit list](media/ot-load-kit.png)

PART opens the Kit list with the project's Kits. YES on one makes the current pattern play it.

![FUNC + PART opens the Part Edit window with Kits' actions](media/ot-part-edit-kits.png)

FUNC + PART opens the Part Edit window with Kits' actions in PART's place; UNDO KIT shows once the pattern has a previous Kit.

Captured in the emulator with the MKII panel (media/capture.json). No audio: Kits changes what the Parts hold, not how they sound.
