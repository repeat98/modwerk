# Glitchbox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

1 December 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`); no label is a prefix of another, case-blind; state inside X:(r7+$00..$5f); every lua offset within 7 bits; proc returns with m4 and m5 linear again. Bit for bit against `reference.py`: every TYPE and VAR glitching at every slice, the defaults at 90, 120 and 174 BPM, TIME 1/4 and 1/2 at 120 BPM over 5 s (glitches through every chunk), every knob swept while glitching, a tempo word changing the slices, a 5-frame trig split every block, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every type at the dearest setting; a burst's tail ends in exact silence; after 1 s of noise and then silence, every type at TAIL 127 is silent from 7 s on.
- `python3 -B test_reference.py`: 22 of 22 passed (constants against their formulas, slice lengths at four tempos, MIX 0, and ACT 0 at MIX 95, within 1 LSB of dry (2 LSB at MIX 96 exactly), ACT 0 at MIX 127 silent, the glitch whole from MIX 96, ACT setting how often, all twelve TYPE/VAR combinations sounding different, SHAP's fade rising evenly, the tail ringing on and longer with TAIL, falling silent within 6 s after the input stops at TAIL 127, a glitch level with a mono tone, a glitch starting on TIME's grid and lasting whole slices at 1/4 and 1/2 at 120 BPM, DIRT holding samples and changing the sound, WIDE alternating sides on a mono track, RAND varying repeat counts, DGRD changing only the tail, everything silent within 4.2 s of the input stopping (each TYPE's VAR C at TIME 1/4, STUT C at 1/2) and the watch cleared when it returns, STUT B's gate leaving dips through the duck at MIX 96, the dry filling the fades (no window of 4.5 ms inside a glitch under half the tone's peak; the build before failed it at 38 %), silence).
- Cycle meter, executed instructions a sample, on the head: 200.0 to 204.3 glitching at every slice across the twelve combinations and at the dearest setting (TAIL 127, MIX 127, RPT 8, VAR D, with DIRT, WIDE, RAND and DGRD at 127: CHOP 210.5, STUT 207.7, ARPG 207.4); 207.4 to 210.5 on TAIL's ring-freeze path (TIME 1/4, RPT 1, TAIL 127). Trials since TAIL were built with `--cycles 145`, from the envelope duck on with `--cycles 150`, from the MIX remap on with `--cycles 160`, from STUT B's gate on with `--cycles 175`, from the second page's four knobs on with `--cycles 210`, and from the silence watch on with `--cycles 215`.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## On the unit

### Test procedure: glitchbox (package 1ae4be59, the grid-drift fix, the shipped build) 0.1.0-experimental, 2026-12-05

Build: revision `c7724e2126f1`, package `glitchbox.mwrm` SHA-256 `1ae4be591343727b7fb82eeaf3da28bfb0715c0b61d35f73cadc75ed18d809e0`. `npm run test:procedure -- glitchbox --package <run>/../glitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 623 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure glitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- glitchbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../glitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../glitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../glitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 1ae4be59 (the grid-drift fix), Glitchbox on T1 and T5 FX2 (both cores) while the pattern played: CHOP with ACT 127 at RPT 4; TYPE changed to ARPG and then STUT mid-glitch (the remainder rule across a TYPE change); the ring-freeze path with RPT 1 and TAIL 127 at TIME 1/8 and at 1/2; CHOP at RPT 2 and ARPG after it. Health after each: 0 stalls, 0 errors, no crash, CPU 649-702. After STOP: stall none recorded; latest entries 279.0 and 7.9 us late, 0 in the guard's 80-190 us window, no skipped frame. TIME 1/4 and RPT 3, 5 and 7 were not set exactly on the unit (the stepped knobs' encoder acceleration overshot); they run bit for bit in dsp_host (verify.py; test_a_chunks_repeats_add_up_to_the_chunk). The timing by ear is the author's. STOP, Part reloaded (working = saved), the trials rolled back | `device try`, `pick:T1:FX2:GLITCHBOX`, `pick:T5:FX2:GLITCHBOX`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | h-chop-rpt2.png, h-arpg.png, h-stut.png, h-freeze.png, h-freeze14.png |
| 12 | Submitter's own stage | unit | passed (reported by the author): kept on the flashed base, played, Part saved and reloaded, power cycle; see below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A chunk's repeats add up to the chunk (the fix) | every CHOP and ARPG repeat was chunk // RPT, so a glitched chunk ended up to RPT - 1 samples early and the grid slid ahead | test_a_chunks_repeats_add_up_to_the_chunk: CHOP, STUT and ARPG at RPT 3, 5 and 7 (fails on the old model: CHOP at RPT 5, 5,508 of 5,512); verify.py bit for bit; on the unit CHOP at RPT 2 and 4 | passed |
| TYPE changed mid-glitch | STUT spends what is left of the chunk; CHOP and ARPG must never take more | verify.py's knob sweep (STUT, ARPG, CHOP while glitching) bit for bit; step 11 (ARPG, then STUT, mid-glitch) | passed: a first version of the fix diverged here in dsp_host and was corrected before any package |
| Both DSP cores, six at once | the ring is read and written every sample | step 7 (T1 and T5 alone, then T1-T8); step 11 (T1 and T5) | passed: six placed, CPU 712, core 1 peak 630, core 0 peak 713 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The frame-cost curve, playing | the per-call scheduling runs on the frame | step 9: `device:price --curve T1,T3,T6,T7` | passed: adds +0.9, -1.8, +4.6, -2.4 (first 4.6, each 4.6); empty admitted (longest frame 36.4 %), medium admitted (87 %), 0 dropped |
| TAIL 127 with RPT 1 (the ring-freeze path) | a long tail freezes the ring; a glitch due on it ends the tail | step 11 at TIME 1/8 and 1/2; verify.py at TIME 1/4, 95 BPM | passed on the unit (1/8, 1/2) and in dsp_host (1/4) |
| TIME 1/2 below 42 BPM | up to 32 chunks so a slice stays within the ring's reach down to 30 BPM | verify.py: STUT and CHOP at 30 BPM, bit for bit | passed in dsp_host; not run on the unit at 30 BPM |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD, and the base refuses a buffer over the window |
| Persistence | knob bytes saved in the Part | step 12, the author on the flashed base | passed (reported by the author): "everything survived" |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 1ae4be591343, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage on 1ae4be59: kept, played, Part reload and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

