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

Not tested: a soak. Nobody but the author has listened.

## The pinned package on the unit (run by the agent, 29 December 2026)

- `sdk/imports/packages/pe-womp/pe-womp-0.1.0-experimental-os1.74.elemod` (sha256 98041438…), built in the pinned toolchain (`scripts/build-elemod-isolated.sh` at 1b94c5f8c, then `scripts/package-elemod-recipe.mjs`). Linked alone on the voices development base f88f4a32 as PW01 (sha256 1a0f411d…). Its run section has the same crc as TB22's (b96b5acb), and the unit reported the same image crc (287a26d8). The package takes 11,888 bytes of the mod area (`ramSpare` 3,682,204 for the base alone, 3,670,316 with it).
- `rytm_test.py unit cases/pe-womp --image PW01.syx`: all 12 cases pass.
- The machine-list and SYNTH screenshots in `media/` were read from the unit running PW01 ([capture.json](media/capture.json)).

## Cost on the unit (measured by the agent, 29 December 2026)

- TB21 RAM-booted on the same MKII, scratch project stopped. Every knob at its dearest (DEC, DEP, DLY, GLT, SNP and ATK 127). Hard notes every 250 ms for 20 s. The base's `mw_voice_meter` for slot 38 was read over the link (`mem`), and the whole unit's audio load with `rytm_link.py load`. The script is outside the repository.
  - One voice (LT): it rendered for 30,296 blocks, which means it rang the whole time. Mean 4.95 % of an audio block, dearest block 8.10 %. The unit's load window went from 49.1 % at rest to 56.0 % (window peak 67.1 %).
  - Two voices (LT, plus MT and HT, which share one voice): 60,576 blocks, mean 4.65 % a voice-block. Load window 48.9 % to 59.3 % (window peak 77.3 %, the peak since boot 79.2 %). No CPU or OVR warning was asked for or read from the screen.
- For comparison, HH ALLOY (a sample-table voice) measured 2.3 % and a synthesised voice 8.8 %, so PE WOMP sits between them. The emulator's figure above is not comparable: it counts instructions only, not cache refills.
- TB22 (29 December 2026): body modes that wait out DLY with nothing of the last hit in them are no longer turned, and the bend turns the body's rotations every other block. Same spectra in the host tests (cosine 1.000 against TB21's renders); paulsso by ear on the unit: sounds the same. One voice on LT, as above: DLY 127, mean 4.78 %, dearest block 7.27 %; DLY 0, mean 5.30 %, dearest 10.83 %. The load window went from 39–40 % at rest to 47 %. Emulator, 8 voices: 1.9 % mean, 4.5 % dearest.

## By the author

- paulsso played TB21 on his MKII by ear and approved the sound ("lock this in").
- 29 December 2026, TB21 on the same unit, reported by paulsso: PE WOMP is listed with the toms in FUNC + SRC. He chose it there, saved the project and power-cycled (the unit came up on the flashed DV01). After a fresh RAM boot of TB21 (`rytm_link.py ident`: booted from RAM, image crc 4995f541) the track's machine and knob settings came back and it sounded the same. The first time the unit came back from that RAM boot, it stayed off USB until the cable was replugged.
