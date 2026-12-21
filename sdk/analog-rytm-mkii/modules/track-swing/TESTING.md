# Track Swing testing

Every build and run is in `../../MODLOG.md`. Timing is measured with `tools/swingtest.py` in rytm-emu: a minimal
pattern on pattern 1, PLAY, the analog voices recorded, and the interval from a straight trig to a swung trig on the
same track compared with stock's formula, (B - A + (SWING - 50) / 50 + micro / 24) steps, within 1.5 ms (one swing
percent is 2.36 ms at 127 BPM).

## 0.1.0, TS01, rytm-emu only

| case | result |
|---|---|
| field unset, pattern 50 to 80% | as stock, BD sample for sample |
| tracks with their own values, other tracks and the pattern different | each track plays its own |
| raw field 31 / 1 | 80% (held) / 50% |
| micro timing with a track value | as stock with that value as the pattern's |
| registers after both detours (break) | as stock's but the swing byte |

## 0.2.0, TS02, rytm-emu only

| case | result |
|---|---|
| TS01's timing cases (analog voices), field unset | as TS01 / as stock |
| knob A on the page, then PLAY | BD 66% set on the page plays 66%, SD keeps the pattern's |
| CP alone at 75% by track | same intervals as stock's 75% by pattern |
| AMP a third time, other pages, pads | stock AMP page / stock pages / box follows the track |
| GLOBAL menu over the page | menu only |
| knob A elsewhere | the stock parameter; the value unchanged |

## 0.3.0, TS03, rytm-emu only

| case | result |
|---|---|
| FUNC + SWING, knob A, then PLAY | BD 66% set in the popup plays 66%, SD keeps the pattern's 57% |
| pads with the popup open | the line follows the selected track |
| LEVEL/DATA in the popup | stock's PATTERN SWING, the track value kept |
| AMP pressed twice | the stock AMP page |
| field unset, analog voices | as stock |

## 0.4.0, TS05, rytm-emu only

| case | result |
|---|---|
| FUNC + SWING | SWING: PATTERN 57% \| TRACK PTN |
| knob A / LEVEL/DATA / pads | TRACK / PATTERN / the selected track, each kept apart |
| limits | PATTERN 80%, TRACK 75% |
| knob A then PLAY | the track plays its value, the others the pattern's |
| field unset | as stock |

## 0.4.0, TS05 against stock, rytm-emu only

Same hits: stock with the pattern at X% and TS05 with the pattern at 50% (or another value) and the tracks set to
X% must give the same onset times (`tools/samehits.py`, within 0.1 ms; the runs differ by 0.043 ms at most). One
swing percent apart (66 against 65) differs by 2.7 ms.

| case | result |
|---|---|
| retrig on both BD trigs, on the swung trig only | same hits (75) |
| retrig at another rate, pattern 55% and BD 70% against stock's 70% | same hits (45) |
| conditions 0x08, 0x20, 0x40 on the swung trig (23, 20, 16 hits, 30 without) | same hits |
| condition 0x20 and a retrig on the swung trig | same hits (35) |
| A01 BD 66%, A02 BD 58% (or PTN on a 58% pattern), switched while playing | as stock's 66% then 58%, 156.00 / 137 ms |
| all 129 live patterns after boot | every track PTN |
| CLEAR PATTERN (FUNC + PLAY) | trigs cleared, the track PTN |
| UNDO CLEAR (FUNC + PLAY again) | trigs and the track's 66% back |
| copy A01 (FUNC + RECORD), paste into A02 (FUNC + STOP) | A02 gets the trigs and the track's 66% |
| SD muted (MUTE, SD pad), BD and SD 66% by track | same hits (32) |
| BD muted the same way | same hits (31) |
| a scene on (SCNE, BD pad; louder, so not empty) | same hits (59) |
| PERF, SD pad held | same hits (59); no audible change, so whether a macro ran is unknown |

Unmuting during a run looked unmeasurable here; that was the presses being too close together. Measured for
0.4.1 below.

## 0.4.1, TS06 against stock, rytm-emu only

TS06 adds the live-recording step placement (the helper at `0x4009cb2c`) to TS05. Scripts in `tools/emu/`.

| case | result |
|---|---|
| live recording: BD pad at 23 points from step 2.7 to 5.5, stock 75% against pattern 50% and BD 75% | same step on all 23 (TS05: 6 differ, all near swung steps) |
| live recording: micro timing | not measurable: stock records micro 0 here, even with GLOBAL QUANTIZE raised |
| every TS05-against-stock case above (`tools/emu/regress.sh`) | as for TS05 |
| BD at 2x, 3/2x, 3/4x, 1/2x (track +0x2c7, per-track scale) | same hits |
| BD length 12 | same hits |
| NORM scale, pattern at 2x | same hits |
| SD and BD each at their own speed and swing | same hits |

