# FLNGR-21 testing

## 1.2.0 · 29 December 2026

[FLNGR21.ZDL 1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/flngr21-1.02), 14,420 bytes, Delay group, ID 8/444. [Source](https://github.com/repeat98/ZoomMultistompZDL/tree/515e6dd19840acfcc531194b32309583c5abb3f1/src/custom/flngr21) at `515e6dd19840acfcc531194b32309583c5abb3f1`. SHA-256 `38365a67d271a5db1069b11647268c7e9c6a00586e58b6b761f308bd08c04c97`.

FLNGR-21 now reserves 29 DSP units per slot, down from 30. Only the version and the reservation change. The flanger runs the same algorithm. The ID, control order, ranges and defaults are unchanged.

### MS-70CDR with MIDISTOMP 2.0.5 on Zoom 2.10

The USB test installed this file, read it back with the hash above and confirmed the chain and the slot costs. The pedal ran at 300 MHz with a 300-unit limit. After the temporary patches, a second USB read confirmed the original edit buffer and all 50 saved patches byte for byte.

- SweepFlt → Ferric → Gloaming → FLNGR-21, using Ferric with all three heads, Gloaming in SPACE and FLNGR-21 in JET. All slots used 1.02. The patch reserved 260 units, down from 270.
- Slot 4 averaged 4.11% CPU. Total CPU including the OS was 63.37%. The audio chain averaged 40.84% and peaked at 62.79%. No new late blocks were counted.
- The chain settled for 4.25 seconds. The meter covered 4,096 eight-sample blocks and the late counter was checked over a 4.4-second interval.

Jannik Aßfalg reported playing this build, power-cycling the pedal and verifying saved patches. The USB comparison was separate from that report.

### Limits

The four-effect order logged two late blocks each on 1.00 and 1.01 in comparable checks. No new late blocks appeared in the short 1.02 check. The earlier 1.01 build had the same audio code and lower reservations. A stress test with SweepFlt, two Ferrics, Gloaming and FLNGR-21 reached 89.2% total CPU and added 568 late blocks. The final costs put that order at 326 units, above the limit. Other orders and live edits can change the load.

No hardware audio recording, extended timing run, exhaustive instance isolation test or test on unmodified Zoom 2.10 was made for 1.02. The short check cannot establish dropout-free operation in every patch.

### Software checks

The effect's source tests passed. Ten six-second stereo comparisons against the previous source matched sample for sample, including changes to controls, tempo, bypass and decays. Ziddle 1796941187 and TI C6000 8.5.0.LTS built the 1.01 trial. Ziddle changed only the version and reservation bytes for 1.02. Restoring those two bytes reproduced the compiled file exactly. The final file passed the loader and stock-code checks.

Compiled renders against 1.00 used 1,600 eight-frame blocks per setting. Mean and peak callback cycles are interpreter counts. They omit cache and operating system costs.

| Setting | Mean cycles, 1.00 → 1.02 | Peak cycles, 1.00 → 1.02 | Audio |
| --- | --- | --- | --- |
| Knob and bypass changes | 1274 → 1274 | 2330 → 2330 | Identical |
| JET with SYNC | 1266 → 1266 | 2445 → 2445 | Identical |

The full pedal emulator loaded the 1.02 file alone at the defaults. Its first page matched the previous screenshot byte for byte. Ziddle also rendered the same static panel from both versions.

## Historical results for 1.0.0

The original file, FLNGR-21 1.0.0: `FLNGR21.ZDL`, 14,420 bytes, SHA-256 `5cc11fc3f1d595e2d96d8582a0e2416ffc57a980612c260ab0eda2ca596f5a21`, effect ID 8/444, header version 1.00; from the release [flngr21-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/flngr21-1.00).

### Build

ZoomMultistompZDL at `e79ed1507ed71b80411489712760c5afe09d0d03`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile flngr21.c FLNGR21.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

### This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| `check.py` on the source: response, delay and pitch swing against the author's circuit model, mode changes and broken input | PASS |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots and draws its screen |

These are software results; the pedal results follow.

### This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

Installed over USB, read back identical, loaded after a power cycle. Sound recorded through an audio interface.

| Check | Result |
| --- | --- |
| Average DSP load | 2.2 % at the defaults, 2.7 to 2.8 % in the other modes (Zoom's TapeEcho3: 10.5 %) |
| Longest single block | 10.3 % (TapeEcho3: 14.7 %) |
| Tone with the sweep still, 60 Hz to 12 kHz | 90 % within 0.7 dB of the computer build, up to 5 dB off in the deepest notches |
| SYNC on a USB MIDI clock at 120 BPM | one sweep in 0.500 s for 1/4 and 1.000 s for 1/4 x2 |
| Every knob end to end while playing, F.B up to 85 | no dropout, 3 to 4 late blocks in 7 seconds (TapeEcho3: 1 to 2) |
| In one patch with Ferric, SweepFlt and Gloaming | 51 % on average at the defaults, 57 % with heavy settings, now and then a late block |
| Saved patch, after a power cycle | not tested |

Declared DSP cost, which the pedal adds up per patch: FLNGR-21 30, TapeEcho3 43, of 225.

### Test procedure: flngr21 1.0.0, 28 December 2026

`npm run test:procedure -- flngr21`

| Step | Result |
| --- | --- |
| 1 Software checks (`module:doctor`) | passed |
| 2, 4 to 10 | not run: Modwerk has no tool for these on the MS-70CDR yet |
| 3 Name the build | the pinned release file, SHA-256 at the top |
| 11, 12 By hand | the pedal results above and the cases below |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Saved patch after a power cycle | the pedal finds an effect by its ID | not run | not tested |
| Tempo from MIDI clock | the tempo sets the time of a synced knob | USB clock at 120 BPM | on the note |
| Every knob end to end while playing | a jump in a filter, delay or feedback | each knob moved between its ends, recorded | no dropout |
| Long chain | the pedal's DSP is shared | with three other effects | 51 to 57 % on average, now and then a late block |

### Not tested

- A saved patch after a power cycle.
- Tapping the tempo with the footswitch, and the sound in a chain.
- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
