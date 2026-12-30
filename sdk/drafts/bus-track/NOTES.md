# Bus Track: brief and findings

Status, 30 December 2026: the mixer engine passes in the DSP interpreter, and the machine and its AMP page work in the
emulator on the stock OS. The two are not joined: that needs the base part below. Nothing has run on a unit.

**Licence:** MIT for the whole module, the author's choice on 30 December 2026.

## The agreed brief

**What:** a machine, BUS, on T7 only. T1-T6 each send a copy of their audio to T7 at their own level, and T7's stock
FX1 and FX2 process the mix. Sources keep playing as normal (a copy, not a move).

**Player UX**

- On T7: FUNC + SRC, pick BUS, YES. Plays from a trig on step 1, like THRU. Not offered on other tracks.
- AMP page: six send knobs, T1-T6 (A-C = T1-T3, D-F = T4-T6). Moved from SRC, agreed 29 December 2026.
- Sends are p-lockable, scene-lockable and LFO targets. The LFO list ideally reads T1-T6.
- No T8 send (a T8 master already gets all of T7). No pitch.

**Goal (the developer, 30 December 2026):** post-FX sends. Pre-FX is a first step only because the key bus exists. If the
base can offer a post-FX feed, that may replace phase 1. An idea to raise with the owner: PRE/POST as a choice on BUS's
SRC SETUP page (double-tap SRC, or FUNC+SRC), for the whole bus or for each send. Not designed or priced.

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

**Still open:** whether T7 sounds without a trig, and the bypass in a running engine.

## The machine

`machine.c` and `bus_part.h`. Checks: `python3 -B sdk/drafts/bus-track/verify.py`; emulator runs in TESTING.md.

- **T7's own AMP values** are kept while it is BUS in six of its FLEX bytes, SRC B-F and SRC SETUP F, where stock allows
  every value 0-127. They come back when T7 changes to a stock machine or to another module's.
- **Stock's Part check** (`0x40002318`) writes 127 over AMP F, whatever it held. On BUS that is T6's send, fully open on
  every project load. `bus_track_validate` puts it back.
- **Locks are left alone,** so AMP locks and send locks carry over in both directions.
- **The page swap** is one function, `bus_track_amp_page(track, stock)`. Nothing calls it in the package.

## What the base has to do

1. Ask a machine for its AMP page. The place is `0x40031e7e` (six bytes), which Master Thru (#2604) detours too.
2. Keep AMP F on a BUS track when the Part check runs before the module is back (the battery restore at power-up). In
   the emulator, the base's check without the module opened T6's send from 40 to 127. `known[]` in `machine_registry.c` also needs BUS's signature, `BT` 1.
3. The same for LFO SETUP's names: `0x4003bfc0` reads stock's AMP page directly.
4. Carry the engine: feature bit, memory region, and the key bus reader count and price on both cores.

## The mixer engine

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
