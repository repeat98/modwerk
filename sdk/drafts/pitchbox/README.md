# Pitchbox

Version 0.1.0-experimental · by @jrs1717 · the test procedure passed on the author's MKII (package 00d3425a); the author kept it, played it and power-cycled: "everything survived". Package 5c193596 (ARP removed, the ring cleared a chunk a call) passed the test procedure's steps 1-11 on the author's MKII and is kept on their card; they saved it in a Part, reloaded and power-cycled: "everything survived" (TESTING.md). Package e7ffc63b (windows that follow the pitch, GLID's trig dive, MIX as a crossfade and the FDBK 127 freeze) passed the test procedure's steps 1-10 on the author's MKII and the author heard MIX work. The source here replaces GLID with JUMP, random pitch jumps on the track's trigs: checked in dsp_host and the model only, not yet on a unit.

## Overview

Pitchbox is a pitch shifter and harmonizer for an audio track's FX2 slot. It works on any audio the slot gets: samples, live input, Thru and Neighbor tracks.

- **Voice 1 (PTCH)** moves the track up to an octave either way.
- **Voice 2 (INTV)**, brought in by VOC2, adds a second interval for harmonies: PTCH +4 with INTV +7 turns a note into a major triad.
- **FINE** tunes both voices and **DTUN** detunes them apart with a slow drift (a doubler that breathes).
- **JUMP** makes voice 1 jump at random on the track's trigs, for rhythmic, glitchy pitch: by octaves, by fifths and octaves, or by minor pentatonic steps, from one trig in eight to every trig.
- **FDBK** feeds the shifted sound back so it climbs (pitch up) or falls (pitch down) in spirals; at 127 it freezes the spiral into a drone. **DLY2** delays voice 2 for a slapback or echoed harmony.
- **TONE** darkens the shifted voices, **WIDE** spreads them left and right, and **MIX** crossfades them with the dry track.

MODE picks how it works. Within the mode each voice's window follows its own pitch: small shifts (under 1.5 semitones either way, the FINE and DTUN range) and big drops (-7 and down) get the long window, which splices least and keeps long and low notes smoothest; big upward shifts (+7 and up) get a shorter one, which flutters less and answers sooner; the shifts between use the mode's own.
- **SMTH:** 46 ms (2048 samples), 23 ms for +7 and up; for pads, vocals and bass.
- **TIGHT:** 23 ms, 46 ms for small shifts and big drops, 12 ms for +7 and up; for drums and percussion.
- **GRIT:** 12 ms with hard switching, 23 ms for small shifts and big drops; for a lo-fi shifter. (Its upward window stays at 12 ms: at 6 ms an octave up breaks into a buzz.)

A window changes only while one of the voice's two heads plays alone and the other is silent: the playing head keeps its exact place, so the change makes no click.

