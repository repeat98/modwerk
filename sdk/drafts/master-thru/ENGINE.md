# Master Thru: the engine (design, in progress)

Status, 9 December 2026: design from reading OS 1.40C on the developer's computer; nothing below is built or heard yet.
Base: 0.8.6 on `main`, which has the ledger fix (#2752), so a packaged feature past bit 8 can bind (#2602, owner).
Addresses and lengths only; no stock bytes.

## Where it runs

`dsp_track_source` (site 5, `dsp-sites.json`), a chain member beside Analog BD, **core 0 only** (payload A runs T5-T8;
the inputs and the master are there). A new packaged feature, its engine and initial words in Master Thru's package
(ABI 10), as Analog BD's.

What the stock DSP does for the master (payload A):

- The mixdown runs before the track loop. Its MASTER TRACK branch (P:$292) writes T1-T7 + DIR, 16 stereo pairs, into
  X:(X:$209)+$1f8, which is T8's source record (X:$209 steps $a8 a track).
- At T8's source, bit 18 of word $1e of its parameter record (X:$419; set by the ColdFire at `0x40004d8c` only while
  MASTER TRACK is on, halfword bit 10) sends it down the raw-copy path (P:$41f): 32 words from X:(X:$209) to X:0, then
  the common continuation (P:$426, the site's exit): AMP, FX1, FX2, packer. The raw path leaves X:$20b alone.
- The inputs: the mixdown reads them from X:$202 (less $140 while X:$437 is set, wrapped at $8100 by $240), four words a
  sample, A B C D, 64 words a block, never wrapping inside a block (the pointer is 64-aligned).

The engine, for every track:

1. Replay `move a,x:>$20e`. If bit 18 of X:(X:$419+$1e) is clear, `rts` (the next member, then stock).
2. Master: drop the site's return, then X:0..$1f = the master's 32 words plus, per sample,
   L += A·kAL + B·kBL + C·kCL + D·kDL, R += A·kAR + B·kBR + C·kCR + D·kDR (8 coefficients, 16 MACs a sample, about
   300 cycles a block on one track of one core), the input pointer worked out as the mixdown does; leave through the
   exit.

The 8 coefficients cover every INAB/INCD choice: off (all 0), A or B mono (one input to both sides, by PAN), A+B (both
inputs to both sides), A B stereo (A to L, B to R, PAN as balance). They are 8 words in a region the ledger gives the
feature on core 0 (to be picked against `dsp-sites.json`'s regions and the FX buffers; `dsp_sites.py --check`).

## The controller (ColdFire): writes only when a value changes

T8's PLAYBACK values never reach the DSP: the frame builder (`0x4000cae8`) copies a track's PLAYBACK halfwords to the
ColdFire's own record (`0x80000510 + 384·f + 48·t`, LFOs applied by the mac loop after it), and only AMP, FX1 and FX2
to the DSP record (`0x80000110 + 512·f + 64·t`). So the controller:

- once a frame, only while MASTER TRACK is on (`0x80000034`): reads T8's six PLAYBACK values there (locks, LFOs and
  scenes applied), turns them into the 8 coefficients (VOL curve and PAN law as tables);
- compares them with the last ones it sent; only if one differs, takes the write lease once and writes the 8 words.
  Knobs still and nothing modulating: no lease, no write.
- MASTER TRACK off: writes zeros once (so the engine adds nothing if the flag were ever set), then nothing.

## Envelopes (AMP page): second step

ATK, HOLD, REL need T8's trigs while it is the master, which the engine cannot see in the DSP record. They come after
the mix works, on the same path (the controller sees the trig and writes an envelope phase; or the engine runs it from
a trig word). Until then the AMP page's values change nothing, as today.

## To check before building on it

- X:$202 and X:$437 are unchanged between the mixdown and T8's source within a block (emulator, then the unit).
- Level: VOL 0 at the same level as a THRU machine at VOL 0 with the same input (sine into A, both on the unit).
- The record at `0x80000510` (format of a value with an LFO on it) on the unit.
- Which feature bit: 16 was used by the BlackPyramids port on a twin (not on `main`); ask before taking one.
- `device:price` with locks and LFOs moving the six values (the owner's request on #2602).

## Update, 9 December 2026: the controls on the AMP page (proposed, the developer to decide)

A controller has no way to send values to the DSP outside a machine's render, and the master has no render. T8's AMP
slots do reach the DSP every frame, as words 0-5 of its parameter record (the frame builder copies staging halfwords
12-23 to the DSP record's 0-11), with locks, LFOs, scenes and stock's smoothing, and stock leaves the master's sound
alone with them set (TESTING.md, 4 December). So `engine.asm` now reads INAB VOL PAN / INCD VOL PAN from those words
and works the coefficients out itself every block: no ColdFire work, no writes, no new base mechanism. The envelopes
would leave the AMP page. `engine.py` builds the tables (VOL curve, balance law) and is the reference model. Not yet
assembled: dsp_asm is not set up on the developer's computer.

The developer chose the AMP page (9 December 2026). Done since: the PLAYBACK detour is gone (the master's PLAYBACK is
stock's again), the AMP page takes THRU's slots 0-5 with PAN in 2 and 5, and `engine_gate.py` passes in the
`modwerk-source-tools` image (assembles; signed products only; one unit at two origins with one long branch to the
exit; 162 words; tables). Still to check on the unit: slot 17 (PAN for C/D) is stock's XVOL, whose scene value stock
keeps apart from the lane; whether a scene on it reaches the DSP word is unknown.
