# Digitakt II effects: the timing record (11 December 2026)

Status: built in a development base and checked by host, vitest and simulator tests. Not yet run in the emulator or
on a unit. It follows [the effects build record](2026-12-11-digitakt-ii-effects-build.md) and
[the insert effects record](2026-12-10-digitakt-ii-insert-fx.md), whose parameter transport it extends. The release
pin (`base-binding.json`, `af1dd2ab…`) is unchanged; the record is in the development base only.

## Why

An effect that acts in time follows the instrument's tempo and its track's speed and never runs a clock of its own
([sequencing.md](../module-guides/sequencing.md)). Before this the Flanger's SYNC and the Phaser's BEAT ran at a fixed
120 BPM on the Digitakt II.

## What was built

- **The record** is two words of every row of the parameter table: slot 12 CLOCK (tempo × 120, playing, PLAY count
  mod 128) and slot 13 STEP (samples per 1/16 at the track's speed, NOTE count mod 256). The layout is in
  [sdk/effects/README.md](../../sdk/effects/README.md#timing). Counts, not flags: a reader keeps the last count it saw,
  so a missed frame loses no event.
- **The mailbox is version 2** (magic `FY`): five value pairs instead of six, word 14 the tracks with a note-on this
  frame (bit per track), word 15 the CLOCK word. The base sends a cleared track's six main values as two halves of
  three on alternate frames, and the sends' values on odd frames while a track is cleared; a per-value turn replaced
  the per-track setup bit, which starved setup values when fewer than six pairs were free.
- **Who writes it when.** The ColdFire base (`insert-fx-time.c`) wraps the stock note hook (`core_voice_event`, by a
  development cflag, as `core_mixer_descriptor` is wrapped) and marks a note-on on an unmuted track. Once a frame,
  `core_fx_insert_frame` takes and clears those bits and the CLOCK word: the tempo while the pattern is the tempo's
  source (the last one otherwise, as in song mode), the playing word and the transport's PLAY count. The sound chip's
  receiver, after a good mailbox only, writes CLOCK into slot 12 of rows 0-18, the machine wire's step for the track
  (words 18-33; 0 without the wire, which `machine-frame.c` sends only while a machine is registered) into slot 13's
  low 24 bits, and adds one to slot 13's top byte for each NOTE bit. The three sends get the 1X step (word 17) and no
  NOTE count.
- **Readers.** `sdk/effects/include/fx_time.h` has the word readers (`fx_tempo120`, `fx_playing`, `fx_play_count`,
  `fx_step_samples`, `fx_note_count`), `fx_time_speed` (2X to 1/8X) and `fx_time_bpm`, all without a division, and is
  meant for Scat Johnson too. An effect flagged `"sound": { "tempo": true }` gets glue (`FX_INSERT_TEMPO`) that calls
  its `fx_<name>_tempo(bpm)` at init and whenever the record's two words change; with no record it gets 120 BPM.
- **Insert part version 2.** A part built with a tempo effect says version 2; the website plans the timed receiver
  for it and keeps the old receiver for version 1 parts.
- **The Flanger's and the Phaser's tempo clamps** now take a track tempo of 3.75 to 600 BPM (a 1/8X track at 30 BPM,
  a 2X track at 300). Below 30 and above 300 BPM they leave the Octatrack's range on purpose; between them they
  match the reference as before.

## Checks

- Host, receiver and record (`sdk/tests/dt2_insert_fx_host.c`, cc -Wall): NOTE bits from the wrapped hook (muted
  tracks and note-offs not marked, the bits cleared once taken), the CLOCK word's tempo, playing and PLAY count, the
  last tempo kept outside pattern mode, and the five-pair mailbox's turns (a kit loads within 24 frames). `ok`.
- Host, readers and glue (`sdk/effects/tests/time_host.c`, run by `test_effects.py`): every tempo 30-300 BPM at all
  seven speeds, the Phaser's BEAT rate at 90 and 174 BPM at 1X, 2X and 1/2X, a change reaching the next block, no
  call while the record holds, 120 BPM when it vanishes, and the Flanger's SYNC 1/16 proportional to the tempo.
- vitest, `dt2-sharc.test.ts` and `dt2-effects.test.ts` with the stock image: rows 0-18 written and sends at 1X, NOTE
  counts wrapping at 256 and never on sends, STEP 0 without the wire (no machine registered), a bad, stale or
  old-magic mailbox leaving the record alone (and the old receiver refusing `FY`), five pairs at most, slots and
  registers kept; version 2 parts read, version 3 refused, a version 2 part planned with the timed receiver.
  `Test Files  2 passed (2)  Tests  43 passed (43)`.
- Selsim (`sdk/effects/tests/insert_vectors.c`): Flanger and Phaser at 90 and 174 BPM, each at two track speeds, and a
  tempo change mid-run; their outputs differ by scenario, Fuzzbox's (no tempo) do not.
  `Ran 4 tests in 40.563s  OK`.
- The Flanger against the Octatrack reference (`flanger/tests/compare.py`): SYNC 1/16 at 30 and 300 BPM at -71.1 and
  -67.7 dBFS arithmetic error.
- `node scripts/dt2-effects.mjs records --check`: the records match. The development base builds; the release pin
  still matches.

## Cost

- Sound chip, receiver: 279 instructions a frame with no NOTE bit, 287 with sixteen (862 to 1,149 with eight insert
  tracks), measured by the vitest interpreter.
- Sound chip, tempo glue (selsim, L2 code, cache off): Flanger +77 cycles a block while the record holds still,
  +585.5 when it changes every block; Phaser +74.5 and +561.5.
- ColdFire (`m68k-elf-gcc -O2 -mcpu=54455`, counted statically): `core_fx_time_words` about 39 instructions a frame;
  the note hook's wrapper about 21 a note-on and 9 otherwise, plus a call; `core_fx_insert_frame` 98 bytes larger.

## Open

- Not run in the emulator or on a unit: whether a NOTE bit lands in the block the note starts in (the order of the
  note loop against the transfer), and that the PLAY count moves once a PLAY.
- A muted track gets no NOTE count, so keys or MIDI played on a muted track that still sounds would be missed.
- Song mode keeps the last pattern tempo, and the machine wire reports every track at 1X there (`machine-frame.c`);
  swing and the pattern's own step (Tier 2) are not in the record.
- The record is written only after a good mailbox; a lost mailbox loses that frame's NOTE bits.
- With five pairs, setup values and sends move more slowly while tracks are cleared.
- Releasing it needs the hook folded into the release base and the pin moved, in a release step of its own. STEP needs
  the machine wire. `machine-frame.c` sends it only while `core_machines[0]` is set, which the development base's test
  machine always does. The release step must widen that condition (`core_machines[0]` or any insert or send effect
  chosen), or every track reads as 1X and the Flanger's SYNC, the Phaser's BEAT and later Scat Johnson ignore the
  track's speed. `machine-frame.c` is a release source, so this cannot change before that step.
