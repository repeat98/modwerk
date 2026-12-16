# Octatrack 0.8.7 on the MKII, 16 December 2026

**Playback with the current 76 packages ran for 290,991 measured frames without a held frame or skipped render on the development build.** The release image restored the saved eight modules and passed two stopped trials with six more effects. There was a CPU warning during loading. The release image also had 67 late entries by the first counter read. See the limits below.

Tested on a unit: MKII, OS 1.40C, RAM boots 1339, 1340 and 1342. See the [build identities, software checks, emulator and earlier 77-module trials](2026-12-16-octatrack-large-set-timing.md) and [individual profiles](2026-12-16-octatrack-module-load.md). No POLY8 or unpublished module updates in these runs.

## Playback on the development build

Boot 1339, `04ff9c35`. The start of the boot already had 64 waits. Read and clear the counters before taking a baseline. Use the same saved Part 1 on C05 with four trigs apiece on T1–6, focus T1, T3 muted. The test did not assign all 76 packages to tracks.

1. With the development inventory empty, run the base soak with `--seconds 120 --rate 20 --seed 8701339 --profile mix --programs 32-36 --pc-channel 11 --auto-channel 11`. Reload the Part and restore mutes.
2. Take an empty playback reading. Stop and load the step 7 packages in order except POLY8, including Repitch 0.2.1 and Euclid 0.1.5. The set has 68 frame costs. Upload SHA-256 `3f168501b31062432ab93f44ede6a985900c3f429cc600a4eec8ea7d0b8f71fd`.
3. Check the log at load and after settling. Start and stop each playback window with the panel controls. Play C05 three times, C01 once, C05 five times, C01 once and C05 three times. Switch patterns only while stopped and read back the selection. Allow 1.28 s to settle, then collect 16 readings over about 8 s per window.
4. Undo with the full set timeout. Repeat the empty C05 control and check the Part, bank and inventory.

| Playback | Windows | Frames | Mean frame | Peak frame | Mean CPU meter | Longest entry delay |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| C05, current 76 | 11 | 246,259 | 48.557% | 94.661% | 61.884% | 10.985 µs |
| C01, no trigs, current 76 | 2 | 44,732 | 34.683% | 52.287% | 49.847% | 8.326 µs |

