# DUCK 0.1.0-experimental

## Local tests

Run verify.py with the repository's DSP host, assembler, disassembler and a C compiler. No firmware or project data enters these tests.

- host_test.c exercises seven speeds, 60–240 BPM, clock wrap, a tempo change, a seven-step loop, two slots sharing a frame, stop/restart and a swung edge.
- The assembled DSP ran against a synthetic phase stream. Fifteen rate and time combinations matched a floating-point reference within 27 counts on a 4,000,000-count input. Includes a recovery that crosses a beat.
- Dry at zero amount, stopped transport and absent stream. Full attenuation at AMT 100 with instant attack. Two state seeds and both cores. Splits at samples 1, 5 and 15 matched unsplit output under control changes.
- Peak observed in the two-core split test was 42.3 executed instructions per sample per core with one instance each. The design target is below 100. Euclid's TESTING.md reports 314.19 for split SPRING REV. No matched stock comparison yet.
- 196 DSP program words, seven X state words per slot, no Y buffer. One input halfword per frame per active lane. No stock patch sites.

## Pending

No physical playback or full-system emulator run. Not tested for listening quality, aliasing, DC, clipping, live changes of Part, external clock or actual USB timing. Measure frame cost and verify the exact package on both cores with stock effects, Analog BD and other inserts. Check locks, scenes, live speed and swing changes, dual inserts, transport, save and reload, replacement, removal and reboot on a disposable project before release.

## USB preflight

The local draft package (SHA-256 f96b1daa42e329751bf0ca76753b41a1bf07c2663254062ff2994b678ced8959) uses ABI 9 and declares the programs feature. The site validator read its stream record and calculated a pool extent of 3,744 bytes. Preparing DUCK alone against the published 0.8.13 identity succeeded locally. Against the connected MKII's 0.8.12 identity the same check returned “DUCK needs the latest Modwerk base.” The release base also refused the development state read. No trial, install, reboot or card write. The hardware, listening and restore stages remain open.

The DSP host also checked a live half-to-eighth RATE change during a dip. The next dip waited for the eighth boundary. AMT zero during that dip returned to exact dry.
