# Trig Mute testing

## On the unit

Not tested. Hardware tests are planned for 7 Dec 2026 on the owner's unit.

## Host gate

`python3 -B verify.py` (6 Dec 2026, macOS host): 21 checks pass. It runs `trig_mute.c` against a model of the stock memory it reads: the gesture mutes and unmutes, several held steps follow the lowest, a key that is up does not count, the page base, the held trigs are kept and the LEDs redrawn, FUNC stays stock with no trig held, outside GRID RECORDING, on a MIDI track, in an edit state and with UP or DOWN held, the release is taken once, other banks and out-of-range steps read unmuted, a garbage state behaves as fresh, and `trig_mute_core.s` is what `trig_mute.c` generates.

## Stock flows

Not tested. To compare on a unit, with and without the module: GRID RECORDING trig placement and removal, a held trig + LEFT/RIGHT (MICRO TIMING), FUNC + step, FUNC + TRIG on a MIDI track, copy and paste of a pattern.

## Edge cases (to run on the unit)

- Hold an existing trig, press FUNC, release both: the trig stays.
- Hold an empty step, press FUNC: stock places a trig and it is marked.
- Hold steps on page 2 of a 32-step pattern.
- FUNC held first, then a step: stock's behaviour.
- With Mute Modes, MIDI Scenes and Quick Fill Trig Condition installed.

## Performance

Not measured. It runs only on a FUNC press or release (a key event), never in the frame interrupt.
