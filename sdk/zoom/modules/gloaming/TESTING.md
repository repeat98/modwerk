# Gloaming testing

## 1.2.0 · 29 December 2026

[GLOAMING.ZDL 1.02](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/gloaming-1.02), 19,928 bytes, Delay group, ID 8/443. [Source](https://github.com/repeat98/ZoomMultistompZDL/tree/f5ea9ef6e6f4edfc1c5ed1e90c106ba36204a24f/src/custom/gloaming) at `f5ea9ef6e6f4edfc1c5ed1e90c106ba36204a24f`. SHA-256 `e81f4287d57e73ef58fd2420965967dd08c0fcb7088f71dd2314f02b2e801225`.

Gloaming now reserves 79 DSP units per slot, down from 80. The four-sample allpass runs as an unrolled loop. The reverb refreshes its settings at a mode change without repeating the calculation for the rest of the buffer clear. The ID, control order, ranges and defaults are unchanged.

### MS-70CDR with MIDISTOMP 2.0.5 on Zoom 2.10

The USB test installed this file, read it back with the hash above and confirmed the chain and the slot costs. The pedal ran at 300 MHz with a 300-unit limit. After the temporary patches, a second USB read confirmed the original edit buffer and all 50 saved patches byte for byte.

- SweepFlt → Ferric → Gloaming → FLNGR-21, using Ferric with all three heads, Gloaming in SPACE and FLNGR-21 in JET. All slots used 1.02. The patch reserved 260 units, down from 270.
- Slot 3 averaged 12.23% CPU. Total CPU including the OS was 63.37%. The audio chain averaged 40.84% and peaked at 62.79%. No new late blocks were counted.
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
| Knob and bypass changes | 2969 → 2875 | 4823 → 4823 | Identical |
| SPACE | 2929 → 2899 | 4705 → 4705 | Identical |

The full pedal emulator loaded the 1.02 file alone at the defaults. Its first page matched the previous screenshot byte for byte. Ziddle also rendered the same static panel from both versions.

## Historical results for 1.0.0

The original file, Gloaming 1.0.0: `GLOAMING.ZDL`, 19,832 bytes, SHA-256 `d5b87e425e986745568b2af1448229aafa8ac7327da0ab8ef645913e86a191e2`, effect ID 8/443, header version 1.00; from the release [gloaming-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/gloaming-1.00).

### Build

ZoomMultistompZDL at `e79ed1507ed71b80411489712760c5afe09d0d03`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile gloaming.c GLOAMING.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

### This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| `check.py` on the source: decay times, onset, level, mode changes, note values and broken input | PASS |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots and draws its screen |

These are software results; the pedal results follow.

### This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

Installed over USB, read back identical, loaded after a power cycle. Sound recorded through an audio interface.

| Check | Result |
| --- | --- |
| Average DSP load | 6.9 % at the defaults, 7.1 to 7.3 % in the other modes, 7.8 % at worst (Zoom's TapeEcho3: 10.5 %) |
| Longest single block | 14.5 % with every knob up (TapeEcho3: 14.7 %) |
| Tails of all four modes, 0.1 to 2.4 s after a burst | within 0.4 dB of the computer build at 250 Hz and 1 kHz, 0.7 dB at 4 kHz |
| SYNC 1/8, 1/4 and 1/4 x4 on a USB MIDI clock at 120 BPM | arrives when the computer build does |
| Every knob end to end while playing | no dropout, 1 to 5 late blocks in 8 seconds (TapeEcho3: 1 to 2) |
| Saved patch, after a power cycle | reads back the same |
| In one patch with Ferric, SweepFlt and FLNGR-21 | 51 % on average at the defaults, 57 % with heavy settings, now and then a late block |

Declared DSP cost, which the pedal adds up per patch: Gloaming 80, TapeEcho3 43, of 225.

### Test procedure: gloaming 1.0.0, 28 December 2026

`npm run test:procedure -- gloaming`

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
