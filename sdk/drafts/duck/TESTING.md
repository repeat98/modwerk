# DUCK 0.1.0-experimental

## Local tests

Run verify.py with the repository's DSP host, assembler, disassembler and a C compiler. No firmware or project data enters these tests.

- host_test.c exercises seven speeds, 60–240 BPM, clock wrap, a tempo change, a seven-step loop, two slots sharing a frame, stop/restart and a swung edge.
- The assembled DSP ran against a synthetic phase stream. Fifteen rate and time combinations matched a floating-point reference within 27 counts on a 4,000,000-count input. Includes a recovery that crosses a beat.
- Dry at zero amount, stopped transport and absent stream. Full attenuation at AMT 100 with instant attack. Two state seeds and both cores. Splits at samples 1, 5 and 15 matched unsplit output under control changes.
- Peak observed in the two-core split test was 40.6 executed instructions per sample per core with one instance each. The design target is below 100. Euclid's TESTING.md reports 314.19 for split SPRING REV. No matched stock comparison yet.
- 154 DSP program words, five X state words per slot, no Y buffer. One input halfword per frame per active lane. No stock patch sites.

## Pending

No physical unit or full-system emulator run. Not tested for listening quality, aliasing, DC, clipping, live changes of Part, external clock or actual USB timing. Measure frame cost and verify the exact package on both cores with stock effects, Analog BD and other inserts. Check locks, scenes, live speed and swing changes, dual inserts, transport, save and reload, replacement, removal and reboot on a disposable project before release.
