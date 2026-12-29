# SweepFlt testing

## 1.2.0 · 29 December 2026

[SWEEPFLT.ZDL 1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/sweepflt-1.02), 20,108 bytes, Delay group, ID 8/442. [Source](https://github.com/repeat98/ZoomMultistompZDL/tree/7d4a378a4efa45d918e1d6b54f9466f4f9b33ebf/src/custom/sweepflt) at `7d4a378a4efa45d918e1d6b54f9466f4f9b33ebf`. SHA-256 `da802c62b4210bac0652b42a583f053eef56d2fd1fda75ec596d11855279aba7`.

SweepFlt now reserves 86 DSP units per slot, down from 90. Once a whole block of control ramps has settled, the next block can reuse those values. Tempo, the envelope and both filters keep moving. The ID, control order, ranges and defaults are unchanged.

### MS-70CDR with MIDISTOMP 2.0.5 on Zoom 2.10

The USB test installed this file, read it back with the hash above and confirmed the chain and the slot costs. The pedal ran at 300 MHz with a 300-unit limit. After the temporary patches, a second USB read confirmed the original edit buffer and all 50 saved patches byte for byte.

- SweepFlt → Ferric → Gloaming → FLNGR-21, using Ferric with all three heads, Gloaming in SPACE and FLNGR-21 in JET. All slots used 1.02. The patch reserved 260 units, down from 270.
- Slot 1 averaged 11.52% CPU. Total CPU including the OS was 63.37%. The audio chain averaged 40.84% and peaked at 62.79%. No new late blocks were counted.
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
| Knob and bypass changes | 3748 → 3745 | 5711 → 5714 | Identical |
| SYNC | 3702 → 3162 | 5711 → 5714 | Identical |

The full pedal emulator loaded the 1.02 file alone at the defaults. Its first page matched the previous screenshot byte for byte. Ziddle also rendered the same static panel from both versions.

## Historical results for 1.0.0

The original file, SweepFlt 1.0.0: `SWEEPFLT.ZDL`, 20,004 bytes, SHA-256 `e4b20dd347f5936cd968f98ef611115191d1203c49c5fe381cb46e1d58b18c42`, effect ID 8/442, header version 1.00; from the release [sweepflt-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/sweepflt-1.00).

### Build

ZoomMultistompZDL at `e79ed1507ed71b80411489712760c5afe09d0d03`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile sweepflt.c SWEEPFLT.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

### This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| `check.py` on the source: delay-free checks against its exact model, every type, sweeps and broken input | PASS |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots and draws its screen |

These are software results; the pedal results follow.

### This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

Installed over USB, read back identical, loaded after a power cycle. Sound recorded through an audio interface.

| Check | Result |
| --- | --- |
| Average DSP load | 8.9 % at the defaults, 7.5 % with RATE in Hz (Zoom's TapeEcho3: 10.5 %) |
| Longest single block | 15.0 %, no late block (TapeEcho3: 14.7 %) |
| Tone at a fixed cutoff, 60 Hz to 12 kHz: GRIT, LADR, LP24, BP24, HP24, NT24, LP12 | within 0.2 dB of the computer build |
| LFO on a USB MIDI clock at 120 BPM | 0.500 s for 1/4, 0.250 s for 1/8 |
| Every knob end to end while playing | no dropout, no late block |
| Saved patch, after a power cycle | reads back the same |
| In one patch with Ferric, Gloaming and FLNGR-21 | 51 % on average at the defaults, 57 % with heavy settings, now and then a late block |
| Load right after one restart | **unexplained:** three wrong readings with 18 late blocks; more than 15 later readings, also right after another restart, had none |

Declared DSP cost, which the pedal adds up per patch: SweepFlt 90, TapeEcho3 43, of 225.

### Test procedure: sweepflt 1.0.0, 28 December 2026

`npm run test:procedure -- sweepflt`

| Step | Result |
| --- | --- |
| 1 Software checks (`module:doctor`) | passed |
| 2, 4 to 10 | not run: Modwerk has no tool for these on the MS-70CDR yet |
| 3 Name the build | the pinned release file, SHA-256 at the top |
| 11, 12 By hand | the pedal results above and the cases below |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Saved patch after a power cycle | the pedal finds an effect by its ID | patch 44 saved, pedal off and on, read over USB | every value the same |
| Tempo from MIDI clock | the tempo sets the time of a synced knob | USB clock at 120 BPM | on the note |
| Every knob end to end while playing | a jump in a filter, delay or feedback | each knob moved between its ends, recorded | no dropout |
| Long chain | the pedal's DSP is shared | with three other effects | 51 to 57 % on average, now and then a late block |

### Not tested

- Tapping the tempo with the footswitch, and the sound in a chain.
- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
