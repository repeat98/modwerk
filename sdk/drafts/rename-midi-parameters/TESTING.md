# Rename MIDI Parameters testing

## On a computer

`python3 -B verify.py`, 23 December 2026: 86 of 86 checks pass. It compiles the module's logic for the host and simulates keys, pages, stock's name editor and the project folder. It does not prove the stock addresses, the screen or a unit.

## On the unit

`0.1.0-experimental`, 22 December 2026, Octatrack MKI, OS 1.40C, base `34f819c1`, beside 25 other modules. Tried by GnocchiBalboa and reported as working:

| What | Package |
| --- | --- |
| CUE + click opens the editor, YES renames the knob | `b9a0ae01` |
| SAVE PROJECT, a changed name, RELOAD PROJECT: the saved name comes back | `b9a0ae01` |
| A project never opened before shows CC1 to CC10 | `745f4a0a` |
| A name is still there after a power cycle without SAVE PROJECT | `745f4a0a` |
| SAVE TO NEW takes the names along | `745f4a0a` |
| The sequencer keeps running while a name is given | `745f4a0a` |
| COPY MIDI TRACK and PASTE MIDI TRACK take the names along | `a2999a0d` |

Read over USB: a two-minute trial of `ba4c5872` logged no crash, stall, freeze or skipped track; `745f4a0a` was saved to the card with the set.

Every package here is a build of `0.1.0-experimental`; the code in this folder builds `740d3103`.

Found on the unit and fixed: a click did nothing while a recorder held the base's card gate shut (`ba4c5872`); names went into every project opened afterwards (`b9a0ae01`, `6454b28b`).

`8909f9d9` (`a2999a0d` without its debug readout), 23 December 2026: CUE + click did nothing on MIDI CONTROL 2, while the names showed. Stock keeps the record of the last SETUP it opened after it is closed, and the module took clicks for three of the eight only. `740d3103` asks whether that window is open. On the unit the same day: renaming, renaming after another page's SETUP was opened and closed, and SAVE then RELOAD PROJECT all worked (reported by GnocchiBalboa).

Not tested: UNDO MIDI TRACK with names (not reported separately); NO and an empty name; FUNC + click and CUE afterwards; a new project; leaving USB DISK MODE; an MKII.

## Stock flows

Not tested.

## Performance

Not measured. No audio or per-frame work: one lookup per knob when a MIDI CONTROL page is drawn.
