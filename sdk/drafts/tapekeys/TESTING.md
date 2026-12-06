# Tapekeys testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## The model and the engine

- `python3 test_reference.py`: 18 tests pass (5 December 2026): dry before the first trig, the trig at its exact
  sample, a split block the same as an unsplit one, the tape running out to exact silence (CUT and FADE), FADE slower
  than CUT, a retrig restarting the tape, the swell, the get-up starting flat and settling in tune, SPRD's notes flat
  and different, the offset kept inside the ring for every TAPE, mechanics silent at 0 and before the first trig, the
  thump then head noise, MIX 0 nearly dry, FX1 reading its own trig word and not FX2's.
- `python3 verify.py`: every gate passes. engine.asm is bit for bit the model in dsp_host: dry before any trig; one
  note running out (CUT and FADE, with and without the split at its sample); a long note at the most spread; trigs
  every 30 blocks with every knob swept (with and without the split); a trig every block; an FX1 slot reading its own
  word and ignoring FX2's; a knob word with LFO fraction bits; garbage state; two seeds. Silence in with MECH 0 is
  exact silence, a note's end is exact silence with MECH full, and on all four FX1 bases the guard sees no write
  outside the slot's 3,072 words. dsp_host has no per-block trig word, so verify.py wraps the engine in a fixture that
  writes the trig word on a schedule before each call; the engine's bytes are unchanged.
- Cost: 193 executed instructions a sample while notes play, 201 with a trig every block.
- Found while writing: MIX 127 let the dry through at -84 dB (now the tape alone), and the gate's fixtures shared one
  image file name in dsp_gate, so one case ran another's fixture (each fixture now names its own image).

## On the unit

Not tested.

## Stock flows

Not tested.

## Performance

Not measured on a unit.