The author's Octatrack on its flashed base ddb56b72 (OS 1.40C): RAM trials of 120 s with `npm run module:dev -- glitchbox --cycles-kind executed --state 64 --buffer 15870 --slots fx2`, one instance, on builds of this branch before the head. Every trial installed and rolled back with no crash, stall, freeze or skipped track logged, except where noted. Builds before TAIL were trialled with `--cycles 130`, under the 134.5 to 138.7 later measured for them; from TAIL on, `--cycles 145`. Reports are the author's, as given; the changes follow each.

1. 1 December 2026. Reported: no clicks or dropouts; MIX kept a lot of the dry track (the glitch side then played the live track between glitches). Changed: the glitch side silent between glitches, MIX default 64.
2. Reported: SHAP had little effect (its fade grew from 1/64 to only 1/33 of a repeat by the knob's middle). Changed: the fade rises evenly, 1/64 at 0, 1/4 at 64, a full swell at 127; CHOP C doubles it.
3. Reported: full MIX seemed lower than the dry track. Changed: +3 dB on the glitch, limited at full scale.
4. Reported: ACT seemed to do nothing (a glitch lasted RPT slices and the ring then recaptured for a slice or two). Changed: a glitch fills one slice with RPT repeats, the ring keeps recording, and ACT is the share of slices that glitch.
5. Asked: temper ACT, more difference between the variations and between the types. Changed: ACT scaled so 127 glitches about 70 % of the time (model: 24, 31, 55 and 72 % at 32, 64, 96, 127); STUT a ratchet (2756, 1378, 689, 344, 172, 173 samples for 1/16 at 120 BPM, RPT 6); CHOP B always pitched, CHOP C reversed; ARPG B a falling minor arpeggio, ARPG C octave leaps; D variations crushed to 9 bits.
6. Asked for longer tails. Changed: a TAIL knob (slot 5): the last repeat keeps looping under a decaying gain, about 50 ms near 0 to about 3 s at 127; the ring freezes if its writer would reach the looped window.
7. The TAIL build (9f2dfe02), four trials. The second trial's rollback was refused by the unit ("Device refused enter: unsafe"); the author was asked to power-cycle, and the later trials rolled back cleanly. Reported: MIX did not seem to work, and the effect kept going after the transport stopped. Found in the model: a glitch starting while a tail had frozen the ring left it frozen, and its own tail kept it so, looping stale audio for good (at TAIL 127 it never fell silent); and a glitch played about 3 dB under a mono track. Changed: a glitch always records again (its window lies behind the writer), so every type falls silent within about 0.6 s after the input stops; the glitch plays at half the mono sum, level with a mono sample.
8. That build (620771d1), one trial. Reported: MIX changed nothing audible. Knob E reaches the engine (published effects on the same donor read it at x:(r6+$4) the same way), so the design was at fault: with the glitch side silent between glitches, MIX mostly set the level. The author chose: the track plays dry between glitches, and MIX sets how far a glitch replaces it. Changed: the dry glides (64-sample time constant) to 1 - MIX while a glitch plays and back to the whole track after it; a tail echoes over the dry at MIX. Where a glitch ends the two overlap briefly, up to 8 % over the dry peak in the model.

9. That build (1fa75f80), one trial. Reported: glitches at MIX 0, and with ACT 0 too, though knob E read MIX 0 on the screen; nothing else in the Part used the slot, as far as the author knew. In the model MIX 0 and ACT 0 are the dry track within 1 LSB, so the sound came from outside the model. Found in the source: proc returned with m4 and m5 still holding the ring's modulus ($3dfd), where every published DSP effect resets the modifier registers it changes to linear before it returns. Code that runs after an effect and addresses with r4 or r5 would then wrap inside 16K, which could be heard whatever MIX and ACT are (not confirmed on the unit: the flashed base answers no development requests). Every earlier trial ran with this fault, so the reports above may be partly about it. Changed: proc resets m4 and m5 to linear where it returns; a new verify.py gate checks it (it fails on the build before).
10. The head (2a13f743, m4 and m5 reset), first on the flashed base: reported dropouts at MIX 0 and ACT 0 that stopped when FX2 was set to a stock effect. Then, with the author's OK, on the development twin of the same base (117eb07f, RAM boot), project "Mang112 95", Part 1, pattern A01 playing:
    - Picking GLITCHBOX on T1 or T2 FX2 in a fresh trial was refused without a message: the chooser showed GLITCHBOX, `ui` showed the slot running NONE, `pick:` timed out after 5 s, and the trial's refusals counter rose by about 260 per pick. After a Part RELOAD in the same trial both picks ran within 116 ms. Seen in three trials; why the pick is refused is not known. A refused pick retried this way is the likeliest source of the dropouts, which would mean Glitchbox was not running in the trials where they were heard.
    - With Glitchbox running: T1-4 DSP mean 31 % without it, 43 % with it on T1, 48-50 % on T1 and T2; frame interrupt peak 83-87 %, frame gap 377-383 us and no late entries in all three. Six readings each, `stats`, `gap`, `guard`, `late`.
    - With Glitchbox running on T1 and T2 and T1 at ACT 0 and MIX 0, the author heard T1 clean, without dropouts.
    - The first RELOAD discarded the Part's unsaved edits (Glitchbox on T1 and T2 FX2 with the author's settings, T1 FX1 NONE); the saved Part has FILTER and DELAY.