The stopped set averaged 34.489% of a frame and peaked at 51.899%. The empty C05 controls were 39.071% before and 39.385% after, with peaks of 80.466% and 79.990%. Both kept the same stock FILTER and DELAY assignments as the 76-module trial. System functions can run automatically. Average DSP readings on T1–4 and T5–8 went from 38.36% and 45.39% in the controls to 39.51% and 45.07% with 76. The frame peak cannot be assigned to an individual module. The set added **9.329 percentage points** over their mean. The [run with the two draft updates](2026-12-16-octatrack-module-load.md#combined-playback-repeat-on-boot-1337) added 3.126 points. The difference of 6.203 points is encouraging, but the drafts had just one C05 window on another boot. Neither draft ships here.

## Two trials on the release image

Boot 1340, `34f819c1`. The release binary SHA-256 was `96b6a12fb5f7b63a6d9b56e0f61455f01196452aad8bf4b4d8b629f501dcda91`. The release MAIN SHA-256 was `7bb2efad74da568f56f66d361fc83e78781a84e845795b51641341d06e60ef8a`. USB settled and the live and saved inventories matched boot 1338, including the full set digest, order and effect numbers. No missing references. No slot reported in use.

Add VCA160, E-Verb, Tuned Comb, Air Chorus, TZ Flanger and Mini Verb in that order. Upload SHA-256 `dd4c9a55b744075a1104d974db66fa7b011b8eeef1cc16129e5256cc2dc89191`. Each trial ran stopped for 30 s. Read the log every 5 s and check the inventory and digest again after Undo.

| Edge case | Risk | Exercise | Observation |
| --- | --- | --- | --- |
| USB MIDI soak | A responsive link can mask ignored program changes | 2,400 operations over 122 s without modules | No health error, wait or skipped render. Median 12 ms, p95 14 ms, max 43 ms. Peak CPU 47.3%. Zero pattern changes detected. The four panel switches above verified pattern changes separately. |
| Large set | Loading and playback can have different costs | Read the log around the stopped upload and through the 13 windows | One 100% CPU warning while stopped, before PLAY. No crash, freeze, stall or USB reconnect. No measured waits or skips during playback. |
| Long Undo | A short client timeout interrupted the earlier run | Allow 38 s and save readings before Undo | Normal generation 2 after 16.609 s. Empty inventory and digest restored. Part checksums, focus, mutes and all 16 bank C trig counts matched. |
| Effect numbers | Three pairs can request the same number | Two release trials beside the saved eight | 950 ms and 445 ms to trial. 14 live modules with 13 distinct effect numbers. No new incident. Both Undos restored all eight and the full digest at generations 2 and 4. |
| Release entry timing | Cumulative counters include startup | Read the counters after trial one and on both sides of trial two | 67 entries beyond the 190 µs window and zero skipped renders at all three reads. No increase during the repeat. There was no pre-trial-one reading to locate the 67 entries. |
| Return to installed base | A RAM boot can change the restored set | Compare 0.8.5 `ddb56b72` on boot 1341 with boot 1338 | Stopped, eight saved and live modules in order, same effect numbers and full digest. No missing references. |

Only the already matching test Part was saved for RELOAD. No project save, card sync, Keep or flash. No recovery required in this pass.

## Set limit of 48

On the MKII, 0.8.7 release `34f819c1` boot 1342, a 30 s stopped trial added 40 packages to the eight restored from the card. The 523,176-byte USB update took 8.977 s to reach trial. All 48 runtime IDs matched and 21 effects had distinct numbers. The log showed zero skipped renders and zero entries beyond 190 µs before load, immediately after, every five seconds and after Undo. No new incidents. Undo took 8.523 s. The eight saved and live modules, order, effect numbers and full set digest matched boot 1341 with zero missing references.

The site prepared three 48-module sets for both USB and card, using the release catalogue. The small and large examples sort the 84 available individual USB packages by installed allocation and take the lowest and highest 48. USB Audio variants are outside this comparison. The mixed example is the one tried on the unit.

| 48 installed | Module pool used | Remaining out of 2 MiB |
| --- | ---: | ---: |
| Smallest allocations | 159,552 B | 1,937,600 B |
| Mixed | 902,704 B | 1,194,448 B |
| Largest allocations | 1,238,176 B | 858,976 B |

The current 76 used 1,221,552 B in the same calculation. Module memory alone cannot predict playback cost. Sync also has to fit the outgoing packages until it can roll back safely. A 49th selection was blocked, USB review and card preparation refused 49, and an older base missing screen support still refused the 48 with Tuner. No live sync or card write was attempted with 49.

<details>
<summary>Mixed set in order</summary>

The first eight were already installed. USB update SHA-256 `8f6d950f4eed49b6a1313b065d8d4b479e601409882fa366b0de3ffaad67105b`.

`scat-johnson`, `midiverb`, `loopbox`, `grainbox`, `cassettebox`, `amiga`, `fuzzbox`, `glitchbox`, `tuner`, `seq`, `repitch`, `euclid`, `everb`, `miniverb`, `vca160`, `tapehead`, `airwindows-chorus`, `lofi2`, `ring-sc`, `previewvol`, `apply-scene`, `vector`, `quantizer`, `tapeecho`, `bbd`, `playmodes`, `mute-modes`, `quantize-live-rec-toggle`, `direct-jump-kyoti`, `dejavu`, `arp-key-locks`, `beat-slicer`, `temp-save`, `slow-lfo`, `bar-led`, `tiempos`, `syntiz`, `ungemach`, `track-solo`, `pattern-sample-locks`, `midi-scenes`, `kits`, `scope`, `vibrato`, `ringbank`, `resonator`, `mackity`, `butter-fingers`.

</details>

The return to 0.8.5 on boot 1343 matched the original eight, their effect numbers and the full digest, with the transport stopped and no references missing. That 0.8.5 boot reported 75 entries beyond the wait window and zero skipped renders at the first read. The trial above was on the previous boot.

## Limits and player checks

The release trials cover restoration and effect allocation while stopped. Playback timing and the soak used the development twin because it exposes the panel and timing controls. The 94.661% peak leaves little room for extra work on that frame. No listening result, MAIN or CUE dropout recording, release price, full control walkthrough, MKI run or cold restart with a newly kept set. The requested tests were reversible. There is no player report for this image yet.

## Catalog checks

Recorder Loop Fix `744a2bc7` still has zero module DSP words at byte 32 and a ColdFire-only manifest. Sidechain Compressor `6f6f9d21` changes the ColdFire precheck. Its detector and key bus still use the same reviewed DSP source (`11022dbd`) as the [original readings](2026-11-21-octatrack-active-load.json) at `ef6099b0a`. Only the DSP comparison carries over. The earlier CPU measurement does not describe this controller.
