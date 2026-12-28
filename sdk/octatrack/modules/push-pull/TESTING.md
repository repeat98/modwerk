# Push Pull testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Render gate (dsp_host, 13 December 2026, this draft)

`python3 verify.py`: every gate passes (bit-exact against reference.py at defaults, the dearest setting, every CPS and KPS, automation, trig split, dirty state, two seeds, over-range words, two instances, TUBE and DELTA; silence and burst tails end in digital silence; the fixed-point build within 0.3 dB of the float design from 40 Hz to 12 kHz). Cycle meter: 247.2 instructions a sample at the defaults, 328.8 at the dearest setting (worst stock SPRING REV: 314).

## Sound quality (npm run fx:audit, dsp_host renders, this draft)

- Flat (defaults) and EQ only at its dearest (LBA, HBA 127, KPS 16, HQ 0): every row ok, aliasing under -94 dBc, idle digital silence, DC ok.
- TUBE (14 December 2026, parallel harmonics): TUBE 64 and 127, every tone row ok, aliasing at or under -62.8 dBc, the output level of a -12 dBFS tone unchanged (-12.0). At TUBE 127 a -1 dBFS 1.1 kHz tone at OUT 0 touches full scale (the harmonics add level). The series curve before it took up to 4 dB off a loud bass's fundamental (developer: the low end lost its weight at 127). Dearest setting: only the -1 dBFS tones at 5.3 and 9.1 kHz hit the rails, from HBA's +18 dB at OUT 0.
- Idle: digital silence at every setting. DC after 1.5 s: at most -54 dBFS (limit -45).

## Knob clicks (block-phase step census, dsp_host, this draft)

A 438.75 Hz tone at 0.3 FS while each knob turns: LBA -88.6, HBA -77.3, HQ -95.5, OUT -90.6, TUBE -62.5, CPS -70.0, KPS -69.4 dBFS. LBA's two gains glide per sample (was -55.3 before). TUBE, CPS and KPS still step once a call: not yet fixed.

## On the unit (14 December 2026, MKII, OS 1.40C, development base 355cfdfa, package fdd6a9f882cb, commit 27c5ce01)

Agent's stage (`npm run test:procedure -- push-pull --package …`, the development package built with `--cycles 330 --cycles-kind executed --state 82`; the default 600 modeled cycles was refused by the loader as RUNTIME_CYCLES):

- Steps 1, 3, 4, 6–10 passed: the base accepted the package, selftest passed with modules 1/1 intact; device:test placed PUSH PULL on six tracks at once (peaks CPU 70.3 %, longest frame 382 µs); a 120 s soak of 2400 operations passed; Part 1 on D02 was put back, working = saved.
- device:price: at rest frame +0.1, CPU −0.1; in use frame +0, CPU +0, DSP +4.1 points. PUSH PULL on T1: core 1 54.2 %, on T5: core 0 52.3 %; all at once CPU 69.1 %.
- By hand, in a 120 s trial: PUSH PULL is the last row of T1's FX1 chooser; picked with YES. Page 1 shows CPS, LBA, KPS, HQ, HBA as in the README; SETUP (FUNC+FX1) shows TUBE, OUT and DELTA. Turned CPS to 150, LBA to 60, KPS to 16, HBA to 40, TUBE to 64 and DELTA to ON; every value showed on screen. CPS, KPS and DELTA move one word per several encoder steps. The trial ended with no crash, stall, freeze or skipped track logged and rolled back; FUNC+FX1's chooser then no longer listed it; a Part reload brought EQUALIZER back on T1.
- `device try --pick T1:FX1:PUSH PULL` (and `PUSH_PULL`) did not find it in the chooser, while device:test's own pick did; picked by hand instead.
- Not run: audio over USB (`rec`) with a sustained sound, FX2, a Part with it saved, the edge cases below.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Six instances, both cores | DSP cost 330 executed a sample | device:test, all at once | passed, CPU 69.1 % |
| Pick on a busy pattern | admission at the 85 % line | not run: preflight asks for at most 6 tracks with trigs | not run |
| Save in a Part, reload, power cycle | stored knob bytes, stepped knobs | not run: needs a Keep, the developer's | not run |
| Loud kick and bass at LBA 127, OUT 0 | +14 dB shelf reaches full scale | not run on the unit: offline renders peak under 0 dBFS at OUT 32 | not run |

