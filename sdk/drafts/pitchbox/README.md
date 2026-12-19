# Pitchbox

Version 0.1.0-experimental · by @jrs1717 · the test procedure passed on the author's MKII (package 00d3425a); the author kept it, played it and power-cycled: "everything survived". This build (package 5c193596: ARP removed, the ring cleared a chunk a call) passed the test procedure's steps 1-11 on the author's MKII and is kept on their card; they saved it in a Part, reloaded and power-cycled: "everything survived" (TESTING.md).

## Overview

Pitchbox is a pitch shifter and harmonizer for an audio track's FX2 slot. It works on any audio the slot gets: samples, live input, Thru and Neighbor tracks.

- **Voice 1 (PTCH)** moves the track up to an octave either way.
- **Voice 2 (INTV)**, brought in by VOC2, adds a second interval for harmonies: PTCH +4 with INTV +7 turns a note into a major triad.
- **FINE** tunes both voices, **DTUN** detunes them apart with a slow drift (a doubler that breathes), and **GLID** turns pitch changes into slides.
- **FDBK** feeds the shifted sound back so it climbs (pitch up) or falls (pitch down) in spirals. **DLY2** delays voice 2 for a slapback or echoed harmony.
- **TONE** darkens the shifted voices, **WIDE** spreads them left and right, and **MIX** blends them with the dry track.

MODE picks how it works:
- **SMTH:** a 46 ms window, for pads, vocals and bass.
- **TIGHT:** a 23 ms window, for drums and percussion.
- **GRIT:** a 12 ms window with hard switching, for a lo-fi shifter.

While one of a voice's two read heads is silent, it searches for the spot where its waveform best matches the head that is playing, then fades in there, so long notes keep a steady pitch.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | PTCH | -12 to +12 | +12 | Voice 1's pitch in semitones. |
| Main | B | FINE | 0-127 | 64 | Fine tuning of both voices, -50 to +50 cents; 64 is in tune. |
| Main | C | INTV | -12 to +12 | +7 | Voice 2's pitch in semitones from the track. VOC2 brings it in. |
| Main | D | VOC2 | 0-127 | 0 | Voice 2's level: 0 is a plain shifter, 127 as loud as voice 1. |
| Main | E | FDBK | 0-127 | 0 | Feeds the shifted sound back: spirals that climb with the pitch up and fall with it down. 0 is off. |
| Main | F | MIX | 0-127 | 64 | Dry/shifted blend. 127 is the shifted voices alone. |
| Setup | A | MODE | SMTH, TIGHT, GRIT | SMTH | How it works (above). A change fades the shifted sound out and back in. |
| Setup | B | TONE | 0-127 | 100 | A low-pass on the shifted sound, 1 kHz at 0 to 18 kHz at 127. |
| Setup | C | WIDE | 0-127 | 0 | Spreads voice 1 left and voice 2 right. 0 is both centred. |
| Setup | D | GLID | 0-127 | 0 | Glides pitch changes. 0 is at once; the top quarter of the knob reaches about a second and a half. |
| Setup | E | DTUN | 0-127 | 0 | Detunes the voices apart, up to 30 cents each way, the depth drifting slowly. |
| Setup | F | DLY2 | 0-127 | 0 | Delays voice 2 up to 100 ms. Turning it slides the delay, a short pitch bend on voice 2. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to PITCHBOX at the end of the list and press YES. Press FX2 for the main page (PTCH, FINE, INTV, VOC2, FDBK, MIX); hold FUNC and press FX2 for the setup page (MODE, TONE, WIDE, GLID, DTUN, DLY2).

## Quick tutorial

1. Put Pitchbox on FX2 of a track playing a lead, a vocal or a bass line: select the track, hold FUNC and press FX2, turn LEVEL to PITCHBOX and press YES. At the defaults it adds the octave above at MIX 64.
2. Turn PTCH to -12 for the octave below, or to +7 for a fifth. Turn MIX to 127 to hear only the shifted voice.
3. For a chord, set PTCH to +4, INTV to +7 and VOC2 to 127. Hold FUNC and press FX2, and raise DLY2 to make the fifth arrive late.
4. On the setup page, turn MODE to TIGHT on a drum loop, or GRIT for a rougher, lo-fi shift. Raise GLID and change PTCH for slides between pitches.
5. Back on the main page, raise FDBK to about 80 with PTCH at +12 for rising spirals, then turn MIX back to 64.

## Compatibility and limitations

- FX2 of any audio track; on an FX1-sized slot it passes the track dry. It uses 15,426 words of the slot's buffer, ending before Sidechain Compressor's key window.
- Silence in gives exact silence out, and a tail ends in exact silence once the input is silent and the shifted sound has faded (with FDBK and DLY2 at full, a spiral can last about 8 seconds).
- A shifter that reads a delay line has a latency of about half its window (23 ms in SMTH) and a slight grain on long notes; the waveform-matched splice keeps the pitch steady, and the lowest notes in TIGHT and GRIT shifted up stay rougher.
- ARP, which stepped voice 1 through a figure at the tempo in the drafts, is left out of this first release: it kept its own clock. It can come back once the base gives DSP effects a step clock. Before installing this build over a draft with ARP, turn MODE off ARP in any saved Part or lock: a stored value past the knob's three settings is outside its count, which the panel can trip over (docs/module-guides/effects.md). The DSP itself plays SMTH for it.
- Knob changes apply on the next full call (16 frames); MIX and the MODE fade glide over a call and hold during the short calls of a trig split.
- Cost: at most 341.3 executed DSP instructions a sample in dsp_host, 1.09x stock SPRING REV, under the base's admission line.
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

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit. `engine.asm` is written by `python3 -B gen_engine.py`: edit that, not the assembly.
- Cost: `python3 -B perf.py`, then `npm run perf:audit -- check sdk/drafts/pitchbox/evidence/performance.json --stamp`.
- Hear it: `npm run module:dev -- pitchbox --cycles 344 --cycles-kind executed --state 96 --buffer 15426 --slots fx2`.
- Check it: `npm run module:doctor -- --draft pitchbox`.
