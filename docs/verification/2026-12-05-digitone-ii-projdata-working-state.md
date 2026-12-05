# Digitone II: module project data across a power cycle, and Voice Spread on a unit, 5 December 2026

The contributor's Digitone II (@prodbysmolec), OS 1.12. The agent drove the unit over the development link (keys, encoder turns, the screen) and recorded its sound over USB audio; the developer flashed with YES and power-cycled the unit. Issue #2683.

- **Images:**
  - **A, flashed:** the development base `a158dc917c68d70c61d895085da9f6451dafa6c54ee198a27a50dd061a641583` (the dev stack's package; its record, `2026-12-05-digitone-ii-dev-stack-on-a-unit.md`, is on the stack's branches) with Voice Spread 0.1.0 `9ce8ff19564deedd1531f60a3b4d2be3f898aab0a8e243db1d6aa20a3a17f0f5`, linked by Elekloader 0.11.0's patcher: `.syx` `ef14a48c4fe21da1f06992dfe12edbcb49209dfe71dad3e2b0c39f53b5d26f04`.
  - **B, earlier the same day:** the plain base `7a60d82e…` with the same Voice Spread package, `.syx` `156719fd48820ebf7bbc5e5a8eca413abbf25dcb8c8162ac83d6b4392edc3def`, flashed. No link, so the developer ran it by hand.
  - **C, booted from RAM:** this branch merged onto #1842's head `4ef2c9abd`, development base `debe5195c0404e5a20aa92be00423de9f836fc4e265512ef37d3d054442688c1` with the same Voice Spread package, `.syx` `90c0374a0a99a6b7af0fffcf8711598ad4c5fde3a54e1c95cc8c5fad0d371981`, through `dn2_link.py ramboot` (nothing written to the flash).
- **This branch's plain base:** `b1f5b05c18bf63524ca83d04dc832b0b290a18fdcfe5d6b33b8b9eafa2eceea3` (.run 3,920, .bss 3,604 bytes, 14 sites), GCC 16.2.0 and binutils 2.47 as `base-binding.json` records.
- **Sound:** the unit's USB audio inputs 0 and 1 (the main out, left and right), 48 kHz, recorded on the host. Pan per note is (R − L) / (R + L) of the two channels' RMS.

## The bug (images B and A)

| Check | Result |
| --- | --- |
| B: VOICE SPREAD 75, the developer's save, a power cycle | both rows OFF |
| A: VOICE SPREAD 75, FILTER SPREAD LOW, SAVE PROJECT AS into an empty slot, another project loaded, this one loaded again | 75 / LOW |
| A: a project saved without the module | OFF / OFF |
| A: the project with Attack Time and Voice Spread changed, another project chosen: stock asks SAVE … BEFORE LOADING?, YES, this one loaded again | Attack Time and Voice Spread as changed |
| A: FUNC + SETTINGS | not a save on OS 1.12: it closes the menu (PROJECT has LOAD, SAVE AS and MANAGE) |
| A: saved Attack Time 10 and Voice Spread 100 / OFF, then unsaved Attack Time 20 and Voice Spread 25 / HIGH, a power cycle | Attack Time 20, Voice Spread 100 / OFF: stock kept its unsaved change and lost the module's |
| A: saved, then only Voice Spread changed, another project chosen | no SAVE … BEFORE LOADING?; the change is lost |

**Why** (read from OS 1.12): stock keeps the unsaved project as its file image in RAM (0x405ce96c), writes the whole block to the eMMC at power-off and loads it at boot, so the base's load hook reads the header from that working image. Stock refreshes parts of the image when they change; the header, where `core_projdata` lives, only when the project's `changed()` runs with flag bit 6 (0x40) or with every bit. Nothing called it after a module changed its data, and nothing set stock's "project changed" flag either.

## The fix (image C, then image A)

| Check | Result |
| --- | --- |
| C: SAVE PROJECT AS, then only Voice Spread changed (75 / MID), another project chosen | stock asks SAVE 'NEW PROJECT' BEFORE LOADING? |
| C: YES, the other project loaded, then this one again from the unchanged other project | 75 / MID, and no question when leaving the unchanged project |
| C: unsaved 25 / LOW (Voice Spread only), then a power cycle: image A boots | **25 / LOW**: the working image carried the module's change |
| A (without the fix), the same: SAVE PROJECT AS, only Voice Spread changed, another project chosen | no question, the project loads at once (the control) |

