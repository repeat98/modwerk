# Pitchbox

Version 0.1.0-experimental · by @jrs1717 · a draft. This README describes package cdc466c5: windows that follow the pitch, GLID's trig dive, MIX as an equal-gain crossfade, the FDBK 127 freeze that holds the ring, and the smaller program. On base 0.8.5 (flashed ddb56b72, and its development twin 117eb07f) cdc466c5 passed the test procedure's steps 1-10 (15 December 2026) and step 11 by hand with MAIN recorded, and is kept on the author's card; the freeze held a drum loop at PTCH -12, 0, +3 and +12. Rebuilt on main at base 0.8.10 on 22 December 2026 it is still cdc466c5, byte for byte. Not yet run on base 0.8.10: step 11 with MAIN and CUE recorded, its screenshots, the Keep, a Part save and reload and a power cycle, held until the owner has read the code. Details in TESTING.md.

## Overview

Pitchbox is a pitch shifter and harmonizer for an audio track's FX2 slot. It works on any audio the slot gets: samples, live input, Thru and Neighbor tracks.

- **Voice 1 (PTCH)** moves the track up to an octave either way.
- **Voice 2 (INTV)**, brought in by VOC2, adds a second interval for harmonies: PTCH +4 with INTV +7 turns a note into a major triad.
- **FINE** tunes both voices, **DTUN** detunes them apart with a slow drift (a doubler that breathes), and **GLID** turns pitch changes into slides on its lower half, from 10 ms to 4 s; on its upper half every trig of the track swoops the voices down onto their pitch from an octave or two above, over 40 ms to 3 s.
- **FDBK** feeds the shifted sound back so it climbs (pitch up) or falls (pitch down) in spirals; at 127 it freezes: the last 174 ms the effect heard keep playing as a drone, at the voices' pitch, while the track plays on or stops. **DLY2** delays voice 2 for a slapback or echoed harmony.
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
| Main | E | FDBK | 0-127 | 0 | Feeds the shifted sound back: spirals that climb with the pitch up and fall with it down. 0 is off, 126 the most that still dies away. 127 freezes: the track stops going in and the last 174 ms it heard loop as a drone, at the pitch PTCH and INTV set, until FDBK comes down (crossfading in and out over about 46 ms each way). |
| Main | F | MIX | 0-127 | 64 | A crossfade from the dry track to the shifted voices that keeps the middle full: 0 is the dry track exactly, 64 both at about 2.5 dB down (3/4 each), 127 the shifted voices alone. The shifted voices come in early and the dry track leaves late: at 32 the dry is 0.6 dB down and the voices 7 dB down; at 96 the voices are 0.6 dB down and the dry 7 dB down. |
| Setup | A | MODE | SMTH, TIGHT, GRIT | SMTH | How it works and the windows it uses (above). A change fades the shifted sound out and back in. |
| Setup | B | TONE | 0-127 | 100 | A low-pass on the shifted sound, 1 kHz at 0 to 18 kHz at 127. |
| Setup | C | WIDE | 0-127 | 0 | Spreads voice 1 left and voice 2 right. 0 is both centred. |
| Setup | D | GLID | 0-127 | 0 | Two halves. 0-63 glides pitch changes (PTCH, INTV, FINE, a lock): 0 is at once; the time grows evenly along the knob, an octave jump taking about 10 ms at 1, 40 ms at 16, 180 ms at 32, 0.85 s at 48 and 4 s at 63 to arrive (95 % of the way). 64-127 is the dive: pitch changes are at once, and every trig of the track starts both voices above their pitch and swoops them down onto it at a steady rate, landing exactly: an octave over about 40 ms at 64 (a percussive drop), two octaves from 96 on, over about 340 ms at 96, 0.9 s at 112 and 3 s at 127 (a power-down swoop). Without trigs (Thru, live input) the voices hold their pitch. |
| Setup | E | DTUN | 0-127 | 0 | Detunes the voices apart, up to 30 cents each way, the depth drifting slowly. |
| Setup | F | DLY2 | 0-127 | 0 | Delays voice 2 up to 100 ms. Turning it slides the delay, a short pitch bend on voice 2. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to PITCHBOX at the end of the list and press YES. Press FX2 for the main page (PTCH, FINE, INTV, VOC2, FDBK, MIX); hold FUNC and press FX2 for the setup page (MODE, TONE, WIDE, GLID, DTUN, DLY2).

## Quick tutorial

1. Put Pitchbox on FX2 of a track playing a lead, a vocal or a bass line: select the track, hold FUNC and press FX2, turn LEVEL to PITCHBOX and press YES. At the defaults it adds the octave above at MIX 64.
2. Turn PTCH to -12 for the octave below, or to +7 for a fifth. Turn MIX to 127 to hear only the shifted voice.
3. For a chord, set PTCH to +4, INTV to +7 and VOC2 to 127. Hold FUNC and press FX2, and raise DLY2 to make the fifth arrive late.
4. On the setup page, turn MODE to TIGHT on a drum loop, or GRIT for a rougher, lo-fi shift. Turn GLID to about 32 and change PTCH for slides between pitches; toward 63 a slide takes seconds.
5. Back on the main page, raise FDBK to about 80 with PTCH at +12 for rising spirals, then turn MIX back to 64.
6. For drops on a drum or synth track with trigs: on the setup page turn GLID to 64 and play the pattern: each trig falls an octave onto its pitch in about 40 ms. Turn GLID up for deeper, longer swoops: two octaves from 96, about a third of a second there and 3 seconds at 127.
7. For a drone: set PTCH to 0 or -12, FDBK to 127 while a chord plays, then stop the input: the frozen chord keeps sounding. Turn PTCH while it holds to move the drone. Turn FDBK down to let it go.

