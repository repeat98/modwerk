# Turing testing

Work in progress (0.1.0-experimental). Nothing here qualifies a release yet. Keep firmware, dumps and build outputs
out of this folder.

## Host tests

`tests/host_test.c` (register, LCK, LEN, depth, scale snapping, bake preview): all pass (22 December 2026).

## Development builds, 22 December 2026

Built from branch `module/turing` (on upstream `0f5be3923`), linked with `link-image.mjs` on the plain development
base (core 0.7.1) and stock OS 1.74, Turing as the only module. Unit: paulsso's Analog Rytm MKII, flashed development
base DV01, test builds RAM-booted over USB.

| Build | Where | Observed |
| --- | --- | --- |
| TU03 | rytm-emu | Boots, no faults. LFO steps LFO, TURING, LFO. Loop cells, DST list, bake writes locks. |
| TU04 | unit | TURING page, DST list, LCK below 64 rewrites while playing, YES bakes (DST back to OFF). BD TUN locks in whole semitones; CH LEV bake matched the loop exactly at LCK 127, DEP +63. |
| TU06 | rytm-emu | All four values always on the page; FUNC + turn on C sets LCK 64 from 34 and from 104. |
| TU07 | unit | Plain trig keys on TURING go to stock (trigs, GRID RECORD) and leave the loop alone; FUNC + T16 flipped cell 16. |

Not tested yet: the trig LEDs (loop while FUNC is held, trigs given back on release), audio of baked locks judged by a
person, persistence across a power cycle, Turing beside other modules, CPU load. Live modulation is not possible yet:
it needs a base hook (ev_param_words), not yet proposed.
