# Track Trig Mode testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Host gate

`python3 -B verify.py` (6 Dec 2026): track_trig_mode.c compiled for the host, driven tick by tick with the trig mode, current track and MIDI mode words. 21 checks pass: picks kept per track, a track with nothing kept, TRACKS / QUICK MUTE / DELAY CONTROL global, the exit from a global mode landing on the track's own mode without overwriting it, a written mode redrawn once (stock's trig mode redraw at 0x4004581c, no arguments), MIDI mode left alone, a project load forgetting the modes, a garbage state, and the generated unit matching the C.

## On the unit

Not tested. Planned for 7 Dec 2026 on the owner's unit. Check first:

1. CHROMATIC on T1, SLICES on T2, SLOTS on T3; change tracks while stopped and while playing: the trig keys, their LEDs and the keyboard redraw at once, with no flicker or garbage when a menu or popup is open.
2. QUICK MUTE and DELAY CONTROL stay on track changes; stepping out lands on the track's own mode.
3. MIDI mode: the trig mode is stock's; back in audio mode the track's mode shows.
4. Beside Scale Quantizer: CHROMATIC on a quantized track still plays in scale. Beside Beat Slicer: SLICES plays its slices.
5. PROJECT > CHANGE and a new project start with nothing kept.

## Stock flows

Not tested on a unit. Compare with and without the module: trig mode selection, track changes, GRID REC and LIVE REC in each mode, MIDI mode.

## Performance

Not measured. Once a UI tick (60 a second) it reads three words and compares them; it writes only on a track change or a mode step. Nothing in the frame interrupt, no DSP code. Price it with `npm run device:price` on the unit.
