# FM Synth 0.1.8 experimental

## On a unit: an MKI on base 0.8.13, 31 December 2026

Package `2c3c51bf3642195d001f37c9b73f6f450760f34661ea521c804b60ffe2b711b9` on an Octatrack MKI, OS 1.40C, base 0.8.13 (identity `027aa40c`) flashed from the card.
The package was installed with `npm run device -- install` and kept on the card. For the ten checks a development build of the same base (identity `803d71e5`) was started from RAM,
because the released one takes no key presses over USB. FM Synth and Mute Modes 0.2.5 were on trial there and nothing else.

A new project: T1 is FM SYNTH with VOIC 1 and trigs on 3, 7, 11 and 15, T3 is FM SYNTH with VOIC 4 and a chord on step 1, SCALE C LYDIAN, 120 BPM. A script pressed the keys over USB, sent the MIDI notes,
recorded MAIN over USB and measured the recordings. The crossfader was moved by hand. In all recordings no render was left out, and the longest frame read 66 to 82 %.

| Check | Result |
| --- | --- |
| Trigs, CHROMATIC keys and MIDI notes on T1 and T3 | all sound, within 20 cents of their notes. The first chord and the second are both C D E G |
| METRONOME on, HOLD INF, REL 40, a chord on T3 on step 1 of each bar for 16 s, then STOP | the chord keeps its level through 32 beats and ends with STOP. USB takes MAIN before stock adds the click, so the beats were read from the click's word (`0x46c80350`) while the pattern played |
| LFO 1 on REL, DEP 60 | the notes last 190 to 470 ms (470 is as long as the trigs let them); 195 to 205 ms without the LFO |
| REL 100 in SCENE A and 10 in SCENE B, the crossfader moved over while the pattern plays | the chord sounds for more than 1.7 s at A and 320 to 330 ms at B |
| VOIC 4 in SCENE A and 1 in B; another CHRD in SCENE B, the crossfader at each end | C D E G and C; C D E G and C E G C |
| Mute Modes DT-T and OTFX-T: T1 muted while its note sounds, then trigs, CHROMATIC keys and a MIDI note on it | the note rings out and nothing else sounds (1.4 % of a note's level or less). The first trig after the unmute has the level from before |
| The first chord after 90 and 160 BPM were set while stopped | 345 ms, then 350; 210 ms, then 212 |
| HOLD 40: a trig while the pattern plays, a CHROMATIC key held 1.3 s after STOP | 440 and 435 ms |
| LFO 1 on PTCH, DEP 10 | 2.0 semitones each way |
| STOP, STOP twice, PLAY as a pause, with HOLD INF notes on both tracks | silent 0.7 s after each |

**Clicks.** The recordings have them only where a note starts over one that still sounds, 15 to 32 dB under the take's level: T1 with REL modulated by the LFO, with REL 76, and with HOLD notes that reach the next trig. That is what #2958 describes. That is the cold start of #2958, which the package named here still asked for at every START; 0.1.7 does too, in ot_emu. It is cured since: see below.

**After a power off and on** the released base brought FM Synth and the project back, both tracks still FM SYNTH. With 90 BPM set before the first PLAY, the first chord was as short as the second and had the same notes, by ear.

**With the click of #2958 cured, 1 January 2027.** Package `f8f82d0189764455d9ac2676cb7723202a3639d3528201feb77c2b18fabecf8f` on the same unit, base, project and script. It differs from the one above in the answer of `fm_start` alone (next section).
All checks of the table ran again but the two with scenes, with the same results. The recordings were searched for clicks with nothing left out:

| Recording | `2c3c51bf` | `f8f82d01` |
| --- | --- | --- |
| LFO 1 on REL, DEP 60 | 4 clicks | 0 |
| T1 with REL 76 and a chord on T3, a mute and an unmute, in DT-T and in OTFX-T | 4 each | 0 |
| LFO 1 on PTCH, HOLD INF | 7 | 0 |
| HOLD INF notes on both tracks, STOP, STOP twice, a pause | 4 | 0 |
| The five others | 0 | 0 |

No render was left out, and the longest frame read 73 to 80 %.

**Not run on this unit:** a third FM track, LFOs on track 8, a project saved with 0.1.7, another pattern scale, an external MIDI clock and a MIDI STOP, LEG POLY, LFOs on HOLD and ATK, OTFX-T with a delay in EFFECT 2 or with HOLD INF,
a full project's CPU reading, and a long run. No MKII was used.

## The click where a note starts over a sounding one (#2958), 31 December 2026

**From the emulator.** Package `f8f82d0189764455d9ac2676cb7723202a3639d3528201feb77c2b18fabecf8f` (32,688 bytes). It differs from `2c3c51bf` above in one place, the answer of `fm_start`.

**Cause.** At a cold start (0x100 in the START word) the DSP holds the last sample it played and fades it out under the new sound, about 130 samples long. That hides the cut where a sample ends. `fm_start` asked for it at
every START. An FM note that still sounds does not end there, its stream goes on, so the held sample came on top of it: right after the START the wave stood at twice its value (-677 where -343 belongs, for one), and what was added was gone after about 2 ms.
`fm_start` now answers 0 while a voice of FM Synth sounds on the track, as stock does for a sample that goes on where it was. With nothing of ours sounding it still asks for the cold start.

The same key presses at the same emulated times on `2c3c51bf` and on this package, base 0.8.12, by the stems of T1 (one voice) and T3 (a four-note chord). "Breaks" counts jumps of the wave of more than six times its usual second difference.

| Case | `2c3c51bf` | This package |
| --- | --- | --- |
| HOLD INF, a trig on every beat, 120 BPM | a break at every trig that starts over a sounding note, on both tracks | none |
| REL 90 with HOLD 20, so that tails reach the next trig; INDX 40 with DEC 40; a PTCH lock on each trig | the same | none |
| A CHROMATIC key over a trig's note, and over a held key while stopped | a break at each | none |
| VOIC 1, 4, 1 and 3 in turn, by locks, while it sounds | a break at each | none |
| STOP, STOP three times, a pause, and PLAY after each; nine seconds of HOLD INF | T3 breaks at its trigs | none, and every note after a PLAY is there |
| Notes that end before the next one starts | none | none, and every sample is the same |
| LFO 1 on PTCH in its three TRIG modes | restarts with the trig in TRIG mode | the same pitch at the same times |
| FILTER on FX1 with its envelope at full depth, both ways, on a bright tone | | the brightness 5, 60 and 300 ms after each trig is that of `2c3c51bf` within a few percent |
| T1 changes from FM to FLEX and back while it plays | | the sample starts as before, and FM comes back |
| Mute Modes 0.2.5, all four modes, one voice and a chord | | silent while muted, full level at the first trig after the unmute |

An independent run covered three FM tracks with a trig on every step at 137 BPM, INDX and FDBK up, VOIC and CHRD locks on every step, MIDI notes and keys in every LEG mode with GLIDE on and off, and a sample before and after FM on the same track. It found no break.

- A START the CPU guard puts off still clicks, as before: the renders it leaves out cut the sound themselves.
- FM on a track that another module's machine played in the pattern before: the FM note goes on where it stood, as in 0.1.7, and the cut of the other machine is not hidden. Two samples differ, by at most 27 where the peak is 371.
- `test_issues.py` has a test for the answer of `fm_start`. It fails on `2c3c51bf`.

## Five fixes, and bases 0.8.11 and 0.8.12, 24 to 26 December 2026

**From the emulator.** Everything in this section comes from the module's own ColdFire tests and from ot_emu on a
computer. Package `2c3c51bf3642195d001f37c9b73f6f450760f34661ea521c804b60ffe2b711b9` (32,664 bytes), OS 1.40C, MKII panel, on three Modwerk bases built from this repository:
0.8.12 (identity `369c74e1`, the published one), 0.8.11 (`6c6d1700`, published before it) and 0.8.10 (`0541c8f4`). The package was installed over the
emulated USB link, the machine picked on the panel, and the eight track stems recorded before the mix. "0.1.7" is the published package `843bae95` on the same base.

The readings below "On base 0.8.11" were first taken on base 0.8.10, on two builds of the same days: `f7d26dce` with the first four fixes,
and `8fc84028` with the metronome's and the LEG POLY fix. This package differs from `8fc84028` in two places, both for base 0.8.11: where in the frame the engine's
clock and masks run, and what a START does that comes late. On base 0.8.10 it was compared with `8fc84028` sample by sample:

- All eight stems, main and cue are the same in three FM tracks with locks, a scale, GLIDE and an LFO beside a FLEX track (four takes), and in two random projects of three FM tracks (five takes each).
- In a third random project they are the same in three takes and within 1 LSB in the fourth. In the fifth, where the crossfader moves, the stems of two FM tracks, main and cue differ from 0.8 s on, by up to 180 of 32,768. `8fc84028` with an idle loop as
  long as this package's extra code gives this package's output in all five, so what differs there is where in the frame the emulator moves the fader.
- In the sixteen metronome cases only the stems of T1 and T3 were kept. They are the same; in one case they start a sample apart.

### On base 0.8.12

26 December 2026, the same package. Base 0.8.12 opens the fourth FX2 delay block of a DSP core to module effects and starts one module effect a core in a frame. It changes nothing about notes, LFOs, scenes, voices or
the shared hooks, so only the main cases were run again. T1 and T3 are FM SYNTH; T8 is a sample track with its LFOs at rest unless a row says otherwise.

| Case | Result |
| --- | --- |
| Trigs, CHROMATIC keys and MIDI notes; with DEP 1 on T8's LFO 3, and with T8 as a third FM SYNTH | all sound. The clock counts 1,379 or 1,380 of 1,378 frames in half a second, and the masks and every note are those of 0.8.11 |
| SCALE C LYDIAN, VOIC 4, CHRD MI72 on C: the first chord after the pick, after PROJECT > RELOAD and after a restart | C D E G for 240 ms, as on every later pass |
| The first note after PLAY after a change of tempo, pattern scale or pattern, and after a power-on at 90 BPM | the lengths of 0.8.11, within 5 ms |
| The sixteen metronome and STOP cases, metronome on and off | the stems of T1 and T3 are the same samples with the metronome on and off, and every note ends |
| Keys and MIDI notes on a muted track in DT-T and OTFX-T, then the unmute: 45 cases | silent while muted; the first trig after the unmute plays its own pitch in all |
| A START the CPU guard holds back, then STOP, a pause, the key or the MIDI note let go; LEG POLY keys let go before the next trig | silent, or the note that is still held; the next trig lasts 145 to 150 ms |
| Pattern A02 with Part 2 and back, while playing; LFO AUTO CHANGE off and on | the stems of 0.8.11, to 1 LSB |
| Three FM tracks with locks, a scale and GLIDE beside a FLEX track, four takes, against the same package on 0.8.11 | the same notes at the same places. Two FM tracks and the FLEX track are within 1 LSB, the FM track with FDBK 30 and an LFO on INDX within 5 |
| 0.1.7 updated with the machine in use, SAVE PROJECT, a restart, 0.1.7 back | accepted; notes and chords as they should be after each step |

**Module effects that arrive while FM Synth plays.** T1 plays a trig on every beat and T3 holds a chord (HOLD INF) for 18 s. Pattern A02 brings a Part with a module effect on FX2 of T1 to T4, twice there and back.

| Effects | Result |
| --- | --- |
| Four Mini Verbs 0.3.1, MIX 0 | They start one a frame, in four frames in a row. T1 plays all 39 trigs, T3's chord sounds through and ends with STOP. The stems of T1, T3 and T8 and the main output are, sample for sample, those of the run without effects |
| The same on 0.8.11, where the fourth is refused | the stems of T1, T3 and T8 and the main output are those of 0.8.12, to 1 LSB |
| Four ECHO HALLs 0.1.0, REV 60, on 0.8.12 | They start one a frame. T1 plays all 39 trigs with the hall behind them. When the effect comes in under the sounding chord, its first echo starts with a hard edge, with three ECHO HALLs on 0.8.11 too |
| PROJECT > RELOAD of a project with four Mini Verbs while the pattern plays | Stock stops the sequencer for a load, on 0.8.11 too. The chord ends with it and nothing hangs. All four effects run after the load (three on 0.8.11), and PLAY sounds right the first time: the stems of 0.8.11, to 1 LSB |

### On base 0.8.11

**The clock and the masks.** Base 0.8.11 leaves out the depth read (`0x4000d03e`) of an LFO at rest: depth 0, a destination below 30, a TRIG mode other than HOLD and
one of the plain waves. Only track 1's LFO 3 comes in every frame. `8fc84028` worked out its clock and its masks on track 8's LFO 3. With that
LFO at rest, as in a new Part, they never ran there, and FM Synth was silent on every track: the clock counted 0 of 1,378 frames in half a second, trigs, CHROMATIC keys
and MIDI notes made no sound, and with DEP 1 on track 8's LFO 3 all of it played. 0.1.7 runs them on track 1's LFO 3 and plays, with the faults below.
They run now on the first call of the pass that needs them, whichever that is. A call's place, 8 x track + LFO, falls from call to call, so one that is not below the last begins a new frame.
The clock then counts every frame on both bases (1,380 of 1,378 in half a second), and the masks are there before any FM track's LFO 3 is read, which is what #590 needs.

**A START that comes late.** When a frame has no time for a track's render, base 0.8.10 lost a START in it. Base 0.8.11 brings it with the track's next render. With the guard's budget taken away
in the emulator for as long as a key or a trig lasted, and given back before, 4, 12 and 60 ms after a STOP or a pause:

| What came while the START was held back | 0.1.7 on 0.8.11 | This package on 0.8.11 |
| --- | --- | --- |
| STOP or a pause, 16 tries, HOLD INF | in 6 the note sounds after it, for 735 to 750 ms | silent in all |
| The key or the MIDI note let go, VOIC 1, HOLD INF, REL 40; the budget back 0.4 to 15 ms after its end | the note plays and hangs, the quieter the later it starts | silent, and the voice ends |
| The same, 29 ms and later | at most 9 of 32,768 at 29 ms, then silent, but the voice renders on | silent, and the voice ends |
| The same with REL 100, up to 60 ms after its end | the note plays near its full level and hangs | silent, and the voice ends |
| The key held on, or a second MIDI note held | it plays, about 20 ms after the budget is back, and ends with the key | the same |
| A slow attack (ATK 60 and 90), held back 15 ms | not run | the level rises as in a note that came in time |

What ended the hanging note on 0.1.7: STOP at once while the pattern played, stock's own voice kill 0.75 s after a STOP pressed while stopped, or the next trig. With HOLD 40 and REL 40 it was a burst of 45 to 60 ms after a PLAY and STOP, about 0.42 s before any PLAY, and more than 1.8 s at REL 100. With VOIC 4 it was a burst of 25 ms at most. This package is silent in all of them.

**The main cases again**, this package on base 0.8.11, by the stems. T1 and T3 are FM SYNTH; T8 is a sample track with its LFOs at rest unless a row says otherwise.

| Case | Result |
| --- | --- |
| SCALE C LYDIAN, VOIC 4, CHRD MI72 on C: the first chord after the pick, after PROJECT > RELOAD and after a restart, on T1 and T3; with T8 as a third FM SYNTH on T1, T3 and T8; with DEP 1 on T8's LFO 3 on T1 and T3 | C D E G for 240 ms (HOLD 28, 120 BPM), as on every later pass |
| The first note after PLAY, with the changes of tempo, scale and pattern in the table below | the lengths of base 0.8.10, within 5 ms |
| External MIDI clock, the three cases below | the same lengths |
| The clock goes away under HOLD INF notes: gaps of 60 and 90 ms, then for good | the notes sound through the gaps; when it is gone they end about 0.1 s later, where the base pauses, and the next START is right |
| LFO 1 on PTCH, DEP 10 and 127, T1 beside FLEX on T8 | ±2.0 and ±25.6 semitones; FLEX ±2.0 and ±12.8 |
| LFO 1 on REL, HOLD and ATK; scenes on REL, HOLD, ATK, VOIC and CHRD, eight places of the crossfader | as on 0.8.10; the same chords at the same places |
| Pattern A02 with Part 2 and back, while playing: other VOIC, CHRD, HOLD and PTCH on T1 and T3, T5 FLEX in Part 1 and FM SYNTH in Part 2; LFO AUTO CHANGE off and on | every note of the new Part, the first included, has its own pitch and length. On 0.1.7 T5's first chord has a wrong note (A D F, then A D E) |
| The sixteen metronome and STOP cases, metronome on and off; seven MIDI START, STOP and CONTINUE cases, both ways | the lengths of base 0.8.10; metronome on and off sample for sample the same |
| Muted in DT-T and OTFX-T, one voice and a chord, REL 90; HOLD INF and STOP while muted | silent as on 0.8.10, full level after the unmute |
| Keys and MIDI notes on a muted track, then the unmute: 45 cases, and the LEG MONO and POLY cases | the first trig plays its own pitch in all |
| LEG POLY keys and MIDI notes let go before the next trig | 145 to 150 ms each time |
| CX OSC 0.1.0 on T3 beside it | FM Synth's notes last to STOP; CX OSC's own still end on the beat |
| 0.1.7 updated with the machine in use, SAVE PROJECT, a restart, 0.1.7 back | accepted; notes, chords and tempo as they should be after each step |
| The repository's own `npm run device` commands on the emulated USB link: status, install, install of 0.1.7, install again, beside Mute Modes, Tuner and Euclid | status names base 6c6d1700; every install is tried for a second, saved to the card and read back; the other three modules, their settings and the machines on the tracks stay; HOLD INF lasts 0.5 s on 0.1.7 with the metronome on and to STOP on 0.1.8 |
| Live recording right after PLAY at 120 and 200 BPM, GLIDE | the HOLD locks, note lengths and slides of base 0.8.10, to 2 ms |

A Part's scenes, trig locks and LFO page reach the frame through new code on this base (rested scenes, skipped locks, the Part copy). Where nothing was fixed this package and 0.1.7 play the same there. Three FM tracks with locks on PTCH, VOIC, CHRD and the AMP page, a scale, GLIDE and a FLEX track: apart from the first note after each PLAY the stems differ by 1 LSB on at most 8 samples a take. Two random projects of three FM tracks (locks, LFOs, scenes on SRC and FX, MIDI notes and CCs, five takes each): in one, two FM tracks are identical throughout and the third differs by 1 LSB on at most 41 samples a take; in the other they differ by at most 3 LSB in the four takes with the crossfader at rest, and in the one where it moves by when the emulator lands a step of it.

### What was wrong, and what changed in `upstream/synth/poly.s`

| Report | Cause | Change |
| --- | --- | --- |
| #590, wrong first chord | CHRD's byte is LFO 3's depth to stock, and an unused LFO 3 points at PTCH. Up to 0.1.5 it was muted only while a note sounded, so the first note after each STOP started at another pitch and the chord was put on the scale from there. 0.1.6 muted it between notes too, but worked out which tracks are FM on track 1, which the LFO pass reaches last. So the first note of tracks 2 to 8 after a load or a machine pick was still wrong. | The masks are worked out on the pass's first call that reads them, before any FM track's LFO 3. |
| #710, first trig after PLAY holds | HOLD counts in steps, and a step's length is measured between step changes. The first change of a PLAY spanned the time the sequencer had been stopped, and STOP itself measured part of a step. | No step is measured across a stop or pause. Until a PLAY's first whole step, and while stopped, a step comes from stock's tempo word (`0x80001814`) and the pattern's scale. |
| #883, LFOs and scenes | The engine read ATK, HOLD, REL, VOIC and CHRD from the live lane, which has the trig locks but neither the scene morph nor the LFOs. A PTCH LFO's depth went through the synth's own semitone scale. | It reads the values the frame builder made for the renderer and the DSP. LFO 1 and 2 on PTCH get a fifth of their depth. |
| #777, muted trigs | The engine starts its note in its renderer, before stock reaches the voice bind where Mute Modes drops a muted trig. | A START asks the base's `ev_trig_muted` first. |
| #3213, the metronome cuts notes | `po_stop` sat on `0x4000b2c8` (the base's `ev_fm_transport_stop`), taken for the place where stock handles a STOP. The word cleared there, `0x46c80350`, is the metronome's click: with the metronome on, stock writes 3 on a bar's first beat and 1 on the others, and every beat dropped every gate. | The hook, the subscription and `po_stop` are gone. |
| A key let go takes a later note, found while testing #777, older than 0.1.8 | With LEG at POLY a key pressed over a held one posts no START, only a hand-over for the sounding chord. With no chord sounding, because a mute dropped the first note or its HOLD had ended, the hand-over stayed behind and took the next note if that had the pitch of the last one: a panel key's rang on, a MIDI note's ended at once. | The frame drops a hand-over whose key is no longer held. |

The report in #590 names its notes: SCALE C LYDIAN, a G chord on MI72, F# A# C D# on the first pass and G A C D on the
later ones. The ColdFire test gives exactly those four notes on 0.1.7's engine with LFO 3 six semitones off at the
first START, and G A C D on every pass on 0.1.8's.

### Note lengths after PLAY and STOP, 0.1.7 beside 0.1.8

One trig on step 1 of T1 (VOIC 4, a chord) and T3 (VOIC 1), HOLD 28, REL 10, a scale on. The length of each note comes from its
stem, in milliseconds, T1 and T3 within 5 ms of each other. "Later" is the same trig on the next passes of the same PLAY.

| Case | 0.1.7, first / later | 0.1.8, first / later |
| --- | --- | --- |
| 120 BPM, STOP for three seconds, PLAY | 2,245 / 240 | 240 / 240 |
| 90 BPM set before the first PLAY after a power-on (T1) | 240 / 320 | 320 / 320 |
| Ten seconds stopped at 90 BPM, PLAY | 2,990 / 320 | 320 / 320 |
| 160 BPM set while stopped, PLAY | 1,685 / 185 | 180 / 180 |
| A key in SLOTS trig mode held 0.6 s after that STOP | 140 | 180 |
| CHROMATIC keys at HOLD 40 after 90 and then 160 BPM were set while stopped (541 and 305 wanted) | 408 and 408 | 544 and 305 |
| MIDI notes after that STOP, T1 and T3 | 150 and 140 | 185 and 200 |
| 120 BPM, pattern scale 2X set while stopped, PLAY | 1,125 / 125 | 125 / 125 |
| The same with 1/2X | 795 / 475 | 475 / 475 |
| PER TRACK, the master at 2X | 795 / 125 | 120 / 125 |
| Pattern A02 at 1/2X picked while stopped: a key, then PLAY | 220, then 4,485 / 475 | 475, then 475 / 475 |
| Pattern P16 with its own tempo of 75 BPM, the project at 120 | 1,985 / 380 | 385 / 380 |
| Pattern P15 at 1/2X with its own 180 BPM, picked while stopped | 830 / 165 | 165 / 160 to 165 |

A tempo change while the pattern plays reaches HOLD one step later, on both versions. So does a pattern change while playing: the
first note of a pattern with another scale or tempo still takes the old pattern's step (75 BPM at 1X to 180 BPM at 1/2X: 385 ms, then 320).

Another older limit, also on both: the ticks a step the clock keeps only grow. After a pattern at 1/2X has played, keys recorded live at 1X get
HOLD locks that are too short (14 and 14 instead of 22 and 25 for two 200 ms keys at 120 BPM).

**On an external MIDI clock** (CLOCK RECV and TRANSP RECV on in the project, clock, START and STOP bytes into the emulated MIDI IN), the same trigs:

| Case | 0.1.7, first / later | 0.1.8, first / later |
| --- | --- | --- |
| Clock at 90 BPM while stopped, project at 120, START | 240 / 320; the second START 1,315 / 320 | 320 / 320 |
| Clock at 150 BPM while stopped, START | 1,800 / 195; the second START 790 / 195 | 195 / 195 |
| No clock for three seconds, then START and clock at 90 BPM | 3,000 / 325 | 195 / 320 |

In the last case nothing on the unit knows the new tempo when START arrives, so the first note takes the one the Octatrack
still shows. A sender that keeps its clock running while stopped avoids it.

### The metronome and every kind of stop

**Why no stop needs the hook.** OS 1.40C has five instructions that write a value other than 0 to `0x46c80350`, all in the
sequencer's PLAY and beat code and all behind a test of the METRONOME switch (`0x80000060`). None is on a STOP path. So with
the metronome off the hook never ran at all: the word was cleared 0 times in sixteen runs with the metronome off, and once a beat with it on.
STOP, a pause and a MIDI STOP end the notes where they have since 0.1.7, at the change of stock's transport word
(`fm_frame`), and stock's own voice kill follows.

How long a note sounds on base 0.8.10, in milliseconds, T1 (VOIC 1) and T3 (VOIC 4 with a chord), ATK 0, 120 BPM. METRONOME was switched on in
PROJECT > CONTROL. "Before" is `f7d26dce`, "Now" `8fc84028`; 0.1.7 has the same hook and cuts the first two notes at 510 and 260 ms as well. The runs make the same key presses at the same emulated times.

| Case | Before, metronome on | Now, metronome on | Before, metronome off |
| --- | --- | --- | --- |
| One trig on step 1, HOLD INF, REL 64, STOP after 1.9 s | 510 and 505 | 1,910 and 1,910 | 1,910 and 1,910 |
| One trig on step 3, HOLD 32, REL 64 | 260 and 260 | 430 and 445 | 430 and 445 |
| One trig on step 1, HOLD and REL INF, STOP after 1.9 s | 510 and 505 | 1,910 and 1,910 | 1,910 and 1,910 |
| HOLD INF, REL 100: STOP twice after 0.8 s | 510 and 505 | 810 and 810 | 810 and 810 |
| PLAY again after 0.8 s, a pause | 510 and 505 | 810 and 810 | 810 and 810 |
| The same, then PLAY and STOP | 510 and 505 | 810 and 810 | 810 and 810 |
| STOP and PLAY at once, STOP 0.75 s later: the second note | 505 and 505 | 745 and 745 | 745 and 745 |
| Into an empty pattern while playing, STOP after 3.2 s | 510 and 505 | 3,175 and 3,175 | 3,175 and 3,175 |
| A CHROMATIC key on T3 held 1.6 s over the clicks, let go, STOP | 265 | 2,255 | 2,255 |
| A key held over a STOP | 265 | 730 | 730 |
| A key held while stopped, then PLAY and STOP under it | 525 | 1,770 | 1,770 |
| REL INF: a key held 0.3 s, let go, STOP 0.9 s later | 265 | 1,250 | 1,250 |
| A key held while stopped, STOP under it | 1,275 | 1,275 | 1,275 |

In all sixteen runs both stems of `8fc84028` with the metronome on are those of `f7d26dce` with it off, sample for sample, and this package's are those of `8fc84028`. Every run ends with no voice
on and no track in the render route, but for a key let go while stopped: its REL 100
tail was still fading when the recording ended.

- **From a MIDI clock**: MIDI START then STOP, STOP then CONTINUE, a second START while playing, the STOP key, and MIDI STOP
  then the STOP key.
  HOLD INF notes sound through every beat and end at the stop. The stems with the metronome on and off are the same, sample for sample.
- **STOP beside a trig and beside a beat**: trigs on every step at 300 BPM and 2X (69 frames a step), metronome on, STOP one
  frame later each time, 76 frames in a row and then 20 around a trig on a beat. The STOP came either before the trig, which
  then did not play, or a frame or more after it. The notes were silent within 7 ms of STOP each time.
- **Live recording with PREROLL 1**: a key held 1.2 s through the count-in sounds until it is let go, STOP under a held key in the count-in ends it (stock's voice kill, about 0.75 s
  after STOP, as with any key held while stopped), and a key held 1.3 s while recording sounds through the clicks.

The 76 STOP steps and the LEG OFF cases of notes played while muted, below, ran on `9353fba9`, a build without the LEG POLY change. In its sixteen
runs with the metronome on the stems of T1 and T3 are this package's, sample for sample.

### The other readings, 0.1.7 beside 0.1.8

| Case | 0.1.7 | 0.1.8 |
| --- | --- | --- |
| T3, SCALE C LYDIAN, VOIC 4, CHRD MI72 on C, first note after the pick | C D# F G#, then C D E G | C D E G each time |
| LFO 1, square, on PTCH, DEP 10 | ±10.0 semitones | ±2.0, as the FLEX track beside it |
| The same at DEP 127 | ±64 | ±25.6; FLEX stops at ±12.8 |
| LFO 1, square, on HOLD 10, DEP 60 | no effect | the note grows from 32 ms to 0.5 s, where the next trig cuts it |
| Scene A locks HOLD 40, crossfader on A (knob 10) | no effect | the note grows from 32 to 404 ms; on B it is 32 ms |
| Scene A locks VOIC 4 and CHRD MI72, crossfader from B to A (knobs VOIC 1, CHRD MIN) | mono throughout | 1, 2, 3 and 4 voices, and the chord shapes in between |
| LFO 1 on SPD3 (VOIC 2, DEP 2) | always 2 voices | 1, 2, 3 or 4 voices, each note its own |

Mute Modes 0.2.5 installed beside it, T1 muted 0.7 s after PLAY, trigs on 1, 5, 9 and 13. Peak of T1's stem in each
quarter second after the mute (full level is about 370 for one voice):

| REL 90, so notes overlap | 0.1.7 | 0.1.8 |
| --- | --- | --- |
| DT-T, VOIC 1 | 374, 373, 375, 373, 376, 374, … | 266, 154, 91, 54, 34, 23, 15, 8, 1 |
| OTFX-T, VOIC 1 | 374, 373, 375, 373, 376, 374, … | 223, 1, 1, … |
| DT-T, VOIC 4 with a chord | 687, 701, 536, 545, … | 397, 296, 127, 76, 59, 41, 19, 1 |
| OTFX-T, VOIC 4 with a chord | 687, 701, 536, 545, … | 205, 1, 1, … |

With notes too short to overlap it depended on the moment of the mute. Muted between two notes, 0.1.7 was silent: since 0.1.6 a finished
note ends the DSP voice, and Mute Modes keeps a muted trig from starting it again. Muted while a note sounded (OTFX-T,
HOLD 20, REL 20), 0.1.7 played every later muted trig at full level. 0.1.8 is silent in both cases. After the
unmute the next trig plays at full level in every mode.

**MIDI notes and CHROMATIC keys on a muted track**, DT-T and OTFX-T, VOIC 1 with LEG OFF and MONO, VOIC 4 with LEG OFF and POLY:
silent, and nothing sounds after the unmute. In DT-T also VOIC 3 with LEG POLY, a note held into the mute, and one pressed while muted and held
over the unmute: nothing hangs or sounds late. With LEG MONO or POLY that last key also keeps the next overlapping note silent until every key is up; 0.1.7 does the same.

**A note already sounding at the mute** plays on to the end of its HOLD. Then it fades with REL in DT-T, and within
about 80 ms in OTFX-T, where Mute Modes asks stock for a note-off and stock shortens REL. A FLEX note is cut at once
in OTFX-T (#777, 8 November 2026). With HOLD at INF an FM note sounds until STOP, which ends it in about 10 ms, or until the next trig after the
unmute. `ev_trig_muted` says only that new trigs are dropped, so this needs a change to the base's hook.
Once its last note has ended, a muted track leaves the render route. Mute Modes drops the voice kill a finished note asks
for, so on 0.1.7 the track stayed routed, silent, until the unmute.

### What stays as it was

Three FM tracks (one, two and four voices, a scale on and off, GLIDE on, trig locks on PTCH, VOIC, CHRD, ATK, HOLD and
REL, an LFO on INDX) and a FLEX track, 5 s each, no scene, no LFO on PTCH: apart from the first note after each PLAY,
which the two fixes change, the stems of 0.1.7 and 0.1.8 are the same but for at most 7 samples a take, by 1 LSB.
CHROMATIC keys with HOLD at INF (one and four voices, a chord, never played, playing and after STOP) are identical.

### Update, save and restart, in ot_emu

0.1.7 kept over USB, FM SYNTH picked on T1 and T3, VOIC 4, CHRD MI72 on G, SCALE C LYDIAN. T3's chord
was F# A B D# instead of G A C D, and from the second PLAY on the first note rang into the next trig. 0.1.8 then replaced 0.1.7 with
those tracks in use: accepted, and the next PLAY gave G A C D for 240 ms on both tracks. The tempo was set to 90 BPM and the
project saved with SAVE PROJECT. After a restart with the card and the battery RAM the base brought 0.1.8 back, both tracks were
still FM SYNTH, and the first PLAY gave G A C D for 320 ms on both, as the later passes. 0.1.7 can be installed over it again.

### Cost

Instructions of FM Synth's own code in one audio frame: the LFO reads the base delivers, the masks and the render calls of one track, stock
calls stubbed (`test_issues.py`'s model). Base 0.8.10 delivers all 24 reads; 0.8.11 those of the LFOs in use and track 1's LFO 3.

| | 0.1.7, 0.8.10 | 0.1.8, 0.8.10 | 0.1.7, 0.8.11 | 0.1.8, 0.8.11 |
| --- | ---: | ---: | ---: | ---: |
| No FM track plays | 243 | 325 | 49 | 57 |
| The same, LFO 1 on PTCH on seven sample tracks | 243 | 451 | 91 | 239 |
| VOIC 1 sounding | 1,257 | 1,342 | 1,064 | 1,075 |
| VOIC 4, a chord sounding | 3,760 | 3,845 | 3,580 | 3,597 |
| VOIC 4, a chord, HOLD 20, the frame of a trig | 5,295 | 5,451 | 5,115 | 5,203 |
| The same, the first trig after PLAY | 5,283 | 5,554 | 5,103 | 5,306 |

An estimate, at 266 MHz and two to three clocks an instruction: on base 0.8.11 about a tenth of a microsecond more in a 363 µs frame, and up to 2 µs once, in the last row;
on 0.8.10 under a microsecond. No unit has timed it: the CPU price (12), the curve in `evidence/frame-cost.json` and
`evidence/performance.json` are 0.1.7's. The base's own table has a newer reading of 0.1.7, taken for 0.8.11 on the owner's MKII (25 December 2026).

### Tests

From the module folder, with Unicorn 2.1.4 and m68k-elf binutils: `python3 -B -m unittest test_issues test_envelope
test_silence test_in_use`. The fifteen tests in `test_issues.py` put stock's LFO pass and the scene and LFO sums around the
engine. Each runs twice: with all 24 calls of the pass, and without those of the LFOs at rest, as base 0.8.11 delivers them. On `8fc84028` all fifteen fail without the resting calls, which is
the silence above; with all calls only the late START's does. One test counts: through twenty patterns of LFOs in use, one frame after the other, the clock and the masks run
once in every frame. On 0.1.7 fourteen fail, both ways; the last plays a LEG POLY hand-over, which must not change. It reads which key owns the
voices, lets the first key go, which must not end the chord, and then the second, which must. On an engine built to never hand over it
fails for keys and MIDI notes, with and without a chord. Two also fail on `f7d26dce`: the metronome's (#3213), which calls
whatever the port subscribes to `ev_fm_transport_stop` on each beat and compares the samples with a run without beats, and the one for a hand-over left behind. `test_envelope.py`'s STOP cases now go through the transport word and the voice kill, not the hook. The rig in `test_silence.py` now writes the packer's record and the DSP voice
record as the frame builder does, because the engine reads them, and its comparison no longer stops on a call that
neither build renders. The changed rig passes on 0.1.7's engine too.

### Test procedure, 25 December 2026

`npm run test:procedure -- synth --package public/octatrack-modules/synth/0.1.8-experimental.mwrm --no-unit --no-emulator`
on revision `5a68f7f72`, package `2c3c51bf`: step 1 (software checks), step 2 (beside every other module: 88 modules,
3,828 pairs), step 3 (the build named) and step 4 (DSP cost model) passed. Steps 6 to 12 need a unit and were not run.
Step 1 passed in a scratch copy with a stand-in for the owner's approval and with 0.1.7's cost curve relabelled, neither
of which is in this release: it stops without them, and both are still to come. After `5a68f7f72` only texts and the card packages' source stamp changed; the package is the same.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| The first note after the pick, after a load and after a restart | The masks moved to another call of the LFO pass | ot_emu, T1 and T3; on 0.8.11 also T8 | pass |
| An LFO at rest on base 0.8.11, track 8's or any other; FM Synth on track 8; track 8's LFO 3 in use, and back at rest under a note | The base no longer calls the engine for it | ot_emu on 0.8.10 and 0.8.11, ColdFire tests with both kinds of pass | pass |
| A START the CPU guard holds back, then STOP, a pause, the key or the MIDI note let go | Base 0.8.11 brings the START later | ot_emu with the guard's budget set to 0 for a while, ColdFire tests | pass |
| STOP, pause, PLAY again; keys and MIDI notes after STOP | The step clock no longer measures there | ot_emu, ColdFire tests | pass |
| Another tempo, pattern scale, PER TRACK or pattern while stopped, a pattern's own tempo; the first note after a power-on at 90 BPM | The first step's length now comes from stock's tempo and the pattern | ot_emu, ColdFire tests | pass |
| External MIDI clock, START and STOP | The same, with the tempo built from the clock | ot_emu | pass; see the limit above |
| Trig locks on VOIC, CHRD and the AMP page | They are read from another place | ot_emu, stems against 0.1.7 | pass |
| Scenes at both ends and between, LFO at full depth | The values now carry fractions and reach their limits | ot_emu, ColdFire tests | pass |
| A muted trig on a sounding, a releasing and a silent track; STOP while muted | A dropped START must leave the note alone | ot_emu with Mute Modes 0.2.5, ColdFire tests | pass |
| MIDI notes and CHROMATIC keys on a muted track, LEG OFF, MONO and POLY, held into the mute and over the unmute | Both reach the engine another way than a trig | ot_emu with Mute Modes 0.2.5 | pass |
| No mute module installed | The base's entry answers 0 | every other run above | pass |
| Update with the machine in use, project save, restart | New code under a live voice and a saved Part | ot_emu | pass; also from 0.1.7 with the metronome on, and back |
| STOP once and twice, a pause, PLAY again, a pattern change, MIDI STOP, CONTINUE and a second START, PREROLL, with the metronome on | A stop could have needed the hook | ot_emu, ColdFire tests | pass, table above |
| STOP a frame before and after a trig, and a trig on a beat | The hook used to end such a note too | ot_emu, STOP moved one frame at a time over a whole step; ColdFire tests | pass |
| Keys and MIDI notes played while muted, then the first trig after the unmute | The dropped notes could have waited for it | ot_emu with Mute Modes 0.2.5, ColdFire tests | pass: 81 cases, one voice, four and a chord, LEG OFF, MONO and POLY, notes let go before the unmute or held over it: the first trig that plays has its own pitch. While a key of the track is down stock plays none of its trigs, on FLEX too |
| A LEG POLY hand-over whose key is up, down, or on a chord that still sounds | It is now dropped when the key is up | ColdFire tests, ot_emu | pass. A key at C4 held past its HOLD, another over it, both let go, then trigs at C4: the first trig lasts 145 ms like the others. Before, it lasted 650 ms, into the next trig; with MIDI notes it lasted 10 ms |
| CX OSC beside it, which has the same hook | The base calls each subscriber of the event | ot_emu | pass: FM Synth's note lasts to STOP. CX OSC 0.1.0's own notes still end on the beat |
| Removal while a Part names the machine; the module pool nearly full | Not changed here, the package grew by 396 bytes | not run | not run: nothing in this change touches them |

### Not tested

- On a unit: what the end of "On a unit" above lists, the CPU price of this version, a real keyboard, and a MIDI clock on DIN or USB.
- A MIDI START whose sender changed the tempo while it sent no clock: the first step then takes the tempo the Octatrack still shows.
- Pattern Mute, the other module that answers `ev_trig_muted`.
- LFOs on RATO, FINE, FDBK and DEC. A Part reload on this version.

# FM Synth 0.1.7 experimental

## Render and AMP revision, 19 December 2026

### Agent test on the owner's Octatrack MKII

OS 1.40C, Modwerk 0.8.8 development twin `0710d272` in RAM, T1 of C02, Part 1, 134 BPM, trigs on
steps 1, 4 and 13. The 32,268-byte release candidate was
`843bae95d77c04f15220e06cc4e394fe5647cd1c42bc55d5085c0489b62a865e`. Rebuilding without the OS file gave
the same package. All tests were temporary. These are agent readings. There is no developer listening sign-off.

A first pick wrote AMP 4/32/64 to the working Part and live controls. With ATK 4, HOLD INF and REL INF,
FM Synth alone measured 54.20 and 54.36% CPU in two mono plays, then 46.60 and 46.66% after one STOP.
VOIC 4, CHRD 8 measured 59.68%, then 46.58%. Before the first note it was 50.33%. The T1 peak
after STOP was 0.0% each time. PLAY again to pause gave transport state 2, frame interrupt 33.3%,
T1 0.0%. The skipped count was 2 at entry and exit. The longest observed frame was 80.6%.
The initial pick left some SRC values in the live controls from FLEX, including FINE 127 instead of 64.
The Part already had the right values. This run measures the initial state, not the matched sound below.

### Matched playback and attacks

After a restart, two back-to-back RAM tests on the same development base compared the preceding
0.1.7 candidate `11a3f7ad` with `843bae95`. The latter test started at a lower idle CPU than the
first session above. Compare builds within this pair only. Each test included the same temporary
MAIN recorder (`66a3de1b`). No USB audio stream was open. The recorder copied the first 32,768
stereo samples from the output buffer at 44.1 kHz on each PLAY into its own RAM. No DSP changes.
The separate load windows each covered ten CPU readings 600 ms apart, with the recorder idle after
the first 0.743 s. Frame interrupt means and T1 maxima come from the base's guard counters.

All six SRC encoders were moved and returned to their targets. The Part and live controls were
checked before starting and the live values read back during playback. Raw SRC 64/12/32/64/0/40,
AMP 4/127/127, VOIC 32 for mono or 4 with CHRD 8. STOP was pressed once before each stopped reading.

| Sound | CPU before | CPU revised | Frame interrupt before / revised | T1 peak before / revised |
| --- | ---: | ---: | ---: | ---: |
| Idle after audition | 40.37% | 40.53% | 27.4 / 27.3% | 0.0 / 0.0% |
| Mono | 48.49% | 47.23% | 34.4 / 33.1% | 14.1 / 12.7% |
| Stopped after mono | 40.67% | 40.52% | 27.6 / 27.3% | 5.8 / 0.0% |
| Four voices | 53.72% | 52.47% | 41.0 / 38.8% | 32.7 / 24.4% |
| Stopped after four voices | 40.56% | 40.49% | 27.8 / 27.3% | 19.2 / 0.0% |

These are window readings. The revision peaked at 50.1% on T1 in the separate chord start window.
Neither test logged a new skip, late-entry wait, crash, freeze or stall. No worst-case claim.
On three C2 starts per build (SRC 40/0/40/64/0/40, AMP 0/127/127), the first 2,048 samples had
14.0 dB less energy at 500 Hz to 5 kHz in both channels with the revision. The same analysis as
below used the unedited MAIN data. The default C4 patch showed no such reduction. The last 100 ms
of the first bass take after a single STOP were about −102 dBFS, previously −42 dBFS. The comparison
covers these settings and does not establish that all attack clicks are gone.

Opening the USB Audio 0.4.3 MAIN + CUE stream on C02 made the base display USB AUDIO STREAM and
mute FM SYNTH. Those recordings held only noise. The owner power-cycled during that trial. At the
next RAM boot the working Part still carried the temporary pick. The saved Part and pattern matched
the original bytes. Reloading the Part restored both copies. Each subsequent trial reloaded the
Part before rollback and verified the original working and saved Part, pattern, cost table and empty
twin inventory. The return boot of 0.8.8 `577e1747` restored the original inventory of 20 live modules.
No flash, Keep, project save or card sync. Earlier cost records in evidence/ describe previous builds
of 0.1.7, not measurements or approval of this revision. The price byte remains 12.

### Agent tests

Run `python3 -B test_envelope.py` and `python3 -B test_in_use.py` from the module with Unicorn and m68k-elf-binutils.
All nine envelope and six in-use cases passed. The harness executes the assembled ColdFire code, including the USB
stop callback, with stock calls stubbed and a synthetic pitch table. Samples are taken before DSP, mixer and effects.

| Case | Observation |
| --- | --- |
| HOLD INF, VOIC 1–4, REL 124 | Leaving play for state 0 or 2 without a separate all-off released all gates. At full level the last block was silent after 17–19 frames (6.2–6.9 ms at 44.1 kHz). |
| Stop during attack, long release, repeated all-off | REL 0, 64, 126 and 127 all reached silence. A start in the all-off frame matched a fresh note. |
| Live audition while stopped, then PLAY | The new note sustained. No repeated stop on idle frames. |
| Finite HOLD and ordinary note-off | The timer counted from START and rearmed on retrigger. REL 127 stepped down slowly until the live REL changed. |
| Fast bass attack and retriggers | At C2 the shortest attack took 43 frames instead of 16. At C4 it stayed at 16. A sustained pure carrier and 16 retriggers at all possible split positions matched sample for sample. |
| Chords, changing voice count, feedback, pitch cache | A poisoned output buffer was fully overwritten in both channels without running past the block. The cache distinguished fractional pitches, including collisions. Silent chords left the render route. |

A/B against `b26569904` with the same harness. Median module instructions over the last 20 of 128 frames on T2,
HOLD INF, ATK 0, raw SRC 64/12/32/64/0/40, CHRD 8 for four voices. Counts include the module's frame and render
paths. Cache misses, bus timing and the DSP are outside this model.

| Sustained sound | Before | Revised build |
| --- | ---: | ---: |
| Mono | 1,398 | 1,035 |
| VOIC 4 | 4,223 | 3,538 |

The last 640 samples matched in 18 comparisons covering one through four voices, feedback, split starts and three
pitches. On one bass patch (PTCH 40, RATO 0, INDX 40, FINE 64, FDBK 0, DEC 40, ATK 0), energy from 500 Hz to 5 kHz
fell 13.9 dB over the first 2,048 samples (second half tapered with a half Hann, 8,192-point FFT). At PTCH 64
the same measure was unchanged. This measures a particular onset. See the MKII runs above for the separate MAIN comparison.

The original `test_silence.py` comparison dereferences `None` if both builds skip a block before the first note.
It fails on both revisions. A separate local comparison that requires both sides to skip in that case passed all
four cases. The original test is unchanged. The source identity, FM relocation and machine event suites passed.

### Package checks and remaining work

- A timed 12-second RAM transfer test in ot_emu on twin `04ff9c35` passed and rolled back. No crash, stall,
  freeze or skipped track was logged. This checked the loader with the DSP disabled.
- A separate scripted emulator run completed 12 Part switches and restored the starting inventory. It failed the T1
  sweep because DSP frames stood still, and the self-test did not answer. With DSP lockstep the USB handshake timed
  out before transfer on twins `04ff9c35` and `ebc51e3d`. Full-system playback remains unverified.
- On the 0.8.8 twin in ot_emu the recorder and synth each loaded and rolled back separately.
  The emulator refused test-set even with the synth alone. The hardware accepted the timed pair.

### Test procedure for 0.1.7-experimental on 20 December 2026

The first automated run stopped at software qualification. The owner then approved the five exceptions
for package `843bae95` (native source `422576ba`) on 20 December. On revision `a623a089b530` with that
approval applied, `npm run test:procedure -- synth --package public/octatrack-modules/synth/0.1.7-experimental.mwrm --no-unit --no-emulator`
passed software checks, compatibility, package identification and the DSP cost model (steps 1–4).
This rerun skipped the emulator and unit steps. The separate MKII trials above used the same package.
Full chip timing, memory bounds, wire-rate MIDI, soak, fresh UI captures, the standard cost curve on this
build and persistence across a Keep remain open. The earlier medium-pattern curve exceeded the release limit.

## Earlier 0.1.7 builds, before the render revision

0.1.7 is the follow-up to [#2030](https://github.com/repeat98/modwerk/issues/2030): once an FM track had played a note,
0.1.5 and 0.1.6 kept it routed to `sy_render` for good, and the track kept its cost while silent and while stopped. The
change was first built as a 0.1.6 draft on the detour form (package `c2c51144`, 6 December 2026); main then released
0.1.6 as the subscribing form for base 0.8.6, so the same source change became the initial 0.1.7 draft. The 0.1.7 package
`f3e9afa2` ran on a unit on 19 December 2026 (below); the test procedure's scripted pass read its price there the same day. Changed under the owner's waiver of 22 November 2026; the engine and its credit
stay Tim Hastie's.

What changed (`upstream/synth/poly.s`): `fm_frame` routes an FM track only while a voice of ours is on it or starts on
it; the slot copy gives a silent FM track stock's silent supplier (its last trig leaves the FLEX renderer bound, and
that renders every frame); a released mono voice at silence, with no paraphonic voice fading under it, ends through the
stock voice kill; LFO 3's depth stays muted on an FM track between its notes. Paraphonic voices (VOIC 2 to 4) are not
ended at silence, and a note with HOLD at INF and no note-off still sounds and costs.

## Earlier envelope repair, 19 December 2026

Folded into 0.1.7 at the owner's request, after the unit readings below (taken on `f3e9afa2`). An audio track has no
trig length, so AMP HOLD is the note's gate, and stock's defaults HOLD INF and REL INF made an FM note never end: with
the engine's REL INF a released voice sustained until stolen, so a playing pattern never reached the silent saving.

- The first pick of FM SYNTH on a track (`machine.s` `.sw_seed`, the same place and the same two Part copies as the SRC
  defaults: the working Part and its battery-RAM shadow) also writes AMP ATK 4, HOLD 32 and REL 64 at Part + 0x120 +
  24 t, and the same bytes into the live lane (`0x80000810 + 72 t + 12`), its value words (`0x80000a50 + 64 t + 24`)
  and its slew counter, as `docs/module-guides/machines.md` asks for values set outside the editor. Reselection keeps
  them. The offsets: the Part's LFO page at 0x11a + 24 t, then AMP (`poly.s` `LFO_PAGE_OFF`, `bounce.c` `P_PAGES`,
  CX OSC's `PAGE1_OFF` and its AMP seed, Vector's VOL read at 0x123 + 24 t).
- Over USB the base does the pick (`machine_registry.c` `mw_assign`) and writes only the SRC defaults, so the AMP seed
  also runs from FM Synth's own pick hook and UI tick (`registration.c`: `fm_admit_track` notes a pick from another
  machine, `fm_ui_tick` seeds the track once it is FM/1); `machine.s`'s seed serves the card build. The first USB build
  (`a015feec`) was seen on the unit not to seed AMP: after FLEX → FM SYNTH on T1, Part + 0x120 and the lane stayed 00 7f 7f.
- HOLD INF is unchanged: a note sounds until the next trig, the key's release or the MIDI note-off.
- REL INF is the longest finite release: `po_relk[127]` = `po_relk[126]` (one gain step a frame at the floor, about
  12 s from full to silence). After STOP, REL 127 still takes the 1 ms floor (`po_mono_env` and `po_frame` now test
  the REL byte for 127 instead of k for 0), so every voice reaches silence and the next START is cold.

Checked in software: `poly.s` and `machine.s` assemble (`-mcpu=5475`, both `poly.s` builds); the packages were rebuilt
and checked. `test_silence.py` has a new case (REL 127 fades by itself; after STOP it ends within 40 frames) and
`verify.py` checks the AMP seed in both Part copies and the live lane and that reselection keeps HOLD; neither has run
(no Unicorn here; `verify.py` needs a private emulator image). **Not yet run on a unit.**

## On the unit, 19 December 2026: the 0.1.7 package `f3e9afa2`

The owner's Octatrack MKII (OS 1.40C), RAM-booted on development twin `0710d272` of base 0.8.8, package `f3e9afa2`
(SHA-256 `f3e9afa2a8c10bb6…`, the subscribing form) as a RAM trial of about five minutes, FM Synth alone, the scratch
project on bank C, the empty pattern C02, Part 1. Driven over USB (`scripts/device-send.py`): FM SYNTH picked on T1 from
the machine list by keys (the base booked 17 %), AMP HOLD 12 and REL 24, trigs on steps 1/5/9/13. Each reading is
`guard`'s "in the frame interrupt" and longest frame over about 6 s (17,050 frames), and `cpu`'s longest guarded render
of T1. Nobody listened: these readings say which code runs and that notes render again, not how it sounds.

| State | In the frame interrupt | Longest frame | T1 render |
| --- | --- | --- | --- |
| FM on T1 before any note, stopped | 34.5 % | 52.1 % | 0.0 |
| Playing, trigs on 1/5/9/13 | 36.7 % | 74.1 % | 18.9 |
| One STOP, after the fade | 34.4 % | 52.7 % | 0.0 |
| PLAY again | 36.8 % | 74.0 % | 26.3 |
| Playing with the four trigs removed | 34.6 % | 52.8 % | 0.0 |
| Trigs back, playing | 36.7 % | 69.9 % | 18.6 |
| One STOP, after the fade (second time) | 34.4 % | 52.6 % | 0.0 |
| Double STOP | 34.4 % | 52.6 % | 0.0 |
| VOIC turned up two detents (the page read 4), playing | 43.3 % | 77.1 % | 17.4 |
| The same, one STOP, after the fade | 34.4 % | 52.9 % | 0.0 |
| VOIC turned back two detents (not read back), REL raised by 90, playing: retrigs while a note sounds | 54.1 % | 79.9 % | 23.5 |
| The same, 9 s after STOP | 34.3 % | 53.2 % | 0.0 |
| The same, 20 s after STOP | 34.4 % | 52.8 % | 0.0 |

So on this unit a silent FM track is back at its reading before the first note (34.3 to 34.6 % against 34.5 %) after
one STOP, a double STOP, with no trigs left, with more voices and after a long release, and T1's render reads 0.0
there; while notes play it costs about 2 points of the frame interrupt at one voice. Notes rendered again after every
silence (T1's render reads 17 to 26 while playing). In every reading: 0 frames skipped, and the late-entry wait read
0 in its window and 0 waited (latest entry at most 5.4 us late). The trial logged no crash, stall, freeze or skipped
track and was rolled back; the trigs were removed and the Part reloaded.

The test procedure's scripted pass (`npm run device:test`, step 7) then read one FM SYNTH track at its default sound adding
10.2 points of mean frame time on T1 and 9.0 on T5 against the price of 10, and failed; the price is raised to 12 (package `8aa30481`, which differed from `f3e9afa2` in that price byte only). The earlier checked-in package, `public/octatrack-modules/synth/0.1.7-experimental.mwrm` (SHA-256 `11a3f7ada0f013fd2f65aaa3782a56d67ad812c26c136702a8284099b569a088`, 31,800 bytes), adds the envelope repair above to `8aa30481`: it had not run on a unit at the time.

Not tested on the unit: listening (does every note after a silence sound, is a long tail cut); the rest of the test
procedure (soak) on 0.1.7; GLIDE, MIDI notes, the legacy FMSYNTH marker; LFO 3 between notes; a muted FM
track; an MKI. `test_silence.py` and `test_in_use.py` have still not run (no Unicorn on this computer).

## Emulator rehearsal of the draft package `c2c51144` against 0.1.5 (6 December 2026)

These readings are of `c2c51144`, the detour form for the base before 0.8.6. The 0.1.7 package is built from the same
`poly.s` in the subscribing form (`fm_source_dispatch` reached through `ev_fm_frame_source`, `po_kill` through
`ev_fm_voice_kill`), so its bytes differ and these readings do not cover it.

Run by the agent session, emulator only: octemu (QEMU with both DSP cores, headless) on a development twin of main's
base (`ad5835d6`, built from `46ad52c7c`'s base sources), its fixture card, FM Synth alone, FM SYNTH picked on T1 by
keys, AMP HOLD 12 and REL 24, trigs on steps 1/5/9/13 of A01, A02 empty. Readings are `guard`'s "in the frame
interrupt" and `cpu`'s longest guarded render of T1. The emulator's clock counts instructions: these figures show which
code runs, not what it costs on a unit (no cache, no bus timing). The same script ran both packages.

| State | 0.1.5 `791e26c5` | draft `c2c51144` |
| --- | --- | --- |
| FM on T1 before any note, stopped | 54.3 %, render 0.0 | 54.8 %, render 0.0 |
| Playing A01 (short notes) | 60.0 to 60.3 %, render 11.8 | 55.2 to 55.3 %, render 11.5 |
| One STOP, after the fade | 59.6 to 59.7 %, render 5.8 to 11.9; T1's slot holds `sy_render` | 54.6 %, render 0.0; T1's slot holds stock's silent supplier |
| PLAY again | 60.2 %, render 11.8 | 55.6 %, render 11.1 |
| Empty pattern A02 playing | 59.7 to 60.2 %, render 5.8 to 11.8 | 54.9 %, render 0.0 |
| Back on A01 | 60.2 %, render 11.8 | 55.6 %, render 11.1 |
| Double STOP | 59.1 %, render 11.9 | 54.8 %, render 0.0 |

So the emulator reproduces #2030 on 0.1.5 (about 5 points from the first note on, whatever the track does) and on
`c2c51144` a silent track is back at the reading before its first note. On `c2c51144` the MAIN recording has sound in each
playing stretch and none in the stopped and empty-pattern stretches (2-s windows, peak over -40 dBFS); notes started
again after every silence. No crash, stall or skipped render in either run.

Limits of this run: the emulator logs late frame entries with no module installed, so `try` rolled an install back
several times before one was accepted (both packages). `test_silence.py` and `test_in_use.py` were not run: no Unicorn
on this computer. An earlier draft build without the slot copy's silent supplier (`e4e417cb`) left the base rendering
the dead voice every frame after a STOP; the emulator showed it and that build is superseded.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| A note after a silence | the voice was ended by the kill; the next START must rebind and sound | emulator, PLAY after STOP, A01 after A02 | pass in the emulator; on the unit (19 December 2026): T1 renders again after every silence, not listened to |
| The voice kill called inside a render call | new on hardware | emulator: no crash or stall in about 140,000 frames | on the unit (19 December 2026): no crash, stall or skipped frame in a five-minute trial, late-entry wait 0 waited |
| Cost of a silent track on an MKII | the claim of this release | on the unit, 19 December 2026 | pass: 34.3 to 34.6 % silent against 34.5 % before the first note, 36.7 % playing |
| Retrig while a note still sounds, long REL | the kill must not cut a sounding tail | on the unit, 19 December 2026, readings only | T1 kept rendering while playing (23.5) and read 0.0 9 s after STOP; whether a tail is cut was not listened to |
| VOIC 2 to 4, GLIDE, MIDI notes, legacy FMSYNTH marker | paths that share the route | VOIC 4 on the unit, 19 December 2026; the rest not run | VOIC 4: silent again after one STOP (34.4 %); GLIDE, MIDI notes and the marker: not tested |
| LFO 3 on an FM track between notes | its depth is muted there now | not run | not tested |
| A muted FM track (#777) | the route now ends at silence | read from the code | no new sound: the kill runs only for a released mono voice already at silence, and routing a track still needs a voice of ours or a START, as before. In OTFX-T and DT-T Mute Modes drops the stock voice kill of a muted track (`ev_voice_bind` at `0x40006820`), so such a track keeps its route and 0.1.6's cost while muted, silent, until it is unmuted. Muted trigs still play (#777): unchanged. On a unit: not tested |

# FM Synth 0.1.6 experimental

0.1.6 is 0.1.5's source built for base 0.8.6. Base 0.8.6 owns FM Synth's 22 engine sites as hooks 69 to 90 (#2352), so the
published 0.1.5 package `791e26c5`, which detours them, is refused there and stops the whole sync (#2846, #2844). The package
builder on main already composes the subscribing form (`fm_runtime.py`, `machine-ports.json`); 0.1.6 releases it, adds the
LIST flag to the machine row (#1578, with the author's OK there) and declares a price from the unit's readings. No file of
the module's engine changed. FM Synth is Tim Hastie's module.

The package that ships is `232db5f40386485eca918f98b06c9e4e4c3f1d0ef997644d58c5d8e6fabd295c`: module `e8c3e4fa`, 45 hooks, two stock-code sites (the STATIC renderer and FLEX start
entries, which rest with the module), 38 copies. Everything below ran on the owner's Octatrack MKII, OS 1.40C, on the
development twin `2b383411` of base 0.8.6 (main `a01c678bc`) started from RAM, on 9 December 2026; the flashed base stayed
0.8.5. Every install was a trial in RAM that was rolled back; nothing was kept.

## Test procedure: synth 0.1.6-experimental, 2026-12-09

Build: revision `423cf70ae705`, package `synth-016-ship.mwrm` SHA-256 `232db5f40386485eca918f98b06c9e4e4c3f1d0ef997644d58c5d8e6fabd295c`. `npm run test:procedure -- synth --package synth-016-ship.mwrm --no-emulator`, 684 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- synth` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- synth` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry device-test.md synth-016-ship.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3; working = saved | `node scripts/device.mjs try synth-016-ship.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | **failed** on the release-cost rule, which the owner waived (the curve itself was read; below): exit 1: npm run device:price -- --share /tmp/modwerk-share.sock --out price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 synth-016-ship.mwrm | `npm run device:price -- --share /tmp/modwerk-share.sock --out price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 synth-016-ship.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | not run: stopped: step 9 (Cost on the unit) failed |  |  |
| 12 | Submitter's own stage | unit | not run: stopped: step 9 (Cost on the unit) failed |  |  |


#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| 0.1.5 on base 0.8.6 | the report | `device try` of the published `791e26c5` on the twin | refused: loader refusal 9, RUNTIME_EVENT (reproduced) |
| 0.1.6 installs on base 0.8.6 | the fix | step 7 | pass: installed, self-test passed, inventory unchanged after the rollback |
| FM SYNTH picked on T1 and T5 | takes at hooks 69 to 90 must reach the engine | step 7 | pass: both rendered (render peak 3.9 % and 11.2 % of a frame); no crash, stall, frozen UI or skipped track in the log |
| Twelve Part switches, then a 7-minute trial under the soak | hook 87 (slot assign), STOP and the rest under churn | steps 7 and 8 | pass |
| Double press of the track key on an FM track | LIST is new on the row | 45 s trial of `cef807f6` (this package but for the price byte), FM SYNTH on T1, `T1*2`, screenshot | pass: the MACHINE: FM SYNTH list opened and NO closed it (a sample track opens its slot list with the same keys) |
| Cost of a triggered track | the hook form may cost more than detours | step 7 and five earlier `device:test` runs | +6.1 and +6.2 points here; 5.0 to 8.4 over the day (below); priced 10 |
| Cost on a medium pattern | the release-cost rule | step 9 | longest frame 79.7 % with stock alone, 87.8 % installed on no track, then 102, 100.1, 104.3, 104.4 % with one to four FM tracks: first 14.2, each 4.2. Alone it was admitted there and read 102.4 %, no frame dropped, no stall. Past 100 %: released under the owner's release-cost waiver |
| Installed on no track | the rest must still cost nothing | step 9 | mean frame share +0, CPU meter +0.1; the longest frame rose by 8.1 points (spread 8), and by 5.9 in the earlier curve. 0.1.5's record read 0: open, not explained |
| FM SYNTH on all eight tracks | admission | step 7 | T1 and T2 admitted, T3 to T8 refused by the CPU budget |
| A busy pattern with 0.1.5's cost still booked | the unit keeps the last cost table sent | `device:test` on C05 before the new curve was sent | FM SYNTH refused on T1 and T5 (booked 32.8); after the curve run it was admitted there |
| Listening: notes, glide, chords, STOP | STOP and the MIDI gates are call hooks now | not run | open: needs ears at the unit |
| MIDI notes into an FM track, live recording | hooks 76 to 79 | not run | open (an earlier hook-form package, `d9c105d2`, played MIDI notes 60 and 100 on 3 December, #2352) |
| Keep and a power cycle; a project that names it after removal | the set is restored at boot through the same hooks | not run | open: needs base 0.8.6 flashed and the owner's power cycle |
| A hushed FM track's cost | the base's paused figure was 0.1.5's (20.0) | not run | open: booked at the curve's first (14.2) until it is read |
| 0.1.5 and 0.1.6 on one pattern | says whether the hook form costs more | not run | open: today's test script does not drive the 0.8.5 twin's Part menu |

#### The scripted pass (step 7)

### Agent test on the unit, 2026-12-09

Command: `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry device-test.md synth-016-ship.mwrm`

- Package `synth-016-ship.mwrm`, FM Synth, SHA-256 `232db5f40386485eca918f98b06c9e4e4c3f1d0ef997644d58c5d8e6fabd295c`
- Installed as a trial in RAM and rolled back at the end: nothing was kept
- Self-test with the package installed: selftest passed; modules 1/1 intact, 0 with DSP effects; together 0/0 ran (last batch - - - - - - - -), peaks CPU 0% T1-4 0% T5-8 0%; longest frame 396 us; card set 4, 0/1
- FM SYNTH (machine) alone, playing: T1 core peak 377 per mille, CPU 498 per mille, its render peak 3.9 % of a frame, T5 core peak 420 per mille, CPU 498 per mille, its render peak 11.2 % of a frame
- FM SYNTH T1, mean frame interrupt: quiet 35.6 %, triggered 41.7 %, added +6.1 points; price 10 %.
- FM SYNTH T5, mean frame interrupt: quiet 35.6 %, triggered 41.8 %, added +6.2 points; price 10 %.
- All at once, playing (machines T1-T8: FM SYNTH, FM SYNTH, refused, refused, refused, refused, refused, refused): CPU 504, T1-4 peak 378, T5-8 peak 429 per mille
- Part switches: 12 of 12 ran their own effects within 3 s
- Crash test: not run
- Inventory at the end: the same as before the run
- Result: passed

Left for the developer at the unit: listening (how it sounds and plays, timing by ear), MIDI, scenes and recording, the module beside the other modules installed on the unit, the Keep, the power cycle and what survives it.

#### The cost of a track over the day

| Package | Quiet | Triggered | Added (T1, T5) |
|---|---|---|---|
| `01b21ede` (no resting flags, price 4) | 26.7, 29.3 % | 33.7, 37.0 % | +7.0, +7.7 |
| `4063e2f6` (no resting flags, price 8) | 26.7, 29.3 % | 33.7, 37.0 % | +7.0, +7.7 |
| `10dd5ba9` (price 8) | 34.3, 34.3 % | 39.4, 39.3 % | +5.1, +5.0 |
| `cef807f6` (price 6) | 34.4, 34.4 % | 39.4, 39.4 % | +5.0, +5.0 |
| `cef807f6` again, after a Part save | 30.9, 32.1 % | 39.0, 40.5 % | +8.1, +8.4 (over 6: that run failed on it) |
| `232db5f4` (price 10, ships) | 35.6, 35.6 % | 41.7, 41.8 % | +6.1, +6.2 |

The packages differ in the price byte, the LIST flag (`01b21ede` lacks it) and the two resting flags the publishing script
adds. The quiet reading moves by up to 9 points between runs while the triggered one stays within 39 to 42 % on the flagged
builds, so the added figure depends mostly on what the quiet reading caught: a track that has played keeps its cost while
silent, as in 0.1.5 (#2030). 0.1.5 was priced 4 from 3.2 points (a trig on every step, base 0.8, 23 November). 0.1.6 declares
10, over the highest figure read. Whether the hooks' dispatch, the base or the pattern makes the difference to 0.1.5 is not known.

# FM Synth 0.1.5 experimental

0.1.5 began as two drafts, #1928 (the sequencer clock read once a frame through the base's `ev_audio_frame_prepare`, and
the LFO pass left to stock between notes) and #1974 (FM Synth rests while nothing in the project uses it), combined on
22 November 2026 (package `5b425a33`). The owner's unit run of that package (below) showed the rest working and #1928's
frame path costing 1.3 to 1.6 frame points more than the rest alone whenever FM Synth is awake: its saving was for an
installed FM Synth on no track, which the rest now makes free. So the current package keeps the rest, drops #1928's
frame-prepare clock and LFO gate (the LFO depth site and the clock are 0.1.4's again, so no base 0.7.14 is needed),
keeps #1928's faster `fm_frame`, and adds a path meant to cut what a silent FM track costs, which on the unit
did not lower a track's cost once it had played notes (23 November 2026, below; #2030). The owner waived the ask-the-author step for
this optimization work on 22 November 2026; the engine and its credit stay Tim Hastie's.

## The package `791e26c5` (built 23 November 2026; its code was `8cf43bfb`'s, prepared 22 November)

`public/octatrack-modules/synth/0.1.5-experimental.mwrm`, 31,598 bytes, SHA-256
`791e26c59c7223232a1a6b420078697e8bcc4020deec9bbb3b8fe2bea2a5c1c9`, module `e8c3e4fa`, 24 sites of which nine rest, 39
stock copies, no bss; hooks `ot_machines` and `ev_in_use` (order 40).

It differs from the package of 22 November, `8cf43bfbb0d2c5032bf02dbb1a29fcf8cfda8ef00a04a12e307a7a6a68a150de`, in one
byte: `cmp` finds offset 27,925 (0x6d15), 6 to 4, `reserved[0]` of the `mw_machine` descriptor (the byte after its
source kind, before its label "FM SYNTH"), which `machine_ports.py` writes from `"cpuPrice"` in FM Synth's entry of
`machine-ports.json`. Same size, same module id; no hash inside the package covers that byte. The new price is below
("The price, measured on 0.1.5"). Every unit reading of 0.1.5 below that names `8cf43bfb` was taken on that package,
whose code and data are this package's except for that byte. The recipe was recaptured from the stock OS 1.40C for the
new image (`build.py --octabam-machine synth --capture-stock-recipe`): the same 39 copies at the same offsets, only its
`imageSha256` moved, and every machine recipe's pin of `machine-ports.json` moved with it. Built on this branch with main's builder (`node
scripts/mirror-octatrack-modules.mjs && python3 -B scripts/octatrack-module-packages.py`); its recipe recaptured from
the stock OS 1.40C (the same 39 copies, at new offsets); `--check --stock`: every package identical, the strict
stock-free scans pass. It needs a base with resting sites (0.7.10 or later; an older base refuses the package).

**On a unit so far:** its cost on `8cf43bfb`: on 22 November 2026 the owner's MKII with the 0.8 development twin
`dce1d30e` recorded `evidence/frame-cost.json` (Dev17 C04 at 126 BPM, 79.4 % with stock alone: `rest` 0, `first` 31.3,
`each` 0.5), and on 23 November its CPU price (below). That first instance was read at 107.9 % of a frame, the overload:
on 24 November 2026 Laslo's MKII with the 0.8 development twin `2f0dcfa3` read the curve of `791e26c5` again on a pattern
with room (project CPUCURVE2, A03: trigs on T1 T3 T6 T7, no sample track, 63.8 % with stock alone), with the
`device:price` of #2110, which reads only what played: points 64.2, 81.0, 84.8, 85.0, 83.7, so `rest` 0, `first` 20.4,
`each` 0.2 (a first run the same hour: 17.3 and 1.9). On 26 November 2026, at the owner's request, the curve was read
again on Dev17 C04 (owner's MKII, main's twin `46c30886`, package `791e26c5`): 80.4 → 110.3, 113.7, 111.7, 112.2 %, so
`first` 32.8, `each` 0.5, now `evidence/frame-cost.json`. Four tracks skipped no render. A lighter pattern reads a heavy
machine low. The same evening its whole-track mean was 52.0 % of a frame in the frame interrupt with T1 on FM Synth,
against 35.5 % on STATIC with the same trigs: +16.5, while its descriptor price is 4.
The A03 run, admitted alone on the empty
pattern, nothing dropped. On the medium pattern (A01, 78.4 %) the pick was refused, judged by the table of the last set
synced to the unit, which still booked 31.3; a single-package trial sends none, so that run says nothing about 20.4. On 23 November `791e26c5` itself ran the cases in the table
below on twin `856cbbcf` ("MKII runs of `791e26c5`", below): the rest and a pick while it rests pass; the
released-silence and after-STOP paths did not lower the cost.

**Rests** (stock's bytes while `fm_in_use` answers 0):

| Site | What | Why it rests |
| --- | --- | --- |
| 0x4000d03e `po_lfo3b` | the frame builder's LFO depth read, every track and LFO; track 0's LFO 3 runs the clock and `fm_frame` | frame path |
| 0x40003ca4 `po_lfo3` | the LFO routine's depth read | LFO 3 is muted only on an FM track |
| 0x4000c634 `po_retrig` | the command byte copy, every track, a frame | acts on a sounding FM voice only |
| 0x4000d514 `fm_source_dispatch` | the renderer slot copy, every track, a frame | rests with the STATIC entry, below |
| 0x4000b51a `po_rel`, 0x4000b2c8 `po_stop` (until 0.1.7), 0x4000685c `po_kill` | release, STOP (in fact the metronome, #3213) and voice kill consumers | end engine voices only |
| 0x400d6434 (data) | the STATIC renderer entry, `sy_render` | a STATIC track bound while it rests gets stock's renderer; resting puts every slot holding `sy_render` back to stock's |
| 0x400d6458 (data) | the FLEX start entry, `fm_start` | stock's start for every FLEX track |

The two data entries are symbol references, which the pinned builder (`build.py`, a base input) cannot flag: the
package row's `"restingReferences"` has the host wrapper (`scripts/octatrack-module-packages.py`) set the loader's rest
bit on them. The panel, page, chooser, AMP SETUP, MIDI and key paths stay awake.

**In use** (`fm_in_use`, each UI tick): a pick of FM SYNTH (the base's pick calls `fm_admit_track`, which sets a flag,
just before it asks whether to wake a resting machine), GLIDE on (sample tracks with LEG MONO slide through
`sy_render`), an FM/1 track in the live Part, and a sweep of one Part (16 banks, 4 working and 4 saved Parts each) and
one FLEX slot (a legacy FMSYNTH* / SYNTH* marker) a call; it rests only after a whole sweep, 128 ticks or about two
seconds, found neither. Cost a tick, in the UI task only: two Parts' type bytes (three signature bytes on a FLEX track),
GLIDE, the Part index and bank word, one slot path up to 255 bytes of battery RAM (an empty slot one read). Waking sets
`fm_fr`'s `FR_REBASE`, and the next frame's clock (`po_rebase`) drops the step change it would measure across the
frames it missed while its site held stock's bytes.

**A silent FM track** (`sy_render`, 0.1.5): two paths ship this call's silence without the FM engine, each bit for bit
what the full path ships (the source header and zeros, the cursor, the record's PTCH and RATE words, the AMP override
and LEG lane byte the DSP reads), and the next note starts from the same state:

- no voice of ours (S_ON 0: after a voice kill such as STOP, or a pattern change), GLIDE off, no START this call: the
  header and zeros, nothing else (the full path only wrote the record's PTCH word back as it was; S_CUR, which it also
  followed, is set by every synth START);
- a released mono voice at silence (S_ON bit 1, S_GAIN and S_GPREV 0, no paraphonic voice fading under it): every write
  the DSP sees as before, then no parameter block, no FM loop and no zeros written twice. That state only decays further
  and the next START is cold (S_GPREV 0), which resets the phases, envelopes and gains it would have advanced.

A legacy marker's track, a paraphonic voice, GLIDE on with no voice, and an FM track before its first START (the base
renders that one) keep their paths. `FM_NO_SILENT` assembles the full path alone, for the comparison.

Module instructions a frame for one FM track (`fm_frame` and its two `sy_render` calls, on Unicorn's ColdFire core,
stock calls stubbed; `test_silence.py` prints them):

| FM track state | 0.1.4 engine (`2ac17c3a`) | `8cf43bfb` |
| --- | ---: | ---: |
| before its first START | 121 | 57 |
| one sounding mono note | 1,424 | 1,396 |
| released, at silence | 1,432 | 477 |
| after a voice kill (STOP) | 397 | 250 |

The fixed part of each is `fm_frame`, once a frame for all eight tracks (148 instructions in 0.1.4 with an FM track
read, 112 now). Instruction counts are not frame points: memory access (cache misses) is not counted, nor is the
base's route of an FM track. On the unit (23 November 2026, below) a track that had played notes kept costing about 11
frame points while silent or stopped, so these counts did not show there (#2030).

**Software checks** (22 November 2026): `test_silence.py` (both builds over silence before a note, a note, its release to
silence, a second note, a retrigger, a voice kill and a note after it, and GLIDE on: every call's return and everything
the DSP and stock read identical, the engine's state identical after the notes; the instruction counts above),
`test_in_use.py` (the answer, the sweep, markers, GLIDE, the pick, the idle and rebase flags) and
`sdk/tests/test_module_packages_cli.py` pass; `fm_frame` matched 0.1.4's on 5,000 random mask, start, GLIDE, machine
and signature cases (a one-off comparison, not committed); `machine_composition_tests.py` passes.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Installed, no FM track, C01 playing | the nine sites must cost nothing | `791e26c5` installed alone, frame share on C01 (all eight tracks trig on 1/5/9/13) against no modules; twin `856cbbcf`, Dev17 Part 1 | pass: 40.9 % and 41.0 % against 40.8 % (+0.1 to 0.2) |
| FM on T2, C01 (notes) | the awake path must cost no more than the rest alone | frame share, longest frame and CPU meter with T2 on FM SYNTH, against T2 on its sample; twin `856cbbcf`, Dev17 Part 1 | 55.4 %, longest frame 114.2 %, CPU meter 67.8 %, 0 skipped: +14.6 frame points against the sample. Not compared with `2ac17c3a` (not run), so "no more than the rest alone" is untested |
| FM on T2, C02 after notes on C01 (the note released) | the released-silence path must cut the silent track's cost | frame share on C02 started fresh after 8 s of quiet, two readings, against FM on T2 before any note (24.7 %) and no modules (23.7 %); twin `856cbbcf`, Dev17 Part 1 | **does not meet the claim**: 36.2 % and 36.2 %, +11.5 points over the same track before any note, held over about 45 s ([#2030](https://github.com/repeat98/modwerk/issues/2030)) |
| STOP, then PLAY | the no-voice path after a kill, then the first note | frame share stopped for 8 s after notes, two readings, against FM on T2 stopped before any note (24.6 %) and no modules stopped (23.7 %); then PLAY on C01; twin `856cbbcf`, Dev17 Part 1 | stopped: **does not meet the claim**, 36.0 % and 36.0 %, +11.4 points over the same track before any note ([#2030](https://github.com/repeat98/modwerk/issues/2030)). PLAY on C01 after the stop: 55.4 %, 0 skipped, no stall. The first note by ear: not judged |
| A pick while it rests | the wake must land before the commit | FM SYNTH picked on T2 while C01 played; twin `856cbbcf`, Dev17 Part 1 | pass: admitted, no stall, 0 skipped |
| GLIDE on with a LEG MONO sample track | GLIDE must keep it awake and slide | glide by ear, GLIDE on, then off | not run (the owner, at the unit) |
| HOLD shorter than INF on the first notes after a wake | the clock's rebase | listen to the note lengths | not run (the owner, at the unit) |
| Legacy FMSYNTH marker project | the slot sweep must keep it awake; its track keeps the full path | the saved marker fixture | not run: no fixture on this card |
| Silent paths against the full path | a silent path must ship what the full path ships | `test_silence.py` on Unicorn's ColdFire core | pass in the emulator; on the unit the saving did not show (rows above, [#2030](https://github.com/repeat98/modwerk/issues/2030)) |

## MKII runs of `791e26c5` on base 0.8 (23 November 2026)

Reported by the coordinating session for the owner: package `791e26c5`, Octatrack MKII, development twin `856cbbcf`
of base 0.8 (`base/octatrack-next` `9ac83b232`), project Dev17, bank C, Part 1. Two trials of FM Synth alone, each
rolled back. Readings are `guard`'s "in the frame interrupt" from `PLAY w2500 guard w6000` (stopped: `w8000 guard
w6000`).

**Run 1** (10:42 to 10:45). C01 has trigs on steps 1, 5, 9 and 13 of all eight tracks; C02 has none.

| State | Frame share | Longest frame | CPU meter | Skipped |
| --- | ---: | ---: | ---: | ---: |
| No modules, C01 | 40.8 % | | 58.5 % | |
| No modules, C02 | 30.4 % | | | |
| Installed, no FM track, C01 | 40.9 %, 41.0 % | | | |
| FM SYNTH picked on T2 while C01 played | admitted, no stall | | | 0 |
| FM on T2, C01 (notes) | 55.4 % | 114.2 % | 67.8 % | 0 |
| PLAY on C01 after STOP | 55.4 % | | | 0 |

**Run 2** (10:55 to 10:59), matched baselines: C02 started fresh after 8 s of quiet, and stopped after 8 s; two
readings each.

| State | C02 playing | Stopped |
| --- | --- | --- |
| No modules | 23.7 % / 23.7 % | 23.7 % / 23.7 % |
| Installed, no FM track | 23.8 % / 23.8 % | 23.7 % / 23.7 % |
| FM on T2, before any note | 24.7 % / 24.7 % | 24.6 % / 24.6 % |
| FM on T2, after notes on C01 | 36.2 % / 36.2 % | 36.0 % / 36.0 % |

**What it shows.** The rest works: installed on no track FM Synth adds 0.1 to 0.2 points, and a pick while it rests is
admitted without a stall. An FM track before its first note costs about 1 point. But once FM Synth has played notes,
its track keeps costing about 11.4 points more than before its first note, on an empty pattern (+11.5) and while
stopped (+11.4), over about 45 s; playing notes on C01 it cost +14.6 against T2 on its sample. So the released-silence path and the after-STOP no-voice path did **not** show the reduction this release set
out to make (the emulator's instruction counts above are for the paths themselves, not for what the unit reached). A
possible cause, not verified: the default sound's HOLD may be INF, so its voices never release; the owner will check by
ear. The fix is the follow-up [#2030](https://github.com/repeat98/modwerk/issues/2030). Admission still charges the track its in-use `first`
(`evidence/frame-cost.json`), so nothing is over-admitted.

Run 2's trial verdict was FAIL for one render the guard replaced on T8, a plain FLEX track with no machine, whose
render the guard substitutes with stock's FLEX render (`machine_registry.c`, #999). Both trials rolled back; T2 and
Part 1 were checked identical afterwards.

**Owner's decision** (23 November 2026): ship 0.1.5 with base 0.8, with these results recorded and the silent path's
fix as a follow-up ("yes, sounds good").

**Not run on the unit:** GLIDE with a LEG MONO track, HOLD shorter than INF after a wake and the first note by ear (the
owner, at the unit), and the legacy FMSYNTH marker project (no fixture on this card).

## The price, measured on 0.1.5 (23 November 2026)

Measured by the coordinating agent session for the owner, who chose to measure the price again the documented way
(docs/MODULE_PERFORMANCE.md, "A machine that renders on the ColdFire names its CPU price"): Octatrack MKII, OS 1.40C,
RAM-booted development twin `856cbbcf` of base 0.8 (`base/octatrack-next` `9ac83b232`, release identity `5368bb0b`),
the FM Synth 0.1.5 package `8cf43bfb` installed alone in a trial that rolled back by itself. Project Dev17, bank C,
pattern C02 (no trigs on any track before), Part 2, 126 BPM. FM Synth on T1 at its default sound (PTCH, RATO 1, INDX
32, DEC 198 on the screen), the seven other tracks without trigs, FILTER and DELAY on every track.
`npm run device -- do 'PLAY w2500 guard w6000 guard STOP'`, the second `guard` line's "in the frame interrupt", three
times with a trig on every step of T1 (mask `ffff`) and three times with T1's trigs removed (mask `0000`):

| T1 | Run | In the frame interrupt | Frames | Skipped | Longest frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| a trig on every step | 1 | 30.8 % | 16,875 | 0 | 58.8 % |
| a trig on every step | 2 | 30.8 % | 16,877 | 0 | 59.5 % |
| a trig on every step | 3 | 30.8 % | 16,875 | 0 | 59.9 % |
| no trigs | 1 | 27.6 % | 16,872 | 0 | 36.8 % |
| no trigs | 2 | 27.6 % | 16,875 | 0 | 36.6 % |
| no trigs | 3 | 27.6 % | 16,872 | 0 | 36.5 % |

The lines cited, from the run's log (the second `guard` line of each run):

```
[10:10:34] C02 T1 mask with trigs: ffff
  with trigs #1: ... frame max 58.8 %, latest start 0.0 %, in the frame interrupt 30.8 % over 16875 frames, skipped 0 on -, share 80.0 %
  with trigs #2: ... frame max 59.5 %, latest start 0.0 %, in the frame interrupt 30.8 % over 16877 frames, skipped 0 on -, share 80.0 %
  with trigs #3: ... frame max 59.9 %, latest start 0.0 %, in the frame interrupt 30.8 % over 16875 frames, skipped 0 on -, share 80.0 %
[10:11:11] C02 T1 mask after removing: 0000
  without trigs #1: ... frame max 36.8 %, latest start 0.0 %, in the frame interrupt 27.6 % over 16872 frames, skipped 0 on -, share 80.0 %
  without trigs #2: ... frame max 36.6 %, latest start 0.0 %, in the frame interrupt 27.6 % over 16875 frames, skipped 0 on -, share 80.0 %
  without trigs #3: ... frame max 36.5 %, latest start 0.0 %, in the frame interrupt 27.6 % over 16872 frames, skipped 0 on -, share 80.0 %
[10:11:50] trial: verdict: no crash, stall, freeze or skipped track logged during the trial rolled back (pass --accept to keep it)
[10:11:51] inventory: []
```

The difference is 3.2 points of a frame, rounded up to **4**: `resources.cpuPrice` and `"cpuPrice"` in
`machine-ports.json`, so the descriptor's `reserved[0]`. The Part's working and saved copies and the other tracks'
masks were as before afterwards, and nothing stayed installed.

0.1.3 measured 4.6 points on 17 November (base 0.7.7 twin, a default Part with seven empty STATIC tracks; below) and was
priced 6 with room for longer notes. 0.1.5 reads lower in this scene, and is priced by its own reading. The two scenes
differ (base, project, the other tracks' machines and effects), so the two figures are not a measurement of the change
between the versions.

What it changes, reasoned from the base's source (`machine_registry.c`), not tried with this package: the base admits a
Part's machines against a CPU budget of 45 % of a frame; at 4 a Part's eight tracks book 32 %, so the budget refuses no
FM Synth track (at 6 it refused the eighth). The busy check, which judges a pick by the CPU meter plus its price against
85 %, still applies. A base with base 0.8's frame-cost table admits FM Synth by its curve (`evidence/frame-cost.json`)
instead.

## MKII runs of the combined package `5b425a33` (22 November 2026)

Reported by the owner's session: Octatrack MKII, twin `d3c83646` (base 0.7.14 plus frame admission), Dev17, FM Synth
alone in the set. Unused on C01: 38.9 % against about 39.0 % empty; the kind-table entries read `40004008` /
`4000f450` while it rested and `40d81210` / `40d85e5c` after a pick on T2, which was admitted with no skipped render;
back on STATIC it rested again. With FM Synth on T2 (frame share, longest frame, CPU meter):

| Scene | rest only `2ac17c3a` | combined `5b425a33` |
| --- | --- | --- |
| C01 (notes) | 52.5 %, 105.5 %, 61.7 | 53.8 %, 106.7 %, 66.2 |
| C02 (no trigs, silent) | 38.5 %, 64.7 %, 50.3 | 40.1 %, 65.7 %, 52.0 |

C02 with no module was 23.6 %: an FM track that plays no note cost about 15 frame points in both builds.

## MKII run of the rest package `2ac17c3a` (22 November 2026, #1974)

Reported by the owner's session: package `2ac17c3aa4e6e73fd0eaddc08d72ba01ea89601c753d8596384fe98976c77812` (#1974's
rest change without #1928's), Octatrack MKII, OS 1.40C, RAM-booted development twin `5aa7bdf8` (base 0.7.14
`b36f9c53e` plus the owned-wrap fix), Dev17 C01 at 126 BPM, trigs on T1-T8, the frame interrupt's share over 8 s:

| State | Frame share | Longest frame |
| --- | ---: | ---: |
| No module | 39.2 % | 88.3 % |
| FM Synth 0.1.4 installed, on no track | 45.0 % | 119.9 % |
| `2ac17c3a` installed, on no track | 39.3 % | 91.9 % |
| `2ac17c3a` picked on T2 while playing (it was resting) | 51.4 % | 105.9 % |
| T2 back to STATIC | 39.0 % | 103.2 % |

While it rested the kind-table entries read stock's (`0x400d6434` = `40004008`, `0x400d6458` = `4000f450`); after the
pick they read the module's before the commit, T2 became FLEX + FM/1 and no render was skipped; back on STATIC they were
stock again within 2 s. The trial rolled back cleanly. Not run: GLIDE on, legacy marker slots, project load, listening,
a Keep or power cycle.

## MKII hardware trial of `b904a852` on 21 November 2026 (#1928)

On an Octatrack MKII running OS 1.40C and the 0.7.13 development base `1d880c5a`, the private package `b904a852fa2cd0dc9b2aef39969ba77637fe05a394adc06c2833b93df1d15f02` added **0.619 percentage points** on MWREPROB/TARGET at 140 BPM while assigned to no track. Three FM-only installs measured +0.675, +0.587 and +0.594 against the mean of the empty windows on either side. Across 247,897 measured frames the guard recorded zero skips. The +0.2-point hardware target remains open.

The first isolated T1 audition sounded at 261.6 Hz. In a separate sequenced take, eight consecutive steady bar intervals averaged 1.71423 seconds at 140 BPM (expected 1.71429). The second onset overlapped the preceding sustained note. On the same sustained note in LEG MONO, moving PTCH up and down an octave stepped between 261.6 and 523.3 Hz with GLIDE OFF. At 96 it passed through intermediate pitches in both directions. GLIDE was returned to OFF.

A saved FLEX fixture with a silent `FMSYNTH_OLD.WAV` in its first sample slot and no dedicated FM signature sounded at 271.3 Hz on its first sequenced note. The empty and post-Undo T1 recordings were digitally silent. This tested a Part-assigned marker. Sample-locked legacy markers, external clock, swing, other track speeds, cold boot and listening by a person remain open on this build.

All five trials rolled back. TARGET's original bank, pattern, track, four working and saved Parts and stopped transport matched, and the original 0.7.12 base returned with the same saved and live set. Thirteen bank checksums were initially invalid and all passed on the final uncached reads. Byte-for-byte parity of those banks remains unverified.

## Emulator comparison of `b904a852` on base 0.7.13

The installed package was `b904a852fa2cd0dc9b2aef39969ba77637fe05a394adc06c2833b93df1d15f02`. Two local builds reproduced it, including one from base draft commit `024c677c`. Each install used virtual USB and ended with Undo.

On MWREPROB/TARGET at 140 BPM, four independent installs added 0.225, 0.165, 0.179 and 0.196 percentage points to the modeled frame interrupt, each against the mean of its adjacent empty windows. The mean increase was 0.192 points. All nine raw windows covered at least 16,000 frames with zero skipped renders. Each install returned to normal with an empty inventory after Undo. This is a ColdFire emulator measurement.

On the emulated ColdFire, 64 first-trigger cases covered native FM, assigned legacy markers, sample-locked markers and ordinary FLEX samples on all eight tracks, with glide off and at 96. Each case had 64 idle frames before the trigger. The LFO filter woke on the trigger frame, the renderer recognized the first FM note, and removing the last voice returned to the ordinary LFO loop. A routed FLEX trigger may enter the filter for one frame while its sample lock resolves. The ordinary sample played without starting an FM voice.

The two runtime packages produced the same output buffers and exit registers in 1,024 complete LFO passes. The comparison covered all 256 voice masks, both frame buffers and the standalone caller. All 24 LFO wave handlers ran on each pass. With no voices or pending starts the candidate made zero calls to the FM depth handler. Separate comparisons covered 38,352 clock frames, 4,096 routing cases, 1,284 marker cases and 6,144 glide trajectories at all 128 settings.

In separate Octemu runs of statically linked images, the released and candidate engines reloaded the same saved FLEX project with a legacy `FMSYNTH_OLD.WAV` marker. The first 176,400 stereo frames from note onset matched exactly. They also matched on a project with LEG MONO, glide 96 and two pitch locks. Both recordings ended in silence after Stop. Standalone SDK builds call frame preparation at the existing LFO detour. The USB build subscribes to the base callback and reproduces the MKII-tested package byte for byte.

The final standalone SDK image (`e0ea9dbc3f55468e6ae188ec66a9b98cb5c66ef37f4f317e7604d36e0339b7e2`) matched the reference for the first 176,400 stereo frames from note onset in each fixture. The legacy marker played after project reload. The glide-96 run used the previously loaded project snapshot after a fresh reload stalled on emulated card I/O. Both ended in silence after Stop.


## Previous release 0.1.4

0.1.4 differs from 0.1.3 only in the price byte of its generated machine descriptor: `"cpuPrice": 6` in FM Synth's entry of `sdk/machines/octatrack/module-adapters/machine-ports.json`, which `machine_ports.py` writes as `reserved[0]` of the `mw_machine` descriptor, and the same 6 as `resources.cpuPrice` in `octamod.module.json`. No code changed: in the module's folder only `release-notes.json`, the manifest and Markdown differ from 0.1.3. The 0.1.3 report follows unchanged below.

## The price (measured on 0.1.3, 17 November 2026)

Measured by the owner on his MKII, development twin `945cc074` of base 0.7.7, 17 November 2026, with FM Synth 0.1.3 (whose code 0.1.4 is), SYNTIZ, Amiga and POLY8 installed: one FM Synth track at its default sound with a trig on every step of a 16-step pattern, seven empty STATIC tracks, `npm run device -- do 'PLAY w2500 guard w6000 guard STOP'`, the second `guard` line's "in the frame interrupt". 36.8 % with the trigs against 32.2 % without them: 4.6 points, priced 6 with room for longer notes (docs/MODULE_PERFORMANCE.md, "A machine that renders on the ColdFire names its CPU price").

What it changes, reasoned from the base's source (`machine_registry.c`), not tried with 0.1.4: the base admits a Part's machines against a CPU budget of 45 % of a frame and charges a machine that names no price 12. So 0.1.3 fitted three FM Synth tracks a Part and the fourth was refused with CPU FULL; at 6, seven fit (42) and the eighth is refused. The budget came with #1482 (12 November 2026), so every base from 0.7 on has it; a base without it ignores the price. The base's other check, which refuses a further machine while the CPU meter plus ten times its price reaches 85 %, still applies.

## The package

`7d59f809…` (30,498 bytes, 24 sites, 39 stock copies, as 0.1.3's `19e7e08c…`). `cmp` finds one byte different from 0.1.3's package: offset 26,913 (0x6921), 0 to 6, `reserved[0]` of the `mw_machine` descriptor, between its source kind byte and its label "FM SYNTH". Its recipe was recaptured from the stock OS 1.40C (`build.py --octabam-machine synth --capture-stock-recipe`): the same 39 copies, only the image hash moved; every machine recipe's pin of `machine-ports.json` moved with it. `octatrack:module-packages -- --check`: every package identical.

Unit trial of the 0.1.4 package (17 November 2026, owner's MKII, development twin `945cc074` of base 0.7.7, package `7d59f809…`, FM Synth the only module, a timed trial that was rolled back; driven over USB by the agent, nobody listened):
- Picked on tracks 1 to 8 of a default Part: the budget booked 6, 12, 18, 24, 30, 36 and 42 % of its 45 %, and track 8 was refused with CPU FULL ("FM SYNTH NEEDS +13 %", "CPU 107 %").
- Seven FM Synth tracks at the default sound, trigs on steps 1, 5, 9 and 13 of each, playing: the frame interrupt at 53.6 %, the CPU meter at 59.3 %, no render skipped by the frame guard.
- Each track set back to STATIC; the Part's working copy then equalled its saved copy.
- Not tested: sound by ear, chords, glide, MIDI, other modules beside it, a Keep, a power cycle.

**Not tested on 0.1.4:** everything else: seven FM Synth tracks admitted and the eighth refused, the CPU FULL box, playback and sound, chords, glide, MIDI, Part and project reload, a power cycle, MKI. 0.1.3's untested list below stands.

# FM Synth 0.1.3: what it costs on no track

0.1.3 makes FM Synth cheaper on the CPU, above all while it is installed and on no track. Sound and controls are meant to be unchanged; one stock bug FM Synth caused is fixed (below). It changes `upstream/synth/poly.s`, the LFO site's kind in `upstream/synth/manifest.py` and the machine port (no RENDER_FLEX); no base change. The 0.1.2 report follows unchanged below.

## The report and the readings (14 November 2026)

**Report** (owner's MKII, development twin `0277c5c5` of main): four FLEX tracks sounding one loop, T5-T8 STATIC and silent, 126 BPM, playing. The frame interrupt takes 41-42 % without modules; with only FM Synth 0.1.2 installed, on no track, 19.1 points more, the CPU meter 7.8 more, the longest frame 86 % -> 109 %.

**Measurements** (`node scripts/octatrack-price.mjs` from the `price-sweep` worktree on that twin and scene, each package tried in RAM for 8 s and rolled back by itself, its own reading without modules just before it; points of the frame interrupt at rest, CPU meter in brackets). Every run included the first 0.1.3 source as its reference: +15.6 / +15.7 / +15.7 / +15.6. Bisect variants are measurement builds, never published: "without X" removes that site or flag from the package, "stub" makes the routine return at once.

| Package | Frame (CPU) | Tells |
| --- | --- | --- |
| 0.1.2 (published) | +19.0 (+8.5) | reference |
| 0.1.3, first source (`e9ae3e5e…`, 13 November) | +15.6 (+5.3), +15.6 (+6.6) | reference |
| ...every frame-interrupt site and RENDER_FLEX removed | +0.0 (-0.7) | nothing else of FM Synth costs at rest |
| ...without RENDER_FLEX | +6.8 (+2.6) | the base's FLEX route to FM Synth's render: 8.8 |
| ...RENDER_FLEX kept, `sy_render` jumps to stock at once | +13.3 (+4.4) | of that, the base's guarded route 6.5, `sy_render`'s fast path 2.3 |
| ...without the STATIC entry | +15.8 | 0 here (T5-T8 STATIC but silent) |
| ...without the slot copy `0x4000d514` | +13.4 | 2.2 |
| ...without the LFO depth sites | +12.8 | 2.8 |
| ...without the retrig site | +15.7 | 0 |
| ...without the trig-time sites (start, release, kill, stop) | +17.2 | none (noise or a side effect) |
| fix, first: frame masks, no RENDER_FLEX, the Part read every frame | +4.3 (+1.7) | |
| ...without the slot copy | +3.9 (+1.3) | the slot copy 0.4 |
| ...without the LFO depth sites (no clock, no masks) | +0.2 (+0.8) | the LFO pass's part 4.1 |
| ...`fm_frame` stub | +2.1 (+1.3) | the Part read every frame 2.2 |
| fix, second: the Part read a word at a time | +4.9 (+2.7) | no gain |
| ...`po_tick` stub | +4.3 (+1.8) | the clock about 0.6 |
| ...`fm_frame` stub | +2.4 (+0.9) | the Part read every frame 2.5 |
| **0.1.3 as committed**: the Part read only for tracks that may need the engine | **+3.2 (+2.2)** | |

**Cause.** Installed on no track, FM Synth's code and data were on every stock track's frame path, and every line of it a track touched missed the cache, since the renders between evict it: the base's route for unowned FLEX tracks to a RENDER_FLEX machine (its frame guard around each render), the slot copy, the LFO pass (24 calls a frame: eight tracks, three LFOs) and `sy_render`'s fast path. Reading the Part's bytes (bank, Part index in battery RAM) every frame for all eight tracks then cost 2.2-2.5 points by itself. This is reasoned from the readings above; no cache counters were read.

**Fix** (no new site, no base change):
- FM Synth's machine declares no RENDER_FLEX: the base renders a FLEX track nobody owns as stock, and FM Synth never sees it.
- `fm_frame` works out once a frame, from the LFO pass's track 0 (it runs every frame before the packer; nothing jumps into 0x4000cf40..0x4000d3fc from outside), which tracks the engine must render: FM tracks that have started, sample tracks while GLIDE is on, a sample track with a voice of ours on it (a legacy FMSYNTH* sample) and a sample track a voice starts on. It reads the Part only for those (FM last frame, a voice of ours on, a start this frame, every track while GLIDE is on); at rest it reads GLIDE and the packer's event bytes only.
- The slot copy (`fm_source_dispatch`) tests one bit of one line inline and gives the engine only those tracks; any other track keeps its renderer, and a STATIC track bound under the STATIC entry gets stock's back. The STATIC entry stays `sy_render` so that the base retargets every slot holding `sy_render` when FM Synth leaves (`runtime.c`).
- The LFO depth site in the frame builder is a `jsr` whose LFO 1 and 2 return within one line; LFO 3 tests one bit (`FR_ON`, kept by `sy_set` and `po_kill`, the only places `S_ON` turns zero or nonzero) instead of the track's record.

**Fixed on the way: track 1's LFO 3.** In 0.1.2 and 0.1.3's first source the frame builder's LFO site called the clock (`po_tick`) for track 1's LFO 3 before the displaced `lea (a0,d4.l*2),a1`, and `po_tick` leaves `a0` at FM Synth's clock: so whatever track 1 played, its LFO 3 wrote into FM Synth's clock instead of its destination (emulator, the first 0.1.3 image: `a1` = `po_clock + 10` for destination 5, the target for every other track). With a depth of 0 nothing changes; with any other depth track 1's LFO 3 did nothing and FM Synth's frames-per-step and tick count took the values. Now the displaced instructions come first. Not heard on a unit.

**Can it differ in use?**
- A FLEX track counts as another machine's when its signature bytes (the NEIGHBOR page's first three) are two capitals, or a capital and a digit, then 1..15 (PL/1, S2/1-2, AB/1, WV/1-15, FR/1); the module cannot see the base's rows. Such a track is never given to the engine, as the base never gave a machine's track to FM Synth. A plain FLEX track whose NEIGHBOR bytes only look like that plays without the GLIDE slide and plays a legacy marker as its sample (0.1.3's first source slid it). A future machine whose signature falls outside that pattern would get FM Synth's render on its tracks while GLIDE is on.
- A track that becomes an FM track is given to the engine at its first START; until then it renders through the base, its stock voice stopped, which is silence as before.
- A STATIC track bound before FM Synth was installed slides with GLIDE at once, where the first source waited for the track's next binding.
- `po_rtlog`'s pass counter still counts every pass of the retrig site (unchanged).
- The longest frame stays about 110 % at rest (86 % without modules), as with 0.1.2 and 0.1.3's first source. The four bisect builds that give the engine no START on a sample track read 88-89 %. Reasoned, not measured: at such a START `sy_render` looks for a legacy marker by scanning the slot's path in battery RAM a byte at a time. Not changed here.

**Emulator equivalence probe** (scratch, not committed: the octabam ColdFire emulator with the local stock MAIN for memory, the package's image relocated). It ran 3,000 frames of random bank pointers (valid, odd and out of range), Part indices, machine bytes (0-5, 0x81), signatures (FM/1, FM/2, PL/1, S2/2, AB/1, WV/7, WV/16, FR/1 and near misses), GLIDE, event bytes and `FR_ON`, then every LFO of every track and every track's slot copy with six kinds of renderer:
- `fm_frame` gave the masks the rules above give, `FR_NAT` matched 0.1.2's `fm_is_native` on every track it read, and it kept every register it must;
- `po_lfo3b` gave `po_lfo3_depth`'s depth and target on all 72,000 calls, ran the clock and the masks once, on track 1's LFO 3, and kept every register;
- `fm_source_dispatch` stored and passed the expected renderer on all 24,000 calls and pushed the second call's end.

1,508,128 checks, 0 failures. Not probed: `sy_render` and the engine (unchanged code), the start and release paths.

**Build checks.** The USB package is built through the site's builder (`19e7e08c…`, 30,498 bytes, 24 sites, 39 stock copies), the build the readings above measured, and is stock-free (longest run shared with the OS 11 bytes, `check_stock_free.py` none); its recipe was recaptured and the machine port's pins moved, and the other machine recipes' pin of `machine-ports.json` moved with it.

**What remains** (+3.2 at rest): the LFO pass's 24 entries and the clock (`po_tick`, which FM Synth's HOLD timing and the recording's note lengths need every frame), `fm_frame`'s reads of GLIDE (battery RAM) and the event bytes, the slot copy's eight entries, and the work at each START on a sample track (the engine's start path through the base's guard). Only a dispatch that never enters FM Synth's code for a stock track removes it all: the base calling the machine for its own tracks only, and a clock and LFO mute the base raises, a base change that is not part of this version.

**Unit check** (measured by the owner on his MKII, development twin `0277c5c5` of main, 14 November 2026; package `19e7e08c…`, FM Synth the only module, each build a timed trial in RAM, no Keep):
- FM Synth alone on T1 in the owner's project (B01, 126 BPM, one trig a beat), eight seconds recorded over USB from the track's outputs. Over one bar, 0.1.3 correlates 0.99991 and 0.99990 with two takes of 0.1.2, and the two 0.1.2 takes correlate 0.99991 with each other; the level is 0.0440 RMS in all three. Frame interrupt 61.9 % and 70.1 % (0.1.2), 64.5 % (0.1.3); longest frame 95-99 %.
- With T2-T4 FLEX loops sounding beside the FM track: the FLEX track T2 is sample-identical between 0.1.2 and 0.1.3 (difference 0). The FM track correlates 0.925-0.940 with 0.1.2, while two 0.1.2 takes correlate 0.868 with each other: the base's frame guard skipped renders on it in every take (410, 433 and 1010 skips). Frame interrupt 75.4 % (0.1.2), 70.5 % (0.1.3).
- Picking FM Synth on a track and going back left no Part byte changed.

**Not tested on hardware:** chords, glide (LEG MONO and POLY), GLIDE with LEG MONO on a FLEX and a STATIC sample track, a legacy FMSYNTH* sample, MIDI notes, track 1's LFO 3, STOP and pattern changes on a sounding FM track, a track changed from FM back to FLEX, Part and project save and reload, a power cycle, removing FM Synth while it plays, MKI, and listening by ear. The emulator gates of 0.1.2 were not rerun (see below).

**Why the 0.1.2 release records are not renewed.** 0.1.2's `evidence/regressions.json` replays #264 and #273 in Octemu on the card firmware the site's composer built with FM Synth (the "patched browser MAIN"), its screenshots come from a native octabam build of that firmware, and `sdk/native-comparisons/synth.json` compares the two over a coverage set (`module:verify`). The composer, `module:verify` and the native comparison were removed from main on 12 November 2026 (`ef5f86e2c`): FM Synth now reaches a unit only as its package on the base, over USB or in the module file. So none of those three records can be made for 0.1.3 from this repository, and they still describe 0.1.2. The UI is 0.1.2's (no page, chooser or control code changed), which the owner's approval names as retained.

## The first 0.1.3 source (13 November 2026)

The first source read the Part, GLIDE and each track's FM test once a frame in the render path, and `sy_render` gave stock a track that is not FM, holds no synth voice, has GLIDE off and starts no voice in that call. Measured on the owner's MKII (a development twin `55ab6215` of the base at `main` `bd9b5b0df`, one busy project at 126 BPM, fourteen other modules installed, FM Synth on no track; `npm run device -- guard`, `stats` and `profile`, three 5 s windows playing and two stopped):

| Build | Frame interrupt, playing | CPU meter, playing | Frame interrupt, stopped after playing | UI tick chain | Longest frame | Renders skipped in 10 s |
| --- | --- | --- | --- | --- | --- | --- |
| No FM Synth | 63.1 % | 73-76 % | 31.8 % | 574 us | 98 % | 0 |
| 0.1.2 | 76.6 % | 84-88 % | 43.6 % | 1,083 us | 110 % | about 12,200 |
| 0.1.3, first source | 73.9 % | 81-85 % | 40.2 % | 942 us | 111 % | about 230 |

That package was the build `e9ae3e5e…`. The frame guard's figure is its guarded window; the CPU meter is what the panel feels (docs/MODULE_PERFORMANCE.md). The committed 0.1.3 was not measured on this project.

# FM Synth 0.1.2 regression testing

This is the experimental 0.1.2 update for [#264](https://github.com/repeat98/modwerk/issues/264) and [#273](https://github.com/repeat98/modwerk/issues/273), tested on 8 October 2026. It is included in the catalog. Current hardware, chip worst-case timing and complete stack/memory bounds remain unknown. The owner explicitly authorized this new release and issue closure without current hardware validation: “please release them and close. I green light no hardware validation for now”. This is a new exact-source update approval; the 0.1.1 approval is historical.

## Changes and reproduced failure

The privately bundled quantizer's octave-number hook originally replaced eight bytes at `0x400449b8`. The stock MIDI branch targets `0x400449be`, inside that replacement, and skips the required octave argument push. The drawer then consumes one more argument than was pushed and corrupts its caller's stack. On the released browser image, selecting a MIDI trig mode freezes the UI; the debugger finds the stock HALT diagnostic after a bad return into a data address. The baseline does not reach the post-selector SRC gate.

The replacement starts at the common argument push, `0x400449be`, with a fresh eight-byte stock hash guard. MIDI uses the octave already in d0, pushes it once, preserves the stock format argument and resumes at `0x400449c6`. Audio retains the scale/root rendering. Normal MIDI/audio paths no longer branch into detour padding. The patched browser image passes repeated selector DOWN/UP navigation and returns to the Synth SRC controls. The repeatable `verify-regressions.py --case midi` runner also passes, including both pre- and post-selector display gates.

FM source output now shifts right three bits: mono after its output conversion, and each paraphonic contribution before accumulation. This leaves 18.06 dB more headroom before the stock AMP path and voice sum. Existing envelope gains, relative voice normalization and crossfade state are preserved. Every existing sound is quieter at the same mixer settings. Effects, resonant filtering and multiple tracks can still clip.

**The reported hardware static has not been reproduced.** Both baseline audio configurations below remain below signed 16-bit full scale. The measurements verify attenuation and continued playback/STOP recovery, not resolution of every artifact in #273. A physical MKI/MKII retest with the reporter's sound/settings is still needed.

## Private software builds

The current 0.1.2 source and metadata are compiled together with the ordinary shared compiler. The earlier development-image report is retained separately in `evidence/development-regressions.json`. Current-main builder inputs produce a slightly different browser image, so MIDI, mono and four-voice regressions were all rerun on that exact release image. The standalone native image reproduces the freshly captured LCD image byte for byte. The compiler/exporter run in the isolated stock-free toolchain container with network disabled, a read-only root and private tracked-source/output mounts. No firmware enters Git.
Compilation passes. Only the private Synth `poly`/`fm_qz` objects and their linked group change in requested-packages; unrelated packages remain identical. Build identities are recorded in `evidence/regressions.json`:

- Patched browser MAIN: `64beb992dd65cad096d2c70f23bb3064c715464d651da22dd3ad9024901831e9`.
- Patched upgrade: `c1a57f818998923e27ee9ae36061f2c1fe050788619ccceec6d0c24dac04d392`.
- Patched standalone native MAIN: `d5464195fac0033852546fbbc8f809b64d16646309c21ab25e2f203fbf123157`.
- Released 0.1.1 browser MAIN baseline: `c1fbc0b2eaf284e72692b7048d1dfd3693f3e3e90c71229159a619d585b52c95`.

The native proof's `osSha256` is the module-owned image before platform writes; it is not the emitted MAIN's file hash. Capture/replay checks use the actual emitted file hash.

All **110 current coverage selections** pass the existing `compareSelection` native/browser comparator: **31 built** (module-owned bytes equal outside the established platform/logger spans), **79 matching refusals**, **zero mismatches**. This covers standalone Synth, pairings, fuller selections and both stock-FX2 policies. The input stock image remains unchanged. An altered stock byte is rejected and that input also remains unchanged. See `evidence/composition.json`. Mixed images have composition evidence only, not audio stress qualification.

## Panel and audio regressions

Octemu binary SHA-256: `3ce6cebde0de2c61edc4228436338a1e115ce227373351a5ca84aefc9cf90acb`. The local source checkout is dirty, so its HEAD alone is not claimed as the tested executable identity. A private copied, sample-free firmware-created project has a step-1 T1 trig and FX1/FX2 NONE. Card/battery identities are recorded in `evidence/regressions.json`. Every image/case starts with a fresh copy of the battery state. Native UI capture uses the separately fingerprinted headless `ot_emu` in `media/capture.json`. The extra Octemu regression screenshots retain their original development-image bindings in `media/regression-capture.json`; they are not relabelled as new browser-image captures.

Actual panel input selects FM SYNTH, sets INDX=0, AMP REL raw 40 and AMP VOL maximum (display +63), starts PLAY, then sends STOP twice. The four-voice case additionally sets VOIC=4 and CHRD raw 127 (display M7S2). The retained LCD exports confirm these controls. Recordings are stereo 44.1 kHz signed 16-bit PCM, including boot/settle silence. Peak comparisons therefore measure the full captured take rather than time-aligned samples.

| Configuration | Released peak | Patched peak | Peak change | Final half-second peak, patched |
| --- | ---: | ---: | ---: | ---: |
| One voice, INDX=0 | 14,630 | 1,827 | −18.07 dB | 0 |
| Four voices, CHRD=127 | 21,912 | 2,740 | −18.06 dB | 1 |

Both mono takes have an autocorrelation period of 169 frames, about 261 Hz. This is a coarse period estimate, not a precision tuning claim. Both four-voice takes sound and stop; their 149-frame autocorrelation minimum is not interpreted as a single-note pitch. Host scheduling and audio delivery behavior are not measurements of real chip timing.

Sanitized measurements, fixture hashes and PCM fingerprints are in `evidence/regressions.json`; panel walks are the adjacent JSONL files. Raw logs, WAVs, card images, battery files, firmware and debugger memory stay private.

Reproduce with a reviewed local Octemu checkout and the sample-free fixture above, inside a restricted local sandbox with reads limited to tool/runtime, emulator and private fixture/image folders, writes limited to a fresh private output folder, and only local emulator IPC:

```sh
python3 -B verify-regressions.py \
  --octemu /path/to/octemu --image /private/patched-main.bin \
  --image-sha256 64beb992dd65cad096d2c70f23bb3064c715464d651da22dd3ad9024901831e9 \
  --card /private/sample-free/card.img --battery /private/sample-free/nvram.bin \
  --output /private/new-midi-run --case midi --timeout 300
```

Use `--case mono` or `--case poly` and a fresh output path to record audio. The runner verifies its supplied image hash, copies the fixture, gates on firmware displays/transport, checks sustained audio and double-STOP silence, and checks the mono carrier period. Run the same audio walks against the baseline image for a paired gain comparison. All three runner cases were executed against the exact 0.1.2 browser image. The earlier screenshot walks are retained separately as development evidence; their LCD controls are unchanged.

## LCD captures and remaining qualification

All seven control/chooser LCD images were captured again from the patched standalone native MAIN, then opened and visually reviewed. Their pixels are unchanged from 0.1.1, while their provenance binds the new emitted image. `media/capture.json` records the emulator, image, plan and screenshots. The maximum-AMP, four-voice and MIDI-selector screenshots have separate Octemu regression provenance.

Browser runtime reservation remains 10,586,112 bytes (native shared arena plus logger reservation), with a reported runtime extent of 90,268 bytes. These are shared build extents, not complete Synth ownership or worst-case stack/lifetime bounds. Worst-case ColdFire cycles and DSP transport overhead are unmeasured. Hardware on both models, maximum simultaneous tracks, external MIDI note/CC traffic, modulation, p-locks, scene sweeps, effects, saved project/Part reloads, non-default speed/length, swing, loop/restart transitions and neighbouring sample playback remain untested.

`evidence/release-0.1.1/` retains the previous reports and approval as historical context. They do not qualify 0.1.2. `qualification.example.json` remains an incomplete worksheet. The owner authorized this experimental release despite the disclosed qualification limits. The current source-bound approval is in `sdk/synth-build-approval.json`; version-matched release notes, catalog and compiled packages are updated together. Hardware, timing and memory quantities remain unknown.

## Repository validation

The fixes originated at `73490ef77f36bf523bc28f2b385d62e331ec7c5c`; current compiled code and exact release-image identities are recorded in `evidence/regressions.json`. The earlier draft's 167-file / 1,077-test result remains in `evidence/software-checks.json` as historical evidence. The 0.1.2 release runs `npm run check -- --base origin/main` and `module:doctor -- synth` against the promoted source and current compiled packages.

The release preserves every non-Synth package payload and recipe against the main-branch baseline. The retained Analog BD native matrix is checked against the current packages: 130 native OS and GNU bootloader comparisons, six matching refusals and five complete firmware round trips. Its global source-inventory binding changes only after those checks; Analog BD source and package bytes are unchanged. These software comparisons do not qualify hardware.
