# Testing

## On a unit

| Version | Build | Result (bgeorge77, Analog Rytm MKII, OS 1.74) |
| --- | --- | --- |
| 0.1.0 | RE01 | Records and plays, MUTE and FILL as expected, a start click on some material, a take made by hand plays from the slot |
| 0.2.0 | RE02 | Locks on SRC and SLOT work; load up to 87 / 98 % beside Flanger |
| 0.3.0 | RE04 | A looped player on the rec trig's own step crackles; almost none with the rec trig nudged -1/128 |
| 0.5.0 (assumed, the build was not named) | combined | 25 December 2026: a drum loop on one track, REC with a straight trig, a third track playing the take: no crackle, slightly phasey beside the original |
| 0.8.0 | RE10, combined | 26 December 2026: a REC track that also plays the sample it is taking, also reversed or pitched up: "sounding great". CPU spikes suspected, not measured |
| **0.9.1** | RE14, alone | 26 December 2026: "tested it, works well". Asked about each of these, "All of that, it works": a recording played from another track, ARM off for the whole track and for a single step, REC playing its own sample, a recording saved and there after power off and on. With SLOT moved on by hand at 107.9 BPM and LEN 16, 14 recordings before the first was gone, as the 33 seconds allow |

An informal report: no duration was given, and neither load nor timing was measured. RE14 holds the plain Rytm base, this module's package and nothing else; its image and package are named below. `evidence.sourceSha256` in the manifest is the sha256 of the output of `sha256sum build.json src/ar2-1.74.h src/hooks.s src/main.c`: `62bd7b5d60b77e3380c580117e96f437317146d9820d423a7b287690460b570e`.

Not reported from a unit: SAVE ALL with two or more takes, the waiting message, AUDIO IN and USB sources in 0.9.1, SCENE locks, SONG mode, external clock, a full +Drive, other modules beside 0.9.1.

## 0.9.1-experimental alone on Modwerk's base, 26 December 2026

rytm-emu `2ac0f1f0`, build RE14: the plain Rytm base `8c2aecf9` and this module, compiled with m68k-elf-gcc 16.2.0 and linked with `scripts/link-image.mjs`. Image sha256 `f163c3c7110d06abd3a2843d2838da971f96961d7c6d387ca494246033257970`. The package `sdk/imports/packages/rec-trigs/rec-trigs-0.9.1-experimental-os1.74.elemod` (sha256 `bbf00cfc6ba94300205d18a6d41ed5f9803e9e20b79fa2e1ebac950bdebeed0f`), linked on the same base, gives the same image byte for byte. Compiled with binutils 2.42, outside the pinned container (binutils 2.47).

New since 0.7.1: the REC track plays its own SMP, ARM on knob D, REC in machine slot 48 instead of 43, and a take made by hand no longer keeps rec trigs waiting after it was saved.

| Check | Result |
| --- | --- |
| REC in the machine list of all twelve tracks, with its icon; SYNTH page | Shown; four knobs, the other four places empty |
| A rec trig on step 1, a player on step 9 | Records and plays |
| Two slots, each with its player | Each plays its own take (correlation 0.995 and 0.997) |
| SLOT turned while a rec trig fires on every step; LEN 128 on several slots | No takes overlap |
| ARM off for the track, or for one step with its trig held | No take; the track's sample plays the same. SYN on the TRIG page follows, and the other way round |
| Three REC tracks, slots 120, 122 and 125 | A rec trig ends another track's running take |
| Three REC tracks on the same step (0.9.0, combined build) | Only the last, counted from BD to CB, records |
| A take made by hand while they play | All wait. One discard, or saving it, frees them all; giving up the save does not |
| Save all, two takes, then power off and on | Both slots hold their samples and play, the track is still REC |
| The same +Drive on the base without this module | The REC track is DISABLE, the rest plays |
| Random keys with RECORD, 16 runs of 16 s, 12 with three REC tracks | No crash. 15 play afterwards; one had cleared nearly all its trigs |
| AUDIO IN, a 437 Hz tone on the left and 911 Hz on the right | SRC AUD L takes only the left tone, AUD R only the right |
| External MIDI clock with start, 100 and 140 BPM | The Rytm follows, LEN 16 makes takes of 115,200 and 82,285 frames, one bar at each tempo |
| SONG mode, rows A01, A01, A02 | Records in each A01 row; in A02, without a rec trig, the last take stays. Going back from A02 to A01 was not run |
| LEN locked to 1 in a scene, ARM locked OFF in a scene, the scene switched on and off while playing | **No effect:** scene edit accepts the locks and shows them, the takes stay LEN 16 and go on. The module reads the values before stock adds scenes and performances. No crash |
| Memory | 3,695,068 bytes of the mod area free with the base alone, 3,681,412 with the module: 13,656 |
| Load | A rec trig on every step, SMP OFF: 2.89 million instructions in 3 s, about 640 a block. An emulator count, not a unit's |

