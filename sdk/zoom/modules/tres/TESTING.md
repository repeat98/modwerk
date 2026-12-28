# T-Res testing

The listed file, T-Res 1.0.0: `TRES.ZDL`, 24,464 bytes, SHA-256 `002514a72b7298950a5c63bfdaafb723061638f3dc2cd6cfb9c540e2b54172e8`, effect ID 8/445, header version 1.00; from the release [tres-1.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/tres-1.00). It was called Weft while it was being developed.

## Build

ZoomMultistompZDL at `f6cd80a9edfa80a69275b62b4780d704f0620c96`, Ziddle 1796941187, TI C6000 compiler 8.5.0.LTS:

    ziddle effect compile tres.c TRES.ZDL --model ms-70cdr --firmware MS-70CDR_v2.10_Mac_E.zip

## This file (28 December 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect compile` and `effect check` | PASS |
| `check.py` on the source: filter slope at CUT 50 | -23 dB an octave |
| `check.py`: 240 random settings with knob and program changes, full-scale square wave | peak 0.92, DC 0.002, no broken value |
| zoom-ms-emulator with MIDISTOMP 2.0.5 | boots, draws its screen and plays, also in a chain with Ferric and a stock effect |

These are software results; the pedal results follow.

## This file on an MS-70CDR (MIDISTOMP 2.0.5 on Zoom's 2.10, 28 December 2026)

Installed over USB, read back identical, ran after a power cycle. Load from the SYSTEM meters over USB, two 2.2 s readings per program, no signal sent to the input.

| Program, alone in the patch | Average | Longest block |
| --- | --- | --- |
| DLY 1, DLY 2 | 9.1 % | 16.3 % |
| PIPE4 | 10.6 % | 16.2 % |
| PIPE6 | 12.2 % | 18.2 % |
| CHOR, FLANG | 15.4 to 15.5 % | 24.4 % |
| REV 1, REV 2 | 15.0 to 15.1 % | 21.7 % |
| Off | 0.3 % | 3.3 % |

- Second in a chain (Ferric, T-Res, one stock effect): 11.4 % with PIPE4, 16.5 % with chorus or flanger; the whole chain 28.8 %, longest block 44.0 %, no late block.
- Alone in the patch, 4 single late blocks in the 16 readings of the eight programs.
- TIME turned over MIDI, 20 changes a second: average up to 15.6 %, longest block 35.9 %, 14 to 19 late blocks in two readings. A development build and Ferric did the same, and so did the development build switched off. Whether it is audible is not tested.
- After the power cycle the pedal played but did not answer over USB until its cable was replugged. Seen once; the cause is not known.
- Ferric read 6.1 % in the same session, as in its own record.

Declared DSP cost, which the pedal adds up per patch: 160 of 225, ten times the worst average alone in a patch, rounded up.

## Saved patch through a power cycle

- Development build (Weft 0.10, same knobs and effect ID): a stored patch with Ferric, Weft and a stock effect came back the same except one step on CUT, which the tester reports having touched. PASS.
- This file: the same patch came back with T-Res in it, switched on, and seven of nine knobs the same. CUT read 41 instead of 42 and RESO +47 instead of +54. The tester had been asked to turn a knob before the reading and AUTO SAVE stores such changes, but it is not confirmed that these two were turned. The other 49 patches read the same. No clear result for this file.

## Test procedure: tres 1.0.0, 28 December 2026

`npm run test:procedure -- tres`

| Step | Result |
| --- | --- |
| 1 Software checks (`module:doctor`) | passed |
| 2, 4 to 10 | not run: Modwerk has no tool for these on the MS-70CDR yet |
| 3 Name the build | the pinned release file, SHA-256 at the top |
| 11, 12 By hand | the pedal results above and the cases below |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Saved patch after a power cycle | the pedal finds an effect by its ID | a stored patch read over USB before and after | passed on the development build; two knobs differ on this file, see above |
| Long chain | it is the heaviest of the listed effects | on the pedal, behind Ferric and before a stock effect | 28.8 % on average, longest block 44.0 %, no late block |
| A knob turned quickly | TIME moves the delay lines | on the pedal over MIDI | late blocks, as with Ferric; not listened to |
| Extreme RESO, WEAVE and CROSS | it howls by itself | `check.py` on the source | stays below full scale |
| Old data left in the delay memory | another effect used that memory before | `check.py` on the source | silent |
| Broken knob values or a broken input signal | an old or damaged patch could hold them | not run | not tested |

## Not tested

- On the pedal: how it sounds, how loud it gets, every knob end to end while playing, and the load with a signal at the input.
- How close it comes to the Jomox T-Resonator: never compared.
- The MS-50G and MS-60B, and Zoom's 2.10 without MIDISTOMP.
