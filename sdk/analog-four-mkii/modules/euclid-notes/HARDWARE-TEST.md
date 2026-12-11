# Author-reported hardware test

This report records the developer's observations on an Analog Four MKII running
stock OS 1.56 with the EU01 test image, Euclid Notes 0.1.0-experimental.

- Image SHA-256: `d01c04da4d07f998c4235f8e2b95308dd183d29d1e430888eb03494b97112e7e`
- Tester: `dylthom`
- Test date: 2026-11-05 (the date of the final reported compatibility checks)
- Duration: not recorded
- Evidence source: developer reports in this conversation; no device capture or
  direct device dump was collected.

## Reported results

- A 16-step, four-hit C-major pattern with both octave bounds at zero and fixed
  velocity 100 sounded and showed triggers at steps 1, 5, 9 and 13.
- A 64-step pattern with 20 hits, octave bounds −3/+2 and random velocity
  bounds 80–120 produced a wider pitch range and varying velocities.
- Generating on an occupied track displayed `TRACK USED`; attempting generation
  during playback displayed `STOP FIRST` without adding notes.
- After saving the pattern, clearing it with stock controls, and loading it
  again, the notes returned. A test project also survived a power-off/on cycle
  and continued to play.
- A second synth track could be used independently. The developer later
  withdrew an apparent missing-track report as looking at the wrong track.
- Stock note editing remained usable; the custom pages stayed off FX/CV; OSC1
  and GLOBAL worked normally.

## Limits of this report

The developer did not read back every note, velocity or octave endpoint, so the
hardware report does not establish exhaustive scale/range correctness. The
duration and every track/length combination were not recorded. Stock removal
and recovery, worst-case CPU load and exhaustive compatibility remain
untested. Emulator checks provide additional software evidence but are not
hardware measurements.
