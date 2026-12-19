# LOOP

## Overview

LOOP time-stretches mono and stereo loops to the Digitakt II track tempo without changing pitch. AUTO estimates the original BPM and bar count. Check both above the waveform, then choose BEAT, FLOW or GRAIN with C. Install the Digitakt II 0.4.0 USB machine base, then sync LOOP as a separate module. The desktop reference below lets you try the stretch algorithms with your own recording.

## Controls

| SRC | Function |
| --- | --- |
| A · TUNE | Pitch on the knob page, original tempo on the waveform page |
| B · PLAY | Whole sample, forward or reverse, once or looping |
| C · MODE | Choose BEAT, FLOW or GRAIN |
| D · SAMP | Project sample |
| E · HOLD | Repeat a short slice of the loop, then turn back to OFF to resume |
| F · LEN | Region length |
| G · BARS | AUTO, /2, X2 or a manual length up to 128 bars |
| H · LEV | Level |

## Usage

Hold FUNC and SRC, release FUNC, choose LOOP, press YES and release SRC. Choose a trimmed loop on D. Start with forward playback, full LEN, HOLD off and G fully left for AUTO. Tap SRC to switch between the knobs and waveform.

### Check the tempo on the waveform

A BPM shows the source tempo, G BARS shows the length in 4/4 bars and SYNC shows how LOOP chose it. For example, a 30-second sample at 128 BPM has 16 bars. At 120 BPM with the track at normal speed and C on BEAT, those bars take 32 seconds.

- **AUTO** uses the whole sample duration. It tries a matching BPM in the first 16 characters of a name such as Break_174bpm, then powers of two around 85–170 BPM. A close project tempo can resolve half or double time when the sample loads. Subsequent project tempo changes move playback without changing the estimate for that loaded sample.
- **/2 and X2** halve or double both the estimated bar count and the original BPM. Use X2 for a 174 BPM loop read as 87.
- **MAN** sets the original length. Push and turn G to move quickly, then turn slowly. Choose 1/4, 1/2, 3/4, every whole bar through 64, even numbers to 96, then 100, 104, 108, 112, 116, 120 or 128.
- **BPM** means you adjusted A on the waveform page. Push and turn A for larger changes. This adjustment clears when you change kits. Turn G on the waveform page to clear it. On the knob page A still tunes the sound.

AUTO estimates musical length. Leading silence, tails, odd lengths and untrimmed recordings can fool it. Set G manually when you know the length. The desktop renderer takes explicit bars and tempo.

### Play the whole sample

Choose B before triggering. FWD plays once from the first frame and REV once from the last. FWD.L and REV.L repeat the entire sample in that direction. G changes the musical duration and never sets an interior loop point. Use a trimmed sample with full LEN.

On FWD.L and REV.L, LOOP sustains the stock AHD envelope with HOLD at NOTE and DEC at INF. The waveform footer shows AMP NOTE / INF when the saved settings are NOTE and 64. The adjustment happens during playback, so the AMP page still shows the stored value. Turn DEC below 64 for a shorter release. Other decay values, fixed HOLD times and ADSR use your settings. To cut playback, press STOP twice.

### Choose a time-stretching mode

Slow a familiar loop down, turn C on the knob page and retrigger after each change.

| Mode | What to listen for |
| --- | --- |
| BEAT | Keeps kicks and snares sharp by starting a fresh slice just before a hit. |
| FLOW | Matches the waves where longer slices meet, so vocals and bass notes stay smooth. |
| GRAIN | Blends tiny slices every 5.33 ms. Listen for a buzz as you slow the loop down. |

Use G for half or double time. Check C when opening a kit saved with an earlier prototype.

### Repeat a short slice with E

Trigger a loop and turn E up on a snare or a vowel. Push and turn E to move quickly through the lengths. A short repeat makes a pitched buzz. Keep turning towards 64 ms to pull the sound apart into separate hits. Turn A to pitch the audio inside the grain. The eight lengths are 2.7, 5.3, 11, 16, 21, 32, 43 and 64 ms.

Turn E back to OFF to continue from the held point. The loop pauses while held, so retrigger on a downbeat to line it up again. A new trig with HOLD on repeats the start of the sample. Changes wait for the current crossfade to finish, up to one GRAIN window. HOLD replaces the prototype's STRT control.

### Hear the reference

Run these commands from this folder with Python 3, a C compiler and a one-bar, 48 kHz PCM16 mono or stereo WAV. The example changes the loop to 95 BPM and takes it down seven semitones.

```sh
python3 -B -m unittest test_elastic test_loop test_playback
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

### Try it

1. On an audio track, hold FUNC and SRC. Release FUNC, choose LOOP, press YES and release SRC.
2. Choose a trimmed loop with D. Start with full LEN, HOLD off and G fully left for AUTO.
3. Press SRC to check the waveform. Turn A to correct the source tempo or G to set the bar count.
4. Press SRC again and turn C. Try BEAT for drums, FLOW for vocals or GRAIN for a buzzy texture. Retrigger after each change.
5. Set B to FWD.L and trigger once. Slow the track down to hear the difference between modes. Press STOP twice to cut the sound.

## Native player

The SHARC player takes the sixteenth duration from the shared machine wire. TUNE sets the read speed inside each grain. At each join the player gets a fresh target from track time. BEAT checks for a rise on either side of the stereo sample and can restart just ahead of a hit. FLOW uses a longer interval. Both score offsets across the stereo pair. GRAIN skips waveform matching and follows the cycle length. Every voice has its own outgoing read and fade state.

When two grains would read the same audio from identical playback states, LOOP renders them once. It keeps the outgoing state current so a live TUNE change can separate the two reads again. This saves the most work when the loop already matches the tempo.

At zero pitch shift, GRAIN can reuse part of a previous read when speeding up or slowing down a full forward loop. Each side keeps 64 frames of history. Pitched grains and wider jumps still use two reads during the fade. BEAT and FLOW score the louder side first and stop scoring a candidate when it cannot win. The three smooth fades share one curve.

This early build uses 32-frame blocks. The desktop reference offers finer control, offline attack analysis and optional sinc filtering. Native timing uses the whole sample length and the base's integer step duration. Shortened regions and precise endpoint alignment still need listening tests. Short samples below 512 packed words use ordinary playback.

## Compatibility and limitations

OS 1.17. The machine claims type 9 in the shared machine list. The second SRC page uses A only while LOOP’s waveform is visible. It patches no stock sites. Check G before playing kits from the earlier Elastic prototype. Its saved values now select different lengths. Base 0.3.1 cannot load LOOP. The 0.4.0 candidate restored LOOP alongside five other modules. An earlier development build lost USB during recording. The release check covered about one minute of A02 playback.

## Tests and measurements

See [TESTING.md](TESTING.md). The stock comparison uses the coupled panel and sound-chip emulator. Its instruction counts do not measure processor load on a real instrument.

## Authorship and licences

Original work by @repeat98 under GPL-3.0-or-later. The [Driedger and Müller review](https://www.mdpi.com/2076-3417/6/2/57) describes the general overlap-add technique. This folder contains no firmware or samples.

## Screens and audio

The LP12 development build includes TESTGRAIN before LOOP. The captures use a generated stereo sample in the emulator.

![LOOP in the SRC menu](media/menu.png)

![LOOP knobs on the first SRC page](media/src.png)

![Source tempo and bars above the waveform](media/wave.png)

![GRAIN on C](media/grain.png)

![HOLD on E](media/hold.png)
