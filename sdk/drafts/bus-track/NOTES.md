# Bus Track: brief and findings

Status, 31 December 2026: the machine, its AMP page and the mixer play together in the emulator, on the stock OS and on
the Modwerk base, with the mixer placed by the test. Installed, BUS is silent until the base part below exists. Nothing
has run on a unit.

**Licence:** MIT for the whole module, the author's choice on 30 December 2026.

## The agreed brief

**What:** a machine, BUS, on T7 only. T1-T6 each send a copy of their audio to T7 at their own level, and T7's stock
FX1 and FX2 process the mix. Sources keep playing as normal (a copy, not a move).

**Player UX**

- On T7: FUNC + SRC, pick BUS, YES. Plays from a trig on step 1, like THRU. Not offered on other tracks.
- AMP page: six send knobs, T1-T6 (A-C = T1-T3, D-F = T4-T6). Moved from SRC, agreed 29 December 2026.
- Sends are p-lockable, scene-lockable and LFO targets. The LFO list ideally reads T1-T6.
- No T8 send (a T8 master already gets all of T7). No pitch.

**Priority (the developer, 30 December 2026):**

1. **Post-FX sends come first,** before anything else: each track's sound after its own FX1 and FX2.
2. **Nice to have, later:** a PRE/POST choice, set on T7 on BUS's own SRC SETUP page (double-tap SRC, or FUNC+SRC). One
   switch for all six sends, never one per send. POST is the default.

A pre-FX-only release is not a goal. This replaces the brief's phases, which began with pre-FX.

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
  and track LEVEL does not.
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

**Still open:** whether T7 sounds without a trig, and the bypass in a running engine.

## The way to post-FX

**Where the sound is.** DSP site 2, `dsp_track_commit`, runs on both cores for each track after both FX, with the track's
16 stereo pairs in `X:$0000-$001F`. Sidechain Compressor's MON holds it alone today. The owner decided on 30 November to
make it a chain that several modules share ([the design](../../../docs/OCTATRACK_POST_FX_AND_CC_HOOKS.md), #2436 by
@sandormatyi). It is not built. BUS would be another member of that chain and needs no site of its own.

**What is still missing: a way across the two cores.** T1-T4 run on the other core from T7. The key bus window that
carries tracks across is full, and holds the sound before the effects.

**The mixer is written, and its test passes** (`post.asm`, `python3 -B sdk/drafts/bus-track/post_gate.py`): in the DSP
interpreter only. Where it hooks in and its memory are proposals the owner has not agreed.

- **After each track's effects,** its core scales the sound by that send and adds it to the core's one stereo mix. T7 adds
  the two cores' mixes as its source at site 5.
- **Between the cores:** 136 words of Y each, seen by both: a mark and a counter, T7's six levels, and four generations of
  the mix. T7's core writes the levels once a block. The base picks the addresses and zeroes them and seven words of X
  before it switches the engine on.
- **Timing:** all six sends arrive together, 32 samples (0.7 ms) late, as agreed. Each core's
  counter must agree with the marker stock writes at the head of every frame on both cores (`X:$207`), so it does not matter
  which core starts first or how far apart they run. Tested with 110 start offsets and core skews and with missed frames.
- **Why not the key bus's rule (#640),** which the first version used: it reads the other core's counter at the third track,
  and that is one frame out when the cores run more than two track slots apart. In the emulator, with light tracks, T1-T4
  then arrived 16 samples before T5-T6 in 5 of 14 starts, and stayed so. Sidechain Compressor's key uses that rule; its
  timing was not measured.
- **Levels** are as agreed: 64 is unity, 127 is +11.9 dB, 0 is off. A knob moved from 0 to 64 lands within 16 ms.
- **DSP load, counted and not timed,** in instructions a sample at worst: 53 on the T1-T4 core and 44 on the T5-T8 core with
  all six open, 19 and 27 with all closed. The pre-FX engine puts 77 on T7's core. The new load falls on both cores.
- **In the chain** it must run before MON, so a listener's key never reaches the bus. It keeps to the registers the design
  allows.

**Heard in the emulator** (stock OS, both DSP cores running, the mixer placed by the test with a private stub at each site):
T7 matches the sum of the six tracks after their effects, 32 samples late, within 16-bit rounding. TESTING.md has the runs.

**Not seen:** the base's chain, DSP load on a unit, and a unit's sound.

PRE would read the key bus as `engine.asm` does. POST comes first.

## The machine

`machine.c` and `bus_part.h`. Checks: `python3 -B sdk/drafts/bus-track/verify.py`; emulator runs in TESTING.md.

- **T7's own AMP values** are kept while it is BUS in six of its FLEX bytes, SRC B-F and SRC SETUP F, where stock allows
  every value 0-127. They come back when T7 changes to a stock machine or to another module's.
- **Stock's Part check** (`0x40002318`) writes 127 over AMP F, whatever it held. On BUS that is T6's send, fully open on
  every project load. `bus_track_validate` puts it back.
