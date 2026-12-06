# Improved FX Routing — test report

Named Audio In FX until 3 Nov 2026 and Audio In Routing until 0.3.0; the builds below carry those names.

## 0.4.1-experimental: SIDE HPF at 24 dB an octave

Knob F's filter is a 4-pole Butterworth high-pass on the side (Q 0.541 then Q 1.307, two Chamberlin stages sharing one coefficient; 0.4.0 had one stage at Q 0.707), -3 dB at the corner shown, as before; the mid is still never touched. The knob's long name and header read SIDE HPF (was LOW MONO; the same eight characters, so no string moves), and `src/lowmono.s` and `tools/lowmono_tables.py` are now `src/shpf.s` and `tools/shpf_tables.py`. The kit field keeps its symbol, `audio_in_fx_low_mono`, so the storage layout and every saved value stay as they were. No site, parameter or table changes.

Why Butterworth and not Linkwitz-Riley (two Q 0.707 stages): Linkwitz-Riley is -6 dB at its corner, so the hertz shown would no longer be the -3 dB point it has been since 0.3.0, and it takes 0.5 dB off the side an octave above the corner where Butterworth takes 0.02. Its one virtue, a low band and a high band that sum flat, is unused here: the side's low band is thrown away, not added back.

| Where | What ran | Result |
| --- | --- | --- |
| `tools/shpf_tables.py model`: a model of `src/shpf.s` in the EMAC's arithmetic (Q31 words, each product floored to 40 bits, sums into 8 guard bits, reads floored and saturated) | a side tone at fc/8, fc/4, fc/2, fc, 2 fc and 8 fc, at -10 and -70 dBFS, with F at 10, 19.7, 39.8, 100 and 300 Hz | -72.2, -48.2, -24.1, -3.0, 0.0 to +0.3 and 0.0 to +0.4 dB at every corner at -10 dBFS; at -70 dBFS the same down to -24 dB, and the two lowest cells end on the truncation's floor (-56.5 at 10 Hz, -71.4 at 300 Hz). Far above the corner the side is +0.46 dB at 300 Hz and +0.15 dB at 100 Hz (the Chamberlin stages' own error; 0.4.0's 2-pole: +0.25 and +0.08) |
| The same model | L + R of 40,000 random frames, F at 10 Hz | the same words out as in |
| The same model | a square side for 1 s at -9, -3 and 0 dBFS (25 Hz at 100 Hz; 300 Hz and 40 Hz at 300 Hz), then a 1 kHz tone | at -9 dBFS within -148 dBFS of the same filter in floating point. At -3 and 0 dBFS it clips 441 and 1707, 1199 and 7780, 237 and 946 frames of 48,000, against 0.4.0's 833 and 3266, 5388 and 13173, 474 and 1733; a quarter second into the tone it is within 4 LSB of a filter started clean |
| The same model | a side sine at 1.16 times the corner (where the filter takes out the most, 1.82 times the side), L = -R, 1 s at -6, -4, -2 and -0.5 dBFS, F at 100 and 300 Hz | within -144 dBFS (100 Hz) and -159 dBFS (300 Hz) of the floating-point filter up to -2 dBFS; at -0.5 dBFS -30 and -26 dBFS (clipping: stage A's own low clips from about -1.4 dBFS). Before the review's fix (below) the same sine clipped from -5.2 dBFS (-33 dBFS at -5, -11 dBFS at -3) |
| The same model | a 50 Hz side tone, then 20 s of one LSB, a steady side of 64 LSB, or noise of 2 LSB | as 0.4.0: a steady -129 dBFS at 10 Hz, -158 dBFS at 300 Hz (0.4.0: -159), -173 dBFS or less at 40 Hz |
| rytm-emu's CPU core (c5732f0, `Cpu` alone, as its `cfbench` runs code): `src/shpf.s` assembled (`m68k-elf-as -mcpu=54455`) and called as `ev_render_out` once a block, 948 blocks, the knob's word poked before each | OFF; 300 Hz from OFF (the fade in); a sweep 127 to 1 and back, one step a block, with random low bytes; the delay's return at zero while the reverb's plays; one LSB in a buffer; all zero; full-scale squares at 300, 100 and 10 Hz; near-corner side sines at -6, -3, -0.5 and 0 dBFS (into the path for 2h past a word); 0x7fff; a negative word (OFF, fading out); on again; out cut short; 200 << 8 | every output word of every block the same as the model's (`Handler` in `tools/shpf_tables.py`); every kept data, address, MACSR, accumulator and extension register back as it was, from random values and an integer MACSR before each call |
| The same | instructions a call, the same input on 0.4.0's `lowmono.s` | both returns playing 2,795 (0.4.0: 1,887); one return at zero 1,552 (1,095); OFF 10 (10) |

The independent review (a subagent given the code, not these results) found one defect, fixed before the tables above were made: the sum removed, g (lowA + lowB), reached 1.82 times the side just above the corner and clipped in its accumulator from -5.2 dBFS, against -2.1 dBFS for 0.4.0. The loop now forms h = g/2 (lowA + lowB) and removes it twice, as 2h in one word while that fits; the same word still goes to both sides, so the mid stays exact. It also found the page capture stale (re-captured, below) and three wording slips, all fixed.

### On the unit (SH02, 3 Dec 2026, by the test rig)

SH02: the author's set of 25 modules with this package (after the review's fix, 8164e14d3) and a private cost meter (handlers at ev_render_in and around SIDE HPF's ev_render_out slot, reading the DMA timer), on a development base with the hook ev_fx_sends, linked with the set's storage lock (layout 0xf564613e, the same as 0.4.0's), booted from RAM on the author's Analog Rytm MKII, OS 1.74; image CRC 1dcd2e75, set CRC 3b6de05f. The flash (RC49) was not touched. Run by the rig, not played by hand.

| Case | What ran | Result |
| --- | --- | --- |
| `ifr-shpf-text` | the page, F at OFF, the first step, 100 Hz and the top | the header reads SIDE HPF; F reads 10Hz and 300Hz (screens looked at, not yet kept as references) |
| `ifr-shpf-sound-300`, `-100`, `-post-300`, `-post-100` | LMC3's case: 120 BPM, BD (DEC 55) fully into a full-width ping-pong delay (TIME 1/4, X on, WID +63, FDBK 40), DEL PRE, then POST; one hit with F at OFF, one with F on; MAIN L and R kept as WAVs and cut into octaves from 30 Hz to 3.84 kHz offline, from 120 ms after the hit | Overbridge read exact zeros (the Mac's audio, as before), so MAIN was read from the 16A's inputs 11 and 12: their L/R gain differs by 1.8 dB PRE and 1.5 dB POST (the same in both cases of each), which leaks the mid into L - R, so the side is taken as L - kR with that k. Side, F on against OFF, PRE: at 300Hz -41.3, -30.8, -12.5, -5.3 dB at 30-60, 60-120, 120-240, 240-480 Hz, +0.3 to +0.6 above 480 Hz; at 100Hz -21.8, -3.8, then +0.2 to -0.2. POST: 300Hz -39.9, -30.9, -12.5, -5.2; 100Hz -21.6, -3.7. Without k the deepest is -19 to -21 dB. The mid (L + kR) within 0.12 dB below 1.9 kHz, 0.23 to 0.30 dB at 1.9-3.8 kHz, where the two hits differ. LMC3 (0.3.0's 2-pole, Overbridge, the same case at 300Hz): -28.5 dB at 30-60 Hz, -19 at 60-120 |
| `ifr-shpf-cost-sh02` | BD fully into the delay (FDBK 64) and the reverb, a hit every 400 ms for 12 s with F at 300Hz, then at OFF, then 4 s after the hits at 300Hz; the meter read at each window's ends | SIDE HPF 2,180 timer ticks a block of 88,000: 2.48 % with both returns sounding (23,474 blocks), 2.47 % in the tail; 0.12 % at OFF (the meter's own handlers included); the longest handler 2,686 ticks, 3.05 %. 0.4.0 was not run on the unit for this; rytm-emu's instruction count puts it at about 1.8 % |

