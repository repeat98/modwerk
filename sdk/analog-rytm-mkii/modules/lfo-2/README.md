# LFO 2

An Analog Rytm MKII mod by Sebastian Nickels (@sn1c). Version 0.1.0-experimental, for OS 1.74 with core-ar2 0.7. Tested in rytm-emu against stock OS 1.74; not yet run on a unit.

## Overview

Stock has one LFO per track. LFO 2 gives every track a second one, the FX track included, with all of stock's LFO settings and its destination list. It is stock's own LFO routine run a second time each audio block on LFO 2's settings, so it moves and sounds exactly as LFO 1 does with the same settings.

## Controls

The LFO key now steps between two pages, LFO 1 (stock's LFO, retitled) and LFO 2, on the voice tracks and on the FX track.

| Control | Action |
| --- | --- |
| LFO key | LFO 1, then LFO 2, then LFO 1 again. |
| Knobs A to H on LFO 2's page | SPD, MUL, FAD, DST, WAV, SPH, MOD and DEP, with stock's ranges, steps and FUNC jumps. Default: stock's LFO defaults with DEP 0. |
| DST | Opens stock's destination list on LFO 2's destination. YES sets it, NO keeps it. |
| [LFO]+NO on LFO 2's page | Reloads LFO 2's settings from the saved kit; LFO 1 is left as it is. |

A voice track's LFO 2 is saved with its sound, the FX track's with the kit.

## Usage

Press LFO twice, choose a destination and turn DEP up, as on LFO 1. LFO 1 keeps its own settings, so both can run at once on different destinations, or on the same one.

### Quick tutorial

1. Press LFO: the page reads LFO 1, stock's LFO. Press LFO again: LFO 2.
2. Turn DST on LFO 2's page, scroll the list to a destination and press YES.
3. Turn DEP: LFO 2 moves that destination. Set SPD, WAV and MOD as on LFO 1.
4. Press LFO: LFO 1's page shows its own settings, untouched.

## How it works

Stock runs its LFO once per audio block from the audio interrupt (`lfo_block`, `0x4009e7fc`). It reads each track's LFO settings from fixed RAM, keeps each track's LFO state in fixed RAM and adds its output to the destination's live value. LFO 2 calls that same routine once more, just before stock's call: it puts LFO 2's settings where LFO 1's are, exchanges LFO 2's state and random generator with stock's, runs the routine, and puts everything back. The routine is called by address; no stock code is copied.

On LFO 2's page the module answers stock's LFO parameters from LFO 2's settings, so stock draws, scales and steps its knobs as on LFO 1's page. Seven stock call sites are hooked: the LFO call, the destination list's read and write, the FX track's parameter read, the lock edit (LFO 2 takes no locks), the page's knob value and the page reload.

Storage: 53 bits of each sound for the voice tracks and 53 bits of the kit for the FX track. Each setting is kept as its difference from stock's default, so a sound saved without LFO 2 loads with LFO 2 at stock's defaults and DEP 0.

## Compatibility and limitations

- OS 1.74 only.
- LFO 2's settings take no parameter locks: a turn on LFO 2's page with a trig held changes nothing.
- No scene or performance locks, and no MIDI CC in or out.
- Sounds and projects saved by builds with another storage layout load LFO 2 at its defaults (DEP 0).
- Cannot be installed with LFO RND: both hook the LFO call and the destination list's read and write.
- Uses 53 of the sound's 56 storage bits beside the voices base: a set whose other modules need more than 3 bits of each sound will not link.

## Tests and measurements

In rytm-emu against stock OS 1.74, on the local builds before 0.1.0, whose pages and storage 0.1.0 keeps: the two pages on voice tracks and the FX track; LFO 2's settings, destination list and page reload; locks refused on LFO 2's page; saving through power-off; kit loads, sound loads and sound locks switching LFO 2; every FX destination. Those builds ran their own copy of stock's LFO routine; 0.1.0 calls stock's routine instead, and was compared with them: the same BD hits with LFO 2 on BD LEV, to within the two images' timing noise; LFO 1 unchanged against the base alone; stock's random generator left as it was. The FX track was not re-measured on 0.1.0. See [TESTING.md](TESTING.md).

## Screens and audio

![LFO 2's page: stock's eight LFO knobs](media/lfo2-page.png)

Press LFO twice: LFO 2's page, at stock's defaults.

![DST's list open on LFO 2's page](media/dst-list.png)

Turn DST: stock's destination list opens for LFO 2.

![LFO 1's page after LFO 2 was set: DST none, DEP centred](media/lfo1-kept.png)

After YES on BD LEV and DEP turned up on LFO 2, LFO 1 still has no destination.

![LFO 2's page again: DST LEV, DEP up](media/lfo2-set.png)

Press LFO again: LFO 2 kept its settings.

Captured in rytm-emu ([capture record](media/capture.json)); no audio recording.

## Authorship and licences

Original work by Sebastian Nickels, GPL-2.0-only ([LICENSE](LICENSE)). The page is found on stock's view stack with the same firmware facts Sample Layer (chevyone) uses for its SAMPLE view. It runs on elekloader's core-ar2 by irpina (GPL-2.0-or-later). Stock's LFO routine is called in the owner's firmware, not copied; firmware locations were found by disassembly of the owner-supplied OS 1.74 and measured in rytm-emu (trigcondition, MIT). No firmware bytes are included.
