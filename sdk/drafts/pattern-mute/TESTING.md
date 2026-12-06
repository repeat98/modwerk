# Pattern Mute testing

## Software

- `python3 -B verify.py` on 6 Dec 2026: 32 of 32 pass. pattern_mute.c compiled for the host against simulated memory, keys and files: the double tap and its 0.3 s window, FUNC + TRACK in each layer (taken only in PATTERN, never in MIDI mode, key repeats ignored), the voice-bind and trig-muted answers per pattern, `ev_in_use`, the overlay cells, a background save, SAVE PROJECT, RELOAD PROJECT, a new project, a LOAD of another project while stock's directory still names the old one, a damaged file left alone, and an install into a running project.
- `npm run module:dev -- pattern-mute --build-only` on 6 Dec 2026: the package builds (2508 bytes of code and data, 14 hooks, 0 stock-code sites).

## On the unit

Not tested. Hardware tests are planned for 7 Dec 2026 on the owner's unit. To check there:

- The double tap and its message on a stock page, in a menu, with the MIXER page open, and beside a FUNC combination of another module.
- FUNC + TRACK in PATTERN: the track stops starting new notes in that pattern only; it plays again in another pattern; the stock mute LEDs do not change.
- That `0x800065bd`/`0x800065be` name the pattern that is playing while stopped and while a pattern change is cued (inferred from Play Modes, not seen here).
- That `ev_voice_bind` drops nothing but trigs on a pattern-muted track (no stuck voice after a Part reload or a pattern change).
- SAVE PROJECT, RELOAD PROJECT, PROJECT > CHANGE to another project and back, a power cycle.
- Beside Mute Modes (each mode) and MIDI Scenes (scene mutes): the global and scene mutes behave as without this module.
- The CPU price at rest and in use (`npm run device:price`).

## Stock flows

Not tested. Flows it touches: FUNC (never taken), FUNC + TRACK (taken only in the PATTERN layer, audio tracks), the project save, reload and load (its own file only).

## Performance

Not measured. The frame-interrupt handlers (`ev_voice_bind`, `ev_trig_muted`) read two bytes and one table byte; they rest while no pattern mute exists.
