# Ferric testing

The listed file, Ferric 1.0.0: `Ferric.ZDL`, 29,080 bytes, SHA-256 `dee16658131f171ffff6f9cf4566f15d047556dbefdd3328cb68d5fae3838878`, effect ID 8/441, header version 1.00; from the release [ferric-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/ferric-1.00).

It ran on an MS-70CDR on 28 December 2026. Earlier numbers come from RustEcho 0.20 (ID 8/474), the same sound code under its first name.

## Build

ZoomMultistompZDL at `6e2a17b14d3a9a2cbe6381249071f24401b94a04`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile ferric.c Ferric.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

## This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile`, which runs the file with every knob over its range | PASS |
| Ziddle `effect check` | PASS |
| `check.py` on the source: delay times, SYNC, heads, dry signal, bounded feedback | PASS |
| Ziddle's emulated tempo at 120 BPM, SYNC 1/4 x8 (0.20) | echo after 2000 ms: notes over about 4 s are halved |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots, draws its screen and plays; 7.5 % average load at the defaults, the same as RustEcho 0.20 there, and the same sound sample for sample |

These are software results; the pedal results follow.

## This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

Installed over USB, read back identical, loaded after a power cycle. Sound recorded through an audio interface.

| Check | Result |
| --- | --- |
| Average DSP load | 6.1 % at the defaults, 6.9 % with three heads (Zoom's TapeEcho3: 10.5 %) |
| Longest single block | 11.0 %, no late block, playing alone |
| Heads at 200, 378 and 547 ms | 200.2, 378.2 and 547.2 ms |
| SYNC 1/8 and 1/4 on a USB MIDI clock at 60, 90 and 140 BPM | within 0.3 ms, the same as TapeEcho3 |
| First repeat's tone, 100 Hz to 8 kHz, AGE 0, 50 and 100 | within 0.1 dB of the computer build |
| Every knob end to end while playing | no dropout, 2 late blocks in 15 seconds (TapeEcho3, its six knobs: 1 to 2 in 6 seconds) |
| Tapping the tempo with the footswitch | the echo follows (Jannik Aßfalg) |
| Saved patch with nine set knobs, after a power cycle | reads back the same |
| In one patch with three other effects | 51 to 57 % on average, now and then a late block |

Declared DSP cost, which the pedal adds up per patch: Ferric 70, TapeEcho3 43, of 225.

## RustEcho 0.20 (26 December 2026)

- With every knob up, the longest block was 10.6 %, with no late block.
- Played by Jannik Aßfalg in their own setup; they approved the sound.

## Test procedure: ferric 1.0.0, 28 December 2026

`npm run test:procedure -- ferric`

| Step | Result |
| --- | --- |
| 1 Software checks (`module:doctor`) | passed |
| 2, 4 to 10 | not run: Modwerk has no tool for these on the MS-70CDR yet |
| 3 Name the build | the pinned release file, SHA-256 at the top |
| 11, 12 By hand | the pedal results above and the cases below |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Saved patch after a power cycle | the pedal finds an effect by its ID | patch 44 saved, pedal off and on, read over USB | all nine values the same |
| Tap tempo with SYNC on | the delay time comes from the pedal's tempo | footswitch, by hand | the echo follows |
| Tempo from MIDI clock | as above | USB clock at 60, 90 and 140 BPM | within 0.3 ms |
| Every knob end to end while playing | a jump in delay time or feedback | each knob moved between its ends, recorded | no dropout |
| Long chain | the pedal's DSP is shared | with three other effects | 51 to 57 % on average, now and then a late block |

## Not tested

- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
