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
| 12 | The owner reports testing 0.1.3 and approves release. No itemised results were supplied. |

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

Three eight-second readings in each state gave 29.6% of a frame before loading and 29.6% with the unused module loaded. The CPU meter read 43.6% and 43.5%. For the 40 seed edits the development callback timer advanced from 2,028,358 to 6,585,780 ticks at 132 MHz, averaging 0.86 ms before redraw. The peak observed during the run was 1.05 ms.

### Memory and editing cost

The USB loader reserves 17,816 bytes once, including storage for all eight MIDI tracks. There is no per-instance allocation, heap, DSP program or sample buffer. The deepest direct call chain in the module uses up to 760 bytes on the existing UI stack (motif_yes → midi_generate → midi_set_control → midi_control). Including that stack use gives 18,576 bytes. This counts the module's frames, with four bytes per return. Firmware calls through pointers and interrupt frames are outside that calculation. No stack canary was measured.

The generator runs on edits, outside the audio interrupt. The responsiveness target is 100 ms at 266 MHz. For a reproducible estimate, assemble unit.s for 54455, disassemble with m68k-elf-objdump -d --no-show-raw-insn, and count both sides of branches. Charge every instruction in each function the following number of visits, including the loop exits. This deliberately overcounts mutually exclusive routes.

| Function | Visits |
| --- | ---: |
| midi_generate | 65 |
| protected_notes | 455 |
| read_step | 192 |
| midi_control | 64 |
| midi_page1 | 8 |
| midi_set_control | 38 |
| motif_draw | 129 |
| motif_page | 403 |
| midi_format_value | 70 |
| motif_panel | 3 |
| same_page | 7 |
| motif_key | 2 |
| motif_assign, motif_knob, motif_yes, each midi_format_0 through midi_format_5 | 1 each |

Charge the inner loops separately. Add 2,016 visits per instruction at text offsets 0x1380–0x13ac, 2,048 at 0x14be–0x14d6, 1,856 at 0x1ff8–0x2010 and 1,600 at 0x2504–0x2528, inclusive. These ranges apply only to the tested assembly. At 32 cycles each for 434,788 ordinary visits and 96 for 7,126 multi-register, division and remainder visits, the model gives 14,597,312 cycles. This is a padded estimate of the module's own work. Bus stalls, stock callbacks and preemption have no hard bound here.

To reproduce the stack figure, compile midi.c with m68k-elf-gcc 16.2.0, prepare.FLAGS, the Octatrack SDK include path, -fstack-usage and -fcallgraph-info=su. Sum the .su sizes along each direct .ci path, adding four bytes per function. Extract .text with m68k-elf-objcopy -j .text -O binary from both objects. Both yielded 12,830 identical bytes, SHA-256 d11ce802fd94572f734ce677bc99bbfe94aff3b2969ed39100bcfb4099eddbdc.

### Release installation and load on the MKII

On 20 December 2026 the same package passed `npm run device:qualify -- --writes-ok --testing-entry run.md motif.mwrm` on the development twin. The instrument was stopped on C02 with an unchanged saved Part before starting. The check installed and removed the module on the card. The logged playback readings were 453 per mille CPU and DSP peaks of 356 and 429 per mille. All 12 Part switches ran their effects within three seconds. No crash was requested. The pattern and both Part copies matched their starting hashes after the run.

For a separate timed run, copy the pattern, assign Motif to T1 on channel 1, set DENS 16, PATH SHUF and VAR 127, extend to 64 steps, then confirm SEED 0. Start playback at 134 BPM. Send channel 16 note-on, CC 85, note-off and CC 85 in order, cycling pitches 48 to 71. Send 1,024 three-byte messages per second plus 100 MIDI clock pulses per second over USB for 13 seconds. The input clock corresponds to 250 BPM. The unit runs on its own clock in this test. Alternate +1 and −1 on SRC F 12 times, stop during playback, switch to Part 2 and back to 1, play again and repeat the turns. Finish with STOP. Repeat three times. Select ARP, retaining the phrase. After timed rollback, repeat the input and transport sequence three times with the module absent and no edits.