Not tested in the emulator: SRC and SLOT in a scene, performances, going back to a pattern with rec trigs in SONG mode, other modules beside this version.

## Test procedure, 0.9.1-experimental, package bbf00cfc (image f163c3c7, RE14), 26 December 2026

`npm run test:procedure -- rec-trigs --package RE14.syx --no-unit --no-emulator`. Emulator results are not hardware evidence; only what the author ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks (`module:doctor`) | host | passed |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet; 0.7.1 was linked and checked by hand beside five modules (below) |
| 3 | Name the build | host | passed: f163c3c7 |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal | emulator | no case files; the author's agent ran the checks above in rytm-emu with its own scripts |
| 6, 7, 10 | Read the unit, scripted unit pass, put back | unit | not run: no development link was used |
| 8 | Soak | unit | not run: no soak for the Rytm yet |
| 9 | Cost on the unit | unit | not measured |
| 11 | Agent by hand | unit | not run on a unit; the README's steps were run in rytm-emu |
| 12 | Submitter's own stage | unit | bgeorge77, RE14: "tested it, works well"; what was tried is in the first table |

#### Edge cases for this change

| Case | Why it is a risk | How run | Result |
| --- | --- | --- | --- |
| REC tracks on the same step, or a rec trig during another's take | there is one recorder | rytm-emu | pass: the last track records; a later rec trig ends the running take |
| The recorder's 33 seconds used up | a take must not run into another | RE14 on the unit, by the author; rytm-emu | pass: the oldest take is emptied, none overlap |
| A player on the rec trig's own step | it reads where the recorder writes | rytm-emu; on the unit in 0.5.0, by the author | pass: it plays the take from the time before |
| A take made by hand while rec trigs run | both want the recorder | rytm-emu | pass: rec trigs wait until it is saved or discarded |
| ARM off for the track and for one step | it is the TRIG page's SYN | RE14 on the unit, by the author; rytm-emu | pass |
| Saving, then power off and on | takes live in memory that is lost | RE14 on the unit, by the author; rytm-emu | pass |
| A kit with REC on an OS without the module | machine 48 is a test machine there | rytm-emu | loads as DISABLE; saving the kit there loses REC |
| SONG mode | the pattern can change during a take | rytm-emu | pass: rows A01, A01, A02 |
| External clock | the tempo sets a take's length | rytm-emu | pass at 100 and 140 BPM |
| AUDIO IN with a signal | another input path than MAIN | rytm-emu | pass: left and right each take their own input |
| Scene locks on LEN and ARM | a scene changes parameters after the trig is read | rytm-emu | no effect on recording, listed as a limitation |

Tested on a unit: package bbf00cfc6ba9 (image f163c3c7110d), Analog Rytm MKII OS 1.74, no duration given, as reported by bgeorge77.
Edge cases: the table above.

## 0.7.1-experimental alone on Modwerk's base, 26 December 2026

rytm-emu `2ac0f1f0`, build RU01: the plain Rytm base `8c2aecf9` and this module, compiled with m68k-elf-gcc 16.2.0 and linked with `scripts/link-image.mjs`. Image sha256 `2cba00146402582e5b836e2102cb2089486f3332f099d5a06874d8d4bab8c616`.

```sh
node scripts/link-image.mjs --stock Analog-Rytm_MKII_OS1.74.syx --version RU01 --out RU01.syx \
    --elemod vendor/elekloader/catalog/modwerk-base-analog-rytm-mkii-8c2aecf9.elemod --module analog-rytm-mkii:rec-trigs
```