11. That build (a2c2d6ef) on the twin, with Glitchbox checked running on T1 FX2 before the author listened: reported dropouts, unsure whether from Glitchbox or the DSP. Read during that trial: no late entries, no skipped frames, longest frame gap 419 us, no stall, the slot running throughout. So the unit dropped nothing; the likeliest cause is the sound itself: each repeat fades to silence at its ends (SHAP) while the dry is ducked by the whole MIX, which leaves holes (at the defaults four dips of about 8 ms a glitch). The author chose: the dry ducks with the repeat's envelope. Changed: while a glitch plays the dry is 1 - MIX x env, so it fills each fade and at MIX 127 the repeat replaces it at its peak; the dry no longer glides. Cost: 3.6 instructions a sample more (the duck's 11 less the glide's 6 and the block's snap); trials from here are built with `--cycles 150`.

12. That build (b869b9e2) on the twin, two trials with Glitchbox checked running on T1 FX2 (`--cycles 150`), both with no crash, stall, freeze or skipped track logged. Reported: "Sounds pretty good now".

13. Asked: more dramatic differences between A-D, 1/2 on TIME, sync to the tempo and play trigs, and FX1. Decided with the author: FX2 only (an FX1 slot's buffer is 3,072 words, 70 ms); TIME on a true note grid; trig sync needs the base's shared step clock (#2491), proposed to the owner. Changed: TIME 1/64 to 1/2; a slice longer than 7,900 samples plays as 2, 4, 8 or 16 chunks, glitches are decided only on TIME's grid and last the whole slice (before, a long slice was halved and decided at every half); CHOP B pitched 0.25, 0.5, 2 or 3x (was 0.5 to 2x); CHOP C reversed an octave down; STUT B gated to each repeat's first eighth (was half); STUT D five semitones a repeat (was three); ARPG C leaps over two octaves; D crushed to 7 bits (was 9). State grows to X:(r7+$00..$47) (72 words); not yet run on the unit.

14. That build (47a938ab) on the twin, three trials with Glitchbox checked running on T1 FX2 (`--cycles 150 --state 72`), each with no crash, stall, freeze or skipped track logged. Reported: "Sounds good, so far"; the TIME knob did not use its full range (six labelled values on a stepped knob fall back to a plain dial, so they filled only its first steps). Changed: TIME uses the wide-stepped dial, as RPT does; the engine is unchanged.

15. That build (e1a9356c) on the twin, two trials with Glitchbox checked running on T1 FX2, each with no crash, stall, freeze or skipped track logged. Reported: "Sounding really good"; asked for full MIX to be the glitches alone, with about 75 % where 100 % is now. Changed: D = 4/3 MIX scales the glitch and the duck (whole at MIX 96, where the repeat replaces the track at its peak, as 127 did before), and K = 4 (1 - MIX) caps the dry, so from 96 to 127 the track fades out everywhere and 127 is the glitches alone. Cost: 12 instructions a sample more; trials from here are built with `--cycles 160`.

16. That build (09389183) on the twin, two trials with Glitchbox checked running on T1 FX2 (`--cycles 160`), each with no crash, stall, freeze or skipped track logged. Reported: MIX "sounds really good"; STUT B did little. Found in the model: its gate silenced each repeat after its first eighth, but the dry's duck followed that gated envelope, so the dry filled every gap (the quietest 4.5 ms window inside a glitch stayed at the tone's full peak at MIX 96). Changed: the duck follows the whole repeat's envelope, and the gate shapes only the glitch, with the same fade slope; a new host test fails the build before. Cost: 13 instructions a sample more; trials from here are built with `--cycles 175`.

17. That build (761961da) on the twin: reported "sounds much better". Asked for more for glitchy industrial music; the author chose all four proposals. Changed, on the second page, each 0 by default so the sound is unchanged until turned: DIRT (B, slot 7): sample-rate hold of 1 + DIRT/8 samples, a crush mask MASKS[DIRT/16] with VAR's, and a drive x (1 + 3 DIRT) clipped at full scale then x (1 - DIRT/2), on the glitch only; WIDE (D, slot 9): each repeat panned +WIDE or -WIDE, alternating; RAND (E, slot 10): the chance of a random repeat count (1-8) a glitch, and a random pitch (T0), a reversal (at half the chance) and a random place in WIDE a repeat; DGRD (F, slot 11): in a tail, DIRT + DGRD x (1 - the tail's gain). Slot 11 (r6+$e bits 8-15) is read as the model and dsp_host pack it; no published module reads it on a unit yet. State grows to X:(r7+$00..$5f) (96 words). Found while building: `lua (r7+$58)` wrapped silently (its offset is 7 bits), a new verify.py gate refuses any larger offset. Cost: 202.3 instructions a sample at the dearest setting with all four at full; trials from here are built with `--cycles 210 --state 96`.

