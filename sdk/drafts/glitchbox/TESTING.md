# Glitchbox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

1 December 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`); no label is a prefix of another, case-blind; state inside X:(r7+$00..$47); proc returns with m4 and m5 linear again. Bit for bit against `reference.py`: every TYPE and VAR glitching at every slice, the defaults at 90, 120 and 174 BPM, TIME 1/4 and 1/2 at 120 BPM over 5 s (glitches through every chunk), every knob swept while glitching, a tempo word changing the slices, a 5-frame trig split every block, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every type at the dearest setting; a burst's tail ends in exact silence; after 1 s of noise and then silence, every type at TAIL 127 is silent from 7 s on.
- `python3 -B test_reference.py`: 16 of 16 passed (constants against their formulas, slice lengths at four tempos, MIX 0, and ACT 0 at MIX 95, within 1 LSB of dry (2 LSB at MIX 96 exactly), ACT 0 at MIX 127 silent, the glitch whole from MIX 96, ACT setting how often, all twelve TYPE/VAR combinations sounding different, SHAP's fade rising evenly, the tail ringing on and longer with TAIL, falling silent within 6 s after the input stops at TAIL 127, a glitch level with a mono tone, a glitch starting on TIME's grid and lasting whole slices at 1/4 and 1/2 at 120 BPM, the dry filling the fades (no window of 4.5 ms inside a glitch under half the tone's peak; the build before failed it at 38 %), silence).
- Cycle meter, executed instructions a sample, on the head: 154.1 to 158.4 glitching at every slice across the twelve combinations and at the dearest setting (TAIL 127, MIX 127, RPT 8, VAR D: CHOP 158.4, STUT 155.3, ARPG 155.1); 155.6 to 158.9 on TAIL's ring-freeze path (TIME 1/4, RPT 1, TAIL 127). Trials since TAIL were built with `--cycles 145`, from the envelope duck on with `--cycles 150`, and from the MIX remap on with `--cycles 160`.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## On the unit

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

The test procedure has not run on any build. The test procedure has not run on any build.

## Stock flows

Not tested.

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour.

## Performance

Not measured on a unit. Listing it needs evidence/performance.json.
