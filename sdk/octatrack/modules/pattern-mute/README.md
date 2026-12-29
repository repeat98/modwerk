# Pattern Mute

Version 0.1.1-experimental · by repeat98 · 0.1.0 was run on the owner's MKII (test procedure steps 6 to 11, 7 and 8 December 2026), not yet listened to.

Idea: Sam Banks' PATTERN MUTE in octabam, after the Digitakt II's mute modes. This is Modwerk's own implementation on the Modwerk base: none of octabam's code, data format or settings store is used.

## Overview

Stock mutes on the Octatrack are global: a track muted with FUNC + TRACK stays muted in every pattern. Pattern Mute adds a second layer that belongs to each pattern, as on the Digitakt II. Double-tap FUNC to choose which layer FUNC + TRACK edits. A track is silent when either layer mutes it.

## Controls

No knobs and no page.

- **Double-tap FUNC** (two presses within 0.3 s, no other key between): switches the layer. Stock's message box says `PATTERN MUTE` or `GLOBAL MUTE`. The layer starts as GLOBAL at power-on.
- **FUNC + TRACK in GLOBAL**: stock's own mute, unchanged.
- **FUNC + TRACK in PATTERN**: mutes or unmutes that audio track in the pattern that is playing.
- **Hold FUNC in PATTERN**: a small strip at the top right shows a `P` and eight cells, a filled cell for each track this pattern mutes.

## Usage

1. Double-tap FUNC. The screen says PATTERN MUTE.
2. Hold FUNC and press T3. T3 is muted in this pattern only. Change pattern: T3 plays. Come back: T3 is muted again.
3. Double-tap FUNC again for GLOBAL MUTE. FUNC + TRACK is stock's mute again; the pattern mutes stay.

## Quick tutorial

1. Play a pattern with trigs on T1-T4. Double-tap FUNC: PATTERN MUTE.
2. Hold FUNC and press T2 and T4. Both stop playing new trigs; holding FUNC shows cells 2 and 4 filled.
3. Switch to another pattern: T2 and T4 play there. Switch back: they are silent.
4. Double-tap FUNC (GLOBAL MUTE) and mute T1 with FUNC + T1: T1 is silent in every pattern, as stock does.
5. SAVE PROJECT keeps the pattern mutes; RELOAD PROJECT brings back the saved ones.

## How it works

No stock site is patched and stock's mute word is never rewritten, so Mute Modes, MIDI Scenes' scene mutes and every other reader of the global mutes see stock's state unchanged.

- A pattern-muted audio track is silenced through the base's hooks: `ev_voice_bind` drops the fresh voice a trig would start, and `ev_trig_muted` tells a machine module that starts its own notes which tracks to skip. So a pattern mute is a trig mute: a note or loop already sounding plays to its end. `ev_in_use` lets the module rest while no pattern of the project has a pattern mute.
- FUNC + TRACK in the PATTERN layer comes through the base's key hook and is taken, so stock's global mute does not change. FUNC itself always reaches stock.
- The table (256 patterns, one byte each) lives in the module's memory and in its own file in the project folder: `patmute.work`, copied to `patmute.strd` by SAVE PROJECT and back by RELOAD PROJECT. The file is written in stock's card task, at stock's own saves (`ev_bank_written`, `ev_project_store`). Loading another project, the file is read at `ev_bank_load` with stock's whole-project caller, where stock has just switched its project directory; until then the module reads and writes none (#3240).

## Compatibility and limitations

- Audio tracks only. MIDI tracks keep stock's global mutes: the base has no hook that drops a stock MIDI track's notes.
- The track key LEDs show stock's global mutes only.
- The PATTERN layer edits with FUNC + TRACK only. The MIXER page and MIDI mute messages still change the global mutes.
- Edits apply to the pattern that is playing (a cued pattern change takes the edit only once it plays). Pattern copy, paste and clear do not carry pattern mutes.
- A damaged `patmute.work` is never written over: that project then has no pattern mutes. Delete the file on the card to start over.
- Pattern mutes reach the card at stock's next save of the project; edits made after it are lost at a power cycle.
- UI claims: `key:FUNC+FUNC` (the double tap) and `key:FUNC+TRACK` (taken only in the PATTERN layer, on audio tracks). No other module claims them. Beside Mute Modes and MIDI Scenes: they read and write only stock's global mutes, which this module leaves alone; a track is silent when Mute Modes or a scene mutes it, or this module does.

## Tests and measurements

On the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 8 December 2026, and step 11 by hand on 8 December: PATTERN MUTE, a pattern-only mute on C02 that C01 did not have, and GLOBAL MUTE again. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

Jannik Aßfalg, MIT (LICENSE). Idea: Sam Banks' PATTERN MUTE in octabam, after the Digitakt II's mute modes. The OS 1.40C addresses are cited in pattern_mute.c from the Modwerk modules that measured them (Songbook, Play Modes, Screen Off, Track Solo).

## Screens and audio

Captured from the unit's LCD over USB on 29 December 2026 (media/capture.json): PATTERN MUTE, the strip with track 2 muted on B02, the empty strip on B01, B02 again and GLOBAL MUTE.

![Octatrack pattern screen with the message PATTERN MUTE.](media/pattern-mute-layer.png)

Double-tap FUNC: the screen says PATTERN MUTE, and FUNC + TRACK now mutes in this pattern only.

![Octatrack pattern screen with FUNC held: a P strip of eight cells at the top right, cell 2 filled.](media/pattern-mute-strip.png)

Hold FUNC: a strip of eight cells shows this pattern's mutes. FUNC + T2 fills cell 2: track 2 is muted in B02.

![Octatrack pattern screen on B01 with FUNC held: the P strip, all eight cells empty.](media/pattern-mute-other-pattern.png)

On pattern B01 the strip is empty: the mute belongs to B02.

![Octatrack pattern screen on B02 with FUNC held: the P strip with cell 2 filled.](media/pattern-mute-back.png)

Back on B02, cell 2 is filled again.

![Octatrack pattern screen with the message GLOBAL MUTE.](media/pattern-mute-global.png)

Double-tap FUNC again: GLOBAL MUTE, and FUNC + TRACK is stock's mute again.

## Develop

- `python3 -B verify.py`: the host gate (43 checks); it also checks that `pattern_mute_core.s` matches `pattern_mute.c`.
- `python3 -B generate.py` after editing `pattern_mute.c`.
- `npm run module:dev -- pattern-mute` builds it and tries it on your unit; `npm run module:doctor -- --draft pattern-mute` checks it.
