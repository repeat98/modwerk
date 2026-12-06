# Each track's playhead (Digitakt mk1, OS 1.54)

Shift Loop writes a step after the playhead has left it, so it needs to know which step each track plays now. No Modwerk module read this before.

**Status:** static analysis of the stock OS 1.54 MAIN image (SHA-256 of the `.syx` `f78ba80f…3e3cf6`, as in [machine.json](../../../machines/digitakt/machine.json)), then checked in digiemu (see [TESTING.md](TESTING.md)). Nothing here has run on a unit. Confidence: **H** read in the code, **M** strong inference, **E** confirmed in the emulator.

## The sequencer's per-track arrays

The level-2 sequencer interrupt steps each of the 16 tracks (0–7 audio, 8–15 MIDI) in one loop (`0x40070a98`–`0x40070ba0`, H):

| Address | Type | What | Conf. |
| --- | --- | --- | --- |
| `0x4199ebbc` | u32[16] | 1 while the track runs | H |
| `0x4199ec0c` | s8[16] | ticks into the current step; the step ends at the count `0x4018ed20[speed]` gives | H |
| `0x4199ec1c` | u8[16] | **the step playing now**: set from the next-step byte when a step starts | H |
| `0x4199ebfc` | u8[16] | the next step; wraps to 0 at the track's length (`track + 0x388`), or at the pattern's length (`pattern + 0x54`) when the scale mode is per pattern | H |
| `0x4199ec71` | s8[16] | the track's speed index (`track + 0x38b`, or the pattern's at `pattern + 0x1ec5a`) | H |
| `0x4199ec2c` | u32 | transport: 1 while playing (digiemu's `transport_state`) | H |
| `0x4199ec38` | u32 | the playing pattern's data; track t at `+ t * 0x38f` | H |

On each wrap the interrupt calls `0x400eaf66(track)` (H; what it does is not mapped).

The PLAY routine (`0x4006e816`–`0x4006e8fe`) seeds `0x4199ebfc` from a saved per-track step at `0x4199ed0b` and the same wrap rule (H).

## Reading it from a mod

The bytes are written by the interrupt and read by Shift Loop from `ev_tick` (the UI's 30 Hz check). A byte read is atomic, so no lock is needed for it. At a 30 Hz tick a fast track can move more than one step between two ticks; Shift Loop handles every step it missed, in order.

Before writing, Shift Loop compares the edited pattern's track data (`OS_PATTERN`, `OS_PTRACK`, vtable slot 10: [pattern-write.md](../../research/pattern-write.md)) with `0x4199ec38 + t * 0x38f`, and writes only when they are the same, so a queued pattern or one being edited is left alone.

## Still to check on a unit

1. `0x4199ec1c[t]` follows the playhead on a unit at track speeds other than 1x and with per-track lengths.
2. Swing and micro timing do not move the step byte early or late enough to matter for a write one step behind.
3. OS 1.53 is not mapped.