Developer's stage (14 December 2026, their MKII on the flashed base 0.8.6 e05aee5b, `npm run module:dev` trials of 120 to 600 s, as reported):

- LBA on a kick and bass loop: the low end fills out ("вроде да").
- DELTA: heard the mids rather than the bass; explained (the dip and the phase shift), kept as it is.
- KPS drew as a round dial, not a switch: the set became 3, 4, 5, 8, 10, 12, 16 kHz; stock's switch draws at most five, so it stays a labelled dial.
- "I turn it and hear no change": LBA and HBA bunched their boost in the top third. Made even in dB along the knob, and the high shelf cut halved, as asked.
- DELTA drawn as the horizontal two-state switch, as asked.
- On build b521876c8 (600 s trial, no crash, stall or skipped track logged): "вроде все хорошо".
- TUBE at 127 (the series curve): "a little of the bass's weight goes, and little else of TUBE is heard". Rebuilt as parallel harmonics (9a025ebe0); developer, 14 December 2026, flashed base 0.8.6: "with DELTA, TUBE is heard well".
- CPS and KPS changed while playing: no clicks heard.
- "After a new trial the module sometimes does nothing, DELTA too": base issue #2550, reproduced 14 December 2026 on the MKII, RAM-booted development twin 355cfdfa (`device ui` reads the running FX ids). Part 1 saved with PUSH PULL on T4 FX1. Trial 1: T4 ran PUSH PULL by itself. After its rollback T4 ran NONE, and in trial 2 it stayed NONE while FUNC+FX1 opened with the cursor on PUSH PULL and its SETUP page shown; YES there changed nothing, so the knobs drew but did not reach the audio. Picking LO-FI, then PUSH PULL again, loaded it (T4 ran PUSH PULL). Not a fault of this module; the earlier "turning, no change" reports were probably this.
- The same on the developer's flashed base 0.8.6 (e05aee5b) with its 7 kept modules, 14 December 2026, by ear (DELTA ON, LBA, HBA and TUBE at 0: silence means PUSH PULL runs): right after a new trial, without picking again, the track played its sound (the slot empty); after FUNC+FX1, LO-FI, YES, then FUNC+FX1, PUSH PULL, YES, silence (it runs).
- Keep and power cycle (14 December 2026, flashed base 0.8.6 e05aee5b, kept beside the 7 modules; package 0b6604aa…, `device try --accept`: "kept on the card", card set 8 modules saved, 8 live). The developer picked it again right after the Keep (#2550), set the knobs, saved the project and power-cycled: no MISSING MODULES entry for PUSH PULL, the knob values came back, and it played at once without picking it again.
- Part save and reload on its own (without a power cycle): not reported on this package; reported ok on 1d3b2866, which has the same DSP source (below).

## Qualification run (14 December 2026, MKII, development twin 355cfdfa of base 0.8.6, release package 83cfa048, developer's OK for the Keeps)

`npm run device:qualify -- --keeps-ok --testing-entry run.md push-pull.mwrm` (package `83cfa048386060c92af5f7693e94080a5c297ed072004569901921c069f47968`, built with `--cycles 366 --cycles-kind executed --state 82`; the same DSP source as fdd6a9f8 and 0b6604aa, only the declared cycles differ):

- Installed and kept, then removed and kept.
- PUSH PULL on FX2 alone: T1 peak 482 ‰ of a frame, admitted in 116 ms; T5 peak 525 ‰, admitted in 115 ms.
- All at once, playing: PUSH PULL on six tracks, refused on two (T4, T8) by admission, as intended; CPU 722 ‰, T1-4 peak 764 ‰, T5-8 peak 695 ‰.
- Part switches: 12 of 12 ran their own effects within 3 s.
- Crash test: not run. Result: passed, no failures.
- Not covered: listening, the power cycle after it, MIDI, scenes and recording, modules beside other installed modules.

Afterwards the developer power-cycled; the flashed base 0.8.6 started with no modules, as the Keeps on the twin replaced both set files. Their set was restored with `device set … --accept`: Arr Rows 0.2.0, Defrost 0.1.0, Mute Modes 0.2.5, Play Modes 0.2.1, SIDECHAIN COMP 0.2.2 (bound to e05aee5b), Smart Reload 0.1.0, Songbook 0.2.4 (603a2f3e) and PUSH PULL 83cfa048. Trial verdict: no crash, stall, freeze or skipped track; kept on the card, card set 8 modules saved, 8 live.

## Recorded over USB (14 December 2026, MKII, development twin 355cfdfa, package 83cfa048, trials only)

MAIN recorded over USB while the agent drove the knobs on a playing pattern. LBA from 0 to 80 raised the low end by 4.2 dB, and a further 80 by another 2.9 dB. OUT turned down 30 steps lowered the output by about 10.7 dB. DELTA with every boost and cut at 0 left -90 dB, i.e. nothing. No dropouts in any take. Not verified: a scene lock on LBA (the scripted scene step did not run). These measure levels, not the sound.

## Another package, not this release: 1d3b2866 (15 December 2026, MKII, flashed base 0.8.6 e05aee5b)

A personal build of the author's, `1d3b286629ee54f0266d75573c53594437332292ac875507886b77b9c4bcf7db`. The DSP source is the one here; KPS is drawn as stock's seven-position switch instead of the labelled dial. Its results are kept apart from those of 83cfa048 above. This release keeps the dial: bases from 0.8.7 refuse that switch on an FX page (#3115).

- Kept beside the seven other modules (`card set 7, 8 modules saved, 8 live`); the set's trial logged no crash, stall, freeze or skipped track.
- The developer turned KPS through its seven positions: fine.
- The developer's hand checks, as reported, each "ok":
  1. CPS 150, KPS 16 and LBA about 64 saved in a Part, the knobs turned, the Part reloaded: the values came back, and stayed after a power cycle.
  2. A loud kick and bass at LBA 127 with OUT at maximum: no clipping heard.
  3. PUSH PULL on FX1 and FX2 of one track: both work on their own, and each DELTA hears only its own slot.
  4. LBA in a scene: the crossfader moves it.

## Emulator rehearsal (ot_emu with sound, 22 December 2026, package 83cfa048; not hardware evidence)

On the author's personal base 0.8.10 with the FX page fix of #3125, PUSH PULL the only module, one kick on T1 (main output peak -20.5 dB with the effect flat):

- Picked on FX1 and FX2 of T1; both pages drew.
- Part saved, CPS, LBA and KPS on FX1 and LBA on FX2 turned, Part reloaded: every value came back, no difference to the saved copy.
- LBA 127 raised the peak by 10.9 dB, the same on FX1 and on FX2. OUT at maximum alone raised it by 11.9 dB.
- Full scale is reached and the signal clips (runs of samples at one level, -4.3 dB on the main output): LBA 127 with OUT at +32 (604 samples in 2 s) or at maximum (2560), and LBA 127 on both slots with OUT 0 (2405). LBA 127 on one slot with OUT 0 did not clip on this kick. The README tells the player to lower OUT.
- FX2's DELTA with FX2 flat was silent while FX1 boosted: DELTA hears only its own slot. FX1's DELTA at LBA 0 left a -84 dB peak.
- LBA 127 locked in a scene, 0 in the Part: the peak was -20.5, -15.2 and -9.6 dB with the crossfader at the far end, the middle and the scene's end.

## On the unit with the FX page fix (22 December 2026, MKII, OS 1.40C, package 83cfa048)

RAM-booted development twin `e8c97b33` of the author's personal base 0.8.10 with the FX page change of #3125 (not a released base), the kept set skipped at the start (PROJ held), PUSH PULL the only module, trials only, nothing kept.

Procedure (`npm run test:procedure -- push-pull --package … --pick-pattern 6 --measure-pattern 3`, revision 66944f3f3, bank F): steps 1-4 and 6-10 passed; step 5 left out (the rehearsal above).

- Scripted pass: picked on FX2 of T1 and T5 alone (peaks 656 and 535 per mille of a frame), then on six tracks at once and refused on two by admission; longest frame 398 us; 12 of 12 Part switches.
- Soak of 120 s: passed. `device:price`: at rest frame +0, CPU +0.1; in use frame +0.2, CPU +0.3. Admitted alone on the empty pattern (longest frame 53.7 %) and on F03, trigs on five tracks (87 %): 0 dropped, 0 stalls.
- Two earlier starts did not count: Kits' own PART menu stopped step 6, and in bank E a Part already named the author's own PUSH PULL on T8, so step 7 could not put that track back.

By the agent, T1 of F03 (a loud kick, the other tracks muted), MAIN recorded, 20-120 Hz level in dB:

- PUSH PULL on FX1 and FX2, both pages drew. Two takes with it flat: the same, -31.3.
- LBA 127: -22.4. With OUT at maximum: -19.9, and 200-800 Hz rose 13 dB: it clips. LBA 127 on both slots with OUT 0: 200-800 Hz rose 10 dB.
- FX2's DELTA with FX2 flat: silent (-76 dB peak) while FX1 boosted.
- LBA 127 in an empty scene, 0 in the Part: -31.3, -26.3, -22.4 across the crossfader.
- Afterwards the Part was reloaded: no difference to the start.

The developer, same trial, LBA 127 on that kick, as reported: all ok; it starts to overload at about OUT +20, "nothing really terrible heard". They noted that KPS is the labelled dial here, not the seven-position switch.

Not run on this package on a unit: a Part saved with PUSH PULL's values and reloaded; a power cycle with it kept.

## Package 090c102b: gliding knobs, KPS as a switch (23 and 24 December 2026)

A code review by a fresh agent found that TUBE kept its DC blocker's memory while off (a -8.5 dBFS thump when set again over silence) and that HBA, HQ, KPS and TUBE stepped. The source now glides every setting, blocks DC on TUBE's harmonics alone and works the knobs out once a block. KPS is now stock's seven-position switch (`STEPPED`). Every hardware result above is of an earlier package; this one's is at the end of this section.

- `verify.py`: passes. New checks by number: eight knob jumps without a click, TUBE set again over silence silent, TUBE's harmonics, four gains, and the budget. With TUBE_H2 cut to 0.05 or HIGH_CUT to 0 it now fails; before, it passed.
- Cycles (`-meter`, every trig split): dearest setting 362.8 unsplit, 363.9 worst (was 320.0 and 365.5); defaults 296.4 (was 247.2). A first version declaring 417 was refused by the base in the emulator (RUNTIME_CYCLES; an executed figure may be at most 414).
- With TUBE on, the lows are no longer thinned by the DC blocker: +0.5 dB at 30 Hz, +0.2 dB at 50 Hz. The harmonics' levels are unchanged.
- Emulator with sound (not hardware evidence), development package 2cdc667c beside 83cfa048, base twin e8c97b33, a kick on T1: flat, and with LBA 80, HBA 90, OUT 45, the recordings are identical sample for sample. TUBE 127: the first 50 ms 0.4 dB louder, the rest within 0.1 dB. TUBE, HBA and KPS switched while playing: no sudden step. DELTA flat: silent. Part saved, TUBE, LBA and KPS turned, Part reloaded: no difference.

Emulator, package 090c102b on a development twin of the unreleased combined base 0.8.11 (80cbb6d4), 24 December 2026 (not hardware evidence):

- Listed in the FX1 and FX2 choosers and picked in both. KPS draws all seven positions with its word below: 3, 4, 5, 8, 10, 12, 16.
- With sound, a kick on T1, against recordings of 83cfa048: flat, and with LBA 80, HBA 90, OUT 45, identical sample for sample. TUBE 127: the first 50 ms 0.4 dB louder, the rest within 0.1 dB. KPS switched 10, 3, 16, 4, 12 while playing: no sudden step.
- Part saved, TUBE, LBA and KPS turned, Part reloaded: no difference.
- Beside Songbook, Arr Rows, Smart Reload, Mute Modes, Play Modes, Kits, Defrost and Bus Comp: project saved, power cycle, all nine modules back; LBA, KPS, HBA, TUBE, DELTA and a KPS lock on step 1 unchanged.

On the unit (26 December 2026, MKII, OS 1.40C, RAM-booted development twin 8d7eda73 of the author's personal base 0.8.11 `cf0e6ea6`, package 090c102b the only module, trials only, nothing kept):

`npm run test:procedure -- push-pull --package … --no-emulator --pick-pattern 6 --measure-pattern 3`, one run, revision 0416f0ff5, F06: steps 1-4 and 6-10 passed, step 5 left out.

- Scripted pass: picked on FX2 of T1 and T5 alone (peaks 566 and 499 per mille of a frame), then on six tracks at once, refused on T4 and T7 by admission; longest frame 412 µs; 12 of 12 Part switches.
- Soak of 122 s: 2400 operations, 265 pattern changes, no crash, stall, freeze or skipped track.
- `device:price`: at rest frame +0, CPU -0.3; in use on T1 frame -0.3, CPU -4.4 (lower with it on, not explained; not a saving), DSP +10.3 on its core. Curve -4.3, -1.1, +1.1, -3.0: first 1.1, each 1.1. Admitted on F06 (longest frame 40.2 %) and F03 (78.2 %), 0 dropped, 0 stalls.
- Bank F read before and after: all 16 patterns and four Parts the same.
- Not run with this package on a unit: listening, every control by hand, `rec`, MIDI and scenes, other modules beside it, a saved Part or project reloaded, a Keep, a power cycle.

## The current package 9fb521dd: the knobs once a block wherever a trig lands (27 December 2026)

A second review by a fresh agent found one fault in 090c102b: when a trig moved a block's split from frames 9-15 to 1-7, one block worked its knobs out twice, about 416 instructions a sample where 366 are declared. The sound was right. The knobs are now worked out in a block's main call only (the dispatcher's flag). Every hardware result above is of an earlier package; this one's are below.

- `verify.py`: 76 checks pass. New: one working-out a block for all 256 pairs of an old and a new split; six renders where the split moves while knobs jump, bit for bit the model; their cost is that of a steady split.
- Cycles (`-meter`): dearest setting 362.8 unsplit, 363.9 worst; defaults 296.3. 1484 program words, 92 state words, 6954 bytes.
- Stress, eight instances on both cores (as under Performance): 0 stray writes, 0 clobbers, 0 hangs, peak 1454.6 a sample.
- Emulator with sound (`ot_emu`, 28 December; not hardware evidence), on development twins of a 0.8.11 build (80cbb6d4) and of the released 0.8.12: in FX1 the recordings equal 090c102b's, flat and with the EQ up sample for sample, with TUBE 127 within -90 dB; FX2 sounds as FX1; LBA, HBA and KPS moved while playing left no sudden step; a saved Part came back whole after its knobs were moved, three times on 0.8.11 and once on 0.8.12. One earlier run stopped on a 20 s timeout after a Part save while the computer was overloaded; it did not recur. In the silent emulator on 80cbb6d4, beside eight other modules: after SAVE PROJECT and a power cycle the set, every knob value and a KPS lock were as before.
- Simulated with the model: TUBE 127 with a 0.9 full-scale tone near 2.15 kHz, KPS 3, HBA 127, HQ 0 and OUT 20 passes full scale and leaves a folded product 45 dB below the tone; a 1 kHz tone, under -104 dB.

### On the unit (28 December 2026, MKII, OS 1.40C, development twin 7a94a76d of base 0.8.12 in RAM, commit 4594c861)

- `npm run test:procedure`: steps 1-4, 6, 7, 9 and 10 passed; step 5 (emulator) left out. PUSH PULL on six tracks at once (T4 and T7 refused by admission), 12 of 12 Part switches, longest frame 412 µs.
- **The first soak does not count:** 2400 operations but 0 pattern changes. The test project had TRANSPORT and PROG CH RECEIVE off, so it ignored the MIDI; the tool still said "passed".
- **Soak repeated** the same day with both on, after a MIDI START and a program change were seen to land: 122 s, 2400 operations, 314 pattern changes, no crash, stall, freeze or skipped track; CPU at most 662 per mille. The module was installed but on no track. The Part was unchanged afterwards, so the soak's knob and level messages did not land: it shows pattern changes, starts and stops only.
- `device:price`, first run, 3 readings: at rest frame +0.3 % (longest +2.2), in use DSP +9.9; its readings at rest varied by up to 0.5. So it was repeated with 9 readings, and that run is the recorded price: at rest frame 0, CPU +0.1; in use frame -0.2, DSP +10.4. Admitted alone on the empty pattern (40 %) and the medium one (80.3 %), 0 dropped, 0 stalls.
- By hand, on T1 FX2 and T5 FX1 with different settings: each kept its own values; all eight knobs reached both ends while playing; Part 1, 2 and 1 again while playing kept them; the main and SETUP pages looked as the README says. SETUP opens on a quick double press of the FX key; a second press a second later does not open it.
- Listened to by the author on F03 (PUSH PULL on T1 FX2, Bus Comp on T8 FX1): "listened to both modules, all OK".
- Afterwards the unit was as before: Parts of bank F byte for byte, no module left, no new crash or stall record.
- **A Part saved and reloaded** (the evening of the same day, the same base in RAM, 9fb521dd alone, ScRATCH F05, Part 2, PUSH PULL on T3 FX2 and T6 FX1). All eight knobs were set and the Part saved, every knob was turned to another value, and the Part reloaded, once stopped and once while playing. Each knob came back to its saved value on both tracks, and the whole Part (6322 bytes) equalled its saved copy. Bank F's 16 patterns and four Parts were the same afterwards; no new crash or stall record.
  - It took two runs. In the first the whole Part also came back equal, but the script turned CPS, KPS and DELTA one click at a time, which does not move a stepped knob on the unit: on T6 those three were the same before and after, so that run did not test them. The second run turned them with more clicks and passed.
  - Not tested: the saved Part after the unit was switched off and on.

### Kept on the unit (28 December 2026, MKII, OS 1.40C, flashed base be884ac6: the author's own build of 0.8.11 with two base fixes)

- Package 9fb521dd kept with ten other modules (Songbook, Arr Rows, Smart Reload, Mute Modes, Play Modes, Kits, Defrost, Bus Comp, Quick Resampling, Sidechain Compressor). The first cold start brought all eleven back.
- The author's own project, which uses PUSH PULL, was saved and later opened again after restarts. In the last test three restarts in a row passed, by the author's report: the project was in place each time. An earlier restart that day opened one bank blank; the card's copy was right. No link to PUSH PULL was found and the cause is not proven: the unit may have been switched off before the project had finished loading.
- **SIDECHAIN PAUSED / DSP MEMORY** appeared beside Sidechain Compressor on the pattern whose Part has PUSH PULL. After a minute stopped on a pattern without it, and back, KEY and MON were there again (author's report). It returned after a restart on that pattern, and not after restarts on the pattern without PUSH PULL.
- Why, seen in the emulator with sound (not hardware evidence): PUSH PULL's 1484 words sat at the top of the T5-8 DSP memory, where the Sidechain engine needs 710 words. It moves down only into one free run of 1484, and 1232 were free. After a pattern without PUSH PULL the engine takes the top first and both fit.
- Not tested with this package: its knob values compared one by one after a power cycle, MAIN and CUE recorded for dropouts, MIDI control, scenes, recording, the sidechain's ducking heard beside it.

## Stock flows

Not tested.

## Bases

The earlier package 83cfa048: The hardware results of 14 and 15 December are on base 0.8.6 or its development twin 355cfdfa; those of 22 December on the personal 0.8.10 twin. A released base 0.8.7 or later: not tested on a unit.

Package 090c102b ran on a unit on 26 December 2026, on a twin of the author's personal base 0.8.11; the released 0.8.11: not tested. Package 9fb521dd ran on 28 December on the development twin of the released 0.8.12, loaded into RAM; that base flashed: not tested. The same day it was kept on the author's flashed base be884ac6. It needs a base with the FX page fix of #3125. DELTA names stock's two-state switch (`0x40046f10`), and by the source of bases 0.8.7 to 0.8.10 (`recipe_end` in `fxpage.c`) such a page is refused, so PUSH PULL would install and be missing from the FX lists there. The author's personal build 1d3b2866 (above, same DELTA) was listed and worked on the MKII with that fix on base 0.8.10 (`6627789e`, flashed 21 December 2026).

## Performance

`evidence/performance.json` (27 December 2026, source d5e552faff24…, stamped by `npm run perf:audit -- check sdk/octatrack/modules/push-pull/evidence/performance.json --stamp`). The stock figures are of 14 December:

| check | result |
| --- | --- |
| record | dsp record for push-pull@0.1.0-experimental |
| cycles | 4 x 362.8 = 1451.2 of 3120 per sample per core (47 %), measured 363.9 per instance |
| stock benchmark | 363.9 vs EQUALIZER 138 (2.64 x); the dearest stock effect is DJ EQ, 293.4; justified in the record |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

- Cycles: dsp_host `-meter` through verify.py's `run`, one instance, 65,536 frames of 0.7-RMS stereo noise, every trig split 0-15. Defaults 296.3 unsplit, 297.5 worst (split 1); dearest setting 362.8 unsplit, 363.9 worst (split 1). Stock figures: `benchmark_stock_dsp.py` on the author's own OS 1.40C image (EQUALIZER 138.0, SPRING REV 257.5, DJ EQ 293.4).
- Stress: dsp_host, both cores, eight instances, `-guard -guard-shared -dirty 0x5a`, 2 s and a 2 s tail: 0 stray write regions, 0 clobbers, 0 hangs; per-core peak 1454.6 a sample (block 0, the inits).
- CPU price of package 9fb521dd (`resources.cpuPrice`, `evidence/cpu-price.json`, `evidence/frame-cost.json`): the run of 9 readings of 28 December above, 0 % of a frame (the run of 3 readings before it: 0.3 %). Package 090c102b, 26 December: 0 %.
- The earlier package's, written by `npm run device:price -- --write --curve T1,T3,T6,T7` (package `83cfa048` declaring 366 executed cycles, development twin 355cfdfa of base 0.8.6, MKII, OS 1.40C, the bank and Part the unit was on, 14 December 2026): 0.2 % of a frame; at rest frame -0.2, CPU -0.2; in use frame +0.2, CPU +0, DSP +5.4 / +0.3. Curve on T1 T3 T6 T7: +0.8, -1.7, -2.3, -3.3 (first 0.8, each 0); admitted on the empty pattern (longest frame 93.7 %) and the medium one (98.2 %), 0 dropped, 0 stalls.
- On the unit (test procedure, twin 355cfdfa): six instances at once, CPU 69.1 %, peak 70.3 %, longest frame 382 µs; `device:price` at rest: frame +0.1, CPU -0.1.

## Screenshots

Read over USB from the author's MKII and kept as captured (no edits).

- `media/push-pull-chooser.png` (FX1 SETUP list, PUSH PULL its last row): 14 December 2026, development twin 355cfdfa of base 0.8.6, package 83cfa048, a 110 s trial.
- `media/push-pull-page.png` (FX2 page) and `media/push-pull-setup.png` (FX2 SETUP: TUBE, OUT, DELTA): 28 December 2026, development twin 7a94a76d of base 0.8.12, package 9fb521dd, a timed trial, T1 FX2 at its defaults. Until that day the page picture was an emulator capture of package 090c102b.

SETUP opens with FUNC and the FX key held together, or with a quick double press of the FX key. A second press a second later leaves the page as it is (28 December, over USB).
