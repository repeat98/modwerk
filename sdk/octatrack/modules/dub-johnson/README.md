# Dub Johnson

## Overview

A pattern of short sends into one tape echo. Try 15 steps on a 16-step drum loop and listen to the echoes move to a different hit each pass.

## Usage

1. Select an audio track. Hold FUNC and press FX2. Turn LEVEL to DUB JOHNSON and press YES.
2. Press FX2. Bars show which steps feed the tape. Short dashes mark rests. Turn SEED to move the throws and TIME to change the gap before you hear them.
3. Hold FUNC and press FX2. Set STPS with F. At 16 the default pattern sends steps 1, 2 and 11. At 15 against a 16-step track the throws come round a step earlier each pass. The pattern starts again on PLAY.
4. Back on FX2, lower DENS to zero to leave the tail alone. Pull FDBK down if it starts to build. High feedback can sustain a loud tone. Start with the monitor level low.

## Make the throws move

1. Pick a track with a steady 16-step drum loop. Hold FUNC and press FX2, turn LEVEL to DUB JOHNSON and press YES.
2. Press FX2 and PLAY. Bars show the steps that feed the tape. Turn SEED to put the throws on different hits.
3. Hold FUNC and press FX2. Turn F to set STPS to 15. Press FX2 again and hear each pass come round a step earlier.
4. Try TIME at 3/16. Raise FDBK gently, then turn DENS to zero to leave the last echoes ringing. Lower FDBK to let them fade.

## Controls

| Knob | FX2 | FX2 SETUP |
| --- | --- | --- |
| A | SEED chooses the pattern and accents | MODE spreads hits (EVEN), scatters them (RAND) or favours the cycle end (FILL) |
| B | DENS sets the number of sends | VARY changes their strength, gate and filter travel |
| C | TIME sets 1/16, 1/8 triplet, 1/8, 3/16 or 1/4 at the track speed | GATE catches an attack or up to the whole step |
| D | FDBK ranges from one return to regeneration | RES emphasises the sweep |
| E | FILT sweeps down to the left, up to the right, with centre open | AGE darkens the repeats and adds pitch drift and flutter |
| F | MIX adds echo up to 64, then fades dry and boosts the return by up to 6 dB at wet-only 127 | STPS sets a cycle of 1–64 steps, default 16 |

The FX2 map replaces just this effect's six dials. A turned control shows its value. Hold a scene or a trig in grid recording to use the normal dials. The map shows Part values before locks, swing and drift. The entire cycle fits on one to four rows of 16. The bracketed step and the counter follow playback. Unused positions stay blank. The map shows send events even when the track is silent.

## Compatibility and limitations

The stereo dry path stays at 44.1 kHz. The half-rate wet path has a narrower bandwidth. Bright hits can sound grainy, especially at 100% wet. A loud 9.1 kHz test tone at MIX 127 and FDBK 76 produced aliasing at −30.3 dBc. We kept this tape colour. Turn MIX down to bring the clean attack back. A short low-pass FIR feeds one 22.05 kHz mono loop in the FX2 buffer. The DSP sweeps a state variable filter into it, interpolates the read head and shapes the feedback with two high-pass and two low-pass poles and a soft record curve. Longer times halve until they fit in about 715 ms. Changes of TIME blend between read positions. AGE at zero stops drift. MIX zero passes the stereo input exactly.

Each assigned slot uses one base stream lane. The ColdFire passes track position, phase and delays to the DSP. Only the sequencer's ticks advance STPS. The track's step counter addresses its own swing mask, so odd cycles leave the swing grid in place. The frame clock supplies phase between steps. STOP shuts the send and leaves the tail. Press STOP three times to clear a sustained echo. Without a stream lane, or on an FX1-sized buffer, the input passes dry. The FX2 display caches the map until the placement settings change. No sample data goes to the display. Requires a stream-enabled Octatrack base for OS 1.40C. Analog BD reserves stock DSP effect space on the card build. Dub Johnson has no approved placement alongside it.

## Tests and measurements

On the MKII, six tracks played together on a light pattern, three per DSP. That was base 0.8.9, where a fourth pick on either core kept DELAY and showed FX2 FULL. Base 0.8.12 has delay memory for the fourth, not yet tried on a unit. On a busier pattern one instance in place of DELAY added 1.2 percentage points of frame time, 2.8 on the CPU meter and 5.2 on its DSP. The simulated peak was 167 executed instructions per sample. See [the report](TESTING.md) for the measurements on each build and remaining checks.

## Authorship and licences

Jannik Aßfalg (@repeat98), MIT. The decision hash and placement follow the author's Scat Johnson. The record curve and tape behaviour draw on the author's Tape Echo. The FX2 design takes inspiration from Grain by A Force Truly Evil. Modwerk's Euclid, Deja Vu, Play Modes, Grain and LFO View document the sequencer and display conventions used here. All code runs standalone on the base.


## Screens and audio

![Choose Dub Johnson in FX2 SETUP.](media/ot-setup.png)

![Follow a 15-step cycle on FX2.](media/ot-controls.png)

![Four rows show the full 64-step cycle.](media/ot-cycle.png)

**Audio preview.** [Loose Change, 125 BPM](media/audio-preview.mp3). The full beat plays for four bars. At 7.68 seconds the kick drops out for one bar of dry percussion and chords. At 9.60 seconds a 15-step pattern catches different hits on each pass through the 16-step loop. TIME moves from dotted eighths to eighth-note triplets at 16.32 seconds and sixteenths at 19.20. The beat returns with dotted eighths at 23.04, then the tape rings out alone. The offline render uses the module’s DSP. [Settings](media/audio-preview.json) · [Media rights](media/LICENSE.md).
