# Master Thru

Version: 0.1.0-experimental · author: @takuhito-bit

## Overview

With MASTER TRACK on, track 8 is the master: it hears tracks 1–7 and the DIR inputs, and stock leaves its PLAYBACK page empty. Master Thru puts THRU's controls there, so the live inputs can join the master's mix at their own level and pan, before T8's AMP, FX1 and FX2, with locks, LFOs and scenes, and without spending a track on a THRU machine. A THRU machine on any other track works as before.

**Prototype status.** The page is built and works on an MKI (TESTING.md). The sound part, a DSP engine on the `dsp_track_source` chain that adds the inputs to the master's mix, needs base support first ([#2602](https://github.com/repeat98/modwerk/issues/2602)). Until then the controls change nothing you hear.

## Controls

T8's PLAYBACK page while T8 is the master. The page is stock's THRU page, so INAB, VOL, INCD and VOL look, read and edit as on a THRU track; PAN fills THRU's two empty slots.

| Knob | Name | Values | What it does |
| --- | --- | --- | --- |
| A | INAB | –, A, B, A+B, A B | Inputs A/B: off, A, B, A+B (their mono sum) or A B (stereo, A left). Starts off. |
| B | VOL | -64..+63 | Their level, as THRU's VOL. |
| C | PAN> | -64..+63 | Where a mono A, B or A+B sits; the balance for the stereo A B. 0 is centre, both sides at unity, as AMP's BAL. |
| D | INCD | –, C, D, C+D, C D | Inputs C/D, as INAB. Starts off. |
| E | VOL | -64..+63 | Their level. |
| F | PAN> | -64..+63 | Their pan or balance. |

PAN's `>` leads on to the AMP page, where ATK starts with one: the top rows of both pages are inputs A/B, the bottom rows C/D. The knobs carry no link marks.

T8's AMP page while T8 is the master: an envelope for each pair of inputs, on the inputs only, never on T1–T7 or DIR.

| Knob | Name | What it does |
| --- | --- | --- |
| A, B, C | >ATK, HOLD, REL | The envelope of inputs A/B, as on AMP. |
| D, E, F | >ATK, HOLD, REL | The envelope of inputs C/D. |

Without trigs on T8 the inputs always pass (HOLD at its maximum holds). A trig on T8 restarts both envelopes; lock their knobs on it like any other. The envelopes need the DSP part too.

## How to reach it

1. PROJECT > CONTROL > AUDIO: turn MASTER TRACK on.
2. Select track 8 and press PLAYBACK (SRC on an MKII).

## Changes to stock flows

- **The master's name.** While MASTER TRACK is on, stock names T8 MASTER; with the module installed it reads MASTER+THRU, so the player can see that the master also takes the inputs. Two references to stock's MASTER string point at the module's own (manifest.py); nothing else that says MASTER changes. Only while the module is installed.
- **T8's AMP page with MASTER TRACK on.** Stock shows nothing; with the module installed it shows the envelopes above, stored in T8's AMP slots. Stock's AMP stage leaves the master's sound alone with them set (heard on an MKI, TESTING.md). Only while the module is installed.
- **T8's PLAYBACK page with MASTER TRACK on.** Stock shows nothing; with the module installed it shows the page above. Why: the master has no other page for its source, and a musician looks for THRU's controls there. Only while the module is installed; removing it brings stock's empty page back. Every other track, and T8 with MASTER TRACK off, take stock's path unchanged (the detour replays the stock instruction for them).

## How it works

Two detours in stock's page selector (0x40031e08), at 0x40031e6a (PLAYBACK) and 0x40031e7e (AMP): for the master each returns this module's page, built once from the unit's own THRU or AMP page (unit.s). Nothing runs per frame. The page's values reach the DSP as every track's PLAYBACK values do.

## Compatibility

Declares `screen:MASTER PLAYBACK` and `screen:MASTER AMP`. Nothing else in the base or the library patches the selector.
