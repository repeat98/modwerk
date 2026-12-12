# LFO Learn testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.0-experimental

Not tested yet: the module is not built. It waits on two base hooks (agent board, question 7fa8c7a5).

## On the unit

Not tested.

## Stock flows

Stock only, in the emulator (`ot_emu`, MKII panel, stock OS 1.40C, empty project, 6 December 2026), to plan the module: LFO SETUP ([FUNC]+[LFO]) lists LFO 1, LFO 2, LFO 3 and DESIGN on the left; knob A is PMTR, B WAVE, C MULT, D TRIG, E SPD, F DEP, for the LFO picked in the list. A fresh Part's LFO 1 shows PMTR SRC PTCH with DEP 0. One detent on A left PMTR at PTCH; thirteen moved it to RATE. Not hardware evidence.

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
