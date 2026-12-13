# Elastic

## Overview

An experimental Digitakt II SRC machine for stereo loops. The desktop reference lets you try the sound now with a recording of your own. The instrument build is still in development. Do not install it.

## Controls

| SRC | Function |
| --- | --- |
| A · TUNE | Pitch in semitones |
| B · PLAY | Playback mode inherited from the sample machine |
| C · RATE | Normal, half, double or quarter speed |
| D · SAMP | Project sample |
| E · STRT | Region start |
| F · LEN | Region length |
| G · BARS | One, two, four or eight bars |
| H · LEV | Level |

## Usage

Start with a trimmed loop of known length. On the prototype use forward playback, STRT at zero and the full LEN. The bar count refers to 4/4 bars. Two bars at half speed take four bars to play.

### Hear the reference

Run these commands from this folder with Python 3, a C compiler and a one-bar, 48 kHz PCM16 mono or stereo WAV. The example changes the loop to 95 BPM and takes it down seven semitones.

```sh
python3 -B test_elastic.py
python3 -B reference/render.py break.wav slow.wav --bpm 95 --bars 1 --tune -7
```

Try `--mode beat` for percussion, `--mode flow` for a held note or `--mode grain` for regular grain crossings. BEAT crossfades the sustain when a grain runs long and blends back into the original audio just before each hit. The reference treats the selected region as the stated number of bars at normal rate. It renders that many bars of output. At double rate the region repeats twice. Negative rates reverse both channels together. Zero freezes the source near the region start while the grains keep playing. The CLI refuses to overwrite an existing output file.

### GRAIN cycle and crossfade

GRAIN restarts playback at regular intervals. The default is 256 frames (5.33 ms) with a smooth fade across the whole cycle. Try a loop at a different tempo to hear the effect.

For the metallic flutter of the Amiga stretch, set GRN to 64 and use a half-cycle fade.

```sh
python3 -B reference/render.py break.wav flutter.wav --bpm 95 --bars 1 --mode grain --grn 64 --xfade half
```

- `--grn` sets the cycle length from 0 to 127 (about 2–94 ms). Try 24 for a buzz (5 ms), 64 for flutter (25 ms) or 112 for a stutter (73 ms). Omit it for the original 256 frames.
- `--xfade full` blends the two reads smoothly over the whole cycle. With `--xfade half` the blend is linear over the first half, then the new read plays alone. This shorter fade lets small timing corrections wait until the next cycle.
- Use `--rate .5` for half speed or `--rate 0` to repeat one cycle at the selected start. Change `--tune` to pitch the sound inside each cycle.

### Extra detail for quieter hits

For a break with soft hats between louder drums, try the optional desktop settings together.

```sh
python3 -B reference/render.py break.wav detail.wav --bpm 95 --tune -7 --sensitivity .8 --sinc
```

Higher sensitivity helps BEAT catch quieter hits. Return to the default .6 if it splits a ringing sound too often. The optional 32-tap sinc filter keeps more treble when pitching down and reduces aliasing when pitching up. It costs more processing time. If the filtered peaks would clip, the command reduces both channels by the same amount and prints the gain. Leave out `--sinc` to keep linear interpolation.

### Planned unit check

1. On a spare audio track press FUNC + SRC, choose SRC, select Elastic and press YES twice.
2. Press SRC, choose a one-bar drum loop with D and set G to 1. Set C to 1x.
3. Play the track and move TUNE seven semitones. Check the downbeat against a second track, then press STOP.

## Native player

Elastic takes the duration of a sixteenth from the shared machine wire. RATE advances the position within the number of bars set by G. TUNE controls the pitch of each short grain. At each join the player looks near the target for a similar waveform, uses one offset for both sides, then fades from the outgoing grain over 32 frames. Each new target comes from the track timing, so the offset cannot accumulate. The first waveform search is staggered across tracks.

This is an early instrument implementation. PLAY retains the sample machine's modes. BEAT, FLOW, GRAIN and freeze are desktop options only. Native timing uses the whole sample length and the base's integer step duration. Region edits, reverse and loop endpoints need more work. Short samples below 512 packed words use ordinary playback. Use the desktop reference for drum attack protection.

## Compatibility and limitations

OS 1.17. The machine claims type 9 in the shared machine list. It owns no keys or stock sites. It requires the base's machine table and voice dispatcher. The released USB loader does not register machine players. The separate base draft changes grouping for every added audio machine. Keep the existing set on your unit.

## Tests and measurements

See [TESTING.md](TESTING.md). The reference uses a stereo waveform similarity search and protects detected drum attacks. It runs offline. Its results do not establish sound quality or processor cost on the instrument.

## Authorship and licences

Original work by @repeat98 under GPL-3.0-or-later. The [Driedger and Müller review](https://www.mdpi.com/2076-3417/6/2/57) describes the general overlap-add technique. This folder contains no firmware or samples.

## Screens and audio

These panel emulator frames show the candidate base with the shared audio group. The released base lists added types below MIDI. This is a local linked build.

![Elastic selected after GRID](media/menu.png)

![Elastic SRC page](media/src.png)