18. That build (784451b9) on the twin, several trials with Glitchbox checked running on T1 FX2 (`--cycles 210 --state 96`), each with no crash, stall, freeze or skipped track logged. Reported: "everything sounds awesome", except that at TAIL 127 the sound kept going after STOP; then that STUT C kept going, as the same piece repeating exactly, forever, at any TIME. Not reproduced off the unit: the model and the engine in dsp_host agreed bit for bit and fell silent within 2.7 s for every setting tried (STUT C at TIME 1/16, 1/4 and 1/2, ACT 30 and 64, 95 BPM; 40 random STUT C settings with every knob). Found in the model: after STOP glitches keep firing on TIME's grid (the timing is free-running), and at long TIME each tail freezes the ring about 44 ms in, so each new glitch can bring back audio from before the freeze. The cause on the unit is not known. Changed: a silence watch. After a second with the input under 64 LSB no glitch starts; after four seconds any glitch or tail stops, the glitch side goes silent and the ring records again. Sound coming back clears it at once. New gates: every TYPE and VAR at TIME 1/4, TAIL 127, 95 BPM is bit for bit the model and silent from 4.2 s after the input stops; a host test checks the same at 1/4 and 1/2 and that glitches come back with the input. Found while building: the silence check first loaded x0, which the decision then used as the slice length, so the engine never glitched (dsp_host showed it; the model has no registers). Cost: 210.5 instructions a sample at the dearest setting; trials from here are built with `--cycles 215`.

