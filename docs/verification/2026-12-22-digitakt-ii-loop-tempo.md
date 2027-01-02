# Digitakt II LOOP without an assigned effect, 22 December 2026

[Report #3168](https://github.com/repeat98/modwerk/issues/3168) reproduced in the emulator. On the released base, changing 130 to 65 BPM left the loop at 7.385 seconds. In the [0.4.1 draft](https://github.com/repeat98/modwerk/pull/3124), the same LOOP package stretched it to 14.769 seconds.

**Not tested on a unit.** Only Digikit was available. The reporter heard a change on entering CHORD ARP while playing. That menu interaction remains unverified.

## Builds

OS 1.17. SHA-256 for each file, with the controller CRC and length for USB identification.

| Build | Image SHA-256 | Controller |
| --- | --- | --- |
| 0.4.0, published image reproduced from the pinned package | `3bb0eb0071b115021bd83e70a89583c0b0950b4a69d5f876af0310c0ea89a540` | `3d09c70b`, 150,328 bytes |
| Private 0.4.1, `scripts/digitakt-ii-candidate.py --version 0.4.1` at `c9ca3157e` | `cac80cefafd79169cd3c29a5235b64586cd69839d1ee68044dce898f0f9b6614` | `126dda9c`, 150,388 bytes |

- Candidate base package `6333fde69e419c15b7b091946c31b627b61634657bb7562ee77cdc8900c30264`.
- LOOP 0.1.0-experimental.4 on both, `8e56fbd10ee44ad385db82c0b4a54fb5cd7d877bfcb36d2b2f9dbce8b92e1c5e`.

`scripts/digitakt-ii-test-plan.mjs --from 4ca3a6cc8` reproduced both images. Only MAIN changed. The stored sound-chip section remained `8d8f6d86e5ccc3e06ef55e3d89dde92f5731b2d14289baa41410422ce959627a`, with the same 14 FX slots and sends. The cumulative draft changes the machine frame, Chord Arp phrase entries (#3116) and version. The comparison also flags the shared runtime tree and package inventory (18 to 19). **Full testing required.**

## Reproduction and edge cases

With no linked machine and no assigned Modwerk effect, 0.4.0 skipped the machine data in the audio frame even after a USB player was ready. LOOP encoded BARS correctly. The sound chip still saw type 0 and selected ordinary sample playback. The linked test machine in development builds hid this. The base now checks the USB players' ready bits too.

A local harness used Digikit `70102087e` for two separate emulator stages. On ColdFire it ran the package's relocated frame callback and the linked controller's `core_machine_frame` with synthetic kit, sample metadata, pattern and slot acknowledgements. On SHARC it replayed the resulting frame tail through the release receiver's machine copy and voice dispatcher, with the corresponding normalized G and actual USB player bytes. The OS 1.17 sound-chip state came from a cold boot. This isolates player output before the mixer. It skips panel input, USB transfer, stock parameter smoothing and the sequencer's trig scheduling.

T1, BEAT, FWD.L, full length, HOLD off, TUNE 0, 1×. A generated 48 kHz stereo loop had 354,462 frames, 16 percussive hits and a 440 Hz tone. Each take started with a fresh voice. The first onset's return was measured against the rendered audio.

| Case | 0.4.0 | 0.4.1 candidate |
| --- | --- | --- |
| AUTO at 130 BPM | 354,462 frames | 354,464 frames |
| AUTO at 65 BPM | 354,462 frames | 708,928 frames |
| BARS 8 at 130 BPM | 354,462 frames | 708,928 frames |
| BARS 4 vs AUTO at either tempo | Same controller values | Same controller values |
| Half-speed track at 130 BPM | No machine data | 11,076 frames per step, same as 1× at 65 BPM |
| Insert assigned on T1 or T16 at 65 BPM | Both send type 9 and the same timing. Render with insert assignment took 708,928 frames | Same timing with LOOP alone |

Both voices reported the same period on the candidate. The strongest component from 0.5 to 2.5 seconds was 440 Hz at the original tempo and 440.5 Hz at half speed. The insert test set the assignment only, with no effect in the audio path.

The two stretched candidate renders were byte-identical. All 21 LOOP host tests passed, along with 14 targeted machine, phrase and FX tests.

The candidate sent types 9 on T1 and 8 on T16 with both players ready. With only slot 8 ready it sent 0 and 8. With neither ready and no assigned effects it wrote no machine data. The host loader test covers both slots separately, final acknowledgement, replacement, timeout, removal, an unassigned effect, and insert and send assignments.

## Pending on the instrument

Test the exact candidate on a Digitakt II with LOOP alone, then alongside Chord Arp. Repeat the two experiments with manual and sequenced trigs, let the whole pass finish, and compare before and after opening CHORD ARP. Check live tempo edits, track speeds, kit switches, sound, recall, Undo, USB and Overbridge, the hour session and load margin using the [full release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md). No hardware or listening result is claimed.