## Kit data (image D)

The same gap held for module kit data (`core_kitdata`): a stock sound edit writes its value straight into the kit's record in the working image and never runs the kit serializer, so a module's kit blocks waited for that kit's next serialization. Tested with a local test module that is not part of this pull request (`kitdata-test`: one byte per kit, tag `KTST`, a PERSONALIZE row KIT DATA TEST 0–9 for the kit on), using the link's `reboot` (#2685, a draft on top of #1842) in place of a power cycle:

- **Image D0, before the kit fix:** this branch at `541645d29` merged with #2685, development base `6ee31d89…`, with Voice Spread and `kitdata-test`, `.syx` `2c4d4b77d080f05b96c6a3988a56e1416843544b53c5f658afd4e791d6825fab`, booted from RAM.
- **Image D, with the kit fix:** this branch merged with #2685, development base `e020ad7e32fdbd1ad2fc24751a3d173c30a93fdf3c120b3f012293af750b5a88`, with Voice Spread and `kitdata-test`, `.syx` `42c1c6b51f19c093942562166ed03e2883cea83985e1e7e319a7acb79659816a`, booted from RAM.

| Check | Result |
| --- | --- |
| D0: KIT DATA TEST 5 (only the module's kit data), `reboot`, image D0 booted from RAM again | 0: lost. Voice Spread's 25 / HIGH, changed earlier, was kept |
| D: KIT DATA TEST 7, `reboot`, image D booted from RAM again | **7** |
| D: SAVE PROJECT AS, then only KIT DATA TEST changed (7 → 5), another project chosen | stock asks SAVE 'NEW PROJECT' BEFORE LOADING? |
| D: YES, then this project loaded again from the unchanged other one | no question; KIT DATA TEST 5 |

## Voice Spread's sound (image C)

Track 1, the project's sound (FM, ALGO 1), C4 notes sent over USB MIDI, one note at a time so each takes the next voice; 16 notes.

| Setting | Pan of the 16 notes |
| --- | --- |
| VOICE SPREAD OFF, FILTER SPREAD OFF | +0.00 on all 16 |
| VOICE SPREAD 50 | −0.35 +0.36 −0.14 +0.15 −0.24 +0.25 −0.05 +0.05 −0.41 +0.41 −0.20 +0.20 −0.30 +0.31 −0.10 +0.10 |
| VOICE SPREAD 100 | −0.80 +0.83 −0.29 +0.30 −0.52 +0.54 −0.10 +0.10 −0.98 +0.99 −0.40 +0.41 −0.66 +0.67 −0.20 +0.20 |

Neighbouring voices go to opposite sides, the pairs are symmetric, 100 puts the outermost voices hard left and right, and OFF is the stock sound. For FILTER SPREAD the track's filter frequency was turned down to 62 and C6 notes played, so the voices' cutoffs land near the note: with FILTER SPREAD OFF every note's level was 0.007, with HIGH they ranged from 0.004 to 0.049, voice by voice. The developer listened to chords at A 100 / OFF, B OFF / OFF, C OFF / HIGH and D 100 / HIGH and said it sounded good.

Then with the pattern playing (trigs on steps 1, 5, 9 and 13 of track 1, image A, pan per trig):

| Setting | Result |
| --- | --- |
| A pan lock of L24 on step 1, VOICE SPREAD OFF | the locked trig −0.30, the others 0.00 |
| The same lock, VOICE SPREAD 100 | the locked trig −1.00 (held at the end of the range), the others ±0.10 to ±0.99 |
| LFO1 on AMP Pan (depth 63.98), VOICE SPREAD OFF | the pan sweeps from trig to trig: −0.94 −0.52 +0.42 +0.53 +0.20 −0.70 −0.79 −0.19 +0.95 … |
| The same LFO, VOICE SPREAD 100 | each voice's offset on top of the sweep, held between −1.00 and +1.00 |

## Not tested

- An LFO or a lock on the filter frequency together with FILTER SPREAD.
- Kit data a module changes in a kit that is not on: it waits for that kit's next serialization, as before.
- A released module that keeps kit data: none exists on the Digitone II yet.
- The Digitakt II base, which shares this store.c design: whether OS 1.17 refreshes its header the same way was not checked.