- **STOP** marks every voice released, and stock then writes HOLD 0 and RELEASE 24 over AMP B and C on every frame until
  the track's next trig (`0x4000d0ba`, flags at `0x8000184a`). On BUS those are T2's and T3's sends, and T7 may have no
  trigs: both nearly vanished after a STOP. `bus_track_frame` clears T7's flag just before, through the base's
  `ev_audio_frame_prepare`. That hook's text says "observe", so the owner should agree to the write.
- **T6's send after a load:** at power-up stock's check runs before the module is back and opens it to 127. RELOAD PROJECT
  does the same with BUS running, in the working and the saved Parts; why `bus_track_validate` does not catch that one is
  not known (it does when the check is called directly). BUS keeps the send a second time, in the byte after its
  signature. `ev_bank_load` marks the banks a load brings, and `bus_track_tick` puts their eight Parts right once after it.
- **Mute, LEVEL and AMP VOL.** Decided with the developer: a mute closes a send, LEVEL leaves it alone (LEVEL 0 with the
  send up is a track heard only through the bus), and AMP VOL, which acts before the send, moves both. Stock applies
  mute and LEVEL after the point where the sends are taken, so `bus_track_render` writes 0 over a closed send in
  the frame's DSP record, after locks, scenes and LFOs; stock writes the record afresh every frame. The mixer fades it.
- **Which tracks count as muted** is stock's own rule (`0x40004db8`): muted, or cued with CUE MUTES TRACK in
  CUE CFG NORMAL, and not soloed. A track silent only because another is soloed keeps its send, so soloing T7 plays the bus.
- **T7 muted or soloed out closes all six sends.** Stock's cut is enough on its own, but Mute Modes (OTFX, OTFX-T, DT-T)
  silences a track through its AMP, which BUS bypasses: the bus kept playing until this was added.
- **`ev_mute_keep`.** Those modes also stop the voices of soloed-out tracks, so soloing T7 silenced the bus.
  `bus_track_keep` answers with the tracks whose sends are open; they then get stock's cut, which acts after the sends.
- **If the base skips BUS's render** (its frame guard, on an overloaded project), muted sends open for that frame. The base
  always renders a machine priced for a DSP voice, so BUS must be one once it carries the engine. Not tested.
- **Dry and bus together comb.** The bus is 32 samples late, so a track heard both ways is multiplied by
  2 cos(pi f 32 / 44100) at equal levels: a null at 689 Hz, then every 1378 Hz. Measured at six frequencies (TESTING.md).
  Only delaying the direct tracks as well would remove it, which is not planned.
- **Locks are left alone,** so AMP locks and send locks carry over in both directions.
- **The page swap** is one function, `bus_track_amp_page(track, stock)`. Nothing calls it in the package.

## What the base has to do

1. Ask a machine for its AMP page. The place is `0x40031e7e` (six bytes), which Master Thru (#2604) detours too.
2. Know BUS's signature, `BT` 1, in `known[]` of `machine_registry.c`, and leave the byte after it to BUS. T6's send at
   power-up no longer needs the base (The machine).
3. The same for LFO SETUP's names: `0x4003bfc0` reads stock's AMP page directly.
4. Site 2 as a chain, and 136 words a core that both cores see, for the send mixes (The way to post-FX). They cannot go in the
   tail of an FX2 slot as one block: with Sidechain Compressor in use, `$33dfe-$33eff`, `$33f80-$33fff`, `$37e00-$37fcb`,
   `$3bdfe-$3bfff` and `$3fe00-$3ffcb` are taken (read in the emulator, base 0.8.13), which leaves 92 and 128 words in the
   first slot. A test mixer placed over them played the key as noise.
5. Carry the engine: feature bit, memory region and price on both cores.

## The pre-FX engine

Written first, and kept for a later PRE setting. The goal is `post.asm` (The way to post-FX).

`engine.asm`, a member of the `dsp_track_source` chain. Test: `python3 -B sdk/drafts/bus-track/engine_gate.py`.

- **Timing (agreed, 29 December 2026):** all six sends arrive together, 32 samples (0.7 ms) late. Each core also writes
  its own tracks to the shared window, so T5 and T6 are read there, two blocks back, exactly as T1-T4 are.
- **Loudness (agreed, 29 December 2026):** 4x make-up. The gain is 4 (v/128)^2: 0 is off, 64 is unity, 127 is +11.9 dB.
  The six tracks are summed with headroom. Above full scale the result is clipped at 24 bits; it is not a soft limiter.
- A send moves a quarter of the way to its knob each block, in even steps, and closes to exact silence.
- Without a live key bus T7 is silent.

**Seen in the DSP interpreter:** each send alone, all six together, jumping locks and six full-scale tracks match a
bit-exact model; the AMP bypass bit is set in both records; another track is untouched. Five deliberately broken engines
all fail the test. About 77 instructions a sample at worst, counted in the interpreter, not timed on a unit.

**Not seen there:** the real base, the phase between the two cores, stock's AMP after the exit, and any unit.

**Check on the unit:** Master Thru (#2604) found on an MKI that stock overwrites AMP slots A and D of the master track. On
T7 the emulator shows both intact, stopped and playing. T1 and T4 depend on it.
