# Glitchbox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

1 December 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`); no label is a prefix of another, case-blind; state inside X:(r7+$00..$3f). Bit for bit against `reference.py`: every TYPE and VAR glitching at every slice, the defaults at 90, 120 and 174 BPM, every knob swept while glitching, a tempo word changing the slices, a 5-frame trig split every block, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every type at the dearest setting; a burst's tail ends in exact silence; after 1 s of noise and then silence, every type at TAIL 127 is silent from 7 s on.
- `python3 -B test_reference.py`: 13 of 13 passed (constants against their formulas, slice lengths at four tempos, MIX 0 within 1 LSB of dry, ACT 0 at MIX 127 silent, ACT setting how often, all twelve TYPE/VAR combinations sounding different, SHAP's fade rising evenly, the tail ringing on and longer with TAIL, falling silent within 6 s after the input stops at TAIL 127, a glitch level with a mono tone, silence).
- Cycle meter, executed instructions a sample, on the head with TAIL: 134.6 to 138.9 glitching at every slice across the twelve combinations and at the dearest setting (TAIL 127, MIX 127, RPT 8, VAR D: CHOP 138.9, STUT 135.8, ARPG 135.6); 136.5 to 138.3 on TAIL's ring-freeze path (TIME 1/4, RPT 1, TAIL 127). Trials since TAIL are built with `--cycles 145`.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## On the unit

1 December 2026, the author's Octatrack on its flashed base ddb56b72 (OS 1.40C), RAM trials of 120 s with `npm run module:dev -- glitchbox --cycles-kind executed --state 64 --buffer 15870 --slots fx2`, on earlier builds of this branch. Builds before TAIL were trialled with `--cycles 130`, under the 134.5 to 138.7 later measured for them, so those trials admitted more instances than the module can carry; one instance was used. Each trial installed and rolled back with no crash, stall, freeze or skipped track logged. The TAIL build (9f2dfe02) ran in two trials with `--cycles 145`, both with no crash, stall, freeze or skipped track logged; the second trial's rollback was refused by the unit ("Device refused enter: unsafe"), so the author was asked to power-cycle. Two more trials of the TAIL build with `--cycles 145` rolled back cleanly with no crash, stall, freeze or skipped track logged. Reported by the author: MIX did not seem to work, and the effect kept going after the transport stopped. Found in the model: a glitch starting while a tail had frozen the ring left it frozen, and its own tail kept it so, which looped stale audio for good (at TAIL 127 it never fell silent after the input stopped); and a glitch played about 3 dB under a mono track (6 dB under wide stereo), so with the glitch side silent between glitches, turning MIX up mostly turned the track down. Changed: a glitch always records again (its window lies behind the writer), so every type falls silent within about 0.6 s after the input stops; the glitch plays at half the mono sum, level with a mono sample. The test procedure has not run yet. Reported by the author: no clicks or dropouts; MIX kept a lot of the dry track (the glitch side then played the live track between glitches). Changed: the glitch side is silent between glitches and MIX defaults to 64. Then reported: SHAP had little effect (its fade grew from 1/64 to only 1/33 of a repeat by the knob's middle). Changed: the fade rises evenly, 1/64 at 0, 1/4 at 64, a full swell at 127, and CHOP C doubles it. Then reported: full MIX seemed lower than the dry track (the replay is the mono sum, about 3 dB under a stereo track, and fades in and out). Changed: +3 dB on the glitch, limited at full scale. Then reported: ACT seemed to do nothing (a glitch lasted RPT slices and the ring then recaptured for a slice or two, so ACT 64 and 127 glitched about as much). Changed: a glitch fills one slice with RPT repeats, the ring keeps recording, and ACT is the share of slices that glitch (in the model: 0 %, about 31-38 %, 38-55 %, 72-79 % and 93 % of the time at ACT 0, 32, 64, 96 and 127). Then asked: temper ACT between the two, more difference between the variations and between the types. Changed: ACT scaled so 127 glitches about 70 % of the time (model: 24, 31, 55 and 72 % at 32, 64, 96, 127); STUT is a ratchet, each repeat half what is left of the slice (2756, 1378, 689, 344, 172, 173 samples for 1/16 at 120 BPM, RPT 6); CHOP B always pitched, CHOP C reversed; ARPG B a falling minor arpeggio, ARPG C octave leaps; D variations crushed to 9 bits. Then asked for longer tails (an echo after a glitch). Changed: a TAIL knob (slot 5): the last repeat keeps looping under a decaying gain, about 50 ms near 0 to about 3 s at 127; the ring freezes only if its writer would reach the looped window.

## Stock flows

Not tested.

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour.

## Performance

Not measured on a unit. Listing it needs evidence/performance.json.