19. That build (2e59ecb3, the silence watch) on the twin, two trials with Glitchbox checked running on T1 FX2 (`--cycles 215 --state 96`), each with no crash, stall, freeze or skipped track logged. The author set STUT C, TIME 1/2 and TAIL 127 by hand (remote knob turns made during the author's own playing landed out of order and were stopped). Reported: "Everything seems to be working now".

20. 2 December 2026, the code review's fixes (0428f8e6): TIME 1/2 plays as up to 32 chunks, so a slice stays within the ring's reach down to 30 BPM (16 left it 11,025 samples long at 30 BPM); a glitch that comes due while a long tail has frozen the ring ends the tail and records again, so it never replays audio from before the freeze. A third finding, that the silence watch hears an exactly out-of-phase source as silence, was left as it is: the ring is mono, so such a source glitches to silence either way. The package was rebuilt (8d67a364) and the procedure below ran again on it.

#### The author's stage on 1ae4be59 (as reported)

5 December 2026 (UTC), the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 1ae4be59 kept in place of 8d67a364 beside the card's 20 other modules (`npm run device -- try glitchbox.mwrm --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set otherwise unchanged). The author played Glitchbox on a track's FX2, saved the Part, reloaded it and power-cycled: "everything survived".

### Test procedure: glitchbox (package 8d67a364, the review fixes) 0.1.0-experimental, 2026-12-02

Build: revision `f81eb6ce0902`, package `glitchbox.mwrm` SHA-256 `8d67a364e3459c4ad8cff894196791dd96641c5b6fa6076398467bad223af9ce`. `npm run test:procedure -- glitchbox --package <run>/../glitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run`, 632 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft glitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../glitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../glitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../glitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 8d67a364, the pattern played 8 s at TIME 1/2, RPT 1, TAIL 127, ACT 64 (the ring-freeze path, where a glitch now comes due on a frozen ring; freeze-set.png), frame interrupt peak 86.6 %, no late entry, skipped frame, stall or crash; STOP, Part reloaded, the trial rolled back. Both pages: the same screens as package 9dec7880 (media/capture.json); no control changed. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:GLITCHBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | freeze-set.png |
| 12 | Submitter's own stage | unit | done on 8d67a364: see the author's stage below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample | step 7 (alone on T1, then T5); step 9 on T1 FX2 | passed: T1 peak 473 per mille of a frame, admitted in 117 ms, T5 peak 560 per mille, admitted in 115 ms; step 9 in use: DSP T1-T4 +7.3, frame +0 |
| Eight instances at once | each instance its own ring and 96 state words | step 7: picked on T1-T8 FX2, playing | passed: CPU 728, T1-4 peak 633, T5-8 peak 708 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The frame-cost curve, playing | the review found the earlier curve's readings noisy, clamped from negative adds | step 9: `device:price --curve T1,T3,T6,T7`, which plays the pattern itself | passed: adds +4.3, -0.5, +3.2, +5.4 points: first 4.3, each 3.2; empty admitted (longest frame 36.6 %), medium admitted (91.3 %), 0 dropped, 0 stalls |
| A glitch due while a tail froze the ring (review fix) | the glitch now ends the tail and records again instead of replaying the frozen ring | step 11 at TIME 1/2, RPT 1, TAIL 127, ACT 64; verify.py and test_reference.py at TIME 1/4, 95 BPM | passed on the unit: no fault; bit for bit in dsp_host; the host test checks every glitch starts recording with a fresh chunk |
| TIME 1/2 below 42 BPM (review fix) | up to 32 chunks now, so a slice stays within the ring's reach down to 30 BPM | verify.py: STUT and CHOP at 30 BPM, bit for bit; test_reference.py: chunk 5,512 samples, 32 chunks | passed in dsp_host; not run on the unit at 30 BPM |
| Two instances, each with its own ring | dsp_host hands every instance the same allocator entry | step 7's six instances; the author's stage on T1 and T5 (9dec7880) | passed as far as observed: they ran together; the author heard each track glitch its own audio |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`, modulus $3dfd), and the base refuses a buffer over the window |
| STOP while glitching (the silence watch) | glitches follow the tempo, not the transport | the author on 2e59ecb3; verify.py for every TYPE and VAR | passed: silent after STOP as reported; verify.py silent 4.2 s after the input stops |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (Part switches) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8 | passed |
| A tempo change while glitching | slices follow the tempo word | not run on the unit | not run: verify.py holds a tempo change while playing bit for bit |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 8d67a364e345, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on 8d67a364 (kept, listened to, power cycle): "Everything looks good".
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

#### The author's stage (package 8d67a364)

2 December 2026, the author's MKII on its flashed base ddb56b72 (OS 1.40C) after a power cycle: package 8d67a364 kept with `npm run device -- try --accept` in place of 9dec7880 beside the 25 other kept modules (the card set read 26 modules before and after, nothing removed; no crash, stall, freeze or skipped track logged). Asked to set Glitchbox up on a track's FX2, try TAIL 127 with TIME 1/4, RPT 1 and ACT about 40 (each new glitch should cut the tail and replay what the track just played), optionally TIME 1/2 at 40 BPM or below, save the Part, power-cycle and check it is still there and working. Reported: "Everything looks good".

The record below is the run before the review fixes, on package f0dc08f6.

### Test procedure: glitchbox (package f0dc08f6, before the review fixes) 0.1.0-experimental, 2026-12-02

Build: revision `274f58031242`, package `glitchbox.mwrm` SHA-256 `f0dc08f6f5e6d7c56fec1096ce85616ff73517ca3bb959e2e6198eb1d8cd776b`. `npm run test:procedure -- glitchbox --package <run>/../glitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run`, 604 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft glitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../glitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../glitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../glitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on f0dc08f6, the pattern played 8 s at TIME 1/2, RPT 1, TAIL 127 (the ring-freeze path; freeze-set.png), frame interrupt peak 91.9 %, no late entry, skipped frame, stall or crash; Part reloaded. Both pages were captured on the flashed base with package 9dec7880 (the same screens; media/capture.json). MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:GLITCHBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | freeze-set.png |
| 12 | Submitter's own stage | unit | on package 9dec7880 (the same engine, declaring 215 cycles): see the author's stage below; not repeated on f0dc08f6 |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample | step 7 (alone on T1, then T5); step 9 on T1 FX2 | passed: T1 peak 473 per mille of a frame, admitted in 119 ms, T5 peak 550 per mille of a frame, admitted in 118 ms; step 9 in use: T1-T4 +7.6, frame +0 |
| Eight instances at once | each instance its own ring and 96 state words | step 7: picked on T1-T8 FX2 | passed: CPU 732, T1-4 peak 632, T5-8 peak 709 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| Two instances, each with its own ring | dsp_host hands every instance the same allocator entry | step 7's six instances; the author's stage on T1 and T5 (9dec7880) | passed as far as observed: they ran together; the author heard each track glitch its own audio |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`, modulus $3dfd), and the base refuses a buffer over the window |
| TAIL 127, RPT 1, a long TIME (the ring-freeze path) | the tail freezes the ring about 44 ms in when a chunk is long | step 11 by hand | passed: no late entry, skipped frame, stall or crash |
| STOP while glitching (the silence watch) | glitches follow the tempo, not the transport | the author on 2e59ecb3; verify.py for every TYPE and VAR | passed: silent after STOP as reported; verify.py silent 4.2 s after the input stops |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (12 Part switches) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8 | passed |
| A tempo change while glitching | slices follow the tempo word | not run on the unit | not run: verify.py holds a tempo change while playing bit for bit |
| TYPE or VAR changed mid-glitch | a repeat's rate and gate come from TYPE and VAR | the author's stage (9dec7880) | passed as reported ("sounds great"); verify.py sweeps both bit for bit |
| DGRD (slot 11) on the unit | no published module reads slot 11 | the author's stage (9dec7880) | passed as reported |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package f0dc08f6f5e6, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on package 9dec7880 (the same engine).
Edge cases: the table above, one row a case.

