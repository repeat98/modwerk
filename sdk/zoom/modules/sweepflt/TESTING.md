# SweepFlt testing

The listed file, SweepFlt 1.0.0: `SWEEPFLT.ZDL`, 20,004 bytes, SHA-256 `e4b20dd347f5936cd968f98ef611115191d1203c49c5fe381cb46e1d58b18c42`, effect ID 8/442, header version 1.00; from the release [sweepflt-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/sweepflt-1.00).

## Build

ZoomMultistompZDL at `e79ed1507ed71b80411489712760c5afe09d0d03`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile sweepflt.c SWEEPFLT.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

## This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| `check.py` on the source: delay-free checks against its exact model, every type, sweeps and broken input | PASS |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots and draws its screen |

These are software results; the pedal results follow.

## This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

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

## Test procedure: sweepflt 1.0.0, 28 December 2026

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

## Not tested

- Tapping the tempo with the footswitch, and the sound in a chain.
- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
