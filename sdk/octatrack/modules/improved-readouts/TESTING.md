# Improved Readouts: testing

0.1.0-experimental, 22 December 2026. OS 1.40C.

## The laws behind the numbers (stock OS, no module)

Read in the stock code, then measured. Emulator: `ot_emu`, stock 1.40C image; DSP: `dsp_host`
running the stock payload A (tracks 5-8), with the audio block at X:$0 as on the unit.

| What | Law | Measured |
| --- | --- | --- |
| AMP ATK, REL ramp, SYNC on | 3.90625 ms x 2^(v x 120 / 1024) x 120 / BPM | v 24-56 at 60, 90, 120 and 240 BPM: within 1 % (the reading step); the DSP's rate words agree to 0.01 ms |
| AMP ramps, SYNC off | the same at 120 BPM | v 32 at 60 BPM: 52.9 ms (law 52.6) |
| FILTER ATK, DEC ramp | the same, always with the tempo | v 24-56, same runs: within 1 % |
| Track speed 2x, SYNC on | the same as at 1x | v 40 at 60 BPM: 201.3 ms at 1x and at 2x (the rate word) |
| HOLD, SYNC off | stock's length table at 120 BPM | at 60 BPM: v 20 168.6-177.6 ms (171.9), v 34 309.0-318.0 ms (312.5) |
| REL to -60 dB | 0.519 of the ramp | read in the DSP code (gain 0.939 L^12 + 0.0606 L^6 + 0.0005 L^2), then measured as audio on the unit, below |
| FILTER ends | 5 Hz x 4400^(v / 128), resonance at 0.985 of it | rendered peaks at Q 100 and 120, v 40-110: 0.978-0.990 of the law |
| EQUALIZER | 5 Hz x 4400^(v / 128) | rendered PRM peaks, v 64-127, Q 0, 64 and 127: within 0.2 %; shelves 2.7-2.9 dB short of a 12 dB gain there |
| DJ EQUALIZER | 125 Hz x 4^(v / 128); 1 kHz x 10^(v / 128) | rendered bands meet within 0.4 %, at -3 dB |

