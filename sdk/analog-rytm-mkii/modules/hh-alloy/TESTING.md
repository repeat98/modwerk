# HH Alloy testing

Record only what was observed, on a named build.

## Host tests (0.1.0-experimental, 28 Nov 2026)

`tools/run_host_test.sh` builds the voice (`src/ha_rom.c`, `tools/rom_test.c`) and the synth engine kept for reference (`src/ha_dsp.c` with `-DHA_SYNTH`, `tools/host_test.c`) for the host with dsp.h's EMAC model and UBSan and runs both; on this macOS it needs `HA_CFLAGS="-isysroot …/MacOSX26.5.sdk"`. All passed. The voice's 21 checks:

- The table: 16,000 samples at 32 kHz (500 ms), every one a 6-bit value. TUN 64 reads 2/3 of a table sample an output sample (32 kHz); TUN 0 and 127 move it −750 and +738 cents.
- DEC 127 follows the table's own fall (the gain moves 0.58 dB from 100 to 400 ms) and the hit ends with the table at 497 ms. The last 32 ms step at most 0.006 a sample against a 0.68 peak: no click at the end. DEC 0 is under −90 dB after 300 ms; DEC 64 rings 68 dB louder than DEC 0 from 200 to 300 ms. A DEC change after the hit leaves its tail as it was.
- STK 127's first 4 ms are 4.3 dB over STK 64's, STK 0's first 2 ms 14.6 dB under; after 10 ms STK changes nothing. COL 0, 64 and 127 brighten it in order. Velocity 127 is 8.6 dB over velocity 30.
- The defaults at velocity 127 peak at 0.68; every knob at its ends peaks at 0.70 and never wraps. The mean is 0.011: the hit's own DC, kept (README). TUN 127 ends at 325 ms, TUN 0 at 766 ms. A retrigger starts no louder than the ringing hit.

## Builds

On the development base's voices variant (`879c6c23`), linked by `scripts/link-image.mjs` on stock OS 1.74, store layout 0x92b7e214:

- `HA21`: the ROM voice as a prototype beside the synth engine (`-DHA_ROM`), sha256 `123d5e153b6f068981b6438e58bad3d94758dc847b7cddccf434e99b4820aa4a`.
- `HA22`: this version, sha256 `42906dbb2e872144cab4609c6f0ef89e5d4bbc258ad9d4f0cb6e16736276a884`, ramSpare 86,528 B against 105,256 B for the base alone (18,728 B for the module). HA22 adds to HA21 the fade of the table's end in playback, the single type and the unlabelled E, F and G; its voice is the same.

## rytm-emu (2ac0f1f, 28 Nov 2026)

HA22, two scratch cases (not in the repository): HH ALLOY chosen on CH, notes with DEC, STK, COL and TUN at their ends, then the link still answers and slot 41's meter counted blocks: pass. The SYNTH page reads TUN DEC STK COL above, three unlabelled dials and LEV below. The six cases in `sdk/machines/analog-rytm-mkii/tools/cases/hh-alloy/` need a unit (sound): not run.

## Unit (28 Nov 2026)

One MKII on OS 1.74, its flash holding the development base SC02; every build RAM-booted over the link (`rytm_link.py ramboot`), nothing written to the flash.

- `HA21`, the base's `mw_voice_meter` for slot 41, the developer's pattern on pad 10 (OH), 10 s: 2.27 % of the audio block mean over 9,429 blocks (the voice rang 63 % of the time), the dearest block since boot 3.06 %. By ear, the developer: "the best hat I've ever heard"; with DEC at 127 the end of the hit clicked.
- `HA22`, by ear, the developer: no click at the end with DEC at 127.
- `HA23` (29 Nov 2026): HA22's voice with E, F and G marked as having no parameter (`MW_VOICE_NONE`, names 0), linked on a voices development base built from the base change in repeat98/modwerk#2402 (`7a0920789`, dev base `3168fcf2`), sha256 `00342a00c3e18cf3ff96550fdac9b10de85309b67c134a5652311fc6f6ef89a3`. The developer, on the unit: HH ALLOY opens on pads 9 and 10, and E, F and G show stock's dithered boxes, as on CY CLASSIC. In rytm-emu the same image passed that base's `knob-none` case (CCs, turns and a lock on E, F and G change nothing; TUN takes all three). This version keeps the unlabelled dials until that base is in `main`.

The design before this one, the synth engine (twelve sine partials and three noise bands, HA06 to HA20 on the same unit and day), measured 8.8 to 10.6 % mean and 13 to 15 % at the dearest block, and the whole unit at 81.2 % mean against 68.5 % with stock's OH CLASSIC on the same pattern (`core_audio_load`, HA17); that cost is why the hit became a ROM.

A lesson for C or assembly in a voice: HA16, with inline assembly that loaded `%0` (a `"+m"` operand: the struct's first word) where it meant `%1` (its address), hung the unit at the first note; a power cycle brought SC02 back. rytm-emu gave `FAULT vector 4` on the same image and passed the corrected one (HA18), whose assembly then matched its C on every block (3,718 blocks, 0 differing words). Run a new image in rytm-emu before the unit.

## Not tested

- The six cases on a unit: page (its reference to record), select, decay, DEC held at the hit, CH/OH choke, velocity.
- The whole unit's load with HA22 (`core_audio_load`), a project save and a power cycle, locks on the sequencer, both CH and OH tracks playing, the analog filter after the voice by ear.
