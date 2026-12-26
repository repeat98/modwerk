# Improved Readouts: testing

0.1.0-experimental, 22 and 23 December 2026. OS 1.40C.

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
| The tempo word of a track record (+62) | the project's tempo x 24, every frame | read by the envelopes and by modules' tempo-synced effects; no stock effect reads it (all of stock's DSP code searched) |
| REL to -60 dB | 0.519 of the ramp | read in the DSP code (gain 0.939 L^12 + 0.0606 L^6 + 0.0005 L^2), then measured as audio on the unit, below |
| FILTER ends | 5 Hz x 4400^(v / 128), resonance at 0.985 of it | rendered peaks at Q 100 and 120, v 40-110: 0.978-0.990 of the law |
| EQUALIZER | 5 Hz x 4400^(v / 128) | rendered PRM peaks, v 64-127, Q 0, 64 and 127: within 0.2 %; shelves 2.7-2.9 dB short of a 12 dB gain there |
| DJ EQUALIZER | 125 Hz x 4^(v / 128); 1 kHz x 10^(v / 128) | rendered bands meet within 0.4 %, at -3 dB |

Payload B (tracks 1-4) was not rendered in the emulator; the unit's audio below is track 1, so payload B. Its code for these effects and envelopes is payload A's, 576 words
lower, and its curve tables hold the same words (compared in the emulator's DSP memory).

## Size

The listed package, `bd56dd30`: 6,768 bytes of code and data, 532 bytes of state, 14 stock-code sites (one call in the frame
interrupt, 13 pointer words in stock page descriptors), one row in the base's settings table (`ot_settings`), two hooks
(`ev_in_use`, `ev_bank_loaded`), no DSP code.

## Review

An independent reader checked each version against the stock code, read-only.

- **Texts**: every patched word, the calling conventions, the arithmetic for all values and tempos, the memory read: no
  crash and no wrong number. No text is wider than the 17 pixels inside stock's box around a locked value.
- **Resting**: two rounds. The first found that RELOAD PROJECT did not start the look again, that a new scene lock could go
  unseen for up to 40 s, and a reset that two tasks could lose; all fixed. The second, on the listed code, found nothing wrong in it.
- **Envelope times**: a round for each version, as the code got lighter. The last, on this code (the tempo kept beside a
  module's effect, and the setting), found nothing wrong in the code and four places where these pages said less than it does.
  Fixed after the earlier ones: a jump the code wrote into itself went stale on a base that runs modules cached; a track with
  a very long REL lost its short stages after the first three frames of a note, now after 256; values under half a knob
  step are left to the DSP, which plays them as instant. Known and left: the limits in the README.

## Host gate

`python3 -B verify.py`: every value of every knob against these laws, tempos 30-300 BPM, SYNC on
and off, tracks and Parts, WDTH for every BASE, the ends and the dial's shared record;
the envelope tables against `curve.py` through the DSP's own law, within 0.15 %; the texts and times of a track that keeps
the tempo, for all 128 effect ids; stock's times with the setting at STOCK, at seven tempos; resting: a project of 16 banks at stock's
defaults, then one ATK, REL, DPTH, LFO or lock in it at a time, from the first step to the last and in a saved Part, and what a
MIDI CC leaves in a track record. All 39 checks pass.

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

**Tracks that keep the tempo, and the setting** (the listed code): 48 sets of every knob position and 350 random sets of eight
records, with every effect id on FX1 and FX2: the times are right within 0.15 %, 2,203 tracks with a module's effect kept their
tempo word and SYNC byte for byte, and every id was told apart correctly. With STOCK set every record stays as stock wrote it, and FINE takes
them up again. In the emulated base 0.8.10 the package ran beside TZ Flanger and Tape Echo, and its row opened under PROJ >
MODWERK > SETTINGS.

**At rest**: while no track needs the module it looks at the tracks in the frame of a note's start and in every 32nd frame.
396 cases of the counter, the start mark on each track and a track in need: none wrong. A pattern with every track at rest,
an ATK lock on one trig, a FILTER DPTH lock on the next and a REL lock on the last, played with the sequencer: each locked
note had its new values in its first frame and kept them, the notes between kept stock's record, and the module rested again
before the next lock.

**Out of the frame interrupt** (the listed package, in the emulated base 0.8.10 with a new, empty project; stock's bytes at 0x4000d0e4
read over USB): it took its call out 9.2 to 9.6 s after the install, in four runs. One edit at a time on the panel brought it back
within 0.1 s: ATK turned on the AMP page, an ATK lock on a trig, a REL lock in a scene, a FILTER's DPTH, an LFO aimed at
ATK. With the edit undone it rested again after 7 to 12 s. An earlier build read the trig locks 31 bytes too far on and never
rested; these runs found it. Not run: RELOAD PROJECT, a MIDI CC (host gate only).

## Unit, 23 December 2026

Octatrack MKII, by the author's agent over USB, on a development twin of base 0.8.10 (`d324c269`, from RAM), empty banks, 135 BPM.
Two packages: `ab3909f7` keeps the tempo on a track with a module's effect and has the ENVELOPE TIMES setting, and the listed one,
`bd56dd30`, also rests. Their code in the frame interrupt is the same, instruction for instruction (disassembly compared), and
so are the fine times of the day before.

### The listed package, `bd56dd30`

`npm run test:procedure` on G01: steps 1-4 and 6-10 passed (step 5, the emulator rehearsal, left out). The soak: 1,200 operations in
62 s while playing (knobs, mutes, levels) with 133 pattern changes over four patterns, no stall, no error, the CPU meter at most 58 %.
The trial rolled back and the Part was left as it was.

**CPU**, G01, five tracks playing (a trig every four steps), FILTER and DELAY on every track, points of the frame interrupt:

| | Without | With | Adds |
| --- | --- | --- | --- |
| ENVELOPE TIMES at STOCK: its call is out of the frame interrupt (stock's bytes read back) | 50.8 | 50.6 | 0, the readings spread by 0.2 |
| FINE, no playing track uses it, but the project does elsewhere, so it does not rest | 50.6 | 51.4 | 0.8 |
| The same, in the procedure (3 readings of 8 s; `evidence/cpu-price.json`) | 50.7 | 51.4 | 0.7 |
| FINE, all eight tracks with AMP times and a FILTER envelope (another pattern) | 53.6 | 55.4 | 1.8, and 0.7 of the CPU meter |

The 0.8 is one short test a frame, 32 bytes, and depends on where the installer puts them. The same code on the same
pattern: 0.7 to 0.9 as built, 0.1 with 1,040 bytes more in front of it (one run), 0.2 in a build before the last, 0.0 for an empty call.
A module can't choose its place, so it takes the call out when nothing needs it. Resting at FINE was seen in the emulator only:
the project on the unit uses these envelopes.

**ENVELOPE TIMES switched while the pattern played** (G01, T3 with ATK 64, SYNC on), read from the track record: FINE 31.9 ms with the
module's tempo word; at STOCK stock's bytes were back in the frame interrupt and the record held stock's own value (0x4000, 628.5 ms)
and the project's tempo word (3240); back at FINE, 31.9 ms again. The Part was as before.

**Kept, and a power cycle**: on the released base 0.8.6 (e05aee5b), beside the author's 26 other modules, `bd56dd30` ran a clean 10 s
trial and replaced `a1157d89` on the card. After a power cycle the start restored all 27 modules, this one at its 8,038 bytes; the author
saw ATK read a time and the ENVELOPE TIMES setting on its page.

Not run on the unit: the first note after a rest at FINE, RELOAD PROJECT while resting.

### `ab3909f7`

**Tempo-synced effects with the envelopes in use**: track 1, FLEX with white noise, recorded from MAIN at 48 kHz, with TZ Flanger
0.1.0 and Tape Echo 0.2.0 in the same trial. "Before" is `a1157d89`, the package this fix replaces.

| At 135 BPM unless a line says other | Should be | Without the module | Before | `ab3909f7` |
| --- | --- | --- | --- | --- |
| Tape Echo on FX2, SYNC BEAT, 1/8, ATK 47 and REL 47 | 222.2 ms | 222.3 | 222.3 | 222.3 |
| The same, ATK 1 and REL 20 | 222.2 ms | 222.3 | 222.3 | 222.3 |
| The same, ATK 47, tempo turned to 120 BPM while playing | 250.0 ms | not run | **222.3** | 250.0 |
| TZ Flanger on FX1, SYNC 1/4, ATK 47: one sweep | 444.4 ms | 447.8 | **199.0** | 447.8 |
| TZ Flanger on FX2, SYNC 1/4, ATK 47, FILTER with DPTH on FX1: one sweep | 444.4 ms | 441.5 | **200.1** | 443.4 |

The echo is read by correlating each burst with what follows it. The sweep is a sine fitted to the distance between the flanger's
two taps, good to about 1 %. The tempo word read back from the track record was the project's in every take with
`ab3909f7` (3240, and 2880 at 120 BPM), and 32767 before.

**Track records and screens while playing**, FILTER on FX1, with DELAY, Tape Echo or TZ Flanger on FX2, and TZ Flanger with Tape Echo or a
second TZ Flanger, SYNC on and off: the times in the record are the ones on screen, within 0.6 %. ATK 1 reads 0.4m beside DELAY; beside a module's effect
it reads 3.6m with SYNC on and 4.1m with SYNC off, REL 1.9m and 2.1m, the FILTER's ATK 3.6m. ENVELOPE TIMES switched to
STOCK and back to FINE on its page while the pattern played: at STOCK, ATK 64 read 629m (SYNC on) and 707m (off) with stock's own value
and tempo word in the record, then the fine times came back. The Part and the pattern came back byte for byte.

Not tested with either package: the setting at STOCK through a power cycle, the fine times recorded again
as sound (their code is unchanged), other tempo-synced modules than these two.

## Unit, 22 December 2026: earlier packages

Octatrack MKII, by the author's agent over USB, on a development twin of base 0.8.6 (2b383411, from
RAM), empty banks, 135 BPM.

Packages of that day named here: the last was `a1157d89`. It differs from `52e2ac64` and `b74566ec` only in the box around a
locked value, which is now stock's own: the envelope code is the same, instruction for instruction (disassembly compared). `6b7423c6` has the same
envelope arithmetic but looked at the tracks in every frame, and `cc72f95a` has the same text code.

**The test procedure**, `npm run test:procedure -- improved-readouts` for 0.1.0-experimental, passed on `a1157d89`: steps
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
(54.1 to 54.3 %; 0.1 in two runs of an earlier package with the same code). `a1157d89` added 0.2 with one track playing
(32.2 to 32.4 %). In use, all eight tracks playing with AMP times and a FILTER envelope (`b74566ec`):
2.5 points (51.9 to 54.4 %), 1.3 of the CPU meter.

**Beside other modules**: a 15 s trial of `6b7423c6` on the released base 0.8.6 (e05aee5b) with 26 kept modules: no crash, stall,
freeze or skipped track; rolled back to the 26. Its screens were not read there: that base takes no remote keys.

**Kept, and a power cycle**: `b74566ec` was kept on the card of the released base 0.8.6 (e05aee5b) beside the 26 modules after a
clean 20 s trial. After a power cycle all 27 modules were there, and the author saw ATK read a time. `52e2ac64` then
replaced it the same way, and 27 modules were there after another power cycle. `a1157d89` took its place last:
after one more power cycle the author saw one box size on every knob, and all 27 modules were there.

**By a person**: the author tried the first package (the texts, with stock's envelope times) by hand on 22 December beside the
26 modules: "It looks good". With `b74566ec` and `52e2ac64` kept they asked for one box size on every knob, which `a1157d89`
and later packages have. Nobody has judged the new envelope times by ear yet.

Not tested with any package: removing it again after a Keep, FILTER ATK as sound, HOLD with SYNC off as sound, an MKI.
