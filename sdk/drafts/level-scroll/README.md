# Level Scroll

Version 0.1.3-experimental · by @jonathanwardle1992-beep · a draft. Tried by hand on one MKII.

## Overview

LEVEL scrolls most lists on the Octatrack, but not the pop-up action menus, such as the one YES opens in the sample editor's SLICE tab, nor the list on its FILE tab. There only UP and DOWN move the cursor. Level Scroll makes LEVEL work in both.

## Controls

| Control | Behavior |
| --- | --- |
| LEVEL | In a pop-up action menu, or on AED > FILE: moves the cursor, clockwise for down. It stops at the first and last row, and a long menu scrolls with it. |

UP, DOWN, YES and NO work as before. There is nothing to set.

## Usage

Open AED, press AMP for SLICE, then YES. Turn LEVEL to the row you want and press YES, or NO to close. On AED > FILE (FX2), turn LEVEL to the row and press YES.

## Quick tutorial

1. Open AED, press AMP for SLICE, then YES to open the menu.
2. Turn LEVEL to move the cursor.
3. Press YES to choose or NO to close.

## Changes to stock

- **What changes, and for whom:** LEVEL moves the cursor in stock's pop-up action menus and on AED's FILE page. Stock ignores LEVEL there. OS 1.40C opens this kind of menu from 13 places in its code: the menus of AED's TRIM, SLICE and EDIT tabs, with their view, slice-count, mix, preview, invert and combine lists; the slot choice after SAVE AND ASSIGN SAMPLE; the menu to edit or save a recording; RANDOMIZE and INVERT; and RENAME and DELETE. LEVEL works in all of them, by reading the code; only the SLICE menu has been tried.
- **Why:** LEVEL scrolls the file browser and other lists, so a hand on it expects the same here. A new gesture or page would be harder to find.
- **What stays stock:** every other knob, all keys, and FUNC held over the menu. LEVEL is unchanged everywhere else, including AED > ATTR, where it changes values. The module acts only where UP would move that list and stock's LEVEL does nothing.
- **How to turn it off:** remove the module. It has no setting.
- **Neighbouring flows checked:** the pop-up menu and FILE on a MKII, by hand; see [TESTING.md](TESTING.md).

## Compatibility and limitations

- OS 1.40C and a Modwerk base over USB. It patches no stock code, stores nothing and needs no other module.
- It does not change menus that other modules draw themselves, such as the Threshold Slices popup.
- Stock redraws AED pages about 15 times a second. LEVEL redraws FILE at once, up to about 60 times a second. UP and DOWN there keep stock's pace.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jonathanwardle1992-beep, MIT. See [LICENSE](LICENSE).

## Screens and audio

None. The module draws nothing of its own and makes no sound: LEVEL moves the cursor stock already shows.
