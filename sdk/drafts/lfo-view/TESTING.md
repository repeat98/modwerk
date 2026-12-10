# LFO View testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer.

## Host gate

`python3 -B sdk/drafts/lfo-view/verify.py`, 10 December 2026, on the draft's first commit: 49 passed, 0 failed. It compiles `lfo_view.c` for the host (`LV_HOST`) against a model of the OS 1.40C memory it reads and stubs of the stock routines it calls. It covers the SETTINGS record and OFF; the dial on a modulated knob only; the dotted outline at depth 0; no dial past PMTR 29, in another trig mode or in MIDI mode; UP/DOWN + knob through the page-1 writer, clamped; trigs 11-13; LED repaint only on change; tap latch; letting go off the page; FUNC + UP, MIDI, a window and a held trig staying stock's; another trig mode while held; OFF while latched; the YES jump. It proves logic only, not the drawing on a real screen.

## On the unit

Not tested.

## Emulator

Not tested.

## Stock flows

Not tested. To compare with and without the module: parameter locks with a trig held, FUNC + UP/DOWN, scenes, Part reload, LFO SETUP and LFO DESIGN, the trig LEDs in every trig mode.

## Edge cases

Not tested. To run on the unit: three LFOs on one knob; the live pixel flashing at a limit; a Part or pattern change while latched; MIDI tracks; another trig mode while held; LFO SETUP on DESIGN; a module destination past PMTR 29; removal or a sync while latched (the trig LEDs must come back).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
