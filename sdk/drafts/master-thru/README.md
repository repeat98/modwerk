# Master Thru

Version: 0.1.0-experimental · author: @takuhito-bit

## Overview

With MASTER TRACK on, track 8 is the master: it hears tracks 1–7 and the DIR inputs, and stock leaves its AMP and PLAYBACK pages empty. Master Thru puts THRU's controls on the master's AMP page, so the live inputs join the master's mix at their own level and pan, before T8's FX1 and FX2, with locks, LFOs and scenes, and without spending a track on a THRU machine. A THRU machine on any other track works as before.

**Status: heard on an MKI, development base only.** On a development twin of the base (16, 18 and 21 December 2026) the inputs reach the master: INAB and INCD switch between A B, A, B and A+B (and C/D), VOL and PAN work as a THRU machine's do at the same settings, and MASTER TRACK off silences them. Switching needs a per-frame write into T8's DSP record (How it works). The owner approved its place (#2604, 22 December 2026); the release makes it under the base's write lease, which needs the base change first, so the module runs only on a development base for now. The leased build ran on the MKI on 30 December 2026 and 1 January 2027 (TESTING.md).

## Controls

T8's AMP page while T8 is the master. Slots 0-5 are stock's THRU page's, so INAB, VOL, INCD and VOL look, read and edit as on a THRU track; PAN fills THRU's two empty slots.

| Knob | Name | Values | What it does |
| --- | --- | --- | --- |
| A | INAB | –, A B, A, B, A+B | Inputs A/B: off, A B (stereo, A left), A, B, or A+B (their mono sum). Starts off. |
| B | VOL | -64..+63 | Their level: -64 silent, 0 unity, +63 is +12 dB. |
| C | PAN | -64..+63 | Where a mono A, B or A+B sits; the balance for the stereo A B. 0 is centre, both sides at unity, as AMP's BAL. |
| D | INCD | –, C D, C, D, C+D | Inputs C/D, as INAB. Starts off. |
| E | VOL | -64..+63 | Their level. |
| F | PAN | -64..+63 | Their pan or balance. |

VOL and PAN take locks, LFOs and scenes as any AMP control does; LFO DEST lists them by stock's AMP names for slots 1, 2, 4 and 5. INAB and INCD are read from the Part as set (no locks, LFOs or scenes): stock never sends those two slots (0 and 3) to the DSP, so the module passes them on itself every frame (below).

## How to reach it

1. PROJECT > CONTROL > AUDIO: turn MASTER TRACK on.
2. Select track 8 and press AMP.

## Changes to stock flows

- **T8's AMP page with MASTER TRACK on.** Stock shows nothing; with the module installed it shows the page above, stored in T8's AMP slots. Why AMP and not PLAYBACK: the master's AMP values reach the DSP every frame with locks, LFOs and scenes applied, and stock's AMP stage leaves the master's sound alone with them set (heard on an MKI, TESTING.md); PLAYBACK's never reach the DSP, so they would need ColdFire work every frame. Only while the module is installed; removing it brings stock's empty page back. Every other track, and T8 with MASTER TRACK off, take stock's path unchanged (the detour replays the stock instruction for them). The master's PLAYBACK page stays stock's.
- **T8's own machine after the master.** The page's values are T8's own AMP slots, saved with the project: no stock page edits them while T8 is the master. Turn MASTER TRACK off, remove the module, or load the project on a unit without it, and T8's machine takes them as its own ATK, HOLD, REL, VOL, BAL and XVOL. With INCD off, VOL's slot is 0, so T8's machine starts all the way down (silent) until you raise it. After turning the master off, set T8's AMP page again.

## How it works

One detour in stock's page selector (0x40031e08), at 0x40031e7e: for the master it returns this module's AMP page, built once from the unit's own AMP and THRU pages (unit.s). Stock sends neither INAB nor INCD to the DSP (AMP slots 0 and 3; seen on an MKI, 16 December 2026). So once a frame, through the base's `ev_audio_frame_prepare` and only while MASTER TRACK is on, `mt_frame` writes them into halfword 3 of T8's DSP record, with a tag: `H << 8 | ~H`, where `H = 0x80 | INAB << 3 | INCD`. The engine takes the modes only with that tag. Stock rewrites halfword 3 from the Part every frame before the hook, as `value << 8` with value ≤ 127, which never passes the check. An LFO or lock on AMP slot 3 (LFO DEST's VOL) rewrites halfword 3 after the hook; a frame without the tag keeps the last tagged modes, so it changes nothing (before 2 January 2027 it silenced the master, MKI). A build that never writes kept inputs A–D silent on the MKI. On the master, word 3 of that record is not read by stock's AMP stage: bit 17 of word $1e is set for the master in both frame buffers (seen on the MKI, 21 December 2026), and with it both AMP routines after the site's exit (payload A 0x5cb and 0x5d0) skip to a plain copy (0x76c), before the code that reads word 3. By ear, a sustained sound and a short one through the master, inputs silent, had the same level and release tail with the tagged build installed and after it was removed (MKI, 21 December 2026). The write happens only under the base's write lease (an ordinary one-entry trust row, mt_frame its entry); a refused lease writes nothing, so that frame's inputs are off. The leased build ran on the MKI on 30 December 2026 and 1 January 2027 (TESTING.md).

The sound: a DSP engine on core 0 (engine.asm), a member of the base's `dsp_track_source` chain beside Analog BD. For every track but the master it returns at once. For the master it copies the master's mix as stock's raw path does, adds inputs A–D with eight coefficients it works out from the six AMP values every block, and leaves through the site's exit to T8's FX1 and FX2 (stock's AMP stage passes the master through unchanged, above). Its tables (VOL curve, balance law) are its package's initial words (engine.py).

**Beside the base's sites.** The base's page resolver for contributed machines, `mw_resolve_pb`, takes the 10 bytes at 0x40031e74..0x40031e7d (sdk/machines/octatrack/HOOKS.md); the detour (0x40031e7e, 6 bytes) starts on the byte after it, and rejoins stock at 0x40031e84 for every other track. For the master it leaves through stock's exit at 0x40031ed6, as stock's own master branch does. verify.py checks no byte is shared with any base site.

## Compatibility

Declares `screen:MASTER AMP`. No module in the library patches 0x40031e7e. The engine shares the `dsp_track_source` chain with Analog BD and acts only on the master.

**Beside THRU machines and DIR.** The inputs are read, never taken: a THRU machine on T1–T7, DIR's mixer levels and Master Thru can all pick the same input. Each adds its own copy, so an input picked on a THRU track and on the master's INAB reaches the master twice (about +6 dB at equal levels, or the processed and dry sound mixed). Give each input one path, or mix them on purpose. To stack a THRU track's FX with the master's, leave that input off on the master's INAB/INCD and its DIR level at 0: with MASTER TRACK on, the THRU track's output already passes through the master and its FX1 and FX2 once. Not yet heard on a unit.
