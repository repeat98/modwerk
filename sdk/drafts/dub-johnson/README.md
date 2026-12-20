# Dub Johnson

A pattern of short sends into one tape echo. Try 15 steps on a 16-step drum loop and listen to the echoes move to a different hit each pass.

## Playing it

1. Select an audio track. Hold FUNC and press FX2. Turn LEVEL to DUB JOHNSON and press YES.
2. Press FX2. Bars show which steps feed the tape. Short dashes mark rests. Turn SEED to move the throws and TIME to change the gap before you hear them.
3. Hold FUNC and press FX2. Set STPS with F. At 16 the default pattern sends steps 1, 2 and 11. At 15 against a 16-step track the throws come round a step earlier each pass. The pattern starts again on PLAY.
4. Back on FX2, lower DENS to zero to leave the tail alone. Pull FDBK down if it starts to build. High feedback can sustain a loud tone. Start with the monitor level low.

## Controls

| Knob | FX2 | FX2 SETUP |
| --- | --- | --- |
| A | SEED chooses the pattern and accents | MODE spreads hits (EVEN), scatters them (RAND) or favours the cycle end (FILL) |
| B | DENS sets the number of sends | VARY changes their strength, gate and filter travel |
| C | TIME sets 1/16, 1/8 triplet, 1/8, 3/16 or 1/4 at the track speed | GATE catches an attack or up to the whole step |
| D | FDBK ranges from one return to regeneration | RES emphasises the sweep |
| E | FILT sweeps down to the left, up to the right, with centre open | AGE darkens the repeats and adds pitch drift and flutter |
| F | MIX runs from dry through full dry plus echo at 64 to wet only | STPS sets a cycle of 1–64 steps, default 16 |

The FX2 map replaces just this effect's six dials. A turned control shows its value. Hold a scene or a trig in grid recording to use the normal dials. The map shows Part values before locks, swing and drift. The entire cycle fits on one to four rows of 16. The bracketed step and the counter follow playback. Unused positions stay blank. The map shows send events even when the track is silent.

## Limits and implementation

The stereo dry path stays at 44.1 kHz. A short low-pass FIR feeds one 22.05 kHz mono loop in the FX2 buffer. The DSP sweeps a state variable filter into it, interpolates the read head and shapes the feedback with two high-pass and two low-pass poles and a soft record curve. Longer times halve until they fit in about 715 ms. Changes of TIME blend between read positions. AGE at zero stops drift. MIX zero passes the stereo input exactly.

Each assigned slot uses one base stream lane. The ColdFire passes track position, phase and delays to the DSP. Only the sequencer's ticks advance STPS. The track's step counter addresses its own swing mask, so odd cycles leave the swing grid in place. The frame clock supplies phase between steps. STOP shuts the send and leaves the tail. Without a stream lane, or on an FX1-sized buffer, the input passes dry. The FX2 display caches the map until the placement settings change. No sample data goes to the display. Requires a stream-enabled Octatrack base for OS 1.40C. See [testing](TESTING.md) for what has run.

## Credits

Jannik Aßfalg (@repeat98), MIT. The decision hash and placement follow the author's Scat Johnson. The record curve and tape behaviour draw on the author's Tape Echo. The FX2 design takes inspiration from Grain by A Force Truly Evil. Modwerk's Euclid, Deja Vu, Play Modes, Grain and LFO View document the sequencer and display conventions used here. All code runs standalone on the base.
