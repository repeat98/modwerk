# Motif 0.1.0-experimental

## Build and software checks

On 20 December 2026 the standalone module ran on an Octatrack MKII, OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` in RAM. The image SHA-256 in [capture.json](media/capture.json) identifies MAIN.raw. No change to the flashed OS.

- Tested source `1ca513177c3e4feafc4df2112e1cbfdbf8a1cf69`
- Private USB package `motif.mwrm`, ID `7d0c43be`, SHA-256 `498a3dbfa9c9a8426a3e0a0aeedc0715b142087aea1c56f9ea7bf65907177871`
- The guarded GCC 16.2.0 build reproduced unit.s. The package rebuilt byte for byte after the evidence changes.
- `python3 -B sdk/drafts/motif/test_motif.py` runs the C callbacks against synthetic memory. The host checks and a separate AddressSanitizer and UndefinedBehaviorSanitizer run passed. Coverage includes lengths 1–64, 16 types, 17 density values, nine paths, 128 seeds across the scales, variation, reversal and rotation. Edits cover eight tracks, a populated track, hidden steps, other locks, swing, per-track lock bits, mirrors, control limits, probability, timing and invalid lengths.

## Test procedure

On the scratch bank with the transport stopped, the software and USB steps took 307 s.

```sh
npm run test:procedure -- motif --no-emulator --scene 'C02, Part 1, stopped. MKII, 0.8.9 development twin c958a697' --soak-seconds 120 --price-base c958a697 --out "$OUT"
```

| Step | Result |
| --- | --- |
| 1–4. Software, compatibility, build and DSP cost model | Passed. For a draft, module:doctor checks cross-compatibility in step 1. No separate step 2 build. One contribution to ot_midi_generators. No stock patches or DSP code. |
| 5. Rehearsal | Separate ot_emu run with the identical package and development twin passed on A01, including 12 Part switches. Emulator results are separate from hardware evidence. |
| 6. Starting state | Working and saved Part 1 matched on C02. The procedure saved the unchanged Part once for stock RELOAD. The development twin ignored the release set and started empty. |
| 7. Scripted unit pass | Self-test passed with 1/1 intact. Longest frame 376 µs. All 12 Part switches completed. The prior inventory returned. No crash test. |
| 8. MIDI soak | Passed 2,400 operations in 122 s, seed 1022063978. MIDI CC, transport and program messages 32–35. Zero observed pattern changes, so this gives no evidence for queued switches. Part reloaded and mutes restored. |
| 9. Cost | [Three eight-second readings in each state](evidence/cpu-price.json). The scene describes the starting state. The meter ran with playback on. |
| 10. Restore | The procedure restored the empty development inventory and working Part matched saved. |
| 11. Panel and MIDI | Separate timed run of the same package on C02. Cases below. One early exit needed explicit USB recovery. |
| 12. Musician | Pending. No listening verdict, saved install or release qualification. |

## Edge cases and stock flows

| Case and risk | How it was checked | Result on the MKII |
| --- | --- | --- |
| Shared list and channel edits | Double SRC on a MIDI track, DOWN, YES, NO. Reopen, change CHAN to 1 without moving the cursor and confirm. Double T1. | ARP and MOTIF visible. Both routes opened the list. MOTIF stayed selected after the channel edit. |
| Blank and populated tracks | Assign to empty T1. Press YES, return seed 2 to 1. Later switch to ARP and back on a populated track. | First assignment wrote nine notes. YES changed the phrase. Restoring the seed restored the pattern hash. Both switches kept the later ten-note pattern intact. |
| Wrong page taking a turn | Change every encoder on SRC, AMP and AMP then FUNC+AMP. Press NO. Try LFO, FX1, FX2. In grid recording hold trig 1. | All 18 controls moved. Enter AMP first. FUNC+AMP directly from SRC left SRC visible. NO returned to AMP. Stock LFO, control pages and held note locks remained available. [Five LCD captures](media/capture.json). |
| Response changing the statement | ACID, DENS 9, RPT 8, VAR 0 then 96. Compare both halves. Try SNAK and SPIR. | With VAR 0 the halves matched. At 96 the first five notes stayed identical and three pitches changed in the answer. Paths changed pitches without moving hits. |
| One Part or track changing another | T2 set to EUCL, DENS 5, PENT, CHAN off. Read track hashes and lock bits. Switch Part 1 → 2 → 1. | T2 gained five notes and T1 stayed unchanged. Stock NOTE appeared on Part 2 and Motif returned on Part 1. At length 64, DENS 0 removed all T1 notes and kept all 20 T2 notes. |
| Output and stuck notes | Capture channel 1 over USB MIDI at 134 BPM, compare note-ons in order to locks at active steps, count offs by pitch and channel through STOP. | ACID 29, SPIR with responses 32, full 64-step SHUF with VAR 127 another 51. All 112 pitches and velocities matched, with matching note-offs. |
| Probability and early steps | 64 steps, DENS 16, PROB 1%, HUMN 2. Compare the written timing words with channel 1 playback. | The four-step beats had no probability condition. Twelve note-ons and twelve offs in this sample. Step 1 was two timing units early and did not sound on the first start. The first captured hit was step 5. |
| Live edits | During playback turn the seed up and down 20 times on 64 active steps with SHUF and VAR 127. Compare before and after. | All 40 edits counted. Identical final pattern and Part hashes, longest observed frame gap 416 µs in this interval. Zero new DSP stalls, errors or crash records. |
| Open generator page at removal | With AMP page two visible and transport stopped, interrupt the 600 s test at 280 s. Check inventory, recover the remaining trial and check again. | Interrupting the npm wrapper left the trial live. Explicit recover took generation 7 to 8, normal on c958a697, empty inventory. Stock ARP and NOTE pages returned. Both tracks kept their notes. This was an interrupted trial, not a natural timeout. |
| Scratch pattern and owner set | PATTERN copied before edits. Outside grid recording FUNC+STOP pasted it back. RELOAD restored Part 1. Two long USB reads timed out during testing and succeeded on retry. | Before and after hashes matched for C02, working Part 1 and saved Part 1. Following recovery the owner restarted per #2290. The confirmed release base d1255bc3 returned with the original inventory identical, 20 saved and 20 live. |
| Further coverage | Not tested in this run | Tempo extremes, track speed and swing by ear, queued pattern and bank changes, arranger, recording, scenes, removal after a saved assignment, full pool, refused set, project reload, persistence and playback beside the owner's other modules. MAIN and CUE were not recorded. This generator writes MIDI for an external instrument. |

## Performance

The package is 9,984 bytes with 9,372 bytes of ColdFire code and data, 672 bytes of zero-initialised storage, 102 relocations and one hook. All tracks share that state. Settings and notes use existing Part and pattern storage. The UI builds the phrase on assignment to an empty track, an encoder edit or YES. No per-tick module callback, audio processing or additional DSP memory. The longest ranking pass makes at most 2,016 shifts, and the writer visits up to 64 steps.

The frame interrupt measured 29.6% before and 29.6% with Motif loaded but unused. The CPU meter read 43.5% and 43.4%. During the 40 live edits above the development base timed the generator callback before redraw. The timer runs at 132 MHz. The cumulative count increased from 4,257,499 to 7,893,251 ticks, or 689 µs per turn on average. The peak rose to 141,517 ticks, about 1.07 ms. These are elapsed times on this scene. The full stock comparison and worst-case cycle budget are still outstanding.

## Musician test still open

On this package, with a scratch MIDI track and a receiving synth, try the [call and response tutorial](README.md#quick-tutorial). Check the feel of accents and gates, change the speed and swing, record an edit and listen across a pattern switch. Check the notes after switching back to ARP. A separate authorised install would be needed to test a saved Motif assignment across project reload and power-up. The restart above tested the original set only.
