# Motif 0.1.3-experimental

## First-edit confirmation

The guarded ColdFire build produced package SHA-256 `f9943b6df0a80903f5e54a1c4028b6316c793ce7be481705373b812effbed427`. A second build was byte-identical. Both host suites passed AddressSanitizer and UndefinedBehaviorSanitizer. The new tests exercise cancellation without a pattern, Part, lock index or battery-backed write, deferred note defaults, hidden steps, changed controls, stale confirmation, hand edits and repeated immediate edits.

In the 1.40C emulator on A01 with the 0.8.9 development twin, T1 played no audio during this stopped test. After a hand edit from C3 to E3, turning DENS twice and pressing NO left the track and Part hashes unchanged. YES on the next proposal set DENS to 10 at seed 1. Turning again reached 11 immediately. After reassignment YES proposed seed 2 and a second YES applied it once. On movement the first NO cancelled VAR 15 and the next NO returned to AMP. The 65-second trial expired with no fault. The emulator logged one CPU warning. Hardware testing of this version is pending.

## Previous build 0.1.2-experimental

### Build and tests

Octatrack MKII, 20 December 2026. OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` in RAM. One module, `7d0c43be`. The capture record in commit `b019cc5b4` identifies the image, controls and screenshots.

- Tested revision `6b2aaf959c4971cad3707815b38cf6a66d448830`, package SHA-256 `ac660c20442a3596839be13716f0457be68fa2710f92255c8c8c998d8616be69`.
- 11,636-byte package, 11,024 bytes of ColdFire code and data plus 672 bytes of zero-initialised storage shared across tracks. 102 relocations, 2 shared hooks, 0 stock patches and no DSP code.
- The generator writes up to 64 steps on assignment to a blank track, a parameter change or YES. The screen reads at most 16 steps on each draw. The stock sequencer handles playback.
- The host suites exercised the generator and step display. The screen tests checked all 2,080 length and step combinations, text placement, frame boundaries, short pages and popup rejection. A separate callback test holds and releases a trig on each of four pages, then starts playback on a different page. It failed with the 0.1.1 page lookup and passed with 0.1.2. The guarded assembly stayed identical with the test enabled. Both C suites passed AddressSanitizer and UndefinedBehaviorSanitizer.

Run the USB procedure on a disposable test bank. Start **in audio mode** on C02 so the original procedure can restore audio mutes. The emulator rehearsal used the same package separately.

```sh
npm run test:procedure -- motif --share "$SOCKET" --no-emulator --scene 'C02, Part 1, stopped in audio mode. MKII, 0.8.9 development twin c958a697. Motif 0.1.2' --soak-seconds 120 --price-base c958a697 --out "$OUT"
npm run test:procedure -- motif --package "$OUT/motif.mwrm" --no-unit --emulator "$EMU" --twin "$TWIN" --out "$EMU_OUT"
```

| Step | Result |
| --- | --- |
| 1–4 | Software checks, package and DSP cost model passed. Draft compatibility was assessed by module doctor in step 1. No separate step 2 build. |
| 5 | The emulator rehearsal passed on A01 in 111 seconds. Only the MKII results below count as hardware evidence. |
| 6–7 | Working and saved Part 1 were equal. The procedure saved the unchanged Part once for RELOAD. Self-test passed with 1/1 intact. Longest frame 375 µs. Twelve Part switches completed and the development inventory returned empty. |
| 8 | The seeded MIDI soak ran 2,400 operations in 122 seconds, seed 237352373. Zero pattern changes logged. Panel-queued change tested separately below. |
| 9–10 | Cost readings in commit `b019cc5b4` recorded. Restored working and saved Part matched. The scripted unit procedure took 306 seconds including software checks. |
| 11 | Separate 174-second timed run on C02. Results below. |
| 12 | Awaiting the musician's test. No persistent install, saved project test or listening verdict. |

### Panel and edge cases

| Case | What I did | MKII result |
| --- | --- | --- |
| Find and confirm | Double SRC on MIDI T1, DOWN to MOTIF, CHAN 1, YES, NO. Double T1. | Both routes showed MIDI NOTE SETUP. The channel and generator took effect together. Nine notes appeared on the empty track. |
| Reroll and return | Press YES on SRC, turn SEED from 2 back to 1. | The popup appeared over the stock panel. The original pattern and Part hashes returned. |
| Movement and encoder routing | Set RPT 8, then FUNC+AMP and VAR 96. NO, SRC, double AMP. Move all six encoders on all three pages, then reverse the turns. | Both routes opened the second AMP page. NO went back to the first. All 18 values changed. Restoring them restored all pattern and Part hashes. Five notes in the first half stayed the same and three pitches changed in the answer. |
| Hand edit and competing displays | In grid recording on SRC, hold TRIG 1 and turn A four steps. Try LFO, FX1, FX2, T2 and SCENE A. | Native note locks appeared. C3 became E3. The first dot moved when the key was released. Other screens and the unassigned track were clear of the drawing. |
| Queued change | While playing, queue C04 with PATTERN + TRIG 4, then C02 with PATTERN + TRIG 2. | The two active pattern readings confirmed both switches. C04 showed an empty MIDI lane. C02 retained the E3 and the entire pattern hash. |
| Stopped and playing pages | 64 steps, DENS 16, RPT OFF, SHUF, VAR 127, seed 0. In grid recording press PAGE, hold TRIG 1 and release, advance the page twice more. Leave grid recording and press PLAY. | All four pages matched the stored pitches and velocity levels both stopped and playing. The selected page stayed visible after key release. A separate pixel comparison used the locks and the USB screen captures. |
| MIDI output | Compare channel 1 pitch and velocity in order to the active steps. Count matching offs by pitch through STOP. | All 230 note-ons in seven fixed passages matched. ACID 23, RPT and VAR 23, queued switch 25, 64 steps 75, 63 steps 30, 48 steps 30, ¾× 24. The 1× and ¾× pattern speeds spaced consecutive 16ths about 112 and 149 ms apart at 134 BPM. |
| Live editing | During the 64-step run, alternate SEED 0 and 1 twenty times. | All 40 edits registered. 37 further note-ons and offs balanced. Final pattern and Part hashes matched. No increase in crash records, stalls or errors. |
| Leave and reassign | Select ARP in setup and confirm. Return to MOTIF on the populated track. | The 64 notes stayed intact through both changes. Generator parameters reset on reassignment. |
| Expiry with a page open | Leave movement open while stopped until the timed run expires. Read inventory, paste the original pattern outside grid, then RELOAD and compare. | Stock controls returned and the development inventory was empty. C02, working Part 1 and saved Part 1 matched their starting hashes. After RAM booting release 0.8.9 (d1255bc3), the entire starting inventory matched, 20 saved and 20 live. |
| Outside this run | Not tested | Tempo limits, per-track speed and swing by ear, arranger, recording, full pool, refused set, forced crash, saved assignment removal, project and reboot persistence, audio dropouts and running beside the saved modules. MAIN and CUE were not recorded. This is a MIDI generator. |

### Performance

Under playback, three eight-second readings in each state gave 30.1% of a frame before loading and 30.1% with the unused module loaded. The CPU meter read 44.2% and 44.1% respectively. The development timer recorded 0.70 ms on average and a 0.97 ms peak for the 40 edits before redraw. The counter advanced from 6,472,727 to 10,147,679 ticks at 132 MHz. These are elapsed times on this scene. The full stock comparison and worst-case cycle budget are outstanding.

### Usability review

- Double SRC and double AMP put setup and movement one gesture away. The footer still says MIDI NOTE or MIDI ARPEGGIATOR. Check the labels to distinguish the pages. The second AMP page is easy to miss without the shortcut.
- The display mirrors written pitches and velocity levels. It shows rests, groups of four and the moving step. The small pitch range cannot label exact intervals or show chords. Use the held-trig view for exact values.
- The biggest risk is replacing an existing phrase. A populated track waits for the first edit but assignment changes its pitch defaults and arpeggiator. YES advances the seed on the performance pages. Returning to ARP keeps the new notes. Copy the pattern before assigning, and finish hand edits after generating.

### Modding guidelines

The control layout uses the shared MIDI generator list, native locks and the existing display hook. The two callbacks only draw on or edit the selected MIDI track. The module adds no clock, protection changes, paid feature unlocks or recovery changes. The [credits](README.md#authorship-and-licences) pin the original MIT source. Its licence matches byte for byte. The melody paths and step display are original work. The [LCD captures](media/LICENSE.md) are for documentation and need rights review before publication.

Keep this build private pending the [product-name rule](../../../MODDING_GUIDELINES.md#respect-other-peoples-work). Yamaha already uses [MOTIF](https://www.yamaha.com/en/about/experience/innovation-road/collection/detail/2031/) for a synthesizer. This is a publication concern, independent of the musical controls.

### Earlier candidates

The preceding 0.1.1 build `201631d1733d053770dc38c703c566409da8d3c7`, package `aee288f52a5d8cfc307acf20ca9c5efaee7b49eb7074f642dcef7b35f44b62d6`, passed the scripted procedure in 412 seconds on the same MKII from audio mode. A previous 339-second attempt starting in MIDI mode ran all 2,400 soak operations but failed cleanup because the five audio mutes did not return. Switching to audio mode and rerunning restore cleared them. The [runner fix](https://github.com/repeat98/modwerk/pull/3093) was checked separately.

The 0.1.1 playback display followed four pages, but while stopped the held-trig offset returned to zero after key release. PAGE advanced the actual grid counter through 2, 3, 0, 1, 2. Version 0.1.2 uses that counter as in [Arp Key Locks](../../octatrack/modules/arp-key-locks/akl.c). The previous timed trial expired normally after 300 seconds with movement open. Scratch pattern and Part hashes matched after paste and reload.

See the [0.1.0 report at aefbfcab](https://github.com/repeat98/modwerk/blob/aefbfcab7548bfaf6cf49f9c525bf223b6b3abb6/sdk/drafts/motif/TESTING.md) for prior track isolation, probability, early timing and interrupted trial results. Those observations belong to that earlier package.

### Musician test still open

With this exact package running, connect a synth and follow [call and response](README.md#quick-tutorial) on a spare MIDI pattern. Check the groove and articulation at slow and fast tempos. Try swing, track speed and a pattern switch while listening. Decide whether the moving notes and all six values are readable while playing. Save, reload and power-up checks need a separately authorised install.
