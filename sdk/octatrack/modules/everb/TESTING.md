# E-Verb testing

The author's measurements below were run locally on the native builder, DSP56300 emulator (`dsp_host`)
and headless ColdFire emulator (`ot_emu`), not on hardware. The owner subsequently reported a MKII
functional audition on EVRB01T01; [the exact-build report](evidence/owner-hardware.md) records its scope.
No emulator result below is relabelled as hardware evidence. Firmware, images, memory dumps and renders stayed outside the
repository and were deleted.

## 0.1.3: the same sound from a faster engine

26 December 2026. Everything up to the unit table ran in the DSP emulator (`dsp_host`) or the cycle model on a Mac. Nobody
has listened to 0.1.3 on a unit.

**What changed.** The per-sample loop is now a loop over frame pairs, matching the 22.05 kHz tank: the even frame reads the
tank, the odd one writes it. State words are laid out in the order the loop reads and writes them, so most accesses are
parallel moves through three pointers, and instructions stand where the chip does not have to wait for a result. The four
knob groups are ordered the same way. `generate.py` still writes `everb.asm`; it now holds the ordered blocks and refuses
one whose pointers no longer meet the words they name. A trig split at an odd frame ends a call after the first half of a
pair and the next call starts with the second half. Constants, arithmetic, rounding, knob laws, the ring's segments, the
start-up of 128 dry calls and the latency are 0.1.2's.

| Per copy, worst case | 0.1.2 | 0.1.3 |
|---|---|---|
| Cycle model with the chip's waits, dearest block found, trig split | 701.6 | 301.9 |
| the same, unsplit | 690.5 | 286.9 |
| Cycle scan's steady block, defaults / dearest (`sdk/cycle-scan/records/everb.json`) | 603.25 / 664.88 | 256.81 / 272.94 |
| Executed instructions a sample, `perf.py bench`, trig split (null stub subtracted) | 381.69 | 250.06 |
| the same, unsplit | 375.81 | 241.62 |
| Executed instructions a sample with the null stub's 67 a block | 385.88 | 254.25 |
| Static loop, a cycle a word | 468 | 311 |
| Program words a core | 1,602 | 1,593 |
| X state words used of 132 | 127 | 131 |
| Y ring words | 15,870 | 15,870 |

