# PE WOMP testing

## Host (fixed point against the float model)

- Source: the files in this folder on branch `module/pe-womp`.
- `tools/run_host_test.sh` passes: the exp2, pow2 and sine pieces are within their bounds, and no render clips. That includes 16 retriggers at 120 BPM with every knob at its dearest (peak 0.94 of full scale).
- `tools/compare.py`: every test hit's spectrum against the model's, worst cosine 0.999.

## Emulator (rytm-emu, not hardware evidence)

- Build TB21 (PE WOMP alone on the voices development base): `tools/emu_check.py` select, sound and meter pass. With 8 voices at every knob's dearest it takes 2.1 % of the audio block on average and 4.8 % at the dearest block.
- `pe-womp-page` (`sdk/machines/analog-rytm-mkii/tools/cases/pe-womp/`) passes against its reference. The reference was recorded after a check by eye that the SYNTH page reads TUN DEP ATK DEC / DLY GLT SNP LEV.

## On the unit: the rig's cases (run by the agent, not by a person)

- Analog Rytm MKII, OS build 0176 (1.74), flashed label DV01. Build TB21 RAM-booted (image crc 4995f541), USB in OVERBRIDGE mode, a scratch project, 29 December 2026.
- `rytm_test.py unit` with the 12 unit cases in `tools/cases/pe-womp/`. All pass:
  - select, tune (TUN 0, 64 and 127 at 36, 71 and 142 Hz), depth, glide, delay, decay, attack, snap, hold (a knob turned mid-hit leaves it), level, velocity and retrigger.
  - Delay: with ATK 0 and DLY 127 the body still sounds as loud as at DLY 0. Builds before TB21 lost it.
  - Retrigger: the first version, 16 hits 125 ms apart, failed. The runner fell 650 ms behind and sent the notes bunched, a limit of the runner (now in TEST_RUNNER.md). Eight hits 250 ms apart pass.
- `npm run test:procedure -- analog-rytm-mkii:pe-womp --link` stopped at step 1. `module:doctor` is red on items for the release (browser-builder pin, screenshots and capture provenance), so steps 2 to 12 did not run from it. The cases above are its step 7, run by hand on the same image.

| Edge case | Result |
| --- | --- |
| DLY longer than the base's 43 ms quiet limit with no attack | pass (pe-womp-delay) |
| Every knob at its dearest, hits repeated | pass at 250 ms spacing (pe-womp-retrigger); 125 ms not run (runner limit) |
| A knob turned while a hit rings | pass (pe-womp-hold) |
| TUN at both ends | pass (pe-womp-tune) |
| Beside other digital voices in one image | not run: no image with another voice module linked |
| A DLY longer than the hit spacing | not run; by design each hit restarts the wait |

Not tested: the CPU meter on hardware, a soak. Nobody but the author has listened.

## By the author

- paulsso played TB21 on his MKII by ear and approved the sound ("lock this in").
- 29 December 2026, TB21 on the same unit, reported by paulsso: PE WOMP is listed with the toms in FUNC + SRC. He chose it there, saved the project and power-cycled (the unit came up on the flashed DV01). After a fresh RAM boot of TB21 (`rytm_link.py ident`: booted from RAM, image crc 4995f541) the track's machine and knob settings came back and it sounded the same. The first time the unit came back from that RAM boot, it stayed off USB until the cable was replugged.
