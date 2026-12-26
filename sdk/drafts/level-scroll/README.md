# Level Scroll

Version 0.1.0-experimental · by @jonathanwardle1992-beep · a draft, not run on a unit yet.

## Overview

LEVEL scrolls most lists on the Octatrack, but not the pop-up action menus, such as the one YES opens in the sample editor's SLICE tab. There only UP and DOWN move the cursor. Level Scroll makes LEVEL work in those menus too.

## Controls

| Control | Behavior |
| --- | --- |
| LEVEL | While a pop-up action menu is open: moves the cursor, clockwise for down. It stops at the first and last row, and a long menu scrolls with it. |

UP, DOWN, YES and NO work as before. There is nothing to set.

## Usage

Open AED, press AMP for SLICE, then YES. Turn LEVEL to the row you want and press YES, or NO to close.

## Quick tutorial

1. Open AED, press AMP for SLICE, then YES to open the menu.
2. Turn LEVEL to move the cursor.
3. Press YES to choose or NO to close.

## Changes to stock

- **What changes, and for whom:** LEVEL moves the cursor in stock's pop-up action menus. Stock ignores LEVEL there. OS 1.40C opens this kind of menu from 13 places in its code; not all of them have been matched to a page yet.
- **Why:** LEVEL scrolls the file browser and other lists, so a hand on it expects the same here. A new gesture or page would be harder to find.
- **What stays stock:** every other knob, all keys, and FUNC held over the menu. Outside these menus LEVEL sets the track level as always. The module acts only when stock's own handler for LEVEL is empty.
- **How to turn it off:** remove the module. It has no setting.
- **Neighbouring flows checked:** none on a unit yet; see [TESTING.md](TESTING.md).

## Compatibility and limitations

- OS 1.40C and a Modwerk base over USB. It patches no stock code, stores nothing and needs no other module.
- It does not change menus that other modules draw themselves, such as the Threshold Slices popup.
- Not run on a unit yet.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jonathanwardle1992-beep, MIT. See [LICENSE](LICENSE).

## Screens and audio

None yet.
