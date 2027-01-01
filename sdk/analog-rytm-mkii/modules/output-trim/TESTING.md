# Output Trim testing

Version 0.1.0-experimental. Five builds, all flashed by the author: XX01; XX02, whose audio loops are lighter (`src/mix.s`); XX03, with a menu icon and level bars; XX04, with another level for CH/OH in MAIN; and XX05, this source, which corrects what the measurements below found. The manifest's `sourceSha256` names XX05's source: `cat label.s main.c mix.s trim.h | shasum -a 256` in `src/`.

## On a computer (30 December 2026)

`tests/host_test.c`, built with Apple clang and `-fsanitize=undefined` against `src/trim.h`. All passed.

The model it runs against: the converter words a block reads carry the level words sent four blocks earlier, to the power 1.0705, as measured on a unit (below).

| Check | Result |
| --- | --- |
| Every trim at 0 dB writes nothing | pass |
| BD at -12 dB and CH/OH at -3 dB reach those levels within 0.02 dB; the other outputs do not move | pass |
| Main sum, delay send, reverb send and voice words against the untrimmed ones, settled | worst error -104.0 dB of full scale |
| The same while the trims move | worst error -81.7 dB of full scale |
| The effect returns, PRE and POST: untouched at 0 dB, 124 frames later with a trim on, on every switch between the two | pass |
| Back to 0 dB: stock's routing again | pass |
| During an audio hold (OS 1.74 runs the hook but refreshes no level or mask): the trim is not applied twice, no voice leaves the main sum, and going back to 0 dB restores stock's words | pass |
| ROUTE TO MAIN off keeps a voice out of the sum | pass |
| Every voice near full scale at -12 dB: clamps, never wraps | pass |

This shows the arithmetic, not that the board behaves like the model.

## Compiled for the ColdFire (30 December 2026)

`scripts/build-elemod-packages.mjs` with m68k-elf GCC 16.2.0 and binutils 2.47, built natively on macOS from the pinned sources, not in the pinned container. Source: this folder at commit 8d5330003.

- Compiles without warnings; two builds are identical.
- The project's late-combine check passes.
- Audio interrupt stack: 116 bytes of the 512 allowed; the three assembly loops add 24 bytes at most, counted by hand.

## Linked with OS 1.74 (30 December 2026)

`scripts/link-image.mjs`, stock `cb0f99d6…`, base 0.7.1 (`644850ab`, send-bus). Image XX05, `5b7fd959…`, set CRC `5d9c1ab7`; two links are identical. Private to the author's computer. XX04 was `7eb57239…` (`0326d6ad`), XX03 `06cb0b46…` (`56e46f04`), XX02 `4771414d…` (`73d541a2`), XX01 `cd64a0a1…` (`abeadcd8`), all with the same storage layout.

- Against the base alone: 6,580 bytes of shared RAM and 2,480 bytes of flash. 3,664,880 and 1,162,704 bytes stay free.
- Read in the author's own OS image: in the normal audio path the level words and the mask are written before `ev_fx_sends`, and the two later calls that take the converter buffer come after it. The effect returns are written afresh each block, before it, in a hold too.
- The same reading found the audio hold (`0x8000e578`). The first version trimmed its own trimmed levels there; the host test now covers it. Which user actions start a hold was not established.

## In the emulator (30 December 2026)

Images XX01 to XX05 in rytm-emu `2ac0f1f`, headless `dtboot`, cold boots on a fresh card. Its analog voices are stubs: this shows the page and the words the OS sends to the board, not sound. XX05's level words differ from the others' only by the corrected law. The full list below ran on XX03; XX05 ran the page, the steps, the level words, the mask and the power-off again.

| Check | Result |
| --- | --- |
| Boots; GLOBAL > OUTPUT TRIM, after SYSTEM; YES opens the page, NO goes back to the menu | pass |
| A and H step by 0.5 dB; E stops at -12.0; A, E and H stop at 0.0 | pass |
| B, then arrows, YES and LEVEL/DATA with the page open: SD's -2.0 stays and the page stays | pass |
| FLTR with the page open does nothing, as in the GLOBAL menu on the base alone; GLOBAL leaves the page and the menu | pass |
| BD hit with the trim at -6.0 dB: its level words are 5356 in XX05 (5118 before) where the base alone writes 10212: -5.6 dB in the word, -6.0 dB at the output by the measured law | pass |
| The main-disable mask is 0xff with a trim on, and stock's 0x00 again once all are at 0 dB, with BD's level words back at 10212 | pass |
| BD -6.0 and MT/HT -12.0 come back after a power-off and a cold boot on the same card | pass |
| Faults in any run | none |