Payload B (tracks 1-4) was not rendered in the emulator; the unit's audio below is track 1, so payload B. Its code for these effects and envelopes is payload A's, 576 words
lower, and its curve tables hold the same words (compared in the emulator's DSP memory).

## Size

`npm run module:dev -- improved-readouts --build-only`: 4,524 bytes of code and data, 532 bytes of state, 14 stock-code
sites (one call in the frame interrupt, 13 pointer words in stock page descriptors), no hooks, no DSP code.

## Review

An independent reader checked each version against the stock code, read-only.

- **Texts**: every patched word, the calling conventions, the arithmetic for all values and tempos, the memory read: no
  crash and no wrong number. No text is wider than the 17 pixels inside stock's box around a locked value.
- **Envelope times**: a round for each version, as the code got lighter; the last, on the listed code, found nothing to fix.
  Fixed after the earlier ones: a jump the code wrote into itself went stale on a base that runs modules cached; a track with
  a very long REL lost its short stages after the first three frames of a note, now after 256; values under half a knob
  step are left to the DSP, which plays them as instant. Known and left: the limits in the README.

## Host gate

`python3 -B verify.py`: every value of every knob against these laws, tempos 30-300 BPM, SYNC on
and off, tracks and Parts, WDTH for every BASE, the ends and the dial's shared record;
the envelope tables against `curve.py` through the DSP's own law, within 0.15 %. All pass.

## Emulator (stock image with the module's code and pointers in RAM)

Screens read and compared with the stored bytes:

- FILTER on FX1 and FX2: turning BASE or WDTH shows both, both go together, ATK alone shows ATK.
- A trig lock on WDTH only (70 over BASE 40: 6.66k), on BASE only (20: 18), on both.
- Scene locks: BASE 50 on scene A (131), WDTH 60 over BASE 20 on scene B (932).
- AMP with SYNC on (HOLD 1.375) and off (HOLD 172), on tracks 1 and 3; 0, INF, 118s.
- EQUALIZER 332 and 3.51k, DJ EQUALIZER 250 and 6.04k.

- The project tempo changed on the panel (TEMPO + LEVEL): ATK 64 reads 707 at 120 BPM and 751 at 113.

The package itself, over the emulator's USB link: on the released base 0.8.6 (`e05aee5b`) it installs, runs and
rolls back with no fault logged. On that base's development twin a 75 s trial ran the unit script: AMP with SYNC on
and off, FILTER, a WDTH trig lock, scene locks on BASE and ATK, EQUALIZER, DJ EQUALIZER, and the rollback with the
FILTER page open (the next turn showed stock's numbers again). Every text matched the laws in floating point, and
the Part and the track's pattern came back byte for byte. The emulator measures no load.

**Envelope times** (`envelope.s` in place of stock's call): every knob position, and 350 random sets of eight track
records (values between positions, SYNC, tempos 30 to 300 BPM, FILTER on either slot, stopped tracks, MASTER): the
DSP's own law on what it wrote gives the table's time within 0.12 %. A track with nothing to convert, and a stopped one,
keep stock's record byte for byte. 150 sets sent twice give the same bytes; with one input changed, what a fresh start
gives. The rates and ramps the DSP then ran, at 60 and 120 BPM: as the table says.

**At rest**: while no track needs the module it looks at the tracks in the frame of a note's start and in every 32nd frame.
396 cases of the counter, the start mark on each track and a track in need: none wrong. A pattern with every track at rest,
an ATK lock on one trig, a FILTER DPTH lock on the next and a REL lock on the last, played with the sequencer: each locked
note had its new values in its first frame and kept them, the notes between kept stock's record, and the module rested again
before the next lock.

## Unit

Octatrack MKII, 22 December 2026, by the author's agent over USB, on a development twin of base 0.8.6 (2b383411, from
RAM), empty banks, 135 BPM.

Packages of that day named here: the listed one is `a1157d89`. It differs from `52e2ac64` and `b74566ec` only in the box around a
locked value, which is now stock's own: the envelope code is the same, instruction for instruction (disassembly compared). `6b7423c6` has the same
envelope arithmetic but looked at the tracks in every frame, and `cc72f95a` has the same text code.

**The test procedure**, `npm run test:procedure -- improved-readouts` for 0.1.0-experimental, passed on the listed package: steps
1 to 4 and 6 to 10 (step 5, the emulator rehearsal, was left out). It was a short, silent run, since only the box had changed: one
track with trigs and no sample, a 1-minute soak, and no pattern change in it, because the project did not receive program changes.
`b74566ec` passed the same steps with six tracks playing and a 2-minute soak with 250 pattern changes. No crash or stall in
either, and the unit was put back.

**Screens** (`a1157d89`): AMP with SYNC on and off, FILTER BASE and WDTH together, ATK and DEC, short values (0.8m, 2.1m, 0.4m,
3.6m), a trig lock on WDTH, scene locks on BASE and ATK, EQUALIZER, DJ EQUALIZER, and the FILTER page open while the package
was rolled back (stock's numbers returned). Every number read from the screen agrees with the stored value,
and 349, 232m and 5.47k are drawn inside stock's box when locked. The Part and the
track's pattern came back byte for byte. No crash, stall, freeze or skipped track.

**Envelopes as sound** (`b74566ec` unless a line names another), track 1 (FLEX, white noise) from MAIN at 48 kHz,
the module in a trial. AMP with SYNC on, so at
135 BPM its times are 0.89 of the table's:

| Setting | The screen's time | Recorded |
| --- | --- | --- |
| AMP ATK 7, 27, 47 | 0.89, 2.67, 8.89 ms | 0.92, 2.71, 8.93 ms (a straight line) |
| ATK 27 locked on the trig, everything else at rest | 2.67 ms | 2.68 ms |
| AMP ATK 1, 62 (`6b7423c6`) | 0.36, 26.7 ms | 0.36, 26.8 ms |
| AMP REL 27, 47 (to -60 dB) | 2.67, 8.89 ms | 2.65, 8.96 ms |
| AMP REL 62 (`6b7423c6`) | 26.7 ms | 26.9 ms |
| AMP REL 1, 7 (`6b7423c6`) | 0.36, 0.89 ms | 0.4-0.6, 0.95-1.0 ms: at the limit of what the recording resolves |
| FILTER DEC 14, 24, 39, 52 (`6b7423c6`) | 5.08, 10.0, 30.0, 70.8 ms | 5.07, 10.0, 30.0, 70.7 ms |

FILTER DEC was read against the stock FILTER: at 118 to 124 BPM a stock setting has the same time by stock's law, and
5 % more or less at other tempos. The module's take cancels against the equal one to -39 to -55 dB, against the others
to about -23 dB.

**Frequencies and stock's laws as sound**, stock OS code, the same track:

| Setting | The law | Recorded |
| --- | --- | --- |
| Stock AMP ATK 56, 64 | 328.2, 628.5 ms | 328.2, 628.6 ms (a straight line, within 0.5 %) |
| Stock AMP REL 56, 64 (to -60 dB) | 170.5, 326.5 ms | 170.9, 326.4 ms (fit of the curve above, 0.08 dB rms) |
| FILTER BASE 64, WDTH 30, Q 100 | 327, 2334 Hz | peaks at 328, 2329 Hz |
| FILTER BASE 40, WDTH 50, Q 100 | 68, 1796 Hz | peaks at 68, 1792 Hz |
| EQUALIZER 60, 91 | 255, 1946 Hz | peaks at 255, 1946 Hz |
| DJ EQUALIZER low 61, high 100 | 242, 6042 Hz | -3.3 dB and -3.0 dB there with that band closed |

**CPU**: installed and used nowhere, `b74566ec` added 0.2 points of the frame interrupt on a pattern with six tracks playing
(54.1 to 54.3 %; 0.1 in two runs of an earlier package with the same code). The listed package added 0.2 with one track playing
(32.2 to 32.4 %, `evidence/cpu-price.json`). In use, all eight tracks playing with AMP times and a FILTER envelope (`b74566ec`):
2.5 points (51.9 to 54.4 %), 1.3 of the CPU meter.

**Performance record** (`evidence/performance.json`, the listed package in the emulator, `npm run perf:audit`): the dearest frame is
36,368 of 96,505 cycles; under 1,000 MIDI messages a second at 250 BPM the longest frame interrupt grows by 10.8 us (3.0 % of a
frame) and idle time falls by 3.0 points, with no stuck note, no hang and nothing dropped.

**Beside other modules**: a 15 s trial of `6b7423c6` on the released base 0.8.6 (e05aee5b) with 26 kept modules: no crash, stall,
freeze or skipped track; rolled back to the 26. Its screens were not read there: that base takes no remote keys.

**Kept, and a power cycle**: `b74566ec` was kept on the card of the released base 0.8.6 (e05aee5b) beside the 26 modules after a
clean 20 s trial. After a power cycle all 27 modules were there, and the author saw ATK read a time. `52e2ac64` then
replaced it the same way, and 27 modules were there after another power cycle. The listed package took its place last:
after one more power cycle the author saw one box size on every knob, and all 27 modules were there.

**By a person**: the author tried the first package (the texts, with stock's envelope times) by hand on 22 December beside the
26 modules: "It looks good". With `b74566ec` and `52e2ac64` kept they asked for one box size on every knob, which the listed
package has. Nobody has judged the new envelope times by ear yet.

Not tested: removing it again after a Keep, FILTER ATK as sound, HOLD with SYNC off as sound, an MKI.