The base books declared instructions at 7/4: 255 declared books 447 cycles a sample. The model's 301.9 is about a third
lower; declaring cycles instead needs a reading on a unit. The one unit reading of 0.1.2, 13.3 points of its core on T1 FX2
at the defaults (its record was replaced by 0.1.3's: 5.8 points), is 603 cycles a sample, and the model gives 603.25 for that setting.

**Results**

| Check | Result |
|---|---|
| 0.1.2's published source against 0.1.3's, 240 instances: random, extreme and moving knobs, five inputs (noise, a square, drums, a quiet signal, a sweep), random trig splits, one core, memory filled with 0x5a, 3,000 blocks each | output identical in all, sample for sample |
| A second comparison, written separately: 891 copies in 245 sessions of one to eight on both cores, 600 to 9,000 blocks; knobs still, at the ends or moving in every block; splits at 1-15 and two splits in one block; 11 inputs (full scale, DC, silence, single bits, noise and more); other memory fills for each engine; address registers and modifiers left odd before `init` and `proc`; another reverb or delay run on the slot in between, then E-Verb started again | output identical in all. Modifiers, r7, n7 and the stack leave each call as with 0.1.2; X words above the 132 stay untouched |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.2, checked on 0.1.3 | 40 of 40 renders identical, both payloads, 16-frame blocks, ramps, stereo and splits. It ends with DIFFERS, because the state block's layout is new by design; it cannot compare the state word by word |
| `verify.py`, 0.1.2 gates (new): REV and DPTH over their ranges, every knob at both ends, moving knobs with splits at 1-15, silence, both cores, two memory fills, four copies on a core | all six digests, taken from 0.1.2's source, match |
| `verify.py` | 34 gates pass: the 28 of 0.1.2 and the six new ones |
| `perf.py stress`, 2 s, eight copies behind DJ EQ, `-guard -dirty` | no hang, 0 stray, 0 clobbers; 2293.1 and 2294.1 instructions a sample per core (0.1.2: 2803.6 and 2792.6) |

```
[PASS] source: everb.asm is generate.py's output: everb.asm matches generate.py
[PASS] source: init leaves r1/n1/m1 alone
[PASS] source: static cycles: 621 words a frame pair with the latch, 311 cycles/sample per instance, 4 per core = 1244 of 3120
[PASS] placement: payload A: E-Verb P:0x01252..0x0188a (1593 words) in P:0x01252..0x01aa3; PLATE REV helper P:0x01a47..0x01aa3 as the stock metadata records it, identical to stock; 444 words free before it
[PASS] placement: payload B: E-Verb P:0x01012..0x0164a (1593 words) in P:0x01012..0x01863; PLATE REV helper P:0x01807..0x01863 as the stock metadata records it, identical to stock; 444 words free before it
[PASS] 0.1.2: the same output, sample for sample (REV and DPTH): 20e25d5373f028e9
[PASS] 0.1.2: the same output, sample for sample (every knob at both ends): 6793fc82744e264e
[PASS] 0.1.2: the same output, sample for sample (all knobs at one end): a7d5783d84c313fe
[PASS] 0.1.2: the same output, sample for sample (moving knobs, splits 1-15): b938b35284d2cf65
[PASS] 0.1.2: the same output, sample for sample (silence): 2d4da04b861bb9db
[PASS] 0.1.2: the same output, sample for sample (four copies on a core): e24037bb2f346465
```

Two gates changed with the code. The static cycles gate counts the words of the pair loop itself, because
`cycle_count.py` reads only a loop that runs once a sample. The window gate now also requires the loop to write +$0000, so
with +$3DFD it proves both ends of the 15,870-word ring: lowest word 0, highest 15,869.

**Buffer.** 15,870 Y words from the slot's first, as in 0.1.2.

**Instruction forms no stock or shipped code has run.** The assembler's round trip and the emulator cannot prove these on
the chip. Beside new register combinations of known operations and known parallel moves, eight dual X and Y moves have no
exact precedent:

- `move x:(r3)+,x0 b,y:(r5)`
- `move x:(r3)+,a a,y:(r5)+n5` and `move x:(r3)+,b b,y:(r5)+n5`
- `lsr a b,x:(r2)+ b,y:(r5)+n5`
- `mac -x1,x0,b x:(r3)+,x0 a,y:(r5)+n5`
- `mac y0,x0,b a,x:(r2)+ a,y:(r5)+n5`
- `move a,x:(r2)+ b,y:(r5)+n5`
- `sub x0,b x:(r1)+,x0 a,y:(r5)+n5`

All eight are legal by the family manual's rules for the XY move: one address register from r0-r3 and one from r4-r7, no
destination written twice, and a source may be read twice, also by the operation. The new part is only an accumulator stored
with `y:(Rn)+Nn` while X steps with `(Rn)+`. Stock runs that pair of address modes with a Y read
(`mac y0,x0,b x:(r2)+,x0 y:(r5)+n5,y0`), stores an accumulator with `+Nn` beside an X read (`x:(r5)+n5,x0 b,y:(r3)+n3`), and
stores and loads one accumulator in one move (`x:(r1)+,a a,y:(r4)+`). For the first form stock has
`move x:(r3)+,x0 y0,y:(r4)`. The moves `a0,a1` and `b0,b1` have no precedent either; the manual lists every accumulator part as
source and destination, and shipped modules run `a0,b1` and `b0,a1`. Legal by the manual is not the same as run on a unit.

The loop's first instruction is a `bmi` that uses the flags set before the `do`: the manual says `do` leaves N alone, which
is not measured on a unit.

**Longest path.** Counted over the program's branches, the dearest block possible is 254.31 instructions a sample: a trig split
at an odd frame, the longest knob group, REV on and two grain latches. The clock step is at most `$1387ea`, 6.55 tank ticks a
quarter turn, so a block's eight ticks never hold a third latch. 255 declared therefore covers every setting. The renders
reach 254.25.

**Not done for 0.1.3:** trig locks and a power cycle on a unit, listening, `npm run fx:audit` and `func_stops.py` on the new image.

### Test procedure: everb 0.1.3-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `75a6d775448d9fe0a1e82633399acc1c9c12d77626410674989e5a0b259d4b1a`. `npm run test:procedure -- everb --package public/octatrack-modules/everb/0.1.3-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.3, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Four on a core on FX2 with a FILTER on every FX1, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 8 played; with all tracks at once, DSP peak 57 % on T1-T4 and 66 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (ringbank and everb) | no stop, no skipped frame, both Parts unchanged |
| On every FX2 with Sidechain Compressor keying T1 from T5 and T5 from T1 | 8 of 8 played, no skipped frame |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.2, two takes of each | closest pair of bars 104.6 dB below the signal; two takes of the old version: 104.6 dB; no gap, no skipped frame |
| A Part set up with 0.1.2 and still in memory when 0.1.3 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.2; a power cycle with it installed; an MKI | not tested |

## 0.1.2: the ring stops clear of Sidechain Compressor's key window (issue #696)

**Report.** [#696](https://github.com/repeat98/modwerk/issues/696) (18 October 2026): Sidechain Compressor keeps its
cross-core key window in the last $202 (514) words of the bank-track-3 FX2 slots, Y:$33DFE–$33FFF (T7, core A) and
Y:$3BDFE–$3BFFF (T3, core B), past the +$3DA2 that stock effects write. Effects that fill their slot write it, and in card
builds Sidechain writes their buffer every block. The reporter heard an empty T7 with Mini Verb on FX2 play a ghost of a
loud T5 (MKI, an octabam image with Sidechain, Mini Verb and Gate Verb), and asked whether E-Verb could stop at +$3DFD.
Modwerk builds E-Verb beside Sidechain Compressor, with and without the stock FX2 effects (`sdk/native-comparisons/everb.json`).

**Cause in E-Verb.** The ring was modulo 16,384 (m4 = m5 = $3fff), so its head passed over every word of the slot, and
the start-up clear wrote all 16,384 words. The segments' 16,369-word extent made no difference: on T3 and T7, 0.1.1
writes and reads the whole window.

**Fix.** `generate.py` sets the ring to RING = $3DFE (15,870) words, with m4 = m5 = $3dfd. The FX2 slot bases are
16K-aligned (`dsp_host` places positions 0–3 at Y:$4000, $8000, $30000 and $34000 on core A, and at $4000, $8000, $38000
and $3C000 on core B; the modulo-16,384 ring already relied on the alignment), so the non-power-of-two modulus wraps at
+$3DFD. The start-up keeps 0.1.1's 128 dry calls: the first four now clear nothing, the last 124 clear 128 words each
under the same modulus (the first of them wraps two words onto the ring start), and m4 goes back to linear before that
path returns. The 499 words come off the top of the pre-delay segment (5,013 samples, was 5,512). PRE keeps 0.1.1's law,
154 · 2^(5.16 u) samples, and D is clamped at 5,008 samples (227.1 ms), as is the reverse rate: PRE 124 to 127 all give
227 ms (0.1.1: 229.7 to 250 ms), and PRE 0 to 123 are unchanged. `manifest.py` claims `buffer_words=15870`, the figure an
extent check such as sambanks/octabam#785's compares with the window; the runtime package declares the same 15,870
words, which the base reads only as a bound and a flag. The frame loop changes only in immediate constants; the program
grows by 14 words (1,602, 435 free before PLATE REV's helper). The 0.1.2 private image is
6f2cdb56a8787456a8137c58f97df2a24df4173b68abc83cd7046d9015256020 (1,112,560 bytes, built as below).

A first draft rescaled the whole PRE law instead (every PRE value 2–9 % shorter). The local review preferred the clamp,
which leaves every setting below PRE 124 as it was; the draft's evidence is not reused here.

**Source.** The files of this folder at the commit named by `tests.evidenceRevision`, on top of `a59677ee` (main,
18 October 2026). Changed in 0.1.2, SHA-256:

| File | SHA-256 |
|---|---|
| everb.asm | a42906c9290ded342710fea766b98db1b81d69e34139a3fcacde10cf156fb625 |
| generate.py | e148138de2d15d5431bdddbb6998dd1a5acd2ba4559c8565d3a7d3bd8ffc4f39 |
| manifest.py | 657103ed759afecbe86b6be4388619f01e1f4ffda820cee83a5427eb58dd4592 |
| verify.py | 783cf71344e0dd5552a4f97509b805307eb4f43aaee341f87ad51c79c6ea5dba |
| evidence/performance.json | 40f67098d6d3ac53fabccd69d2c174fe1379a9f9ae6d97669dc0a55a643cc757 |

`perf.py` and `func_stops.py` are unchanged from 0.1.1. The module's native source SHA-256 is
f2d97d9fb04bc8963a08e4d393b64c45e6e69cd2fc9b281c16a2265f88c5e385. Commands, from `sdk/octabam`:

```sh
python3 modules/everb/verify.py                              # the 28 gates (about 90 s)
python3 modules/everb/func_stops.py --image <image>          # FUNC + turn on ot_emu (about 5 min)
python3 modules/everb/perf.py bench  <out>                   # matched benchmark with stock (about 1 min)
python3 modules/everb/perf.py stress <out> --seconds 2       # the stress run (about 1.5 min)
```

**Results**, local and emulator only (same tools as below):

| Check | 0.1.1 | 0.1.2 |
|---|---|---|
| `verify.py` window: Sidechain's window words written on T7 (Y:$30000) and T3 (Y:$38000), at REV off and on with DPTH +63 and at DPTH −64, 5,000 blocks of loud noise at SIZE 127, PRE 127, DCY 100 (2.5 ring turns) | FAIL: 514 of 514 in all six runs | PASS: 0 of 514; +$3DFD holds audio, so the frame loop reaches the boundary |
| the same with the window and +$3DFD filled with 0x5a5a5a first: output against the unfilled run | identical (its clear wipes the window first) | identical: the window is never read |
| against 0.1.1: 18 renders (six static settings, moving knobs on all eleven, on SIZE/DPTH/SPD and on PRE/REV, each unsplit and split 5) | | bit-identical in the 10 with PRE at 123 or below (the defaults, PRE 0, moving SIZE/DPTH/SPD); the 8 others set PRE 127 or move it through 124–127 |
| `verify.py` | 27 gates pass | 28 gates pass: the 27 with output identical to 0.1.1's except the two placement lines (1,602 words, 435 free) and PRE 127's onset (228.12 ms, pre-delay 227.12), and window |
| `func_stops.py` on the image | every knob 0, 64, 127 | the same, all eight checks pass |
| `perf.py bench`: E-Verb worst unsplit / with splits; SPRING REV, DARK REV, PLATE REV, DJ EQ | 375.81 / 381.69; 314.19, 242.38, 218.25, 330.94 | identical |
| `perf.py stress`: eight instances behind DJ EQ, LFOs, locks, splits, `-guard -dirty` | 32 s on 0.1.0: no hang, 0 stray, 0 clobbers, peak 2806.0 / 2793.6 | 2 s (2.8 ring turns): no hang, 0 stray, 0 clobbers, peak 2803.6 / 2792.6 |
| LCD captures, same plan | | byte-identical to 0.1.0's and 0.1.1's |

`verify.py` on the 0.1.2 source:

```
== everb: render gates (dsp_host, private image; not hardware)
[PASS] source: everb.asm is generate.py's output: everb.asm matches generate.py
[PASS] source: init leaves r1/n1/m1 alone
[PASS] source: static cycles: 468 cycles/sample per instance (worst arm), 4 per core = 1872 of 3120; marker no-op True
[PASS] placement: payload A: E-Verb P:0x01252..0x01893 (1602 words) in P:0x01252..0x01aa3; PLATE REV helper P:0x01a47..0x01aa3 as the stock metadata records it, identical to stock; 435 words free before it
[PASS] placement: payload B: E-Verb P:0x01012..0x01653 (1602 words) in P:0x01012..0x01863; PLATE REV helper P:0x01807..0x01863 as the stock metadata records it, identical to stock; 435 words free before it
[PASS] func stops: every knob carries the three-stop FUNC editor: SIZE DCY ABSB DPTH SPD MIX TILT PRE EDCY ESIZ carry the three-stop editor 0x400328e4 (stock code unchanged, stops [0, 64, 127]), REV the select editor 0
[PASS] dry: MIX 0 is the input sample for sample (static): 0 of 48000 words differ
[PASS] dry: MIX 0 is the input sample for sample (moving knobs): 0 of 48000 words differ
[PASS] dry: MIX 0 is the input sample for sample (moving knobs, split 5): 0 of 48000 words differ
[PASS] reverb: the onset follows PRE: PRE 0 7.96 ms (pre-delay 6.98), PRE 64 43.38 ms (pre-delay 42.35), PRE 127 228.12 ms (pre-delay 227.12); the same 0.98-1.03 ms path after each
[PASS] reverb: the default tail decays: -39.6 dB from 0.2-0.7 s to 1.5-2.0 s
[PASS] reverb: the channels are decorrelated: correlation -0.018 over 0.1-1.0 s
[PASS] reverb: a higher DCY decays slower: T20 0.083 s at DCY 40, 1.152 s at DCY 90
[PASS] reverb: a larger SIZE decays slower: T20 0.167 s at SIZE 30, 1.447 s at SIZE 100 (DCY 80)
[PASS] idle: the defaults settle after the input stops: last 0.5 s of 11.5 s silence: L [0], R [6] LSB; a constant truncation residue (fixed point of the tank and tilt), no oscillation
[PASS] isolation: eight instances under -guard 0x4000 -guard-shared -dirty 0x5a: 8 instances guarded, 0 stray regions, 0 clobbers
[PASS] isolation: each instance alone renders bit-identically: 8 of 8 identical
[PASS] isolation: only the fed instance makes sound: instances 1-7 silent while instance 0 plays
[PASS] garbage: from a garbage block, silence in is silence out: 4 fills x 2 knob sets, 600 blocks, Y dirty too
[PASS] garbage: a tone from a garbage block starts like a zeroed one: first 256 blocks peak within 1 dB
[PASS] zipper: no block-rate step on any continuous knob: 10 knobs with the modulation off, then SPD at three modulation depths, SIZE under grains and DPTH between grains and shimmer; jump up / jump down / turn, move/static dBFS above; flagged none
[PASS] splits: a split in every block renders the same reverb (modulation off): 50 ms envelope within 0.03 dB of the unsplit render at splits 1, 7 and 15
[PASS] splits: a split in every block renders the same reverb (ergodic grains): tail level -51.33..-51.23 dBFS and decay -68.5..-68.4 dB/s split, against the grains' own -52.46..-50.75 dBFS and -71.1..-69.2 dB/s unsplit
[PASS] splits: knobs moving with a split in every block, guarded: no hang, no stray write
[PASS] reverse: REV switching every 40 ms does not click: largest step -40.1 dBFS switching, -37.8 dBFS held; 0 samples on the rail
[PASS] depth locks: DPTH +63/-64 every 70 ms steps no more than with DPTH held: SPD 0 SIZE 0: -20.5/-20.3; SPD 0 SIZE 64: -20.0/-20.1; SPD 0 SIZE 127: -19.2/-20.0; SPD 64 SIZE 0: -20.2/-19.9; SPD 64 SIZE 64: -20.1/-20.1; SPD 64 SIZE 127: -18.9/-19.3; SPD 127 SIZE 0: -20.5/-20.3; SPD 127 SIZE 64: -18.2/-18.0; SPD 127 SIZE 127: -18.2/-18.3 dBFS, locking/held
[PASS] envelope: EDCY +63 lengthens the decay but cannot hold the tail: -25.8 dBFS RMS at 0.5-1.5 s, -118.6 dBFS at 19-20 s (DCY 80, MIX 127, 0.5 s burst at 0.8 FS)
[PASS] window: Sidechain Compressor's key window on T3 and T7 is never written or read: T7 (Y:$30000) REV 0 DPTH +63: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled; T7 (Y:$30000) REV 1 DPTH +63: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled; T7 (Y:$30000) REV 0 DPTH -64: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled; T3 (Y:$38000) REV 0 DPTH +63: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled; T3 (Y:$38000) REV 1 DPTH +63: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled; T3 (Y:$38000) REV 0 DPTH -64: 0 of 514 window words written, +$3DFD holds audio, output unchanged with the window filled
== everb: all gates pass
```

Packages: compiled from the source commit in the pinned network-free toolchain (`scripts/build-modules-isolated.sh`) and
imported; they differ from main only in E-Verb's version, its DSP code and source provenance. The USB runtime package is
rebuilt for 0.1.2 and declares 15,870 buffer words. `npm run module:verify -- everb`: 126 selections, 42 matching
module-owned images (20 identical outright, 22 outside platform writes), 84 matching refusals, zero mismatches; E-Verb
with Sidechain Compressor builds with and without the stock FX2 effects. No selection that 0.1.1's record shares changed
between built and refused, and every DSP-space refusal overruns by 61 words or more, so none comes from the 14 added
words. The Analog BD composition proofs, re-exported natively, are identical apart from their source-tree pin.

**Gate limits found while preparing 0.1.2.** These belong to 0.1.1's gates and are unchanged; they are recorded so the
next change does not read them as regressions.

- *Zipper.* The census reads one alignment. A knob change waits for its knob group (one of four, refreshed in turn), so
  where an event falls in that four-block cycle, and the tone's phase there, decide what one render sees. Over 16
  alignments (events 0–3 blocks later × tone phase 0, 1/8, 1/4, 3/8 of a cycle), 0.1.1 flags SIZE 20↔110 with the
  modulation off at 4 (worst −59 dBFS), SPD at DPTH 32 at 6 (−61) and SIZE at DPTH 100 at 2 (−61); 0.1.2 gives the same
  counts. Two control builds on the 0.1.2 source show what the gate catches:
  - SIZE's glide slope refreshed only every fourth block (the zipper TESTING.md describes for an earlier build): the gate
    fails it at its own alignment (SIZE up −66, down −63 dBFS), but over 16 alignments SIZE flags at only 7 and SIZE at
    DPTH 100 at 5 (the local review's runs), so the catch depends on the alignment. SIZE's two-stage glide is refreshed
    on every call by construction (`generate.py`, before the split test).
  - DCY, ABSB and PRE landing on their target at their group's block instead of gliding: the gate fails on ABSB (down
    −61 dBFS); PRE reads −140 at the gate's alignment and DCY stays under the limit (−78 and −85). Over 16 alignments PRE
    flags at 14, ABSB at 12 and DCY at none (the local review's runs): unsmoothed PRE escapes the gate's own alignment.
- *DPTH locks.* The ratio of the largest step while locking to the largest held is a ratio of two maxima over noise. Over
  8 noise seeds at the gate's nine settings it reaches +3.3 dB on 0.1.1 at seed 34, past the 1.25× limit (+1.9 dB).
  Without the read floor, the bug the gate was written for, the gate fails at its own seed: +20.2 dB at SPD 0, SIZE 127
  (0.2 against −20.0 dBFS), +17.6 at SPD 64, SIZE 127 and +11.8 at SPD 0, SIZE 64.

**Sound audit**, repeated on the 0.1.2 image the way "Sound quality" below describes (the method reproduces 0.1.1's
tables there exactly). At the defaults (PRE 25) the table is byte-identical to 0.1.1's. At the dearest settings, which
set PRE 127 and so now get 227 ms instead of 250 ms, the same two tones fail; the higher tones come out up to 6.2 dB
louder:

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -18.2      -46.6    -115.3     -50.4    -110.6       0  ok
tone-1100hz-1db             -8.9      -40.9     -96.5     -50.4    -115.0       0  ok
tone-2701hz-12db           -27.6      -74.7    -107.9     -45.2    -105.7       0  ok
tone-2701hz-1db            -16.6      -53.0     -68.5     -45.4    -102.5       0  ok
tone-5301hz-12db           -31.5     -119.7    -102.9     -55.8    -106.7       0  ok
tone-5301hz-1db            -19.5      -71.6     -33.0     -22.9    -100.4       0  FAIL
tone-9102hz-12db           -35.6      <-140     -99.0     -45.8    -107.3       0  ok
tone-9102hz-1db            -25.2      <-140     -16.5     -20.9    -104.3       0  FAIL
idle                    after the input stops: idle activity of 1 LSB value(s), peak -109.5 dBFS  NOTE
```

The pre-delay is read with linear interpolation, and its fractional position sets how much of the top octave survives.
That holds in 0.1.1 too: fully wet at the defaults, 0.1.1 gives −35.4, −28.3, −26.2 and −31.3 dBFS at 9.1 kHz for PRE 24,
25, 26 and 30. 0.1.2's clamp lands on a whole sample (5,008.00), so its top octave at PRE 124–127 is brighter than 0.1.1's
at 127.

**Not tested**: any hardware; E-Verb and Sidechain Compressor running together in one image (the reporter's ghost was
heard with Mini Verb on an octabam build, and `dsp_host` does not run Sidechain's tap, which hooks stock code: the window
gate shows the memory separation, not the two effects side by side); the USB/base install path of the rebuilt runtime
package (it differs from 0.1.1's in its DSP words and the declared buffer, which the base reads only as a bound and a
flag); the MKI panel; a Part or project saved with 0.1.1 reloaded into 0.1.2 (nothing a project stores changes, but it
was not run).

**Hardware steps for 0.1.2**, on a build with E-Verb and Sidechain Compressor together (the configurator builds the pair
with and without the stock FX2 effects), with model, OS, image SHA-256, date and duration. A/B against 0.1.1 where you
can:

1. E-Verb on FX2 of T3 and of T7, MIX 127, DCY 100, SIZE 127, loud material on other tracks, and a COMPRESSOR keyed from
   a track on the other core (KEY) on another track: no ghost of another track in either reverb, and the key and its
   gain reduction behave as with E-Verb absent. 0.1.1 should show the ghost on the same setup.
2. PRE: 0 is about 7 ms, 64 about 42 ms, 124 to 127 all about 227 ms; turn it and REV on and off while playing: no
   clicks beyond 0.1.1's.
3. Two instances with different settings on tracks of both cores; save and reload the Part and the project;
   power-cycle: the knob values come back and both instances play.
4. Load a project saved with 0.1.1 that uses E-Verb: it loads and plays as before (PRE 124+ at 227 ms).

## 0.1.1: FUNC + turn stops (issue #438)

**Report.** [#438](https://github.com/repeat98/modwerk/issues/438) (MKII, OS 1.40C, 0.1.0): on the main page, holding
FUNC and turning SIZE, DCY, ABSB or SPD jumped between 0 and 127 only, while MIX stepped through 0, 64 and 127.

**Cause.** A knob's edit handler is the word at P+0x12a of its FX2 page descriptor, one per slot (0 means the plain
editor). Without FUNC every handler calls the same plain editor; with FUNC held, stock's 0x400328e4 steps through 0, 64
and 127, its 0x40032814 jumps between 0 and 127 only, and the plain editor does not jump. Stock gives 0x400328e4 to the
reverbs' MIX and BAL, most bipolar knobs and a few others (SPRING REV's TIME among them), 0x40032814 to knobs such as DARK
REV's TIME, SHVG, SHVF, HP and LP and the MIX of PHASER, FLANGER, CHORUS and COMB FILTER, and 0 to others (PHASER's CNTR
among them). E-Verb's descriptor is cloned from DARK REV's, and the builder writes this word only for BIPOLAR and stepped
slots, so SIZE, DCY, ABSB and SPD inherited the two-stop handler of TIME..LP, MIX and PRE inherited the three-stop one of
DARK REV's MIX and BAL, and DPTH, TILT, EDCY and ESIZ got the three-stop one with the BIPOLAR triple. The SDK's comments
call this word a number renderer; the firmware uses it as the editor (read in both handlers and in the nine places found
that call a slot's handler on the local OS, and measured below).

**Fix.** `manifest.py` writes the word on all six plain knobs (`word_12a=0x400328e4`, both formatter words 0), so none
depends on the donor's slot any more. The 0.1.1 private image (SHA-256 b525e4a42fdddaf6c6f381478bc54e56206e3d5df9be1c76272d8c36d84cdc7a,
1,112,560 bytes, built as below) differs from 0.1.0's (b776efe2…) in exactly four bytes: the low byte of the word for
SIZE, DCY, ABSB and SPD, 0x14 to 0xe4 at P+0x12d, +0x131, +0x135 and +0x13d (clone P = 0x400D6B20). The DSP memory
images `send_probe.dump_mem` takes from both images are byte-identical (payload A a525b9af…, B da6e7392…). Values,
defaults, counts, drawing, plain turns and the knob bytes a project stores are unchanged.

**Source.** The files of this folder at the commit named by `tests.evidenceRevision`, on top of `31519756` (main,
11 October 2026). Changed or added in 0.1.1, SHA-256:

| File | SHA-256 |
|---|---|
| manifest.py | 75e05aa32e0160f76b81f4d60ad1ed2cdd89148691129e9dee1118d77a528363 |
| verify.py | f5c3b6ae39027426bb13aa37d19cc172b56e928384fa078c52005935b79253b8 |
| func_stops.py | ebde489098755ee64cd7f61e78ff1dddca578c47affbea4c3c9888c74a555b69 |
| evidence/performance.json | aa32bb32074264105665582522af55086e41e5d5f86113a864ebb0a32d79763e |

`everb.asm`, `generate.py` and `perf.py` are unchanged from 0.1.0 (hashes under the next heading). The module's
native source SHA-256 (`scripts/module-qualification.mjs`) is c06251e3744d0d9f66bc0d9622bf5ca3d00c8a69a52aedffdb49577d5bf2990a. Commands, from `sdk/octabam`:

```sh
python3 modules/everb/verify.py                              # the 27 gates (about 40 s)
python3 modules/everb/func_stops.py                          # FUNC + turn on ot_emu (about 5 min); --image <file> for another build
python3 modules/everb/perf.py bench  <out>                   # matched benchmark with stock (about 1 min)
```

**Results**, local and emulator only (same tools as below; `ot_emu` 9af97ff3…):

| Check | 0.1.0 image | 0.1.1 image |
|---|---|---|
| `verify.py` func stops: the editor word of every knob in the built descriptor | FAIL: SIZE, DCY, ABSB, SPD carry 0x40032814 | PASS: all ten 0..127 knobs 0x400328e4, REV 0; the editor's code and stop table equal stock |
| `func_stops.py` A SIZE | 64 → 0 → 127 → 127 → 127 → 0 → 0 → 0 | 64 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| B DCY | 64 → 0 → 127 → 127 → 127 → 0 → 0 → 0 | 64 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| C ABSB | 60 → 0 → 127 → 127 → 127 → 0 → 0 → 0 | 60 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| D DPTH | 64 → 0 → 64 → 127 → 127 → 64 → 0 → 0 | 64 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| E SPD | 64 → 0 → 127 → 127 → 127 → 0 → 0 → 0 | 64 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| F MIX | 51 → 0 → 64 → 127 → 127 → 64 → 0 → 0 | 51 → 0 → 64 → 127 → 127 → 64 → 0 → 0 |
| plain turn, two detents | 0 → 2 | 0 → 2 |

`func_stops.py` (`--image` for a given image) boots the image on the ColdFire port with an empty card, chooses E-Verb on
track 1's FX2 through the panel and opens its main page; the firmware's own panel code handles every key and detent.
With FUNC held it turns each knob left once, right three times and left three times, each turn six one-detent packets
20 ms apart and then 1 s of rest, and reads the knob's stored byte after each turn (track 1's FX2 main-page bytes at
0x80000828 + slot, located by diffing RAM around one plain detent and checked against the defaults). Turns have to be
quick: the first FUNC detent jumps at once, then the editor accumulates the turn (the next stop takes three or four
quick detents in one direction) and after each step ignores further turning in that direction for a moment, so one long
continuous turn needs more detents per stop (a reviewer's probe on 0.1.1: 4 detents to 64, then 14 more to 127, at 30 ms
per detent). A first run with single detents 1 s apart left every knob, the three-stop ones included, at its first stop.
The plain-turn row is A's, long after its FUNC turns: right after a FUNC turn the leftover accumulation can absorb the
first plain detent, in 0.1.0 and 0.1.1 alike. The 0.1.0 column reproduces the report; the 0.1.1 column is the fix.

Also on the 0.1.1 source: `verify.py` passes all 27 gates (the 26 under the next headings, with identical output, and
func stops). `perf.py bench` on the 0.1.1 image reproduces every E-Verb and stock figure in the Performance tables. The
stress run, the sound audit and the 0.1.0 render evidence were not repeated: the DSP memory is byte-identical. The five
LCD captures were re-taken on the 0.1.1 image with the same plan and are byte-identical to 0.1.0's; they do not show
FUNC + turn.

Packages: compiled from the evidence commit in the pinned network-free toolchain (`scripts/build-modules-isolated.sh`)
and imported; they differ from main only in E-Verb's version, its descriptor recipe (the three words on six slots) and
source provenance, and `import-module-build.mjs --check-only --verify-existing` reproduces them. `npm run module:verify --
everb`: 126 selections, 48 matching module-owned images (18 identical outright, 30 outside platform writes), 78 matching
refusals, zero mismatches; a changed original is refused. The Analog BD composition proofs, re-exported natively on this
tree, are identical apart from their source-tree pin: E-Verb is in none of them. The browser side of that comparison
needed the regenerated catalogue, which `modules:generate` writes only once the owner's approval exists; it ran with a
local, never committed stand-in approval, and `npm run module:verify -- everb --os <file> --check` repeats it.

**Not tested**: any hardware; the MKI panel; FUNC + turn on the SETUP page (its words did not change: TILT, EDCY and ESIZ
carried the three-stop editor in 0.1.0, PRE inherited it and REV is a select); FUNC + turn while holding a trig (lock
editing) or a scene button; FUNC + turn with the encoder pressed (the three-stop editor hands that case to the two-stop
one, as on stock's reverb MIX); MIDI CC, LFOs and scenes driving the four knobs (expected unaffected, since they are not
panel edits, but not run).

**Hardware steps for 0.1.1**, on a build carrying this exact source (the private image above, or the site's download once
published), with model, OS, image SHA-256, date and duration:

1. Choose E-Verb on FX2 of an audio track and open the main page. Hold FUNC and turn each of the six knobs quickly, left
   and right: every knob should land on 0, 64 and 127 in turn. In 0.1.0, SIZE, DCY, ABSB and SPD jumped between 0 and
   127 only.
2. Release FUNC and wait a moment: one detent still moves a knob by one. The first detent right after a FUNC turn can be
   absorbed, as in 0.1.0 and on stock knobs.
3. Load a project saved with 0.1.0 that uses E-Verb: its knob values come back unchanged, and it plays as before.
4. Two instances with different settings on tracks of both cores; save and reload the Part and the project; power-cycle.
   0.1.1 changes nothing these touch, but they are the standard checks for a new build.

## Commands and exact revision

The headings from here down are 0.1.0's measurements. 0.1.1's DSP code is byte-identical, so they hold for it unchanged.
0.1.2 changes the ring length, the start-up clear and the top of the pre-delay range; the 0.1.2 section above has what
it changed and re-measured. Superseded below: the ring (16,369 of 16,384 words, a 128-call clear), the program size
(1,588 words, 449 free), PRE 127 at 250 ms and the dearest-settings audit table.

Source tested for 0.1.0: the files of `sdk/drafts/everb` at `e3047c0d9eb7bb150c003a86414886b22d8992f2` (0.1.0's
`tests.evidenceRevision`), on top of `306e3dc` (main, 9 October 2026). The renders were made on `a5dee01`; on the
new base the private image rebuilds byte-identical (same SHA-256 below) and the gates print identical
output. File SHA-256:

| File | SHA-256 |
|---|---|
| everb.asm | 0b463c9951b8528677e60016e1b75e1baafca48987cf7044e65f16555d9fe473 |
| generate.py | cacfac5704455491ad4ae8e59ef16cd597b586a4a69f5b6cf0678e886c32392c |
| manifest.py | aa390830ea8022baa07d4944e7819508c043fddb133878d3e13e4551c5438b12 |
| verify.py | 9067bffd3d71fc4717237ba4c04c7839bf9631f76eb784a107225924d9082100 |
| perf.py | a6efbf22ecfba5299e18b6237d5999d84beb10b1970380fc3a59c1e342de3d65 |

Tools: macOS 15.7.3 arm64, Python 3.14.6, Node 24.21.0, dsp56300 at `8ccdd843` with octabam's patch
(`dsp_host` b38019ef…), `ot_emu` built from `sdk/octabam/tools/emu/ot_emu` (9af97ff3…). OS: the official
OCTATRACK_OS1.40C (update file 34695b60…; MAIN OS extraction 164f3122…, the stock benchmark's
`stock_sha256`).

Private image: `verify.py` and `perf.py` build it with the native builder the way
`scripts/export-composition-proofs.py` does, with stock DSP code built in (`OCTABAM_STATIC_STOCK=1`)
and the FX2 chooser the site gives E-Verb on its own (every stock effect except SPRING REV and DARK REV,
then E-Verb). SHA-256 b776efe203efecd0ceda90f68d7fe109cc8fc13a1f07bed00303f81af2769195, 1,112,560 bytes; the
build is deterministic (rebuilt byte-identical several times). E-Verb sits at P:0x01252–0x01885 on
payload A and P:0x01012–0x01645 on payload B.

The original draft was temporarily copied into the native registry for these runs. The release
now lives directly in `sdk/octabam/modules/everb/`; the same source commands run in place:

```sh
cd sdk/octabam
python3 modules/everb/generate.py --check                    # everb.asm is what the generator writes
python3 modules/everb/verify.py                              # the render gates (about 40 s)
python3 modules/everb/perf.py bench  <out>                   # matched benchmark with stock (about 1 min)
python3 modules/everb/perf.py stress <out> --seconds 32      # the stress run (about 12 min)
cd ../..
npm run perf:audit -- check sdk/octabam/modules/everb/evidence/performance.json
npm run fx:audit -- plan <dir> --tail 12                     # then the renders below, then check
```

## Changes after review

A local review (another Claude session, at the user's request) reproduced the figures and found:

- **Shimmer grains could read another line's buffer.** A grain gliding up an octave keeps gliding until
  its line latches again, up to a grain-clock cycle later. When DPTH left the shimmer zone for the
  cyclic side meanwhile, the cyclic offset rose under the glide, the head's delay went negative and it
  read ahead of its line into the next line's buffer: rail-to-rail steps at SPD 0. The heads of lines 0
  and 2 and the old head now never read closer than 2^-11 of the line (1.1 ticks on line 2). No new
  gliding grain starts until the cyclic depth has glided to exactly zero (group 1, once a call). Steady
  shimmer, cyclic and ergodic renders are bit-identical to before; the new depth-locks gate catches the
  old code (below).
- **EDCY could latch a loud drone.** At DCY 80 with EDCY +63 a loud burst pushed the decay into the
  sustain zone, where the sustain kept the envelope up: −12.5 dBFS after 19 s. The envelope may now
  lengthen the decay up to DCY 95 (g = 0.99) but never into sustain: u = min(u + env, max(u, 0.75)).
- **MIX 0 was the dearest setting**, because the wet-off cleanup ran on top of the full gain and tilt
  work. MIX 0 now skips the sine and tilt evaluation (their targets there are 0, so the output is
  bit-identical) and is cheaper than MIX 127.
- **The placement gate was off by one** (the build log's region end is exclusive) and now checks the
  helper against the address `src/engine/assets/stock-dsp-metadata.json` records.
- **The stock comparison was not matched**: E-Verb's figure included trig splits, the stock baselines
  did not. `perf.py bench` now runs the stock effects through the same cases.
- **Every Tcc and logical operation now has a stock precedent**: `tlt x0`, `tge y1` and an abs/add sum
  replace `tgt x0`, `tlt y0`, `tge y0` and an `or` chain, with the same results.
- **Layout**: the user chose to put SPD on the lockable main page and TILT on SETUP (it was the other
  way round), so the modulation pair takes locks and LFOs.

## Render gates

`python3 modules/everb/verify.py`, all passing:

```
[PASS] source: everb.asm is generate.py's output: everb.asm matches generate.py
[PASS] source: init leaves r1/n1/m1 alone
[PASS] source: static cycles: 468 cycles/sample per instance (worst arm), 4 per core = 1872 of 3120; marker no-op True
[PASS] placement: payload A: E-Verb P:0x01252..0x01885 (1588 words) in P:0x01252..0x01aa3; PLATE REV helper P:0x01a47..0x01aa3 as the stock metadata records it, identical to stock; 449 words free before it
[PASS] placement: payload B: E-Verb P:0x01012..0x01645 (1588 words) in P:0x01012..0x01863; PLATE REV helper P:0x01807..0x01863 as the stock metadata records it, identical to stock; 449 words free before it
[PASS] dry: MIX 0 is the input sample for sample (static): 0 of 48000 words differ
[PASS] dry: MIX 0 is the input sample for sample (moving knobs): 0 of 48000 words differ
[PASS] dry: MIX 0 is the input sample for sample (moving knobs, split 5): 0 of 48000 words differ
[PASS] reverb: the onset follows PRE: PRE 0 7.96 ms (pre-delay 6.98), PRE 64 43.38 ms (pre-delay 42.35), PRE 127 250.73 ms (pre-delay 249.70); the same 0.98-1.03 ms path after each
[PASS] reverb: the default tail decays: -39.6 dB from 0.2-0.7 s to 1.5-2.0 s
[PASS] reverb: the channels are decorrelated: correlation -0.018 over 0.1-1.0 s
[PASS] reverb: a higher DCY decays slower: T20 0.083 s at DCY 40, 1.152 s at DCY 90
[PASS] reverb: a larger SIZE decays slower: T20 0.167 s at SIZE 30, 1.447 s at SIZE 100 (DCY 80)
[PASS] idle: the defaults settle after the input stops: last 0.5 s of 11.5 s silence: L [0], R [6] LSB; a constant truncation residue (fixed point of the tank and tilt), no oscillation
[PASS] isolation: eight instances under -guard 0x4000 -guard-shared -dirty 0x5a: 8 instances guarded, 0 stray regions, 0 clobbers
[PASS] isolation: each instance alone renders bit-identically: 8 of 8 identical
[PASS] isolation: only the fed instance makes sound: instances 1-7 silent while instance 0 plays
[PASS] garbage: from a garbage block, silence in is silence out: 4 fills x 2 knob sets, 600 blocks, Y dirty too
[PASS] garbage: a tone from a garbage block starts like a zeroed one: first 256 blocks peak within 1 dB
[PASS] zipper: no block-rate step on any continuous knob: 10 knobs with the modulation off, then SPD at three modulation depths, SIZE under grains and DPTH between grains and shimmer; jump up / jump down / turn, move/static dBFS above; flagged none
[PASS] splits: a split in every block renders the same reverb (modulation off): 50 ms envelope within 0.03 dB of the unsplit render at splits 1, 7 and 15
[PASS] splits: a split in every block renders the same reverb (ergodic grains): tail level -51.33..-51.23 dBFS and decay -68.5..-68.4 dB/s split, against the grains' own -52.46..-50.75 dBFS and -71.1..-69.2 dB/s unsplit
[PASS] splits: knobs moving with a split in every block, guarded: no hang, no stray write
[PASS] reverse: REV switching every 40 ms does not click: largest step -40.1 dBFS switching, -37.8 dBFS held; 0 samples on the rail
[PASS] depth locks: DPTH +63/-64 every 70 ms steps no more than with DPTH held: SPD 0 SIZE 0: -20.5/-20.3; SPD 0 SIZE 64: -20.0/-20.1; SPD 0 SIZE 127: -19.2/-20.0; SPD 64 SIZE 0: -20.2/-19.9; SPD 64 SIZE 64: -20.1/-20.1; SPD 64 SIZE 127: -18.9/-19.3; SPD 127 SIZE 0: -20.5/-20.3; SPD 127 SIZE 64: -18.2/-18.0; SPD 127 SIZE 127: -18.2/-18.3 dBFS, locking/held
[PASS] envelope: EDCY +63 lengthens the decay but cannot hold the tail: -25.8 dBFS RMS at 0.5-1.5 s, -118.6 dBFS at 19-20 s (DCY 80, MIX 127, 0.5 s burst at 0.8 FS)
```

What the gates mean and where they stop:

- **Zipper** (see the 0.1.2 section for what one alignment misses): `verify_knob_clicks.py`'s census, copied into the gate because importing it selects the rig
  fixture: a 438.75 Hz tone at 0.3 FS, each continuous knob jumped from 20 to 110 and back, then turned
  one step every two blocks; the block-locked step energy must stay under −70 dBFS or within 6 dB of the
  knob held still. Every knob reads −140 (nothing measurable) in all three windows, first with the
  modulation off and then where the modulation makes the knob act: SPD at DPTH 32 (cyclic), 100 (ergodic)
  and 120 (shimmer), SIZE under ergodic grains, and DPTH between 100 and 127 (grains into full shimmer).
  An earlier build flagged SIZE at −63 dBFS (its glide slope changed every fourth block, a small pitch
  step in every line); SIZE now glides in two stages refreshed on every call. REV is a select and is
  covered by the reverse gate instead. Not run at DPTH 0, full cyclic depth: there the doppler moves the
  heads by up to about 6 ticks a tick, the windows are not steady, and the census flags random phases
  that move with the tone (SPD's jump down and SIZE's turn read about −54 dBFS there, and SIZE with the
  modulation off flags the same way at 517 and 1,033 Hz). The cyclic rate itself is not smoothed: a SPD
  jump is phase-continuous but its speed changes at once.
- **Depth locks**: DPTH locked between 127 (+63, shimmer) and 0 (−64, cyclic) every 193 blocks
  (70 ms), noise in, MIX 127, DCY 90, at SPD 0/64/127 × SIZE 0/64/127; the largest sample step must
  stay within 1.25× of the same render with DPTH held at either end. On the source before the fix it
  fails: steps of −8.9 to +2.9 dBFS against about −20 held (SPD 64, SIZE 127 reaches the rail).
- **Envelope**: MIX 127, DCY 80, EDCY +63, a 0.5 s noise burst at 0.8 FS, then silence; the RMS at
  19–20 s must be 40 dB below that at 0.5–1.5 s. Before the fix: −13.7 dBFS, then −12.5 dBFS after 19 s.
- **Splits**: the dispatcher calls twice in a block with a trig. Sample-exact equality with the unsplit
  render is not expected: the knob glides settle a few LSB apart, and a tail that recirculates for
  seconds turns that into a different phase. With modulation off the 50 ms envelope matches within
  0.03 dB. With ergodic grains the random grains fall elsewhere; the split renders lie inside the spread
  of the same unsplit render with the input shifted by 0–3 blocks. SIZE's first glide stage advances per
  call, so a split in every block makes it glide up to twice as fast; harmless.
- **Idle**: the residue is a constant per channel (0 and +6 LSB at the defaults, −123 dBFS), not an
  oscillation: lines 2 and 3 carry no DC blocker, and floor truncation in the tank and the tilt low-pass
  leaves a fixed point. With TILT at an end the low shelf lifts it to as much as 71 LSB (−101 dBFS); the
  DC loop gain is at most 0.707 g, so nothing builds up. Two in-loop DC blockers and an exact-zero tilt
  state would remove it for about 2 % more cycles; it is far below any converter's noise, so it was left
  and documented. Rounding instead of truncation was tried and did not remove it.
- **Garbage**: the instance block X:(r7+$00..$FF) pre-filled with `verify_dirtystate.py`'s four words, the
  Y ring with `-dirty 0x5a`; init clears X:(r7+$00..$83), which holds every state word, and the ring is
  cleared 128 words a call over the first 128 calls, dry meanwhile.
- **Isolation**: positions 0–3 on both cores; the instance buffers include the shared Y window
  (Y:0x30000–0x3FFFF), hence `-guard-shared`. Each instance alone with the same knobs and input renders
  bit-identically to the eight together.

Instruction forms: the reviewer checked every ALU operation and every parallel-move field of the
disassembled `everb.asm` against the stock payloads (`out/dsp/payload_{A,B}.asm`). The two without a stock
precedent, `or x0,a` and `tgt x0,b`, were replaced, and the conditional transfers added since use stock's
own register forms (`tlt x0`, `tge y1`). A stricter whole-instruction census (each ALU operation together
with its parallel moves) still lists combinations stock never happens to use, all built from fields it does.

## Sound quality

`npm run fx:audit -- plan <dir> --tail 12` (the default 3 s tail is too short for a reverb at the
dearest settings), each signal rendered through one instance on the private image with `dsp_host` (256
silent blocks first, so the ring is clear, cut from the render), then `npm run fx:audit -- check`.
Interleaved stereo int32 renders; the audit judges the worse channel. The limits are the audit's
defaults: aliasing −60 dBc, DC −60 dBFS, idle −90 dBFS. The renders were repeated on the final image;
every table below came out byte-identical to the build before the review fixes, which none of these
fixed-knob settings engage.

**Dearest settings, modulation off**: SIZE 0, DCY 100, ABSB 90, DPTH 64 (off), SPD 127, MIX 127,
TILT 64, PRE 127, REV OFF, EDCY 64, ESIZ 64 (REV is time-varying, so it counts as modulation here).

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -18.3      -46.7    -116.2     -50.4    -106.1       0  ok
tone-1100hz-1db             -9.0      -41.0     -96.8     -50.4    -111.7       0  ok
tone-2701hz-12db           -28.1      -75.8    -107.6     -44.9    -100.5       0  ok
tone-2701hz-1db            -17.2      -54.2     -68.7     -45.4     -96.9       0  ok
tone-5301hz-12db           -33.6     -116.3    -101.1     -52.2    -106.6       0  ok
tone-5301hz-1db            -21.6      -72.2     -32.3     -23.4     -94.5       0  FAIL
tone-9102hz-12db           -41.8     -139.9     -91.8     -44.4    -109.3       0  ok
tone-9102hz-1db            -31.4      <-140     -10.5     -16.5     -98.2       0  FAIL
idle                    after the input stops: idle activity of 1 LSB value(s), peak -110.9 dBFS  NOTE
```

**Defaults** (SIZE 64, DCY 64, ABSB 60, DPTH 0, SPD 64, MIX 51, TILT 0):

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -11.7      -66.4    -116.4     -58.3    -121.7       0  ok
tone-1100hz-1db             -2.3      -32.9    -102.2     -65.3    -122.0       0  ok
tone-2701hz-12db           -14.3      -62.8    -122.2     -59.6    -121.3       0  ok
tone-2701hz-1db              0.4      -33.3     -43.5     -53.4    -125.5    7112  FAIL
tone-5301hz-12db           -13.6     -132.9    -121.5     -76.9    -120.1       0  ok
tone-5301hz-1db             -2.1      -95.2     -51.9     -45.6    -120.5       0  FAIL
tone-9102hz-12db           -13.0      <-140    -122.4     -66.0    -119.9       0  ok
tone-9102hz-1db             -2.7      <-140     -37.9     -44.2    -121.2       0  FAIL
idle                    after the input stops: idle activity of 1 LSB value(s), peak -120.4 dBFS  NOTE
```

Reading them:

- **Every −12 dBFS tone passes**, at the defaults with aliasing at or below −116 dBc.
- **The −1 dBFS failures** are sustained full-scale tones driving the soft cubic saturation in the
  feedback loop, which the Erbe-Verb design keeps there so that decay can pass 100 %. Its harmonics fold
  at the 22.05 kHz tank rate; some fold onto the audit's 44.1 kHz alias bins. At the dearest corner the
  fundamental itself is damped by ABSB 90 to −21.6 and −31.4 dBFS, so the dBc figures compare the
  products with a weak tone (−54 and −42 dBFS absolute).
- **Clipping**: a −1 dBFS 2.7 kHz sine at the defaults sits on a room resonance; wet plus dry pass full
  scale and the store limiter clips 7,112 samples. Nothing else reaches the rail at the defaults. No
  soft limiter was added: DARK REV and SPRING REV clip more on the same test (below).
- **DC** stays below −94 dBFS at both settings (limit −60).
- **Idle** is the constant residue described under the gates: a note, not a failure.

**Other settings**, summarised (full tables on request; the renders are reproducible with the commands
above):

| Setting | Result |
|---|---|
| Hall: SIZE 127, DCY 100, ABSB 38, MIX 127 | every tone fails and idle reads −20.8 dBFS after 12 s: at DCY 100 and SIZE 127 the gain per pass is 0.997, a decay of minutes; sustained tones build up into the saturation. Rings by design |
| DCY 127 (120 %), SIZE 64, MIX 127 | sustains by design: idle −2.3 dBFS; −1 dBFS 2.7 kHz reaches the rail (5,792 samples) |
| Cyclic DPTH 0 (−64), SPD 90, MIX 127 | modulation sidebands fill aliasing and residual (+7 to +25 dBc), as the guide expects; −1 dBFS 1.1 and 2.7 kHz reach the rail (630, 53 samples); idle a note |
| Ergodic DPTH 100, SPD 100, MIX 127 | sidebands as above; −1 dBFS 1.1 and 2.7 kHz reach the rail (916, 12); idle a note |
| Shimmer DPTH 127, MIX 127 | octave products and sidebands as above; −1 dBFS 1.1 kHz reaches the rail (316); idle a note |
| Reverse REV ON, PRE 90, MIX 127 | the reverse windows' amplitude modulation fills the residual; no rail; idle a note |

**The stock reverbs on the same signals**, MIX 64, other knobs at their defaults, rendered the same way
on the original OS image (for comparison only):

| Effect | −12 dBFS tones failing | −1 dBFS tones failing | Samples on the rail |
|---|---|---|---|
| E-Verb, defaults (MIX 51) | 0 of 4 | 3 of 4 | 7,112 (2.7 kHz) |
| DARK REV | 3 of 4 | 4 of 4 | 4,528, 5,330, 271, 80 |
| SPRING REV | 1 of 4 | 3 of 4 | 21,380, 17,803 |
| PLATE REV | 3 of 4 | 4 of 4 | 0 |

**Wet level against stock**: a 10 ms noise burst at 0.5 FS, fully wet (MIX 127), one instance in
`dsp_host`, RMS over the second after the burst. Stock effects at their defaults on the original image:
DARK REV 0.0211 (−33.5 dBFS), SPRING REV 0.0212 (−33.5 dBFS), PLATE REV silent (its default GATE).
E-Verb: the defaults 0.0114 (−38.9 dBFS); SIZE 96, DCY 80: 0.0151 (−36.4 dBFS); the README's Hall
(SIZE 110, DCY 90, ABSB 45): 0.0211 (−33.5 dBFS). Measured before the review fixes, none of which
engages at these fixed settings.

**TILT and SPD, checked by name after the layout change**: TILT 0 lifts 60 Hz by 11.8 dB and cuts
9 kHz by 13.6 dB; TILT 127 lifts 9 kHz by 24.0 dB and dips 60 Hz by 3.3 dB (TILT 96: +12.2 and −5.0).
With full cyclic depth the wet tone's zero-crossing jitter is 5.2 samples at SPD 0, 46.9 at SPD 64 and
7.6 at SPD 127 (where the swirl turns into sidebands); TILT leaves it unchanged.

## Stock flows

E-Verb changes no stock flow. Compared on the original OS image and on the final private image with the
same panel sequence in `ot_emu` (MKII panel, empty card, stopped transport), LCD captures byte-compared:

| Flow | Result |
|---|---|
| Boot and the date dialog | identical |
| Track 1 FX2 main page with the default DELAY | identical |
| FX1 SETUP chooser, top and bottom of the list | identical (FILTER … LO-FI; no E-Verb on FX1) |
| FX2 SETUP chooser opened on DELAY, and its top | identical |
| FX2 SETUP chooser, bottom | differs: stock ends DELAY, PLATE REV, SPRING REV, DARK REV; E-Verb's build ends DELAY, PLATE REV, E-Verb |
| Track 1 FX1 main page | identical |

The chooser difference is the builder's ordinary rule for module DSP code (two stock reverbs give up
their code space), documented in the README, not a change E-Verb makes. A saved project with SPRING REV
or DARK REV on FX2 dispatches to the null stub in this build, and a project saved with E-Verb dispatches
effect ID 0x1b to the same stub on the original OS (both cores): `dsp_host` shows the stub passes the
input unchanged, as NONE. What the panel shows for such a slot was not tested.

Not tested: Parts and their reload, pattern and bank changes, scenes and the crossfader, the arranger,
recorders and sampling, MIDI in and out, USB, saving and loading projects, copy and paste of FX pages,
and anything with the transport running. E-Verb adds no ColdFire code and takes over no message, so none
of these should change, but none was run.

## Performance

`npm run perf:audit -- check sdk/octabam/modules/everb/evidence/performance.json`:

```
✓ record          dsp record for everb@0.1.0-experimental
· cycles          4 x 468 = 1872 of 3120 per sample per core (60%), measured 381.69 per instance; over half a core: say what stays free for stock effects and other modules
· stock benchmark 381.69 vs DARK REV 242.38 (1.57x); the dearest stock effect is 330.94; justified in the record
✓ stress          4 per core, eight tracks, 3 LFOs and 16 locked slots, 32 s, no clobber, no hang
```

**Static**: `cycle_count.py` (run in-process with an E-Verb selection; `--verify` shows the marker is a
no-op): 468 cycles/sample, the dearer of the two MODEFORK arms (the other is 382). The arms strictly
alternate, so the per-frame floor is 425 and 468 is a conservative ceiling. The per-call knob code runs
once per block and is outside that count but inside the measured figure. Four per core use 1,872 of the
3,120 cycles for their sample loops alone; this does not establish headroom for another heavy module.
The release's full-call bound in [evidence/release-bounds.md](evidence/release-bounds.md) is 47,680 of
49,920 modeled cycles/core/block, leaving 2,240 per block for additional custom work. Stock work is
reserved separately, and real-chip contention remains unmeasured.

**Measured**: `perf.py bench`, `benchmark_stock_dsp.py`'s own method, E-Verb on the private image and the
stock effects on the original one through the same cases (executed instructions/sample, null stub
subtracted, peak and mean of the dearer core):

| Case | E-Verb peak | E-Verb mean |
|---|---|---|
| Fixed (defaults, MIX 127) | 335.56 | 329.50 |
| Moving knobs | 361.44 | 354.02 |
| Moving knobs, trig split at every position (worst) | 367.31 | |
| Dearest (SIZE 0, DPTH 127, REV on) | 375.81 | 368.92 |
| Dearest, trig split at every position (worst) | **381.69** | 374.79 |
| Dearest with MIX 0 | 373.75 | 367.71 |
| Dearest with DPTH 0 (no modulation) | 361.56 | 356.10 |
| Dearest with REV off | 349.81 | 342.92 |

| Effect | Worst, unsplit | Worst, trig splits at any position | `benchmark_stock_dsp.py` |
|---|---|---|---|
| E-Verb | 375.81 | 381.69 | |
| SPRING REV | 257.50 | 314.19 | 257.50 |
| DARK REV | 193.25 | 242.38 | 193.25 |
| PLATE REV | 183.94 | 218.25 | 183.94 |
| DJ EQ | 293.38 | 330.94 | 293.38 |

The stock rows' unsplit figures reproduce `out/stock_dsp_bench/results.json` exactly (a positive control
for the matched runs). Splits cost the stock effects 34 to 57 instructions/sample and E-Verb 6. Under
matched conditions E-Verb's worst is 1.57× DARK REV (the closest stock reverb in function), 1.21× SPRING
REV (the cost target for new FX) and 1.15× DJ EQ, the dearest stock effect; unsplit, 1.94×, 1.46× and
1.28×. It is dearer than every stock effect, so the record carries a justification for the owner. The
cost buys the feature set; the loop was hand-scheduled from about 432 to 336 instructions/sample at the
defaults. Further savings would cost features: the early-reflection taps (about 8/sample), a two-band
tilt (about 10), saturation on two lines only, a cheaper interpolator, or one head instead of two for
the grains.

**Stress**: `perf.py stress` (about 12 min). `stress_project.py` needs a template Octatrack project,
which is not available here, so the same load goes straight into `dsp_host` on the private image:

- E-Verb on FX2 of all eight tracks (four per core), DJ EQ on every FX1;
- per block, three LFOs on SIZE, DPTH and MIX (sine, triangle, square) and a new random value on every
  slot of both effects each sixteenth at 120 BPM: 16 slots changed per step, of which 11 can be locked on
  a unit (E-Verb's six main-page knobs and DJ EQ's five); E-Verb's five SETUP knobs change only with
  Parts on a unit, so this changes more than locks can;
- trig splits of 1, 3, 7, 8, 12 and 15 frames on six tracks;
- eight different 32 s stems (drums with full-scale clicks, a chord, noise bursts, sweeps, a full-scale
  square, impulses, DC steps, plucks) and a 2 s tail;
- `dsp_host -guard 0x4000 -guard-shared -dirty 0x5a`.

Result: no hang; every E-Verb instance 0 stray writes and 0 clobbers; the stock DJ EQs write their own
Y:0x40–0x6F scratch as on stock (0 clobbers); per-core peak 2,806.0 and 2,793.6 executed
instructions/sample with all sixteen effects. Tracks reach the rail: the fixture's full-scale stems
through random EQ boosts, TILT ends and DCY up to 127, as `pressure.py render` reports a dearest-knob
fixture. The run exercises the DSP side only: the firmware's own LFO and lock delivery, Part switches and
the ColdFire side are not in it.

## Resources

Cycles, one processor (DSP), per sample at 44.1 kHz in 16-frame blocks: one instance 468 static (worst
arm), 381.69 executed worst case; four per core 1,872 static against 3,120 usable per core
(`cycle_count.py` USABLE, which already leaves the stock share). Maximum configuration measured: eight
instances behind eight DJ EQs, 2,806.0 executed instructions/sample on the busier core. Executed
instructions are not chip cycles: no stall or contention is modelled, and the real-chip margin is
unmeasured.

Memory, exact, from the native build:

| Region | Space | Words | Bits | Bytes | Scope |
|---|---|---|---|---|---|
| Program, payload A (core 0), P:0x01252–0x01885 | dsp-p | 1,588 | 24 | 4,764 | shared |
| Program, payload B (core 1), P:0x01012–0x01645 | dsp-p | 1,588 | 24 | 4,764 | shared |
| State: X:(r7+$00..$83) of the stock instance block, cleared by init (127 used) | dsp-x | 132 | 24 | 396 | instance |
| Delay ring: the stock FX2 instance buffer, 16,369 of 16,384 used | dsp-y | 16,384 | 24 | 49,152 | instance |
| System stack during proc: the dispatcher's call plus one `do` or `bsr`, both cores | dsp-x | 24 | 8 | 24 | shared |
| Cloned FX2 descriptor (CPU flash 0x400D6B20) | cpu-flash | 416 | 8 | 416 | shared |
| REV OFF/ON formatter (CPU flash 0x400D6CC0) | cpu-flash | 52 | 8 | 52 | shared |

Per instance 49,548 bytes; shared 10,020; at the maximum of eight instances (FX2 on every track)
406,404 bytes. The program takes the space of SPRING REV and DARK REV (2,037 words up to PLATE REV's
helper; 449 stay free before it). The Y ring and the X block are the allocations the OS makes for every
FX2 effect; E-Verb adds no Y or X memory of its own, no heap and no SDRAM. No ColdFire code: the stock
pages publish its knobs. The chooser rows are rebuilt by the builder for every selection.

## Hardware

**Author: not tested.** The author's Octatrack MKII is broken. The owner later reports a MKII
functional audition on EVRB01T01; see [evidence/owner-hardware.md](evidence/owner-hardware.md). Before this version can be qualified, someone
with an MKI or MKII needs to flash a build containing E-Verb (the site's configurator once promoted, or
a local native build) and report, with model, OS, image SHA-256, date and duration:

1. E-Verb appears at the end of the FX2 chooser on audio tracks, SPRING REV and DARK REV are gone, and
   choosing it shows SIZE DCY ABSB / DPTH SPD MIX and, on SETUP, TILT PRE REV / EDCY ESIZ.
2. Sound: MIX 0 is dry; MIX 100 with a drum loop gives a reverb; DPTH left, right and above +48 give
   chorus, grains and shimmer; REV ON swells; SIZE sweeps glide without crackle; DCY 127 sustains; EDCY
   at +63 after a loud hit lets the tail ring and then fade.
3. Load: E-Verb on FX2 of all four tracks of one core, playing, with heavy FX1 effects (DJ EQ) on the
   same tracks; then all eight tracks. Any stuck step 1, crackle or silence is a failure.
4. Locks and LFOs on SIZE, DCY, DPTH, SPD and MIX; DPTH locked between +63 and −64 on alternate steps; a
   scene morph; Part switching with different SETUP values.
5. Two instances with different settings on tracks of both cores, both slots edited independently.
6. Save the project and the Part, reload both, then power-cycle: the knob values come back.

## OT UI capture evidence

History: these were the pictures up to 0.1.2. The ones in `media/` now come from the unit (28 December 2026, `media/capture.json`).

`scripts/capture-module-ui.py` on the private image (0.1.0: b776efe2…; re-taken for 0.1.1 on b525e4a4… with the
same plan, byte-identical PNGs) with `ot_emu` (9af97ff3…), MKII panel, empty scratch card, stopped transport, key
interval 150 ms. Plan, per-image hashes, the module's native source hash and limitations:
[media/capture.json](media/capture.json). The five captures are the FX2
SETUP page after choosing E-Verb, the main page at the defaults, MIX turned to 100, DPTH turned to +56
and the SETUP page with REV ON. Each was opened and checked against the declared controls. They show the
interface only, not sound.

## Release qualification accounting

[evidence/release-bounds.md](evidence/release-bounds.md) adds the full per-block software bound and
reserved X padding to the original loop-only/used-memory figures. It changes no DSP source or sound.
