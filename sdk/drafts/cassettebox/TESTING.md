# Cassettebox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 4 December 2026: every gate passes. The engine matches `reference.py` bit for bit at every DECK (its defaults, its dearest, every knob at 127), each knob alone at 127, every knob swept, AGE wearing the tape for 12 s, a trig split every block, an LFO's fraction bits, garbage state, two seeds and an FX1-sized slot. MIX 0 is the track exactly, 256 samples late. With HISS, DUST and AGE at 0, silence in gives exact silence out and a burst's tail ends in exact silence at every DECK. `python3 -B test_reference.py`: 21/21.

## On the unit

1. 4 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), two RAM trials of 120 s with `npm run module:dev -- cassettebox --cycles 271 --cycles-kind executed --state 88 --buffer 1024 --slots both` on T1 FX1, each rolled back with no crash, stall, freeze or skipped track logged. Reported, with GAPS, DUST and GLCH varied: "Lots of clicking and background noise"; DUST "seemed extreme vs a more subtle dust on a cassette or tape". Changed, with the author's OK: hiss 8 dB lower, softened (each noise word averaged with the last) and HISS's default 16; crackle much rarer at low settings (the knob squared, at most about 20 pops a second at 127), quieter, and through playback's low-pass; dropouts and glitches rarer at low settings (squared) with the dropout gain gliding over about 10 ms; the speed hiccup a glide; the drift's wander slower; the random source's taps made maximal (it had cycled every 4,599 steps). The author also asked for aged VHS sound: DECK gained VHS (narrow, a low cut in place of the head bump, a slow deep warble, more hiss). A trial of that build (`--cycles 286 --state 96`), rolled back clean: "Sounds really good!" The author then asked whether the sound degrades as AGE is turned up, and agreed to wear adding its own share of the artifacts: full wear adds the equivalent of HISS 16, GAPS 20, DUST 20 and GLCH 10, so a worn tape degrades even with those knobs at 0. A 120 s trial of that build, rolled back clean: "This is dope". The author then asked for degradation over time that depends on the knob positions, and chose "destination, then beyond": with AGE above 0 the tape starts clean, DRFT, FLUT, HISS, GAPS, DUST, GLCH and TONE grow toward their knobs, reach them at half wear and go on to about twice them worn out (AGE 0 applies the knobs at once). Asked for anything else that would help the '80s sound, two were added: loud highs dull out (the top closes with the level, more with DRIV) and the hiss breathes with the level (0.35 in silence, whole at full level). Not yet trialled on the unit.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 4 December 2026: static loop 241 words; measured unsplit 260.1 to 260.4, worst 298.3 (the dearest STUDIO setting with a split of 1 frame); stress clean (eight instances, per-core peaks 1195.0 and 1117.6, 0 clobbers, 0 stray writes). 0.95x SPRING REV (314.19).
