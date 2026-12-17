# Elastic

## Overview

An experimental Digitakt II SRC machine for stereo loops. The desktop reference lets you try the sound now with a recording of your own. The instrument build is still in development. Do not install it.

## Controls

| SRC | Function |
| --- | --- |
| A · TUNE | Pitch in semitones |
| B · PLAY | Playback mode inherited from the sample machine |
| C · MODE | Choose BEAT, FLOW or GRAIN within a playback rate |
| D · SAMP | Project sample |
| E · HOLD | Catch a grain, change its length and release it |
| F · LEN | Region length |
| G · BARS | One, two, four or eight bars |
| H · LEV | Level |

## Usage

Start with a trimmed loop of known length. On the prototype use forward playback, HOLD off and the full LEN. The bar count refers to 4/4 bars. Two bars at half speed take four bars to play.

### Choose the sound on the native prototype

Use G for the bar count, as on the stock stretch machines. For example, an eight-second loop recorded at 120 BPM takes four bars. Elastic uses that length and the track tempo. It does not analyse a sample for its BPM.

Turn C from the left and trigger the track again to hear the new mode. These settings play at normal speed.

| C | Listen for |
| --- | --- |
| BEAT | Drum hits lined up to the track, with short crossfades |
| FLOW | Longer, waveform-matched grains for held notes |
| GRAIN | Regular 5.33 ms grains with a smooth full-cycle crossfade |
| G24, G64, G112 | GRAIN with a linear half-cycle fade for a buzz, flutter or stutter |

Keep turning C to repeat the same choices at half, double and quarter speed. At those rates the screen uses B, F, G, S, M and L in the same order, followed by the rate. For example, F1/2 is FLOW at half speed. Rate changes follow the track immediately. The mode changes on the next trig.

### Catch a grain with E

Trigger a loop and turn E up on a snare or a vowel. A short repeat makes a pitched buzz. Keep turning towards 64 ms to pull the sound apart into separate hits. Turn A to pitch the audio inside the grain. The eight lengths are 2.7, 5.3, 11, 16, 21, 32, 43 and 64 ms.

Turn E back to OFF to continue from the held point. The loop pauses while held, so retrigger on a downbeat to line it up again. A new trig with HOLD on catches the start of the sample. Changes wait for the current crossfade to finish, up to 37 ms in G112. HOLD replaces the prototype's STRT control.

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
2. Press SRC, choose a trimmed one-bar loop with D and set G to 1. Use forward playback, full LEN, BEAT on C and HOLD off on E.
3. Trigger the track. Turn E to 5.3 ms, then 64 ms. Try TUNE on A and turn E back to OFF to continue.
4. Turn C to FLOW and trigger again. Repeat for GRAIN, compare the downbeats, then press STOP.

## Native player

The SHARC player takes the sixteenth duration from the shared machine wire. TUNE sets the read speed inside each grain. At each join the player gets a fresh target from track time. BEAT checks for a rise on either side of the stereo sample and can restart just ahead of a hit. FLOW uses a longer interval. Both score offsets across the stereo pair. GRAIN skips waveform matching and follows the cycle length. Every voice has its own outgoing read and fade state.

When two grains would read the same audio from identical playback states, Elastic renders them once. It keeps the outgoing state current so a live TUNE change can separate the two reads again. This saves the most work when the loop already matches the tempo.

At zero pitch shift, GRAIN can reuse part of a previous read when speeding up or slowing down a full forward loop. Each side keeps 64 frames of history. Pitched grains and wider jumps still use two reads during the fade. BEAT and FLOW score the louder side first and stop scoring a candidate when it cannot win. The three smooth fades share one curve.

This early build uses 32-frame blocks. The G24, G64 and G112 intervals are 256, 1,216 and 3,520 frames. The desktop reference offers finer control, offline attack analysis and optional sinc filtering. Native timing uses the whole sample length and the base's integer step duration. Region edits, reverse and loop endpoints need more work. Short samples below 512 packed words use ordinary playback.

## Compatibility and limitations

OS 1.17. The machine claims type 9 in the shared machine list. It owns no keys or stock sites. It requires the base's machine table and voice dispatcher. The released USB loader does not register machine players. Base 0.3.1 groups added audio machines after GRID in linked builds. Keep the existing set on your unit.

## Tests and measurements

See [TESTING.md](TESTING.md). The stock comparison uses the coupled panel and sound-chip emulator. Its instruction counts do not measure processor load on a real instrument.

## Authorship and licences

Original work by @repeat98 under GPL-3.0-or-later. The [Driedger and Müller review](https://www.mdpi.com/2076-3417/6/2/57) describes the general overlap-add technique. This folder contains no firmware or samples.

## Screens and audio

These panel emulator frames show the local EL08 build on base 0.3.1.

![Elastic selected after GRID](media/menu.png)

![Elastic SRC page](media/src.png)

![Turn C to GRAIN and trigger the track again](media/grain.png)

![Trigger the track and turn E to 5.3 ms. Turn back to OFF to resume.](media/hold.png)