## The assembly against the C (30 December 2026)

`trim.h` compiled with `mix.s` for the ColdFire ran on rytm-emu's processor, and `trim.h` alone on the computer, over the same random blocks: 60 cases of 48 blocks, with overloaded words, trims moving, a hold and no sends among them.

- Every word written is identical, 1,892,160 in all. MACSR, the accumulators and the saved registers come back as they were.
- This ran on XX02's code. XX05 has the same `mix.s`; its other C, the level law and the held-back returns, was not compared this way.
- The dearest block takes 7,606 instructions, against 13,828 for XX01's code. The emulator counts instructions, not the unit's waits.

## On a unit (reported)

hervemoussalli-ui, 30 December 2026, their Analog Rytm MKII, OS 1.74, image XX01 (`cd64a0a1…`) flashed with Elektron Transfer. By ear, nothing measured. The steps they were given: a new project, a pattern with BD, all trims at 0.0, then BD's trim down to -12.0 and back while it plays.

Their report: it works as they wanted; the sound is exactly the same; no clicks, no noise, no distortion.

They did not report separately on the other seven outputs, the delay and reverb, or a power cycle.

## Levels and timing on a unit (30 and 31 December 2026)

XX04 by ear, reported by the author: the main mix sounds different, not only with CH/OH's trim down but with another one down too.

So it was measured on the same unit: its twelve USB channels (MAIN and the eight voices, sample-aligned) recorded for 20 to 24 s a take, the main volume untouched. The voices were fitted to MAIN by least squares.

| CH/OH alone, with its effects on: G at -12.0 against all at 0.0 | XX04 | XX05 |
| --- | --- | --- |
| The drum reaches MAIN | 2.58 ms later | 2.58 ms later |
| Its first effect return after it | 2.92 ms at 0.0, 0.34 ms at -12.0 | 2.90 ms at 0.0, 2.92 ms at -12.0 |
| The most MAIN changes in any third of an octave | 9.2 dB, near 200 Hz | 0.5 dB, above 20 kHz; 0.4 dB below that |
| The drum's own USB word | 0.8 dB low | within 0.1 dB, 0.3 dB in one band |

So the drums came later and their effects did not. XX05 holds the returns back as long.

| Eight drums, dry, against all at 0.0: a voice's USB word | XX04 at -6.0 | XX04 at -12.0 | XX05 at -12.0 |
| --- | --- | --- | --- |
| BD, SD, RS/CP, BT, LT, MT/HT | -0.40 to -0.45 dB | -0.80 to -0.90 dB | -0.03 to +0.05 dB |
| CH/OH, CY/CB, which vary from hit to hit | -0.45, -0.30 dB | -0.66, -0.65 dB | +0.52, +0.10 dB |

- The analog level follows its word to the power 1.0705, so a -12 dB word gave -12.85 dB. The table of words now allows for it. The rear outputs share that level control; their jacks were not measured.
- On stock, the drums reach MAIN at -9.2 to -9.4 dB of their USB word (200 and 500 Hz), MT/HT 0.81 dB and CH/OH 0.51 dB lower. Through PRE in XX05: -9.1 to -9.3 dB, MT/HT -10.1 dB. From 4 kHz up CH/OH reads -10.1 to -10.8 dB on stock and -10.0 to -10.3 dB through PRE. Below 1 kHz, where that pattern's hi-hat has little sound, its fit is not reliable: up to 1.9 dB high in the mix of eight, though within 0.2 dB when it played alone.
- XX05 by ear, reported by the author, asked whether the main mix stays the same when a trim is turned down: "Yes, the same". Asked for a click as a trim leaves or returns to 0.0 during a long reverb, where the returns jump by 124 frames: "No click".
- All takes used the levels and velocities of their patterns as they were; the law was not measured at others.

## Audio load on a unit (30 and 31 December 2026)

The same unit, read over USB with the base's `load` request, 30 s a reading in half-second windows. One busy pattern playing throughout; the author set the trims.