The record below is the first run, on package 9dec7880 (the same engine, declaring 215 cycles, under the worst case perf.py measured later).

### Test procedure: glitchbox 0.1.0-experimental, 2026-12-02

Build: revision `587c1535ea6b`, package `glitchbox.mwrm` SHA-256 `9dec78808d1dcaec2b275ceb57782c2fcbc358cd566d02f9a67f7fb440de609c`. `npm run test:procedure -- glitchbox --package <run>/../glitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run`, 660 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft glitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../glitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../glitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../glitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: both pages drawn as the README lists them (main: TIME, ACT, SHAP, RPT, MIX, TAIL; setup: TYPE, DIRT, VAR, WIDE, RAND, DGRD); the pattern played 8 s at TAIL 127, RPT 1 (TIME 1/16 at 95 BPM, a 6,963-sample chunk, the length 1/4 plays four times, so the ring-freeze path), frame interrupt peak 87.9 %, no late entry, no skipped frame, no stall, no crash; STOP, Part reloaded (working = saved). MAIN and CUE not recorded over USB: the recorder is not built on this computer | `pick:T1:FX2:GLITCHBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | page1.png, page2.png, freeze-set.png |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample; the owner asked for the cost on each core | step 7: GLITCHBOX alone on T1, then on T5; step 9 on T1 FX2 | passed: T1-4 core 38.6 to 46.3 % on T1 (+7.7), T5-8 core 47.5 to 54.9 % on T5 (+7.4); step 9 in use on T1 FX2: +8.1 on T1-4, frame +0 |
| Eight instances at once | each instance its own ring and 96 state words | step 7: picked on T1-T8 FX2 | passed: six admitted (T4 and T8 refused, the base holding each core within budget), no crash, stall or dropped frame |
| Two instances, each with its own ring | dsp_host hands every instance the same allocator entry, so only the unit can show it | step 7's six instances ran together without fault | partly: they ran together; whether each ring stays its own is left to the submitter's ears (two tracks, different settings) |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run: needs a set trial with Sidechain Compressor's package on this twin | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`, verify.py's modulus $3dfd), and the base refuses a buffer over the window at run time |
| TAIL 127, RPT 1, a long chunk (the ring-freeze path) | the tail freezes the ring about 44 ms in when a chunk is long | step 11: 8 s playing at TAIL 127, RPT 1, 6,963-sample chunks (95 BPM) | passed: no late entry, skipped frame, stall or crash |
| STOP while glitching (the silence watch) | glitches follow the tempo, not the transport | the author, on 2e59ecb3, STUT C, TIME 1/2, TAIL 127 | passed as reported by the author: silent after STOP; verify.py gate for every TYPE and VAR (silent 4.2 s after the input stops) |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (Part 1 to 4 and back, twice) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8's trial expired with GLITCHBOX on the Part, then the Part reloaded | passed |
| A tempo change while glitching | slices follow the tempo word | not run on the unit | not run: verify.py holds a tempo change while playing bit for bit in dsp_host |
| TYPE or VAR changed mid-glitch | a repeat's rate and gate come from TYPE and VAR | not run on the unit by ear | left to the submitter; verify.py sweeps both while glitching, bit for bit |
| DGRD (slot 11) on the unit | no published module reads slot 11 (r6+$e bits 8-15) | step 11: drawn on the setup page | partly: drawn; whether it changes the tail is left to the submitter's ears |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 9dec78808d1d, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage not yet.
Edge cases: the table above, one row a case.