| Check | Result |
| --- | --- |
| REC chosen from the machine list, a rec trig on step 1, a player on step 9 | Records and plays |
| Two slots, each with its player | Both takes side by side, each player its own (correlation 0.995 and 0.997) |
| SLOT turned while a rec trig fires on every step | 17 slots with takes, none overlap |
| Save all, two takes | Files written, each slot's sample bit-identical to its take |
| The question answered with NO; NO at the name, then again; a 74 character path | As described in the README |
| Writing or loading made to fail | Stops, the takes stay |
| Leaving the page, or SAMPLING + NO, in mid-save | Both takes saved |
| Power off and on after saving the takes, as the OS keeps the current project | Both slots hold their samples and play. PROJECT SAVE and loading the project again was run in a combined build only, in the emulator |
| Random keys with RECORD, 8 runs of 16 s | No crash, all play afterwards |
| Memory | 3,695,068 bytes of the mod area free with the base alone, 3,681,960 with the module: 13,108 |
| Load | A rec trig on every step costs 2.02 million instructions in 3 s, about 450 a block. An emulator count, not a unit's |

The package of 0.7.1 (sha256 `b52bed4343e052e7be0b63a0f8b1e7f5c0d86a4fd506e3b43a7fafdfea900422`) is this source compiled with m68k-elf-gcc 16.2.0 and binutils 2.42, outside the pinned container (binutils 2.47). The same tools rebuild the committed packages of TURING 0.1.0, MIDI Engine 0.1.0 and Improved SMPL 0.7.1 byte for byte. The builds that ran on a unit were compiled from the same C and assembly with m68k-linux-gnu-gcc 13.3.0, so this package's own bytes have not run on a unit.

Beside other modules, on the same base: with Improved Machine Browser 0.2.0, Improved SMPL 0.7.1, Loop Sync 0.3.2, MIDI Engine 0.1.0 and Slice Loop 1.0.0 it links, records, plays, shows the take in SMPL WAVEFORM and opens the SAMPLING page and its name screen; 4 random key runs without a crash. REC's icon is missing there, because MIDI is above it. With Silent Pad+Trig 0.9.0 it does not link: both change `0x40120a66`.

## 0.7.1-experimental in a combined build, 25 December 2026

rytm-emu, build RE09. New: REC's icon in the machine list, nothing else.

- The machine list on all twelve tracks at eight places each, 96 screens, against 0.7.0: the 37 that show REC differ in the icon's own 31 pixels, the others are identical.
- Saving two takes as in 0.7.0. 14 random key runs with RECORD, 8 of them mostly in the machine list: no crash.

Not tested: a unit.

## 0.7.0-experimental, 25 December 2026

rytm-emu, build RE08. New: save all takes at once.

- 2 takes (slots 126, 127) and 17 takes: files written, every slot holds its own sample, bit-identical to the take. After a power cycle the slots still hold them.
- Saving while the pattern plays: 4 s of all 16 output channels bit-identical to a run without saving.
- NO at the question, a single take, and a take by hand: stock's name screen and pad prompt.
- NO on the name screen, then saving again: works. A name that is in use: message, nothing written.
- A 74 character path: works.
- File writer, disk space and sample loading made to fail: "0 OF 2 TAKES SAVED, NO ROOM FOR THE REST", takes stay.
- Leaving the page and pressing SAMPLING + NO in mid-save: both takes are saved, playing goes on.
- 36 random key runs of 16 s with RECORD, 12 of them starting in the save: no crash, no overlapping takes. Five ended silent; four of those were run on RE07 with the same keys and end silent there too, the fifth did so in 0.6.0's own test.
- The checks of 0.6.0 repeated with the same results. Load: mean 68.3 against 68.0, dearest block 78.5 against 77.4 (model points).

Not tested: 0.7.0 on a unit, a +Drive that is really full, loading the project again after saving it.

## 0.6.0-experimental, 25 December 2026

rytm-emu, build RE07. New: FUNC + SAMPLING no longer changes the level of the takes, a message says why rec trigs wait, SMPL WAVEFORM shows the take and the playhead. 0.5.0 ran on a unit (bgeorge77).

