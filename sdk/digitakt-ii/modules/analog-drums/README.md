# Analog Drums

A Digitakt II machine by @stualtik-bit. Version 0.1.0-experimental, a work in progress: every instrument and model is written and checked in a simulation of the sound chip, and not yet heard on a unit.

Analog Drums adds a track machine that synthesises analogue drum voices instead of playing a sample: 808 and 909 style kicks, snares, toms, rim, clap, hats, cymbal and cowbell. The stock filter, amp envelope, LFO, parameter locks and level process its sound as for any stock machine. The voices are this module's own models, written from published analyses of the original circuits. It copies no other product's machines, code or samples.

## Where it is

Select an audio track, press SRC and choose **AnDrums** in the machine list, as for the stock machines.

## Controls

The knobs are SAMPLE's own parameters under Analog Drums' names, so saving, trig locks, live recording, MIDI and LFOs work as on SAMPLE.

| Knob | Name | What it does |
| --- | --- | --- |
| A | TUNE | The pitch, as SAMPLE's TUNE. |
| B | MODL | The model: 808 (a new track's value), 808D, 909 or 909D. D is driven. |
| C | INST | The instrument, in ranges from left to right: kick, snare, low, mid and high tom, rim, clap, closed hat, open hat, cymbal, cowbell. |
| D | | Unused: the machine plays no sample. |
| E | TONE | One thing per instrument (below). |
| F | DEC | The decay. Full, a new track's value, is the instrument's natural decay. Applies from the next trig. |
| G | ATK | The attack click at the start of each hit. Applies from the next trig. |
| H | LEV | The track level. |

INST and TONE change a hit that is already sounding; DEC and ATK wait for the next trig, because the sound chip receives them only when a note starts. Leave the amp envelope's decay long: the machine shapes each hit's own decay.

### What TONE does

| Instrument | TONE turns up |
| --- | --- |
| Kick, toms | The pitch sweep at the start of the hit. |
| Snare | The snare wires (the noise). |
| Rim | 808: the pitch. 909: the noise. |
| Clap | The clap's brightness. |
| Closed and open hat, cymbal, cowbell | The brightness (the band-pass's frequency). |

### How it makes the sound

Each instrument mixes up to five parts: a sine whose pitch falls (kick, toms, snare and rim bodies), a second fixed sine (snare, rim), filtered noise (snare wires, clap, hats' air), six square oscillators through a band-pass (hats, cymbal, cowbell) and a short click. The 808 and 909 models are different recipes of those parts: the 909 kick sweeps further and has more click, its hats add noise to a different set of oscillators, and so on. The D models drive the result into a soft clipper. TUNE and the note shift the whole drum.

## Tutorial

1. Pick AnDrums on a track and set INST to the kick (fully left).
2. Lock INST on some steps to the snare and the hats: one track plays a whole beat.
3. Turn MODL between 808 and 909, and lock DEC shorter on the hats to close them.

## Compatibility

Needs the Digitakt II base with added machines (`core_machines`) and its full-resolution knobs C and E. It takes machine type 8 (`machine:8`) and its own range of the sound chip's L2 memory, and patches no stock sites. Polyphony comes from the base's linked voices (SETTINGS > VOICES). A kit saved with Analog Drums on a track loads on a build without it as the stock SAMPLE machine.

## Credits

Written by @stualtik-bit, GPL-3.0-or-later.