### More offline tests of 0.4.1 (TS06)

| case | result |
|---|---|
| image against stock 1.74 | only MAIN_OS differs; against the Modwerk base alone, only the four sites and the module code |
| OS upgrade stock -> TS06 over USB-MIDI, reboot | boots TS06, every section byte written (18 bytes of syx padding past the image's end are not, as stock's writer does) |
| OS upgrade TS06 (BD 66%) -> stock 1.74, reboot and cold boot | flash byte-identical to stock; same project; the pattern plays its 57% |
| power-off, cold boot | BD's 66% kept |
| SAVE PROJECT, clear, LOAD PROJECT | trigs and BD's 66% back |
| pattern SysEx dump | identical with and without a track's own swing: SysEx backups don't carry it |
| pattern SysEx received | every track PTN |
| live recording from MIDI notes, 23 points | as stock on 22; one is one micro unit off from input timer jitter |
| knob turns in live recording | locks written; pattern 66% against BD 66% by track: dumps identical but the swing byte, hits identical |
| slide into a swung step with tune locks | 1095 tune values identical to stock's, at most 0.021 ms apart (50% control: 38 ms) |
| mute, then unmute 770M later while playing | same hits (55), trig frames match |

### With live-rec-retrig-fix 0.2.2-experimental (TSC1, a test image never to be flashed)

| case | result |
|---|---|
| link | no claim or site conflicts |
| everything in `tools/emu/regress.sh` | as TS06 alone |
| live recording from MIDI notes, 23 points | as TS06 alone |
| RTRG + pad roll while playing, pattern 50%, BD 75% by track | **straight**: Retrig Grid takes the pattern's swing byte, not the track's (pattern 75%: 177 / 59 ms) |

So with both modules, a pad roll on a track with its own swing follows the pattern's swing. Fixing that needs a
change in Retrig Grid.

Not measurable in rytm-emu:

- performance macros with content: a held pad isn't seen as held.
- whether a lock is audible: the LEV knob isn't modelled in the emulator's audio.
- live recording with micro timing: stock records micro 0 here.

Left for hardware: performance macros, live recording with micro timing, lock audibility, and a listen against the
pattern swing.

## 0.4.2, TS07, rytm-emu only

The layout is drawn inside the popup's own draw (site `0x40067754`) instead of over the finished screen.

| case | result |
|---|---|
| popup, BD PTN | layout as 0.4.1, frame's bottom line intact |
| knob A 17 clicks | TRACK 66% |
| SD pad, then BD pad | PTN, then 66% |
| LEVEL/DATA 5 clicks | PATTERN 57 -> 62%, TRACK kept |
| NO | popup closed, page clean |
| `tools/emu/regress.sh` | as TS06 |
| TRK or RTRG held over the popup | nothing opens in rytm-emu, stock either: left for hardware |

## 0.4.3, TS08, rytm-emu only

TRACK goes to 80%, like PATTERN.

| case | result |
|---|---|
| knob A 40 clicks, then one back, then all the way back | 80%, 79%, PTN |
| BD 80% by track, pattern 50% | 188.67 ms, as stock's pattern 80% (14/14); SD at 50% OK |
| `tools/emu/regress.sh` | as TS07 |

## On the unit: 0.4.1-0.4.3 (TS06, TS07, TS08), author

Analog Rytm MKII, OS 1.74, 21 December 2026, tested by the author (@sn1c). Each build is the Modwerk base with this
module alone, linked by `tools/build-image.sh` and flashed with Elektron Transfer; between 30 minutes and 2 hours of
playing on TS08.

| case | result |
|---|---|
| track values in the popup: knob A, pads, back to PTN | works |
| tracks at their own swing against the pattern's, by ear | works |
| project save, reload, power cycle | values kept |
| TRK and RTRG over the popup (TS06: stock's layout showed behind them, and the frame's bottom line was missing) | fixed in TS07 |
| TRACK up to 80% (TS08) | works |
| performance mode, scenes, mutes while playing | works |

Not tried on the unit: live recording, with or without micro timing.

The manifest's `evidence.sourceSha256` binds this report to the code:
`shasum -a 256 build.json src/track-swing.s src/ui.c | shasum -a 256` in this folder, `412e34b3…` for 0.4.3.
