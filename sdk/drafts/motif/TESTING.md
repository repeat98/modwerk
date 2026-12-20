# Motif 0.1.3-experimental

## First-edit confirmation

Octatrack MKII, 20 December 2026. OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` in RAM. One module, `7d0c43be`. The [captures](media/capture.json) identify the image, package and controls.

- Tested revision `5a9ffcffc00bc0e03080b3cbedb46c289de909d4`, package SHA-256 `f9943b6df0a80903f5e54a1c4028b6316c793ce7be481705373b812effbed427`. The isolated emulator and MKII runs used identical packages.
- 14,424-byte file, 13,588 bytes of ColdFire code and data plus 4,228 bytes of zero-initialised storage shared across tracks. 158 relocations, 3 shared hooks, 0 stock patches and no DSP code.
- The module remembers the affected fields for at most 64 steps on each MIDI track plus one pending proposal. It checks bank, pattern, track, Part, page, length, controls, note defaults and step data again before applying a visible proposal. There is no saved approval.
- Host tests checked trigger masks, note locks, hidden steps, manual timing, cancellation without writes to the lock index or battery-backed copies, unshown prompts and stale requests. Both C suites passed AddressSanitizer and UndefinedBehaviorSanitizer. An additional local check toggled each relevant mask, lock and timing field for every pair of occupied and changed steps at lengths 1–64. All 983,840 cases matched the expected result, including swing and an unrelated CC as controls.

## Procedure

Start stopped in audio mode on a spare test bank with a saved Part. Use the same development image for the emulator. Keep the two outputs separate.

```sh
npm run test:procedure -- motif --no-unit --emulator "$EMU" --twin "$TWIN" --out "$EMU_OUT"
MODWERK_SOAK_MIDI=127.0.0.1:50126 npm run test:procedure -- motif --share "$SOCKET" --no-emulator --scene 'C02, Part 1, stopped in audio mode. MKII, 0.8.9 development twin c958a697. Motif 0.1.3' --soak-seconds 120 --price-base c958a697 --out "$OUT"
```

| Step | Result |
| --- | --- |
| 1–4 | Draft checks, compatibility, UI claim, guarded assembly, package and DSP cost model passed. Draft compatibility ran in step 1. |
| 5 | Isolated emulator rehearsal passed on A01 in 114 seconds. DSP frames stand still in this setup. Self-test did not answer and the emulator logged a CPU warning. See the separate MKII results below. |
| 6–7 | On C02, working and saved Part 1 were equal. The procedure saved the unchanged Part for RELOAD. Hardware self-test passed with 1/1 intact. Longest frame 392 µs. Twelve Part switches completed and the development inventory returned empty. |
| 8 | MIDI soak ran 2,400 operations in 122 seconds, seed 1480286876. It recorded 0 pattern changes. |
| 9–10 | [Cost readings](evidence/cpu-price.json) recorded. Working and saved Part matched after restore. The whole scripted hardware procedure took 324 seconds. |
| 11 | Separate 255-second timed run on C02 with channel 1, 134 BPM. Results below. |
| 12 | Awaiting the musician's test. No persistent install, saved project test or listening verdict. |

## Panel and edge cases

| Case | What I did | MKII result |
| --- | --- | --- |
| Blank track | Copied C02. Double SRC on MIDI T1, DOWN to MOTIF, CHAN 1, YES, NO. Turn B up one step and back. | Nine notes appeared immediately. The first turn gave ten notes without a question. Turning back restored the pattern and Part hashes. |
| Protect a hand edit | In grid recording, hold TRIG 1 and turn A from C3 to E3. Release it and leave grid recording. Turn B twice, then NO. | The question showed T1 DENS 10, then 11. The six controls kept their old values. The pattern and Part matched the hand edit both during the question and after NO. |
| Cancel other ways | Turn B up and back. Try another proposal and switch to T2 and back. Press PLAY and propose an edit during playback. | The hand edit survived all three cases. All 22 note-ons matched the hand-edited phrase. |
| Pattern change | With the question up during playback, queue C04, then C02. | The active pattern readings showed both changes. C04 was byte-identical afterwards. C02 retained E3 and the prompt was gone. |
| Apply once | Turn B up and press YES. Turn B again and press YES. | The first YES gave ten notes at seed 1. The next turn went straight to 11 and YES advanced to seed 2. |
| Existing notes and chord | Return to ARP. Set NOTE to D#3 and NOT2 to +4. Reselect MOTIF. Decline SEED, VEL, VAR and DENS 0. | All eleven notes survived reassignment. The track retained D#3 and +4 until confirmation. Every NO preserved the full pattern and working Part. On movement the first NO cancelled and the next NO returned to AMP. Switching generators still resets ARP. |
| Reroll | Press YES on SRC, check the question, then YES again. | Seed 2 appeared once, the new phrase had nine notes and the defaults changed to C3 and no extra chord notes. A turn to density 10 was immediate. |
| All controls | Move each encoder on SRC, AMP and movement and reverse the turns. Try an eight-step repeat with variation. | The pattern and Part hashes matched the starting values after all 18 controls. The repeated phrase played with the values on the panel. |
| Extend the pattern | Change from 16 to 64 steps. Propose DENS 16 and then SEED 0. Cancel, then propose DENS 16 again and confirm. | Stock repeated the ten notes four times. The first test expected 64 hits immediately and stopped at 40. The added 30 notes triggered the prompt. SEED replaced the DENS proposal without a write. After confirming DENS 16, turning SEED was immediate. |
| Playback | Compare the USB MIDI stream to the active steps in order, then change seed 40 times with 64 steps, SHUF and VAR 127. | All 140 fixed note-ons matched pitch and velocity, including 22 with the hand edit, 20 after reroll, 20 with variation and 78 at 64 steps. 36 further note-ons during live edits. All note-offs balanced. The 40 turns restored the original hashes. |
| Expiry | Reassign on the 64-step phrase and leave the DENS 0 question open through timed rollback. Paste the copied pattern and reload Part 1. | The unapproved clear never ran. The empty development inventory, original C02 and both Part copies were verified. RAM booting release 0.8.9 restored card set 6 with 20 saved and 20 live, matching the complete starting inventory. |

## Performance

Three eight-second readings in each state gave 29.6% of a frame before loading and 29.6% with the unused module loaded. The CPU meter read 43.6% and 43.5%. For the 40 seed edits the development callback timer advanced from 2,028,358 to 6,585,780 ticks at 132 MHz, averaging 0.86 ms before redraw. The peak observed during the run was 1.05 ms. A full stock comparison and worst-case cycle budget are outstanding.

## Usability and remaining tests

The current settings remain visible while the question replaces the pitch and velocity display. Cancelling restores that view. Turning another encoder proposes only its change. The prompt guards the current track's notes. It offers no undo after confirmation, and generator selection still resets ARP. Copy a pattern before exploring versions you may want to keep.

An 88-second separate emulator run started with one manually entered note, NOTE D#3 and NOT2 +4. NO on each of the 18 controls kept the track and Part hashes. Confirming VAR 31 applied it once. The next turn reached 30 without another question. An earlier short trial expired during the last confirmation and a retry missed a double tap. Both were discarded.

## Modding guidelines

The control layout uses the shared MIDI generator list, native locks and the existing display hook. The key callback takes only the NO press and release for a pending question. The shared generator routes YES. The module adds no clock and leaves firmware protections, paid features and recovery unchanged. The [credits](README.md#authorship-and-licences) pin the original MIT source. Its licence matches byte for byte. The melody paths and step display are original work. The [LCD captures](media/LICENSE.md) are for documentation and need rights review before publication.

Keep this build private pending the [product-name rule](../../../MODDING_GUIDELINES.md#respect-other-peoples-work). Yamaha already uses [MOTIF](https://www.yamaha.com/en/about/experience/innovation-road/collection/detail/2031/) for a synthesizer. This is a publication concern, independent of the musical controls.

## Earlier builds

The preceding 0.1.2 tests and captures remain in commit `b019cc5b4`. Its stopped grid page and speed checks belong to that package. See `git show b019cc5b4:sdk/drafts/motif/TESTING.md` for the older runs.

## Musician test still open

With this exact package running, connect a synth and follow [call and response](README.md#quick-tutorial) on a spare MIDI pattern. Check the groove and articulation at slow and fast tempos. Try swing, track speed and a pattern switch while listening. Decide whether the moving notes and all six values are readable while playing. Save, reload and power-up checks need a separately authorised install.

This pass did not cover tempo limits, external sync, arranger, audio recording, MAIN and CUE dropouts, full pool, refused set, forced crash, saved assignment removal or running alongside the saved set. The module generates MIDI. Listening needs a receiving instrument.
