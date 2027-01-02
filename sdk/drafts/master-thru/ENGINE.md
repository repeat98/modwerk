# Master Thru: the engine and its one write

Status, 23 December 2026: built and heard on an MKI, on a development twin of the base only (TESTING.md). The input
modes reach the DSP through one ColdFire write a frame. The owner approved halfword 3 of track 8's record as its place
(#2604, 22 December 2026). The release version takes the base's write lease for it, under an ordinary one-entry trust
row, which comes with the base change. Addresses and lengths only; no stock bytes.

## The controls

The master's AMP page (unit.s): INAB VOL PAN over INCD VOL PAN, in T8's AMP slots 0-5. Stock sends slots 1, 2, 4 and 5
to the DSP every frame as words 1, 2, 4 and 5 of T8's parameter record (each value << 16, with locks, LFOs, scenes and
stock's smoothing), so the engine reads VOL and PAN there. Slots 0 and 3 (INAB, INCD; stock's ATK and REL) do not reach
the DSP as set: stock writes its own envelope words there (seen on the MKI, 16 December 2026). The master's PLAYBACK
page stays stock's (empty).

## The write (ColdFire)

`mt_frame` (unit.s), on the base's `ev_audio_frame_prepare`, once a frame:

- MASTER TRACK off (`0x80000034` is 0): returns. No lease asked for, nothing written.
- MASTER TRACK on: asks for the base's write lease (feature 16, entry `mt_frame`). Granted, it reads INAB and INCD from
  the current Part's working store and writes halfword 3 of T8's DSP record of this frame
  (`0x80000110 + 512·f + 0x1c0`, f at `0x800000e0`) as `H << 8 | ~H`, with `H = 0x80 | INAB << 3 | INCD`, then ends the
  lease. Refused, it writes nothing.

Halfword 3 holds the modes because stock rewrites it from the Part every frame before the hook (`value << 8`,
value ≤ 127), and halfword 0 is ORed after it (`0x4000d4aa`, `0x4000d4b0`). An LFO on AMP slot 3 (LFO DEST's VOL)
rewrites it after the hook: that silenced the master on the MKI (1 January 2027), when a frame without the tag meant both
pairs off. The tag keeps a stock or LFO value from being taken for a route: it never sets bit 15 and its low byte is 0.
A frame without the tag keeps the last tagged modes (X:@LAST@, tab + $101, 0 until the first tag), so an LFO or lock on
slot 3 and a refused lease change nothing; INCD then cannot be switched while such an LFO runs. With MASTER TRACK off or
the module removed the engine does not run at all.

The trust row is the base's (machine-ports.json, `master-thru`): one entry, `mt_frame`, with the return addresses of
its one Begin call and its one End call (machine_lease_policy.py reads them from the linked image).

## Where the engine runs (DSP)

`dsp_track_source` (site 5, `dsp-sites.json`), a chain member after Analog BD. Feature 16 (the owner's choice on #2604,
23 December 2026: the first to land keeps 16), on both cores, as a chain member must be. On core 1 it replays the
displaced instruction and returns: T8's master flag is never set there. Its engine, initial words and price travel in
its package (ABI 10, hook_engines.py).

For every track: replay `move a,x:>$20e`. If bit 18 of word `$1e` of the track's parameter record (`X:$419`; the
master flag, ColdFire halfword bit 10, set only while MASTER TRACK is on) is clear, return (the next member, then stock).

For the master: copy the master's 32 words (`X:(X:$209)`, L R L R ...) to X:0 as stock's raw path does, then add the
inputs per sample with eight coefficients, and leave through the site's exit (`P:$426`). The inputs are read where the
mixdown reads them (`X:$202`, less `$140` while `X:$437` is set, wrapped at `$8100` by `$240`), four words a sample.
In the block they are C D A B (heard: A is word 2, B word 3).

The coefficients come from word 3 (the modes) and words 1-2 and 4-5 (VOL and PAN of each pair) every block. Without the
tag, both pairs are off. Each pair: off, the stereo pair (PAN as balance), either input alone, or their mono sum (PAN
places it).

Its region on each core: X `$3700`, 272 words. `+$0` VOL (128 words), `+$80` one balance table (129 words: R = T[PAN],
L = T[128 − PAN]), pad, `+$108` the eight coefficients (kAL kAR kBL kBR kCL kCR kDL kDR). The base zeroes feature
regions at boot, so the tables are the package's initial words (engine.py builds them and is the reference model).

Price (master_thru_dsp_price.json, measured on the MKI, 16 December 2026): 39 cycles a sample on core 0 while MASTER
TRACK is on, charged on T8's source; 9 a sample on core 1 while enabled.

## Who reads word 3 of the master's record

- **The engine:** the modes, tagged (above).
- **Stock's AMP stage, after the site's exit:** no. Payload A calls `0x5cb` for the record at `X:$208` and `0x5d0` for
  the one at `X:$419`. Both start with `brset #$11` on word `$1e` and take a plain sample copy at `0x76c`. That comes
  before `0x5e1`, the read of word 3 (`x:(r6+$3)`, REL) in `0x5d0`. T8's word `$1e` halfword is `0x0600` in both frame
  buffers with MASTER TRACK on (bits 17 and 18 of the DSP word), T7's `0x0000` (MKI, 21 December 2026). By ear, the
  same sustained and short sounds through the master had the same level and release tail with the tagged build
  installed and after it was removed.
- **After AMP, FX1 and FX2 included:** no. FX1's routine is called with r6 at word 6 of the record (`P:$4a9`, n6 = 6),
  FX2's at word 12 (`P:$4df`, n6 = `$c`). Payload A has no negative-offset record read. The other readers of `X:$419`
  (`P:$512`, `P:$7e2`, `P:$1b75`) read words `$1e`, `$1f` and `$d`, not word 3. Traced in the disassembly
  (23 December 2026); not checked on the unit.

## Not done yet

- The leased build on a unit: the lease granted, a refused lease (a frame without the write), MASTER TRACK off and on,
  an Undo and an accepted removal, as on 18 December with the unleased build.
- `device:price` again with the lease (the ColdFire side's cost per frame).
- Listen for the DMA-block trap: X `$3700` is in the `$2000` block core 0's host DMA uses, and T8 is on core 0
  (docs/OCTATRACK_HARDWARE_TRAPS.md, "Dense DSP work in a memory block a DMA uses"): one side of a track playing, or a
  muted track leaking into MAIN. The engine does little per block, so it is not expected.