## Compatibility and limitations

- FX2 of any audio track; the FX1 chooser does not offer it. It uses 15,426 words of the slot's buffer, ending before Sidechain Compressor's key window.
- Silence in gives exact silence out, and a tail ends in exact silence once the input is silent and the shifted sound has faded (with FDBK and DLY2 at full, a spiral can last about 8 seconds).
- A shifter that reads a delay line has a latency of about half its window plus up to the splice's reach, and the window now follows the pitch: in SMTH about 29 ms at most shifts and 17 ms from +7 up; in TIGHT about 26 ms for small shifts and big drops, 15 ms between and 9 ms from +7 up; in GRIT 15 ms for small shifts and big drops, 9 ms otherwise. Long notes keep a slight grain; the waveform-matched splice keeps the pitch steady, and the lowest notes shifted up in the shorter windows stay rougher.
- The dive multiplies each voice's ratio, and stops at 5 times the track's pitch (about 28 semitones up): from PTCH +12, a dive past an octave above is capped there. A trig on a light call is taken by the frame's last call, which is where the Octatrack splits the frame at the trig, so the drop starts on the trig's sample.
- The freeze holds the ring itself: at 127 each frame the ring writes is the one it already holds (crossfaded over 46 ms as it closes, so the 174 ms loop has no seam), and the voices go on playing it at their pitch. So it never grows or fades, at any PTCH or INTV, and nothing of the spiral turns in it: the shifted sound is not fed back while frozen. A drum loop freezes into a 174 ms loop of whatever was playing (a stutter more than a pad); a held chord into a steady drone. TONE, WIDE, MIX, PTCH and INTV shape the frozen sound as it plays, without wearing it down. Silence coming in (STOP) never clears it: the silence rule that empties the feedback and TONE applies only while FDBK is under 127 and the freeze has fully let go. A MODE change while frozen lets the frozen sound go: the fade-out records the track again, and the new mode freezes what comes in. Before 11 December 2026 the freeze fed the shifted sound back at 0.999, a spiral with no steady state: it sank into DC below unison and died at the top above it (TESTING.md).
- ARP, which stepped voice 1 through a figure at the tempo in the drafts, is left out of this first release: it kept its own clock. It can come back once the base gives DSP effects a step clock. Before installing this build over a draft with ARP, turn MODE off ARP in any saved Part or lock: a stored value past the knob's three settings is outside its count, which the panel can trip over (docs/module-guides/effects.md). The DSP itself plays SMTH for it.
- Knob changes apply on the next full call (one a 16-frame block, the frame's last call under a trig split); each voice's pitch is worked out every other full call, so PTCH, INTV, FINE and DTUN reach their voice within about 0.7 ms. MIX glides over a call and holds during a split frame's first call.
- Cost: at most 338.7 executed DSP instructions a sample in dsp_host, 1.08x stock SPRING REV, under the base's admission line.
- When it is picked (or a Part switch starts it) it passes the track dry for its first 61 calls, about 22 ms, while it clears its buffer a piece a call; then the shift starts. Clearing it all at once would make one long call when several start in the same frame.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox, Grainbox, Cassettebox and Drivebox do. Over USB the base gives each its own id; in a card set only one of them fits.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in [LICENSE](LICENSE). A delay-line pitch shifter with crossfading heads and a waveform-matched splice is a standard technique; no product's code, tables or names are used.

## Screens and audio

Captured from the author's MKII over USB, package 00d3425a in a RAM trial on the development twin:

![FX2 SETUP page with an effect list ending in Pitchbox, selected; knobs labelled SMTH (MODE), TONE, WIDE, GLID, DTUN and DLY2.](media/ot-location.png)

![FX2 main page titled PITCHBOX with knobs PTCH, FINE, INTV, VOC2, FDBK and MIX.](media/ot-controls.png)

## Develop

- Host tests, no tools: `python3 -B test_reference.py`, `python3 -B test_freeze.py` (the FDBK 127 freeze on a drum loop) and `python3 -B test_freeze_silence.py` (held through exact silence at six pitches).
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit. `engine.asm` is written by `python3 -B gen_engine.py`: edit that, not the assembly.
- Cost: `python3 -B perf.py`, then `npm run perf:audit -- check sdk/drafts/pitchbox/evidence/performance.json --stamp`.
- Hear it: `npm run module:dev -- pitchbox --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2`.
- Check it: `npm run module:doctor -- --draft pitchbox`.