#### The author's stage (package 9dec7880)

1 December 2026 (2 December UTC), the author's MKII on its flashed base ddb56b72 (OS 1.40C) after a power cycle, with the 25 kept modules running: three 120 s trials of package 9dec7880 with `npm run device -- try`, each rolled back with no crash, stall, freeze or skipped track logged. The first trial: the author did not find GLITCHBOX in the FX2 list (it is the last entry, after the stock effects and the other module effects); the inventory showed it installed in the next trial. Asked to try it on T1 and T5 with different types, change TYPE and VAR while glitching, and TAIL and DGRD. Reported: "Sounds great". Then, with the author's OK, package 9dec7880 kept with `npm run device -- try --accept` beside the 25 kept modules: the card set read 26 modules saved, 26 live (nothing removed). The author set Glitchbox up on a track, saved the Part, reloaded it, saved and reloaded the project, and power-cycled the unit. Reported: "Everything survived".

## Stock flows

Not tested.

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour.

## Performance

`python3 -B perf.py` in dsp_host (verify.py's synthetic image), then `npm run perf:audit -- check evidence/performance.json --stamp`, 4 December 2026, after the grid-drift fix:

- Static floor: 198 words in the per-sample loop (straight-line, no branch).
- Measured, executed instructions a sample, 80 cases (defaults, the dearest setting for each TYPE, a moving pattern, each unsplit and with a trig split at every position 1-15): unsplit 204.7 (defaults) to 212.1 (moving); worst 231.7 at the dearest CHOP setting with a split of 10 frames, where the per-call setup runs twice a block. The package declares 232 (`--cycles 232`); before the drift fix the worst was 230.9 and the package declared 231.
- Stress: eight instances, four a core, every parameter word changed every block, trig splits, -guard 0x4000 -guard-shared and -dirty: exit 0, no hang, 0 stray writes, 0 clobbers, per-core peaks 891.2 and 835.5.

| Check | Result |
|---|---|
| record | dsp record for glitchbox@0.1.0-experimental |
| cycles | 4 x 198 = 792 of 3120 per sample per core (25%), measured 230.9 per instance |
| stock benchmark | 230.9 vs SPRING REV 314.19 (0.73x); the dearest stock effect is 330.94 |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

On the unit see the test procedure above (both cores, six instances at once, the price).

## 0.1.1: the cost pass (6 December 2026)

At the developer's request (their sets ran out of DSP room with several of their effects at once), the engine was made cheaper: the loop's state under $40 (one-word moves), scratch stores nobody reads dropped, parallel moves, short immediates, SHAP's fade, L and TAIL's decay recomputed only when their knob or the tempo changes, shared helpers. Two simplifications change the output by at most 2-3 LSB (about -138 dBFS): the dry's duck no longer multiplies by 0.99999 first, and the glitch's x2 makeup is folded into DIRT's drive. DSP code 1405 to 1148 words; perf.py worst 231.7 to 182.8 executed instructions a sample (a first, more aggressive pass reached 1069 and 170.2, but used constructs with no precedent on a unit, such as brkcc, register-count do loops and indexed parallel reads; after another effect's similar pass stopped the DSP on the unit, those were taken back out: every construct now appears in the 0.1.0 engine or a shipped module). verify.py bit for bit against the updated reference.py, test_reference.py 25 pass, perf.py's stress run clobbers 0 and stray 0; evidence/performance.json re-measured and stamped. Not yet run on a unit: the test procedure comes next. The developer waived their listening stage for this build ("I'll accept each listen and keep with out listening").