While one of a voice's two read heads is silent, it searches for the spot where its waveform best matches the head that is playing, then fades in there, so long notes keep a steady pitch.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | PTCH | -12 to +12 | +12 | Voice 1's pitch in semitones. |
| Main | B | FINE | 0-127 | 64 | Fine tuning of both voices, -50 to +50 cents; 64 is in tune. |
| Main | C | INTV | -12 to +12 | +7 | Voice 2's pitch in semitones from the track. VOC2 brings it in. |
| Main | D | VOC2 | 0-127 | 0 | Voice 2's level: 0 is a plain shifter, 127 as loud as voice 1. |
| Main | E | FDBK | 0-127 | 0 | Feeds the shifted sound back: spirals that climb with the pitch up and fall with it down. 0 is off, 126 the most that still dies away. 127 freezes: the track stops going in and the spiral keeps turning as a drone until FDBK comes down (fading in and out over about 46 ms each way). |
| Main | F | MIX | 0-127 | 64 | A crossfade from the dry track to the shifted voices: 0 is the dry track exactly, 64 both at about 2.5 dB down, 127 the shifted voices alone. |
| Setup | A | MODE | SMTH, TIGHT, GRIT | SMTH | How it works and the windows it uses (above). A change fades the shifted sound out and back in. |
| Setup | B | TONE | 0-127 | 100 | A low-pass on the shifted sound, 1 kHz at 0 to 18 kHz at 127. |
| Setup | C | WIDE | 0-127 | 0 | Spreads voice 1 left and voice 2 right. 0 is both centred. |
| Setup | D | JUMP | 0-127 | 0 | Random pitch jumps for voice 1 on the track's trigs. 0 is off: voice 1 plays PTCH. Three sets, and in each the chance a trig jumps rises evenly from 1 in 8 at its first value to every trig at its last: 1-42 octaves (+12 or -12, now and then +24 or -24), 43-85 fifths and octaves (+7, +12, +19, +24, -5, -12, -17, -24), 86-127 minor pentatonic steps (+3, +5, +7, +10, -2, -5, -7, -9), all from PTCH. A trig that does not jump returns voice 1 to PTCH; the pitch then holds until the next trig. Voice 2 never jumps. Without trigs (Thru, live input) voice 1 stays on PTCH. |
| Setup | E | DTUN | 0-127 | 0 | Detunes the voices apart, up to 30 cents each way, the depth drifting slowly. |
| Setup | F | DLY2 | 0-127 | 0 | Delays voice 2 up to 100 ms. Turning it slides the delay, a short pitch bend on voice 2. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to PITCHBOX at the end of the list and press YES. Press FX2 for the main page (PTCH, FINE, INTV, VOC2, FDBK, MIX); hold FUNC and press FX2 for the setup page (MODE, TONE, WIDE, JUMP, DTUN, DLY2).

## Quick tutorial

1. Put Pitchbox on FX2 of a track playing a lead, a vocal or a bass line: select the track, hold FUNC and press FX2, turn LEVEL to PITCHBOX and press YES. At the defaults it adds the octave above at MIX 64.
2. Turn PTCH to -12 for the octave below, or to +7 for a fifth. Turn MIX to 127 to hear only the shifted voice.
3. For a chord, set PTCH to +4, INTV to +7 and VOC2 to 127. Hold FUNC and press FX2, and raise DLY2 to make the fifth arrive late.
4. On the setup page, turn MODE to TIGHT on a drum loop, or GRIT for a rougher, lo-fi shift.
5. Back on the main page, raise FDBK to about 80 with PTCH at +12 for rising spirals, then turn MIX back to 64.
6. For a glitchy riff on a track with trigs on many steps (a drum loop or a synth line): set PTCH to 0 and MIX to 127, then on the setup page turn JUMP to about 20 and play the pattern: now and then a trig leaps an octave. Turn JUMP to 42 for an octave on every trig, to about 70 for fifths and octaves, or to 100-127 for pentatonic melodies drawn from the note.
7. For a drone: set PTCH to 0 or -12, FDBK to 127 while a chord plays, then stop the input: the frozen spiral keeps sounding. Turn FDBK down to let it go.

## Compatibility and limitations

