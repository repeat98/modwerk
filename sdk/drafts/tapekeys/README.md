# Tapekeys

Version 0.1.0-experimental · by @jrs1717 · a draft: bit for bit against its model in `dsp_host`; heard in RAM trials and through the test procedure on the author's MKII (package fe5b9a6a).

## Overview

Tapekeys turns a track into a tape-replay keyboard, on FX1 or FX2. Each trig starts a note on its own strip of tape:
- **The get-up:** the note starts a little flat and rises to pitch as the pinch roller grabs (GTUP).
- **Its own tape:** every note plays slightly flat by its own amount and at its own level (SPRD), as if each key had its own worn tape.
- **The swell:** SWEL brings the note in, from instant to half a second.
- **The tape runs out:** TAPE seconds after the trig the note ends, cut or faded (END), however long you hold it, and the track's own sound comes back in its place until the next trig. A trig that doesn't fire (a trig condition, a sparse pattern) never leaves the track silent.
- **The mechanics:** MECH adds the running machine under the note: a little hiss and rumble, the motor's faint hum, a soft tick and a slight level wobble at each turn of the capstan, the tape's sparse scrape, and a clunk when the tape runs out and springs back. CLIK, on the setup page, is the roller's thunk at each trig, with its own level.

TONE darkens it and MIX blends it with the dry track. It works best on held notes of strings, choirs, flutes or
organs played chromatically. Before the track's first trig it passes the track dry. For the deck's own drift, flutter
and hiss, put Cassettebox in the other slot.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | TAPE | 1s-12s | 8s | The tape's length: the note ends this long after its trig. |
| Main | B | SWEL | 0-127 | 30 | The swell: 0 comes in at once (2 ms), 127 over about half a second. |
| Main | C | GTUP | 0-127 | 40 | The get-up: how flat a note starts (up to 4 %) before rising to pitch over about 60 ms. |
| Main | D | SPRD | 0-127 | 50 | Each note's own tape: up to about 12 cents flat and 2 dB up or down, new on every trig. |
| Main | E | MECH | 0-127 | 30 | The running machine: a little hiss and rumble, the motor's hum, capstan ticks and wobble (about 5 a second), the tape's scrape, and a clunk when the tape runs out. |
| Main | F | MIX | 0-127 | 127 | Dry/tape blend. 127 is the tape alone. |
| Setup | A | END | CUT, FADE | CUT | How the tape runs out: CUT stops the note in 5 ms, FADE lets it die over a quarter second; the track's own sound comes back at the same pace. |
| Setup | B | TONE | 0-127 | 90 | A low-pass from 1.5 kHz at 0 to 16 kHz at 127. |
| Setup | C | CLIK | 0-127 | 30 | The roller's thunk at each trig: it rises over about 3 ms (no click) and dies over 40 ms. 0 none. |

- The notes are always slightly flat (by up to SPRD's amount), never sharp: a tape can lag the key but not run ahead
  of it. Tune the track a few cents up if you want SPRD's notes centred.
- On FX1 a long TAPE leaves less room for SPRD's pitch: at 8 s a note is at most about 7 cents flat, at 12 s about 5.

## Usage

On an audio track: hold FUNC and press FX1 (or FX2), turn LEVEL to TAPEKEYS and press YES.

## Quick tutorial

1. Load a held string or choir sample on a Flex track, pick TAPEKEYS on FX1 and play a few notes chromatically.
2. Turn SPRD up: each note comes out a little different. Turn GTUP up for a slower, wobblier start.
3. Set TAPE to 2s and hold a long note: after two seconds the tape stops and the track's own sound returns. Set END to FADE, then TAPE back to 8s.

## Compatibility and limitations

- Works on FX1 or FX2 of any track; several at once.
- It follows each trig of its own track: a track with no trigs (a live input played by hand) passes dry.
- Draft: not yet heard or tested on a unit.

## Screens and audio

Captured from the author's MKII over USB, package fe5b9a6a in a RAM trial on the development twin:

![FX1 main page titled TAPEKEYS with knobs TAPE (8s), SWEL, GTUP, SPRD, MECH and MIX.](media/ot-controls.png)

![FX1 SETUP page with an effect list ending in Tapekeys, selected; controls CUT (END), TONE and CLIK.](media/ot-location.png)

## Tests and measurements

See [TESTING.md](TESTING.md).
