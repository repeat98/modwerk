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

- **T8's AMP page with MASTER TRACK on.** Stock shows nothing; with the module installed it shows the envelopes above, stored in T8's AMP slots. Stock's AMP stage leaves the master's sound alone with them set (heard on an MKI, TESTING.md). Only while the module is installed.
- **T8's PLAYBACK page with MASTER TRACK on.** Stock shows nothing; with the module installed it shows the page above. Why: the master has no other page for its source, and a musician looks for THRU's controls there. Only while the module is installed; removing it brings stock's empty page back. Every other track, and T8 with MASTER TRACK off, take stock's path unchanged (the detour replays the stock instruction for them).

- **T8's own machine after the master.** The pages' values are T8's own PLAYBACK and AMP slots, saved with the project: no stock page edits those slots while T8 is the master, and keeping them elsewhere would need more stock sites, so the module leaves them there (owner, PR #2604). Turn MASTER TRACK off, remove the module, or load the project on a unit without it, and T8's machine takes them as its own values. The AMP page's bottom row (the C/D envelope) is T8's VOL, BAL and XVOL: ATK starts at 0, so T8's VOL starts all the way down and T8 is silent until you raise it (seen on an MKI with STATIC, where PLAYBACK's PTCH, STRT and RATE also sat at their ends; TESTING.md). After turning the master off, set T8's PLAYBACK and AMP pages again: VOL and BAL to 0.

## How it works

Two detours in stock's page selector (0x40031e08), at 0x40031e6a (PLAYBACK) and 0x40031e7e (AMP): for the master each returns this module's page, built once from the unit's own THRU or AMP page (unit.s). Nothing runs per frame. The page's values reach the DSP as every track's PLAYBACK values do. The master keeps stock's name, MASTER.

**Beside the base's sites.** The base patches the same selector: its page resolver for contributed machines, `mw_resolve_pb`, takes the 10 bytes at 0x40031e74..0x40031e7d (sdk/machines/octatrack/HOOKS.md). The PLAYBACK detour (0x40031e6a, 6 bytes) ends 4 bytes before it, and the AMP detour (0x40031e7e, 6 bytes) starts on the byte after it; no bytes overlap. For every track that is not the master, the PLAYBACK detour replays the displaced `move.l` and rejoins stock at 0x40031e70, which runs on into 0x40031e74, so a contributed machine's page still goes through the base's resolver; the AMP detour rejoins at 0x40031e84. For the master both leave through stock's exit at 0x40031ed6, as stock's own master branch does. The module touches none of the base's name lookups (`mw_name_a` 0x4003d718, `mw_name_b` 0x4004c36a).

## Compatibility

Declares `screen:MASTER PLAYBACK` and `screen:MASTER AMP`. The base's `mw_resolve_pb` sits in the same selector, between the two detours (see above); no module in the library patches 0x40031e6a or 0x40031e7e.