The cut measured below about 60 Hz at 300Hz is the interface path's floor, not the filter's: the model gives -72 dB at an eighth of the corner,. The PRE run's k is the one that best cancels the side at 30-60 Hz with F on, so the 30-60 Hz figure is a bound, not a measurement of the filter.

Not tested on 0.4.1: AUDIO IN through D and E (that code is 0.4.0's, run as FS50), the release package, play by hand, a power cycle with a saved F.

## 0.4.0-experimental: AUDIO IN through the base's ev_fx_sends

Nothing changes in the sound or on the page. The module no longer patches stock's delay entry (`0x4010da24`, `src/gate.s` removed): a C handler on the Rytm base's new hook `ev_fx_sends` (once a block, after stock's send mixer has filled both sends, before the delay runs) adds E (IFX) to the delay and reverb sends, and the D path into the pre-mix rides the same call. It needs a Rytm base with that hook (on `main` since #2584, 3 Dec 2026).

| Where | What | Result |
| --- | --- | --- |
| rytm-emu (c5732f0) | a 1 kHz / 330 Hz sine into AUDIO IN, D and E raised: 0.3.2 on the plain base `442ca20c` (its own patch) against 0.4.0 on the plain base built with `ev_fx_sends` | at every status line the delay send, the reverb buffer and the delay's output held the same words in both; the analog output's peak and RMS were the same each second |
| rytm-emu (c5732f0) | the two screenshot plans of `media/capture.json`, on FS01 (0.4.0 alone on the development plain base with the hook) | both PNGs the same bytes as 0.3.2's |
| The author's Analog Rytm MKII, 3 Dec 2026, FS50 from RAM (image CRC `2dcf409f`, set CRC `b5204f9d`): the author's set of 24 modules with this package, on a development base with the hook | the rig, BD's individual output patched into AUDIO IN L/R; BD's own delay and reverb sends at 0, stock's delay at TIME 23, FDBK 40, VOL 110 | E at 0: MAIN has the dry hit only (-34 dBFS, silence after 150 ms). E at 127: echoes every 0.35 s at -33, -37, -41, -45, -49 dBFS. D at 0 and 127: the hit at -34 and -26 dBFS. Read 30 ms into a hit with E at 127: the delay send and the delay's output non-zero |
| The same unit and build | the rig's text case | passed: OFF, 10Hz, 100Hz, 300Hz under LOW MONO |
| The same unit, 3 Dec 2026, FS03 from RAM (image CRC `2e45e4fc`): this package alone on the development plain base `3b04c124` built from the base that shipped (`base/fxsends.s`) | the rig's preflight and `ifr-ifx-send`, BD's output in AUDIO IN | pass: E at 0, the dry hit only (1 hit, -33 dBFS); E at 127, echoes from the delay (6 hits, -28 dBFS) |

Not tested on 0.4.0: the release base packages on a unit, play by hand, parameter, scene and performance locks (unchanged code).

## 0.3.2-experimental: SHPF from 10 Hz

Knob F's range is OFF, 10 to 300 Hz (was 40 to 300). Steps 1 to 86 are 10 x 10^((v - 1) / 85) Hz and steps 86 to 127 are 100 x 3^((v - 86) / 41) Hz: each step is 2.7 % above the last, 100 Hz is step 86 (FUNC + turn's middle stop, 58 before) and 300 Hz stays at 127. The package differs from 0.3.1's in the filter's coefficient table, the texts' hertz table, that stop and the version: no instruction, site, parameter or storage changes. `tools/lowmono_tables.py` makes both tables (`check` compares them with `src/`) and holds the model below.

A value saved with 0.3.0 or 0.3.1 keeps its step and plays lower: what read 40Hz is 10Hz, 60Hz is 20Hz, 80Hz is 32Hz, 100Hz is 47Hz, 151Hz is 95Hz, 201Hz is 154Hz, 252Hz is 223Hz; 300Hz is still 300Hz.

Build IF34: this version's package (SHA-256 `e00d1a49…a85b`) alone on the Rytm development base (voices variant, `cbeb9d02`), linked by `scripts/link-image.mjs` on stock OS 1.74; image SHA-256 `d6c00ba3…05e7`.

| Where | What ran | Result |
| --- | --- | --- |
| A model of `src/lowmono.s`'s loop in the EMAC's arithmetic (`tools/lowmono_tables.py model`: Q31 words, each product floored to 40 bits, sums read floored and saturated) | a side tone at fc/4, fc/2, fc, 2 fc and 8 fc, at -10 and at -70 dBFS, with F at 10, 19.7, 39.8, 100 and 300 Hz | -24.1, -12.3, -3.0, -0.3 to -0.1 and 0.0 to +0.2 dB at every corner and both levels (-24.0 once, at 10 Hz and -70 dBFS) |
| The same model | L + R of 40,000 random frames with F at 10 Hz | the same words out as in |
| The same model | half a second of a 50 Hz side tone at -6 dBFS, then 20 s of a return that never reaches exact zero (one LSB on one side, a steady side of 64 LSB, noise of 2 LSB); the side of the output over the last 5 s | at 10 Hz a steady 760 to 762 of 2^31, -129 dBFS, and nothing moving on it; at 40 Hz 0 to 4 (-175 dBFS or less) after this tone; at 300 Hz 24 to 25 (-159 dBFS). The independent review ran five other decaying side tones first: the side settles at either about 0 or about 1/f of an LSB (760 at 10 Hz, 190 at 40 Hz, -141 dBFS, which four of its five left), a steady value inside the truncation's dead band, not a cycle; so 0.3.1's bottom step left an offset too, 12 dB smaller. A return of exact zeros is not filtered at all (the code leaves it and clears its states) |
| rytm-emu (c5732f0) | the rig's text case: the DISTORTION page, then F at OFF, one step, FUNC + turn twice | SHPF under knob F at rest; OFF, 10Hz, 100Hz, 300Hz under the header LOW MONO |
| rytm-emu (c5732f0) | the rig's scene and kit case: a scene lock on F, the kit saved, the scene cleared, the kit reloaded | the lock is back on F and the DELAY page as before, as on 0.3.0 |
| rytm-emu (c5732f0) | the two screenshot plans of `media/capture.json` | `dist-page.png` reads 14Hz where the same turns read 49Hz; `dist-mono.png` is the same file as 0.3.1's |
| The author's Analog Rytm MKII, 3 Dec 2026, IF34 from RAM (image CRC `ca5d5c49`), scratch project | the same text case, by the rig | the same five screens as the emulator's but for the kit's own settings (knob A's value, REV's PRE, the tempo): SHPF under knob F at rest; OFF, 10Hz, 100Hz, 300Hz under the header LOW MONO |
| The same unit and build | the same scene and kit case, by the rig | passed: the scene lock is back on F after the kit reload and the DELAY page as before |
| The same unit, the author's own set of 24 modules with this package (from RAM) | the text case, by the rig | passed, the same screens |

Not tested on 0.3.2: its sound. The new corners have not been heard or measured, on the unit or in the emulator's audio (the rig's audio check did not run: the computer's capture of the unit was down): the model above is the only check of the filter below 40 Hz, and it is a model of the arithmetic, not of the converter or the analog path. Not run again: parameter and performance locks, a release base, play by hand.

## 0.3.1-experimental: knob F reads SHPF

Knob F's short name is SHPF, for the high-pass on the side that LOW MONO is (was LMO). The package differs from 0.3.0's in that one string (a byte longer, into the pad byte before the next table), the eight relocation addends and six symbol offsets after it, and the version: no code byte, site, parameter or saved data changes. Stock's own id table has fifteen four-letter short names (read from OS 1.74), so the length is one stock draws.

Build IF33: this version's package (SHA-256 `fe7a8405…5c8f`) alone on the Rytm development base (voices variant, `cbeb9d02`), linked by `scripts/link-image.mjs` on stock OS 1.74; image SHA-256 `9040c0dd…e6c8`.

| Where | What ran | Result |
| --- | --- | --- |
| rytm-emu (c5732f0) | the rig's text case: the DISTORTION page, then F at OFF, one step, FUNC + turn twice | SHPF under knob F at rest; OFF, 40Hz, 100Hz, 300Hz under the header LOW MONO |
| rytm-emu (c5732f0) | the two screenshot plans of `media/capture.json` | `dist-page.png` the same file as 0.3.0's (F shows its value there); `dist-mono.png` differs from 0.3.0's only inside the label's box |
| The author's Analog Rytm MKII, 2 Dec 2026, IF33 from RAM (image CRC `09cbc64c`), scratch project | the same text case, by the rig | the same five screens as the emulator's but for the kit's own settings (the kit's name, REV's PRE, the tempo) |

Not tested on 0.3.1: LOW MONO's sound, its locks and kit saves (0.3.0's results below stand for the unchanged code), a release base, play by hand. The label is the only change, so only its text case ran (the author's call).

## 0.3.0-experimental: LOW MONO (knob F)

Knob F (LMO) on the DISTORTION page: OFF, or 40 to 300 Hz below which the delay's and the reverb's returns lose their side. It needs a Rytm base with the FX track's lock words in every variant and the kit lock-list guard (pull request "Rytm base: FX words 38-41 keep step, scene and performance locks"); D and E are unchanged from 0.1.0.

### Test procedure: audio-in-fx 0.3.0-experimental, 2026-12-02

Build: revision `863cc9209593`, image `audio-in-fx.syx` SHA-256 `2f4a38450e639db8dbd7b99698b04c7a36eff004b87fffe808659c6987b12054` (label IF31: this module alone on the development voices base of the base pull request's tree). `npm run test:procedure -- audio-in-fx --no-unit --stock <OS 1.74> --elemod <development voices base> --label IF31 --cases <the rig's ifr-lmo-text and ifr-lmo-scene-kit> --emu <rytm-emu>`, 45 s. Emulator results are not hardware evidence; the unit results above are LMC3's.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | not run: no such gate for the Rytm yet; the unit run linked it beside RC47's 20 modules |
| 3 | Name the build | passed |
| 4 | DSP cost model | not run: Octatrack only |
| 5 | Emulator rehearsal | passed: ifr-lmo-text, ifr-lmo-scene-kit |
| 6-10 | Unit steps | not run here (hardware paused for the night); the rig's unit run on LMC3 is recorded above |
| 11 | Agent by hand | not run |
| 12 | Submitter's own stage | to do |

Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| F at OFF | the handler runs every block | rytm-emu, both returns logged before and after it, 81,055 blocks | every word unchanged |
| The mid with F on | the filter rewrites both returns | rytm-emu logs; unit MAIN per octave (LMC3) | exact in the emulator; within 0.06 dB on the unit |
| A resting delay | the lean engine zeroes its return once and leaves it | rytm-emu, 53,925 silent blocks | never written |
| Near full scale | the filter's sums | bit-level model, full-scale square side | saturates, never wraps |
| Scene lock on F, kit save and reload | F lives in kit storage | rytm-emu rig case | pass |
| Scene or performance lock on F across a power cycle or project load | the stored kit's lock lists | base guard, code review | not run |
| Delay PRE and POST | the returns take different analog paths | unit (LMC3) | same side cut, mid within 0.06 dB |

Not tested on a unit: this build (IF31); the same LOW MONO code ran on the unit as LMC3 (above).

### Builds

- **LMC3:** the maintainer's combined set RC47 (20 modules; this module as its private 0.2.0, whose IFX rides the slot base's `ev_fx_sends`, plus this change) on a development voices base with the base change above. Layout 0xf564613e (RC47's 0xeea8845d its ancestor). Image CRC `899b4080`.
- **LMC2:** LMC3 with `low` computed by one MAC with the EMAC's `<<` scale factor (see the unit results). **LMC1:** LMC2 on a base without the lock-list guard.
- **LM02, LM04:** the base (development voices variant, with the change above) and this module alone. LM02 sha256 `c7851c81…` (`low` as `lp + bp` added in a data register, before the review's fix), LM04 sha256 `62167ab3…` (this release's source; the screenshots).

### On the unit

Nathaniel Pavel's (@npp1993) Analog Rytm MKII, RAM-booted (flash unchanged), scratch project, run by the rig on 2 Dec 2026 (rig cases `ifr-*`, kept with the maintainer's private test tools, not by a person). USB audio: Overbridge MAIN L and R.

- **LMC3: pass.** F shows OFF, 40Hz, 100Hz and 300Hz (FUNC + turn: OFF, 100Hz, 300Hz). F's engine word read 0x0000 at OFF and 0x7f00 at the top. A BD sent fully to a ping-pong delay at full width (120 BPM, 1/4, FDBK 40): with F at 300Hz against OFF, the side (L - R) of MAIN changed by -28.5, -19.3, -7.6, -4.1, 0.0 and +0.2 dB in the octaves from 30 Hz to 4 kHz, and the mid (L + R) by at most 0.06 dB in any of them. The same with the delay's return POST (past DIST and COMP): -31.0, -19.9, -7.8, -4.2, 0.0, +0.2 dB; mid at most 0.06 dB. Two runs of the same case agreed to 0.0 dB in every band.
- **LMC2: fail, fixed in LMC3.** The side rose by up to 3.2 dB around 300-400 Hz: a resonance of about Q 1.4 instead of 0.707. The MAC with the `<<` scale factor did not double the product on the unit. LMC3 adds `bp` with a second plain MAC instead.

### rytm-emu

Private profiling build of rytm-emu (zero-time audio interrupt), and the rig's emulator runs (`ifr-lmo-text`, `ifr-lmo-scene-kit`).

| Test | Build | Result |
| --- | --- | --- |
| Both returns logged before the filter (0x401216c2) and where stock reads them (0x401213a4), 118,246 blocks, F turned up mid-run | LM02 | Before F: every word unchanged. After: L + R unchanged in every frame; side at 300 Hz -37, -30, -19, -8, -1 dB from 15-30 Hz to 240-480 Hz, +0.1 to +0.2 dB above 480 Hz |
| A delay buffer of zeros while the lean engine rests | LM02 | Never written (53,925 silent blocks) |
| Cost, F on, effects sounding | LM02 | About 1,930 instructions and 29 code-line refills a block: about 1.6 to 1.9 % of the block (the DSP study's tick model); about 0.3 % with both returns silent, about 0.05 % with F at OFF |
| F's text: OFF, 40Hz, 100Hz, 300Hz | LMC2, LMC3 | Pass |
| A scene lock on F, kit saved, scene cleared, kit reloaded | LMC1, LMC2 | Both pass: the in-session reload restores from the kit's live copy. The stored-kit path (power cycle, project load) is not observed |

### Reviews

Two independent code reviews. The first found that a scene or performance lock on F would be stored as a lock on the delay's TIME (fixed in the base, above) and that `lp + bp` could wrap near full scale (now in the accumulator, saturating). The second checked the base guard, the final filter and the private merge.

### Not tested (0.3.0)

- A scene or performance lock on F across a power cycle or a project load (the stored kit's path the base guard fixes).
- The release package itself on a unit; a set with no other module.
- Load on a unit (the emulator's counts above are an estimate).
- How it sounds to a person: the numbers above are the rig's.

## 0.1.0-experimental

Version 0.1.0-experimental, OS 1.74, core-ar2 0.7. Two knobs on the FX track's DISTORTION page: D (STE, or MNO in mono) on FX word 29 and E (IFX) on FX word 0. F stays empty, as on stock.

### Builds

- **AC20:** the RC12 set (filter-hz, env-reset-amp, pipo-loop, qperf, silent-pad-trig 0.5.1, live-rec-retrig-fix, temp-save, sample-rate, quick-fill-trig-condition) and this module, linked against RC12's storage layout. Sha256 `5bc91ee47f7bebeda10c20ed40050bf910258cfbaa588856ccb321c02cd26a9d`.
- **AF21:** core-ar2 0.7 and this module alone. Sha256 `9970805764f6ee0311f5abb76a761b7ba4ec518098cd648c59c4a0da2aa81a4a`.
- **AC21:** the RC14 set (RC12's nine with silent-pad-trig 0.6.0, this module, then phaser), linked against RC14's storage layout (same id and fields). Sha256 `1136d2e2a84902b9658ff9a002fdaa1c8ca05c59cd2aaeac993571d1a96be13e`.
- **AF22:** AF21's source with two comments realigned, for the screenshots. Sha256 `dd1c4b63ac789fd26de8ba73f4126f9ab77e35bb1a3cdf8e0441bbb95d55f96b`.

The release package is built from AF22's source. It has not run on a unit itself.

### On the unit

Nathaniel Pavel's (@npp1993) Analog Rytm MKII, a source in AUDIO IN L and R.

**AC20, reported 2 Nov 2026.** Pass:
- Boot and page.
- Silence with both knobs at 0.
- D alone into DIST and COMP, E alone into the delay and reverb. 127 is a little louder than 110.
- The mono tap, and its blocks with a trig, FUNC or NO held.
- FUNC + turn stops.
- Parameter locks, trig + press, trig + PLAY.
- Page copy, CLEAR and paste.
- Kit and pattern save and reload.
- Scene locks, and performance locks, stock and QPERF.
- Temp Save beside it.

After a power cycle D and E come back at their values at power off, as every stock parameter does, and mono starts stereo.

Failed: after a while a tap of D stopped toggling mono.

**AD21, a diagnostic build of AC20.** It names why a tap is refused. On the unit it showed NO TAP PAD 1 with no pad pressed: stock's key table (`is_key_held`, bitmap 0x418d1340) read pad 1 as down. Why it did is not found. From AF21 on, a held pad blocks the tap only in scene and performance mode, where a held pad is the scene or performance being edited.

**AC21, reported 2 Nov 2026.** All pass:
- D and E, the mono tap, a lock, trig + PLAY.
- Scene and performance locks set with pads. Afterwards, every tap of D with all pads up toggles.
- Taps spread over a few minutes of pattern changes, PLAY, STOP and pads never stop working.
- In scene mode a held pad blocks the tap, and letting go of it lets the tap through.
- Silent Pad+Trig 0.6.0's MUTE ALL SOUND silences a muted BD pad.
- The other modules of the set work.

### rytm-emu

Headless `dtboot`, JIT on. A 1 kHz sine is fed with `--audio-in` and the output recorded with `--analog-wav`. Engine words are read with `DTBOOT_PEEK` at 0x8000fbd2 (D) and 0x8000fb98 (E). Events sit off the `--every` grid: before rytm-emu 951dcbc, an event exactly on it can be dropped.

| Test | Build | Result |
| --- | --- | --- |
| Boot, FX, FLTR | AF21, AC21 | No fault. AMT SYM DOV STE / IFX, F dithered as stock |
| Tone in, both knobs at 0 | AC20 | Output 0 |
| D alone; E alone | AC20 | D reaches the mix; E reaches the delay and the reverb |
| Turn D, E | AF18 | Kit words 29 and 0 change; engine words follow, smoothed |
| Copy, CLEAR, paste page | AC20 | Both to 0, then back to the copied values |
| Lock on T1, plain trig T9, play | AC20 | Engine word alternates lock and 0 each pass |
| Lock, pattern save, change, reload, play | AC20 | Lock back |
| Kit save, change, reload | AC20 | Values back |
| FUNC + turn, no trig; with a trig held | AF18 | 110 then 127, paced as stock's VOL; with a trig, the lock to 127, inverted |
| Plain turn with a trig held | AF18 | Stock's lock, inverted with its value |
| Tap D twice, tone on L only | AC20 | Mono on both sides, then stereo |
| Tap D after each of these steps: a lock from grid recording, trig + press, trig + PLAY, page copy, CLEAR and paste, kit save and reload, pattern save and reload, PLAY and STOP | AC21 | Mono on after every one |
| Tap D with BD held, no mode | AF21, AC21 | Mono on (AC20: refused) |
| Tap D with BD held, in scene mode; in performance mode | AF21, AC21 | Refused |
| Tap D in scene mode, no pad | AF21, AC21 | Mono on |
| View stack on the FX track | AF21 | Scene mode's view is 0x401e2ee8 and performance mode's is 0x401e2a54, not the pad tracks' 0x401e305c and 0x401e26c4; MUTE is 0x401e2bbc. The module tests all four |
| With PHASER added | AC19 | CLEAR PAGE clears and two taps of D toggle mono |
| Sine at -8.7 dBFS, D at 110 and 127; pads BD, SD, CH of the default kit | AF15 | Peaks 4442 and 5903 in `--analog-wav`; BD 5897, SD 5362, CH 4489. The emulator's analog model, not a unit |

### Earlier designs

**AC02.** Knobs on the FX page, with about 90 as unity. Nathaniel Pavel (@npp1993) reported it as all good on 1 Nov 2026: noise, level against the drums, DIST, COMP, the delay and reverb PRE and POST, latency, and the knobs at 0 after a power cycle.

**AC13 to AC17.** Three bars, INP, IDL and IRV, ran on the unit on 2 Nov 2026. What they found carries over to the two knobs:
- Each knob locks on its own.
- A slow lock turn moves at stock's pace.
- The header names the new mode after a tap.
- FUNC + turn is paced as stock's VOL.
- One jack in mono keeps its level: L and R both -42.4 dB RMS against -42.5 dB in stereo.

**Jack test, 1 Nov 2026.** AUDIO IN feeds the converter and EXT IN does not. On stock, a source in EXT IN is heard and the input meter stays still; in AUDIO IN it is not heard and the meter moves.

### Not tested

- Level, noise and latency as numbers on a unit.
- Undo of CLEAR PAGE, on the unit or in rytm-emu, with or without the module.
- Why stock's key table read pad 1 as down on the unit.
- A project saved with locks, loaded on a build without the module.
- The release package itself on a unit.

### Load

Static estimate, not measured. About 28 instructions a frame for each path in use, more in mono: about 0.7 % of a block for each path, 1.4 % for both, at the Rytm guide's 0.023 % of a block per instruction a frame. With both knobs at 0 and nothing locked, the block handler returns before touching a word.