| Reading | Motif active | Same development base without modules |
| --- | ---: | ---: |
| Matched note-on and off pairs on channel 1 | 113, 112, 110 | 113, 108, 111 |
| Seed edits counted | 48, 48, 48 | 0 |
| Longest frame interrupt in each run, % | 62.7, 57.9, 61.8 | 61.5, 65.5, 61.3 |
| Mean idle from the CPU meter | 53.14% over 42 samples | 53.15% over 51 samples |

Each pass handed 13,312 messages plus 1,300 clocks to the host MIDI port. No host send failed. The Octatrack does not acknowledge individual input messages. The USB control endpoint's refusal counter advanced from 84 to 255 during the timed run. It counts control requests, so it cannot establish a MIDI loss rate. No stuck or extra note-offs, health errors, stalls or skipped renders were observed. The timing of STOP and PLAY varies between passes. Each pass returned the same pattern and Part hashes. The pattern also matched across the change to ARP. After the trial, the copied C02, working Part and saved Part matched their starting hashes. The original 0.8.9 release returned to 20 saved and 20 live packages with the original whole-set identity.

Read `guard` before and after each pass and poll `stats` during it. Take the largest reported frame percentage per configuration times 362.8 µs, and subtract mean CPU usage from 100% for idle time. The peak edit callback observed was 163,445 ticks at 132 MHz, about 1.24 ms before redraw. The small differences in frame peaks are run-to-run variation.

| Check | Result from `npm run perf:audit -- check sdk/octatrack/modules/motif/evidence/performance.json` |
| --- | --- |
| Cycles | 329,367 cycles measured against 26,600,000 |
| Comparison | Longest interrupt 227.476 µs with Motif and 237.634 µs without |
| Stress | 1,024 messages/s plus 250 BPM clock over 13 s, no stuck note, hang or observed host drop |

## Usability and remaining tests

The current settings remain visible while the question replaces the pitch and velocity display. Cancelling restores that view. Turning another encoder proposes only its change. The prompt guards the current track's notes. It offers no undo after confirmation, and generator selection still resets ARP. Give the copy its own Part before exploring different versions.

An 88-second separate emulator run started with one manually entered note, NOTE D#3 and NOT2 +4. NO on each of the 18 controls kept the track and Part hashes. Confirming VAR 31 applied it once. The next turn reached 30 without another question. An earlier short trial expired during the last confirmation and a retry missed a double tap. Both were discarded.

## Modding guidelines

The control layout uses the shared MIDI generator list, native locks and the existing display hook. The key callback takes only the NO press and release for a pending question. The shared generator routes YES. The module adds no clock and leaves firmware protections, paid features and recovery unchanged. The [credits](README.md#authorship-and-licences) pin the original MIT source. Its licence matches byte for byte. The melody paths and step display are original work. The [LCD captures](media/LICENSE.md) are for documentation and need rights review before publication.

Use a spare Part as well as a spare pattern. On a blank track there is no replacement question. The new NOTE and NOT2–4 defaults can change playback of unlocked trigs on other patterns using that Part. On a populated track the question defers those defaults. Rewriting notes also resets the trig count to one on the affected steps.

## Earlier builds

The preceding 0.1.2 tests and captures remain in commit `b019cc5b4`. Its stopped grid page and speed checks belong to that package. See `git show b019cc5b4:sdk/drafts/motif/TESTING.md` for the older runs.

## Musician test

The owner reports testing 0.1.3 on the unit and approves release. No individual observations were supplied. The following listening and persistence checks are for reproduction.

Connect a synth and follow [the quick tutorial](README.md#quick-tutorial) on a spare MIDI pattern with its own Part. Check the groove and articulation at slow and fast tempos. Try swing, track speed and a pattern switch while listening. Decide whether the moving notes and all six values are readable while playing. For persistence, check that the assignment and settings return after a Part reload, a saved project reload and a physical restart with the module installed.

The automated run did not verify project persistence or a physical restart. Other gaps include tempo limits, external sync, arranger, audio recording, MAIN and CUE dropouts, full pool, refused set, forced crash, saved assignment removal or running alongside the saved set. The module generates MIDI. Listening needs a receiving instrument.