- FX2 of any audio track; on an FX1-sized slot it passes the track dry. It uses 15,426 words of the slot's buffer, ending before Sidechain Compressor's key window.
- Silence in gives exact silence out, and a tail ends in exact silence once the input is silent and the shifted sound has faded (with FDBK and DLY2 at full, a spiral can last about 8 seconds).
- A shifter that reads a delay line has a latency of about half its window plus up to the splice's reach, and the window now follows the pitch: in SMTH about 29 ms at most shifts and 17 ms from +7 up; in TIGHT about 26 ms for small shifts and big drops, 15 ms between and 9 ms from +7 up; in GRIT 15 ms for small shifts and big drops, 9 ms otherwise. Long notes keep a slight grain; the waveform-matched splice keeps the pitch steady, and the lowest notes shifted up in the shorter windows stay rougher.
- JUMP multiplies voice 1's ratio by the interval. Where an interval would take voice 1 past 25 semitones from the track either way, its mirror in the set plays instead, the same note the other way (PTCH +9 jumping +24 plays -15; +19 becomes -17), so every set stays within the shifter's range and keeps its notes apart. If PTCH is turned after a jump, a pitch past the range folds an octave back until the next trig. The window follows PTCH, not the jump. A jump lands at the trig (under a trig split, on the trig's sample; on the Octatrack's 8-frame calls within 16 frames) and slides there over about 4 ms, which keeps it free of clicks.
- JUMP takes a trig on its rising edge: a trig signal held over many calls jumps once, and a trig within about 23 ms of the last one taken is ignored, so a stuck signal can never make it jump every call. The random choices come from the module's own LFSR, seeded the same at every start, so a pattern played from a fresh start (a pick or Part switch) jumps the same way each time; its first couple of dozen draws never repeat a note more than twice running, later ones can (a run of four equal notes is about a 2 % chance at any trig). In TIGHT and SMTH a jump to a fast-moving pitch can splice roughly at the next crossfade on low notes, as the shorter windows already do for the lowest notes shifted up. The trig signal it reads (bit 15 of the track's frame word) is what dsp_host gives; it has not yet been confirmed on a unit.
- The freeze keeps the loop's gain at 0.999 at most, so it never grows; each pass through the splice's crossfades, the interpolation and TONE takes a little. A unison or downward freeze holds within about 0.3 dB over 2 seconds (in the model); an upward spiral keeps climbing into the top of the range and settles there as a bright drone; TONE stays in the frozen loop, so a low TONE makes the drone fade darker. A MODE change while frozen lets the frozen sound go: the fade-out records the track again, and the new mode freezes what comes in. Silence detection never cuts a freeze that still sounds.
- ARP, which stepped voice 1 through a figure at the tempo in the drafts, is left out of this first release: it kept its own clock. It can come back once the base gives DSP effects a step clock. Before installing this build over a draft with ARP, turn MODE off ARP in any saved Part or lock: a stored value past the knob's three settings is outside its count, which the panel can trip over (docs/module-guides/effects.md). The DSP itself plays SMTH for it.
- Knob changes apply on the next full call (one a 16-frame block, the frame's last call under a trig split); each voice's pitch is worked out every other full call and slides to it over about 4 ms, so PTCH, INTV, FINE and DTUN reach their voice within about 5 ms. MIX glides over a call and holds during a split frame's first call.
- Cost: at most 340.2 executed DSP instructions a sample in dsp_host, 1.08x stock SPRING REV, under the base's admission line.
- When it is picked (or a Part switch starts it) it passes the track dry for its first 61 calls, about 22 ms, while it clears its buffer a piece a call; then the shift starts. Clearing it all at once would make one long call when several start in the same frame.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox, Grainbox, Cassettebox and Drivebox do. Over USB the base gives each its own id; in a card set only one of them fits.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in [LICENSE](LICENSE). A delay-line pitch shifter with crossfading heads and a waveform-matched splice is a standard technique; no product's code, tables or names are used.

## Screens and audio

Captured from the author's MKII over USB, package 00d3425a in a RAM trial on the development twin:

![FX2 SETUP page with an effect list ending in Pitchbox, selected; knobs labelled SMTH (MODE), TONE, WIDE, GLID, DTUN and DLY2 (an earlier package: GLID is JUMP now).](media/ot-location.png)

![FX2 main page titled PITCHBOX with knobs PTCH, FINE, INTV, VOC2, FDBK and MIX.](media/ot-controls.png)

## Develop

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit. `engine.asm` is written by `python3 -B gen_engine.py`: edit that, not the assembly.
- Cost: `python3 -B perf.py`, then `npm run perf:audit -- check sdk/drafts/pitchbox/evidence/performance.json --stamp`.
- Hear it: `npm run module:dev -- pitchbox --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2`.
- Check it: `npm run module:doctor -- --draft pitchbox`.