### The cost pass's build on the unit

### Test procedure: glitchbox 0.1.1-experimental, 2026-12-06

Build: revision `b61e9f788603`, package `0.1.1-experimental.mwrm` SHA-256 `f3a0dc68a265a442c417038a0f4789c1efe1ea8b5fc73ccc96ed7d1f7859cba2`. `npm run test:procedure -- glitchbox --package /Users/jasonstephenson/modwerk/.claude/worktrees/glitchbox-011/public/octatrack-modules/glitchbox/0.1.1-experimental.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 641 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure glitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- glitchbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md /Users/jasonstephenson/modwerk/.claude/worktrees/glitchbox-011/public/octatrack-modules/glitchbox/0.1.1-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /Users/jasonstephenson/modwerk/.claude/worktrees/glitchbox-011/public/octatrack-modules/glitchbox/0.1.1-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /Users/jasonstephenson/modwerk/.claude/worktrees/glitchbox-011/public/octatrack-modules/glitchbox/0.1.1-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | not run on f3a0dc68: the cost pass changes no control, screen or label (the screens were recaptured from f3a0dc68, media/), and the scripted pass, the soak and the price covered the new code on the unit |  |  |
| 12 | Submitter's own stage | unit | in part, run for jrs1717 with their OK (6 December 2026): on the flashed base ddb56b72, `device try f3a0dc68 --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set stayed 24, Glitchbox replaced in place. Listening waived by the author ("I'll accept each listen and keep with out listening"). The unit was power-cycled several times afterwards with the kept set coming back each time, but Glitchbox itself was not saved in a Part and power-cycled | `device try --accept` |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Six instances at once, both cores | the cheaper code admits more | step 7 | passed: five placed (T1-3, T5, T6), CPU 733, core 1 peak 440, core 0 peak 539 per mille; no crash, stall or dropped frame |
| Part switches and program changes while it runs | the per-call setup on the new code | step 7, step 8 (120 s soak with MIDI programs and AUTO changes) | passed |
| The frame-cost curve, playing | the per-call work | step 9 `device:price --curve T1,T3,T6,T7` | passed: rest 0, first 0, each 0; empty admitted (longest frame 37.3 %), medium admitted (88.4 %), 0 dropped, 0 stalls |
| The output change of 2-3 LSB | the folded makeup and the dropped 0.99999 | verify.py and test_reference.py against reference.py | passed in dsp_host; not judged by ear (listening waived) |
| Persistence | knob bytes saved in a Part | step 12 | not run on f3a0dc68: kept only (0.1.0's Part save, reload and power cycle passed on 1ae4be59, as reported) |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package f3a0dc68a265, MKII, OS 1.40C (development twin 117eb07f of base ddb56b72), test:procedure steps 1-10; the developer's stage in part (kept on the flashed base; listening waived; not saved in a Part and power-cycled).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

