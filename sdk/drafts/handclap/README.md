# HANDCLAP

A cluster of one to four hand strikes over a tuned noise tail. This experimental USB machine needs a base with the shared machine START table. Hardware qualification is pending.

## Play

Double-tap an audio track key, go to the machine list, select HANDCLAP and press YES. Press SRC. Try increasing CLPS from one to four and turning SPRD up slowly. A new trig replaces the previous hit.

| Encoder | SRC | FUNC + SRC on the HANDCLAP row |
| --- | --- | --- |
| A | TONE chooses four brightness levels | PITC changes texture playback speed |
| B | CLPS sets one to four strikes | RES chooses broad or narrow resonance |
| C | SPRD sets about 4–30 ms between strikes before variation | RAND varies strike spacing |
| D | SNAP accents each attack | AIR switches between soft and bright hiss |
| E | BODY chooses light or full resonance | TAIL sets the noise level after the final strike |
| F | DEC controls the length of the tail | FIXD repeats timing and texture offsets |

BODY, RES and AIR change at 64. TONE changes at 32, 64 and 96. CLPS and FIXD take effect on the next trig. SNAP, SPRD, RAND and TAIL take effect at the next relevant strike. Other controls affect the playing voice. TONE spans 4–124 to keep the backing FLEX pitch in range. All four textures keep their thresholds.

## Saving a sound

The six SRC SETUP knobs belong to the track in its Part. Save the Part with FUNC + PART → SAVE. RELOAD recalls the saved settings on the next hit. Save the project separately for storage on the card. Switching away from HANDCLAP and assigning it again starts a fresh voice at defaults. Tracks from 0.1.0 open with default SETUP values because their edits existed only in memory. On MKII OS 1.40C, Part reload and switching passed. The player confirmed both tracks retained their settings and sound after a power cycle.

Like VECTOR, HANDCLAP stores six 7-bit values in the inactive NEIGHBOR setup row. A tag in the FLEX sensitivity slot distinguishes a saved patch from a new assignment. Edits update both working copies and leave the saved Part to the instrument. The player reads the playing Part at each accepted trig, skips idle control reads and uses a wrapping phase accumulator.

## Hear and build the draft

From this folder run `python3 -B test_playback.py /tmp/handclap.wav`. This runs the C player and writes four hits at 44.1 kHz. Compare the default cluster, a solo hit, a loose group and a high clap with the earlier floating-point sketch from `python3 -B reference.py /tmp/reference.wav`.

With the SDK cross-compiler on PATH, run `python3 -B build.py /tmp` for the C runtime package. From the repository root use `npm run test:procedure -- handclap --package /tmp/handclap.mwrm --no-unit` for software checks. The generic draft builder looks for linked Octabam units and does not build a standalone C machine.

The build generates 32 original filtered noise textures of 1024 signed bytes each. The instrument reads a texture at variable speed, moving the read head to break up repeated noise. It applies a block gain and writes the same signal to both channels. A frame has at most 16 samples and three spans per call. The base owns the chooser, START routing and mute gate. No stock sites, private clock or Analog BD DSP allocation are used.

Integration references include the SDK machine guide, Analog BD, UNGEMACH's description of the playback packet and Grain's example of independent setup dials. The noise bank is generated from scratch without recordings.
