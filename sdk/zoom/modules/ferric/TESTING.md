# Ferric testing

The listed file, Ferric 1.0.0: `Ferric.ZDL`, 29,080 bytes, SHA-256 `dee16658131f171ffff6f9cf4566f15d047556dbefdd3328cb68d5fae3838878`, effect ID 8/441, header version 1.00; from the release [ferric-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/ferric-1.00).

**This exact file has not run on a pedal yet.** It renames RustEcho 0.20 (ID 8/474), which has. The sound code is the same; the name, ID, version, screen title and declared DSP cost differ.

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

These are software results, not hardware evidence.

## RustEcho 0.20 on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 26 December 2026)

| Check | Ferric's sound code | Zoom's TapeEcho3 |
| --- | --- | --- |
| Average DSP load at the defaults | 6.1 % (6.9 % with three heads) | 10.5 % |
| Longest single block | 10.1 % (10.6 % with every knob up) | 15.9 % |
| Late audio blocks | 0 | 0 |

- Declared DSP cost, which the pedal adds up per patch: Ferric 70, TapeEcho3 43, of 225.
- Recorded through an audio interface: the three heads at 200.2, 378.2 and 547.2 ms, for 200, 378 and 547 ms.
- The first repeat's tone matches the computer build within 0.1 dB from 100 Hz to 8 kHz at AGE 0, 50 and 100.
- Played by Jannik Aßfalg in their own setup; they approved the sound.

## Not tested

- This exact file on a pedal.
- Tapping the tempo with the footswitch, and a saved patch after a power cycle.
- MIDI clock with this version. Version 0.10, before the heads were added, kept within 1.4 ms of a USB MIDI clock.
- Long chains with other effects, the MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
