# Page Loop testing

## Host

`python3 -B sdk/drafts/page-loop/verify.py` (2026-12-06): 20 checks pass. A model of the sequencer's step pass (add one, compare with the length, clear) drives `pageloop.c` compiled for the host: stock steps without a loop, a page looped in phase with another track, landing in time after LOOP OFF, a 40-step pattern's short page 3, NO SUCH PAGE, a per-track length, a pattern change, a restart that rewrites the step, moving the loop to another track, a MIDI track, the key kept stock outside GRID RECORDING / with FUNC / with PAGE bound elsewhere / trig 5, a garbage state, and that `pageloop_unit.s` is what `generate.py` makes.

The four sites and the registers the stubs keep were read from the 1.40C disassembly (local, not committed). No branch lands inside a displaced span.

## On the unit

Not tested. Planned for 7 Dec 2026 on the owner's unit:

- 64-step pattern, loop page 2 and 3 on an audio track while playing; the other tracks unaffected; LOOP OFF lands in time.
- 40-step pattern, page 3 (8 steps). A 16-step pattern, page 2: NO SUCH PAGE.
- Per-track scale with different lengths and a track at 2x speed; swing on.
- A MIDI track. A pattern and a bank change while looping. STOP, PLAY with a loop on.
- PAGE alone, PAGE + REC/PLAY/STOP, TRIG + PAGE still stock; PAGE release does not flip the page after a loop combo.
- Beside Play Modes (REVERSE, STEP REPEAT) and Euclid.

## Emulator

Not run.

## Stock flows

Not tested. To compare with and without: GRID RECORDING trig entry, page flipping, page copy/clear/paste, pattern changes, transport.

## Performance

Not measured. The step hooks run once per track step in the sequencer pass (a call and a few compares for a track that does not loop); the key hook only on a key press.