| Check | Result |
| --- | --- |
| FUNC + SAMPLING while a rec trig records | Take ends, peak stays 6406 (0.5.0: every slot's take rose to 32538, about 14 dB) |
| SAMPLING page opened during a take | Peak stays 6406 |
| A take by hand | Raised to full scale as in stock (6969 to 32768) |
| Message | Once while the take by hand runs, once when it waits; closes by itself |
| FUNC + SAMPLING, and SAMPLING + NO, with the message up | Both work at once; NO alone closes the message only |
| After the discard | The next rec trig records |
| SMPL WAVEFORM on slot 127 while recording and playing | Waveform and playhead, follow the recording |
| Work with that view up, against the knob view | 0.8 % more instructions in all, none of the module's in the audio interrupt |
| Load, dearest block of the busy pattern | 77.4 (0.5.0: 77.2) |
| Start and end cuts, same-step player, SLOT turned through all slots, two players, LEN 128, take by hand, frozen slot, power off and on | As in 0.5.0 |
| Random keys with RECORD, 24 runs, half of them mostly SAMPLING, FUNC, NO and SMPL | No crash; the same two silent ends (seeds 5, 10) as in 0.5.0 |

Not tested: 0.6.0 on a unit, stereo samples beside it, Improved SMPL in the same build.

## 0.5.0-experimental, 25 December 2026

rytm-emu, build RE06: a take is written two blocks late, and the fades run later. This answers a crackle reported from a unit (bgeorge77): a looped player of the slot and the rec trig both on step 1; less with the rec trig nudged -1/384 or -1/192, almost none at -1/128.

| Check | Result |
| --- | --- |
| The report's steps on 0.4.0 | Reproduced: in each block of 32 samples about 28 came from the new take and 3 to 4 from the old. Jumps of the second difference over 25 in 110 ms: 384 |
| The same on 0.5.0 | 37, as with the rec trig nudged (42 to 48) |
| Rec trig nudged -1/384, -1/192, -1/128 at 127 and 114 BPM | No splices. 0.4.0's start fade bent the start of the loop by up to 100 at 114 BPM; gone |
| The take against 0.4.0's, 24 bits | The same to within the source's own differences (mean 2 to 19 of 2^23) |
| Start cut at -175, end cut at -183 | Both on 0, largest step in the fades 5 |
| Two slots with a player each; a slot no longer recorded; 112 slots swept; LEN 128 on several slots; SAMPLING page; a take by hand | As in 0.4.0 |
| Load, a rec trig on every step (cache model) | Dearest block 77.2 %, 0.4.0 77.3 %; mean 67.8, 67.6 |
| Random keys with RECORD, 16 s each | 16 runs, no crash; the same two silent ends as before |

A player tuned slightly down crosses the recording once a loop and can crackle for a moment there. Power off and on: settings kept, records and plays. Not tested: 0.5.0 on a unit.

## 0.4.0-experimental, 24 December 2026

rytm-emu, build RE05: the fades at a take's start and end run later, out of the block in which a step fires. The parts of 0.3.0 ran on a unit (bgeorge77) beside Flanger: the CPU sign blinks, a little crackle.

| Check | Result |
| --- | --- |
| Dearest block in 1 s, Flanger, a rec trig on every step (cache model, not a unit) | 77.3 % of a block; RE04 81.1 % |
| The same, no rec trigs | 76.3 %; RE04 79.2 % |
| Take cut at -175 at its start | Starts at 0, largest step inside 5, the same sound from sample 256 on |
| Take cut at -183 at its end (LEN 1) | Ends on 0, largest step in the fade 5, the same sound before it (within 1) |
| Two slots with a player each; a slot no longer recorded; 112 slots swept; LEN 128 on several slots; SAMPLING page; a take by hand | As in 0.3.0; no takes overlap |
| Power off and on | REC, LEN, SLOT and SMP kept, records and plays |
| Random keys with RECORD, 16 s each | 20 runs (8 with Flanger or Phaser playing), no crash. 4 end silent: two known from 0.2.0, two that RE04 ends silent on with the same keys |

Not tested: 0.4.0 on a unit; FILL, MUTE mode, 30 BPM and the comparison with a build without the module were not run again.

## 0.3.0-experimental, 24 December 2026

rytm-emu, build RE03. New: SRC and SLOT as values, takes in all 127 slots, a lighter fade at the cuts. 0.2.0 ran on a unit (bgeorge77): locks on SRC and SLOT work; load up to 87 / 98, highest block 100; once a harsh noise with a trig and a rec trig on one step, gone after a power cycle. **Not reproduced** in the emulator on 0.2.0 or 0.3.0 (rec trig and player on every step with SLOT turning, 16 s; player at full level, MAIN, up to eight loops): no noise in the player or in any take.

| Check | Result |
| --- | --- |
| Page | MAIN, 127 and WAIT in large letters; AUD L+R (the widest) and CH/OH fit |
| A rec trig a step, LEN 1, SLOT turned through the range | 114 slots with takes, none overlap |
| Work per take | About 3,800 instructions, 11,300 in 0.2.0 (averages; peaks not measured) |
| Two slots with a player each, a slot no longer recorded, SAMPLING page, WAIT, occupied slot, FILL, MUTE mode, 30 BPM with LEN 128, power off and on, no REC track against the build without the module, start cut at -175 | As in 0.2.0 |
| Random keys with RECORD, 12 runs | No crash; same two silent ends as in 0.2.0 |

## 0.2.0-experimental, 24 December 2026

rytm-emu, build RE02. New: a take for each slot, SLOT locks, no click at the cut, `WAIT`. 0.1.0 ran on a unit (bgeorge77): records, plays, MUTE and FILL as expected; a start click on some material, no SLOT locks.

| Check | Result |
| --- | --- |
| SLOT 127, a trig on step 9 locked to another slot | Two takes, side by side |
| A track on each slot | Each plays its own take (correlation 0.995 and 0.997) |
| One slot no longer recorded | Its take stays the same, sample for sample, while the other goes on |
| LEN 128 on more slots than fit | The slot recorded longest ago is emptied; no takes overlap |
| Take cut at -175 in a ringing sound | Starts at 0; identical to the uncut sound from sample 256 on; largest step inside 5 |
| Take starting on a drum hit | Peak of the first 10 ms unchanged |
| SAMPLING page after two takes | Both shown |
| Take by hand | Rec trigs wait, SLOT shows WAIT when turned; not recorded over |
| SLOT on a slot in use | Left alone |
| FILL, MUTE mode, 30 BPM with LEN 128, power off and on | As in 0.1.0 |
| Other tracks with and without the rec trig, and without the module | Sample for sample the same |
| Random keys, 16 s each, with RECORD, 8 of them from a pattern with a SLOT lock | 12 runs, no crash. 10 play afterwards, one had cleared its pattern, one met stock's dead PLAY (below) |

Not tested: 0.2.0 on a unit, more than what is listed under 0.1.0.

## 0.1.0-experimental, 24 December 2026

rytm-emu, build RE01, four send effects and LFO RND beside it. Not tested on a unit.

| Check | Result |
| --- | --- |
| REC in the machine list; SRC, LEN, SLOT on the page | Shown |
| Trig on step 1, LEN 16, 127 BPM | 90,708 frames every loop; the step's sound starts 11 samples into the take |
| Another track plays the slot from step 9 of the same loop | The take, from its start |
| Player on the rec trig's own step | Silent on the first loop, then the loop before |
| Locks on LEN and SRC | Used |
| FILL condition | Records in a fill only |
| REC muted in MUTE mode | No new take |
| SLOT turned | New slot points at the take, old slot empty again |
| 30 BPM, LEN 128 | Stops at 33 s, inside the memory |
| SAMPLING page on a finished take, and opened during one | Waveform; naming box opened from the finished take. Writing the file not tested |
| Power off and on | Machine, SRC, LEN, SLOT and SMP kept |
| Other tracks with and without the rec trig | Sample for sample the same |
| No REC track, against the build without the module | Sample for sample the same |
| Cost with a take running most of the time | About 0.2 million instructions a second |
| SAMPLING page: a take made by hand, then rec trigs | The hand take stays |
| SLOT on a slot in use | The slot's entry is left alone |
| Random keys, 16 s each, RECORD, SAMPLING and REC's pad included | 12 runs, no crash. 10 play afterwards, one had cleared its pattern, one left PLAY dead (below) |

PLAY dead: in GRID RECORDING, hold a trig, press SAMPLING, press YES with an unsaved take there, release the trig. **Stock 1.74 does the same** with a take made by hand. Rec Trigs makes it easier to meet, because there is usually an unsaved take. STOP and PLAY do nothing until that trig key is tapped once.

Not tested: a unit, sound by ear, the `!` on screen, USB and AUDIO IN sources with a signal, probability and retrigs, kit and project load by hand, SONG mode, external clock, saving the file.