| Image | Trims | Mean | Dearest window | Dearest block |
| --- | --- | --- | --- | --- |
| XX01 | all at 0.0 | 73.1 % | 75.1 % | 87.1 % |
| XX01 | all at -12.0 | 84.5 % | 86.9 % | 98.8 % |
| XX01 | all at 0.0 again | 72.9 % | 75.0 % | 85.5 % |
| XX02 | all at 0.0 | 72.8 % | 75.0 % | 85.9 % |
| XX02 | all at -12.0 | 80.4 % | 82.2 % | 93.3 % |
| XX02 | all at 0.0 again | 72.8 % | 74.7 % | 87.5 % |
| XX05, a lighter pattern | all at -12.0 | 60.2 % | 61.2 % | 68.7 % |
| XX05, the same | all at 0.0 | 54.0 % | 54.9 % | 63.2 % |

All eight trims together add 11.5 points in XX01, 7.6 in XX02 and 6.2 in XX05, on its lighter pattern. XX05 also copies the effect returns at 0 dB; that cost was not measured by itself. The dearest block since the start, between readings included, was 93.7 % on XX02 and 87.5 % on XX05. One to seven trims were not measured.

XX02 by ear, reported by the author after these readings, asked how it sounded with the trims down: "Same, no problems". They did not say which rear outputs they listened to, or name the delay and reverb.

XX03, reported by the author, asked how it looks and works on their unit: "Looks good". Asked next whether they had checked the other seven rear outputs, the delay and reverb with trims on, and the trims after a save and a restart: "Yes, all fine". One answer for all three, by ear, nothing measured.

## On a unit, stock OS (reported)

hervemoussalli-ui, 30 December 2026, their Analog Rytm MKII, no mod: BD's rear output gets quieter when TRACK LEVEL is turned down. The unit runs OS 1.74 (reported). Nothing was measured.

## Not tested

- The page closing when another screen covers it, and the C, D, F and G knobs one by one (all eight reached -12.0 together).
- The audio hold, outside the host test.
- Levels at the rear jacks themselves, against the trims.
- Returns set to POST, the compressor and the distortion, measured with trims on, and send effects (CHORUS, FLANGER, PHASER).
- The seven other outputs' jacks and a power cycle on XX05: reported on XX03.
- USB drum channels.
- Clicks when a project loads, and with loud, sustained sounds on several tracks.
- Noise at -12 dB, measured, and loud mixes.
- Locked pan and level changes with trims on, and the level law at other TRACK LEVELs and velocities.
- Audio played in over USB with a trim on: it probably comes 2.6 ms later too.
- Changing projects, above all while playing.
- A project saved with trims, opened and saved again on a build without the module: whether the trims are still there afterwards.
- Playing beside other modules: they only link (below).

## Package, 30 December 2026

`sdk/imports/packages/output-trim/output-trim-0.1.0-experimental-os1.74.elemod`, SHA-256 `a666ccc2…`, from commit 8d5330003. Built with `scripts/build-elemod-packages.mjs` and the author's own GCC 16.2.0 and binutils 2.47, not in the pinned Docker toolchain; the same compiler rebuilds the committed TURING, Wavefolder and Voice DAC packages byte for byte. Linked on the base it gives XX05 byte for byte.

## Test procedure, 0.1.0-experimental, 30 December 2026

`npm run test:procedure -- output-trim --package XX05.syx --no-unit`, on the image the package links (`5b7fd959…`). Step 1 needs a record here before it can pass, so it ran with a placeholder line that this entry replaces.

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks | passed |
| 2 | Beside every other module | not run: the tool covers the Octatrack only. By hand: linked with each of the 43 other OS 1.74 modules in the catalog, one at a time. 40 link. Voice DAC and Sidechain Shaper are refused, as declared. Audio In FX 0.3.2 does not fit this base, with or without Output Trim |
| 3 | Name the build | passed: `5b7fd959…` |
| 4 | DSP cost model | not run: Octatrack only |
| 5 | Emulator rehearsal | not run: scripted cases need a development base. The emulator checks above ran on this image |
| 6, 7, 10 | Read the unit, scripted pass, put back | not run: no development link in this build |
| 8 | Soak | not run: none for the Rytm yet |
| 9 | Cost on the unit | no tool for the Rytm; read by hand, see Audio load above |
| 11 | Agent by hand | in the emulator only: the page, its limits and its keys match the README |
| 12 | The author's own stage | reported and measured, see above: the main mix on XX05, BD on XX01, the other seven outputs on XX03, the delay and reverb, and a power cycle with trims saved. Other modules beside it are open |

Tested on a unit: image 5b7fd959 (package a666ccc2), Analog Rytm MKII OS 1.74: the main mix by ear, as reported by hervemoussalli-ui, its levels and timing recorded over USB, and the audio load. The page, the rear outputs by ear and a power cycle with trims saved were reported on images 06cb0b46 and cd64a0a1.
