# FLNGR-21 testing

The listed file, FLNGR-21 1.0.0: `FLNGR21.ZDL`, 14,420 bytes, SHA-256 `5cc11fc3f1d595e2d96d8582a0e2416ffc57a980612c260ab0eda2ca596f5a21`, effect ID 8/444, header version 1.00; from the release [flngr21-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/flngr21-1.00).

## Build

ZoomMultistompZDL at `e79ed1507ed71b80411489712760c5afe09d0d03`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile flngr21.c FLNGR21.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

## This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| `check.py` on the source: response, delay and pitch swing against the author's circuit model, mode changes and broken input | PASS |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots and draws its screen |

These are software results; the pedal results follow.

## This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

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

## Test procedure: flngr21 1.0.0, 28 December 2026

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

## Not tested

- A saved patch after a power cycle.
- Tapping the tempo with the footswitch, and the sound in a chain.
- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
