# PE WOMP testing

## Host (fixed point against the float model)

- Source: the files in this folder on branch `module/pe-womp`.
- `tools/run_host_test.sh` passes: exp2, pow2 and sine pieces within their bounds; no clip in any render, including 16 retriggers at 120 BPM with every knob at its dearest (peak 0.94 of full scale).
- `tools/compare.py`: every test hit's spectrum against the model's, worst cosine 0.999.

## Emulator (rytm-emu, not hardware evidence)

- Build TB21 (PE WOMP alone on the voices development base): select, sound and meter pass; 8 voices at every knob's dearest, 2.1 % of the audio block mean, 4.8 % at the dearest block.

## On the unit

- Analog Rytm MKII, OS 1.74, build TB21 RAM-booted (image crc 4995f541), on paulsso's unit: played by ear by the author. No test procedure cases have been run yet.
- Not tested: `docs/TEST_PROCEDURE.md`, the CPU meter on hardware, a project save and power cycle, beside other digital voices.
