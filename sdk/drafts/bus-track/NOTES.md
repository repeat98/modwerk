# Bus Track: brief and findings

Status, 29 December 2026: scaffold only. No engine is written. The stock OS's control path was checked in the emulator
(below); nothing has run on a unit. The six sends moved from the SRC page to T7's AMP page, with the developer's OK.
The other files in this folder are still the unedited effect template.

## The agreed brief

**What:** a machine, BUS, on T7 only. T1-T6 each send a copy of their audio to T7 at their own level, and T7's stock
FX1 and FX2 process the mix. Sources keep playing as normal (a copy, not a move).

**Player UX**

- On T7: FUNC + SRC, pick BUS, YES. Plays from a trig on step 1, like THRU. Not offered on other tracks.
- SRC page: six send knobs, T1-T6 (A-C = T1-T3, D-F = T4-T6). SRC SETUP: no sends.
- Sends are p-lockable, scene-lockable and LFO targets. The LFO list ideally reads T1-T6.
- AMP page: only VOL and BAL; ATK, HOLD and REL hidden if possible (can come later). The envelope is always held open.
- No T8 send (a T8 master already gets all of T7). No pitch.

**Phases**

1. Proof of concept, pre-FX: a DSP voice at site 5 (`dsp_track_source`) reads the key bus, scales T1-T6 and sums them
   as T7's sound.
2. Post-FX: a tap after each track's FX2. Needs base work (site 2 `dsp_track_commit` as a shared chain, plus a post-FX
   cross-core transfer). The developer asked the owner on Discord; no answer yet.

**Known gaps in the brief:** the key bus reader count, stereo, AMP before the tap, T7's FX2 beside the window, hiding
AMP knobs and naming LFO destinations, the Part check.

**Testing:** the developer's own MKII over USB, emulator first. Ask before anything touches the unit.

## Findings (read in the repository)

- **SRC values do not reach the DSP by themselves.** Stock puts SRC and LFO values (slots 0-11) in a ColdFire lane,
  `0x80000510 + 384 * ping + 48 * track`. The DSP's record, `0x80000110 + 512 * ping + 64 * track`, starts at AMP
  (slot 12). Sources: LFO View's `live_value`, FM Synth's record notes, Master Thru's ENGINE.md (#2604). So the
  design planned first, a DSP engine that reads T7's six SRC values with no ColdFire write, does not work.
- FX1 and FX2 values are in the DSP record, with locks, scenes and LFOs applied.
- The key bus is stereo: 16 L/R pairs a track a block. It is tapped after AMP and before FX1, so AMP VOL shapes a send
  and track LEVEL does not. What a mute does to it is not tested.
- The bus reaches T7 at once from T5-T6 and 32 samples (0.7 ms) late from T1-T4 (measured for Sidechain Compressor).
- AMP's stock defaults are 0 127 127 64 64 127, so BUS must set its sends to 0 and put the stock values back on leaving.
- `keybus_read` (controller_board.c) counts effects only. RINGMOD SC, an effect, already reads the bus this way.
- Analog BD's way of reaching its engine takes a controller write lease every render. BlackPyramids, which does the
  same, added about 17-21 points of frame time in all on an MKI (#3275).
- Stock effects stop at +$3DA2 of an FX2 slot and the key bus window starts at +$3DFE, so they fit beside it on T7.

## The AMP page design

T7's AMP page becomes the six sends, A-F = T1-T6 (flat slots 12-17, words 0-5 of the DSP record). The DSP reads them
itself, so no ColdFire write or lease is needed. T7 loses AMP VOL and BAL; its volume is track LEVEL.

**Seen in the emulator** (`ot_emu`, stock OS 1.40C, a blank project the OS made; T7 with trigs on 1, 5, 9 and 13):

- All six values reach the DSP record unchanged, stopped and playing. Trigs do not overwrite them.
- Step locks written into the pattern reach the DSP in all six slots. From the panel, A-E lock; F does not.
- LFOs aimed at each of the six slots move them in the DSP (stopped); A, D and F were repeated while playing.
- Scene locks and the crossfader morph reach the DSP in all six slots.
- Stock's knob F (XVOL) does nothing on a plain turn or a step lock. With a scene held it is a MIN/MAX switch, stored
  in the normal scene block (byte 17). The separate per-scene track volume store did not change. BUS therefore needs
  its own page description for F.
- About 1 read in 120 showed values before the scene morph. Probably the read fell while the OS was building the frame;
  not confirmed.

**Read in the code, not run:**

- Both AMP passes (payload A `P:$5cb`, `P:$5d0`) become a plain copy when bit 17 of record word `$1e` is set. An engine at
  site 5 runs before them, so it can set the bit in both records (`X:$208`, `X:$419`). FILTER and LO-FI read that word
  too, but only bits 12-15.

**Still open:** whether T7 sounds without a trig, the bypass in a running engine, LFO destination names, AMP SETUP's page,
and the page swap itself.
