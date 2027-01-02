# DUCK

## Overview

A stereo volume shaper for either Octatrack insert. Put it on a bass line or pad to make space on the beat, even when the kick drops out. Both channels follow the same gain. KEY OFF repeats on the grid. Select an audio track to follow its attacks instead.

## Usage

Select an audio track. Hold FUNC and press FX1 or FX2. Turn LEVEL to DUCK, press YES, then press the same FX key. Start playback with a sustained sound.

### Make room for a four-on-the-floor kick

1. On a track playing a sustained bass note, hold FUNC and press FX2. Select DUCK with LEVEL, press YES, then press FX2.
2. Start playback. Set RATE to 1/4 and turn AMT to 100 for a full cut on each beat.
3. Set HOLD to 25 and REL to 60. Listen for a gap followed by a smooth return before the next kick.
4. Shorten HOLD to bring the bass back sooner. Turn AMT to 0 to compare with the dry track.

## Controls

| Encoder | Control | Default | Range |
| --- | --- | --- | --- |
| A | AMT | 80 | 0–100% reduction in amplitude. At 80 the low point is 20% of the input. |
| B | HOLD | 1 | 0–100% of the cycle held at that reduction. With AMT 100 and positive HOLD, the cut starts at silence. |
| C | REL | 60 | 0–100% of the cycle to return along an S-curve. |
| D | RATE | 1/4 | 1/8, 1/4 or 1/2, relative to track speed. |
| E | KEY | OFF | OFF or T1–T8. Follow attacks on the selected track. |
| F | THR | 0 | Peak threshold in 128ths of full scale, minimum 2. Raise it to reject quiet attacks. |

### FX SETUP

Hold FUNC and press the active FX key. Turn A (MUTE) and press the FX key again to return.

- ON (default) blocks new triggers when you mute the key track. The current dip finishes.
- OFF lets a muted track keep driving DUCK through its pre-FX tap. The source must still produce audio.

Solo exclusions apply in both positions. KEY OFF ignores this setting. Changing MUTE does not restart an envelope.

### Follow a kick

On A01 try T2 FX2 with KEY T5, AMT 80, HOLD 25, REL 60 and RATE 1/4. The pre-FX1 key bus supplies audio and MUTE ON suppresses muted tracks. A rising peak starts one envelope. Muting lets the current envelope finish. Unmuting does not itself retrigger. LEVEL and CUE do not act as mutes. Any sufficiently sharp sound on the key track can trigger DUCK.

RATE sets the duration reference. No pre-fade is possible before an unforeseen attack. Gain ramps down after detection and a new hit can restart the curve after a 23 ms guard interval. The sequencer must run. A long release may continue beyond one division.

Turn A, B or C on the main DUCK page to preview one cycle. The highlighted control changes as you turn. The line shows the flat hold, S-curve recovery and, with KEY OFF, the fade into the next beat. The display returns after 1.5 seconds or when you turn D or leave the page.

With KEY OFF at 120 BPM and normal speed the default quarter note lasts 500 ms. The hold lasts 5 ms, the recovery 300 ms and the fade into the next beat starts at 475 ms. Shorten REL for a quick bounce. During the last 5% of each running cycle the gain eases back to the selected depth over 4%, then settles for 1%. It fades from the current level even when REL overlaps the next beat. With AMT 100 and positive HOLD, the downbeat is silent. The first PLAY or a rate reset has no preceding fade and can still click. Recovery uses a short smoothing ramp. HOLD 0 skips the plateau. Both times at zero produce no dip. HOLD 100 keeps the reduction for the entire cycle.

## Compatibility and limitations

Octatrack MKI and MKII, OS 1.40C with a Modwerk base that supplies the per-slot DSP stream. Version 0.5.0 was tested in RAM on MKII.

The grid starts at the first observed track step, including when enabling DUCK during playback. It continues across pattern loops. STOP returns to unity. Changing RATE releases the previous dip and joins the next point on the new grid. Changing tempo or speed stretches the curve with the track. The clock reads the track's swing mask and amount. A slot without an assigned timing lane passes dry.

## Screens and audio

**Audio preview.** [Listen to the six-second comparison](media/audio-preview.mp3). The same generated bass note plays three times at 120 BPM. The first pass is dry. At 2 s, AMT 100, HOLD 25 and REL 60 leave a gap on each quarter note. At 4 s, AMT 80, HOLD 5 and REL 85 give a lighter eighth-note pulse. The DSP host rendered the module offline with each pass matched to the dry RMS.

![DUCK FX2 SETUP with MUTE ON](media/ot-mute-on.png)

With KEY set to T5, turn A in FX2 SETUP to ON so muting T5 stops new dips.

![DUCK FX2 SETUP with MUTE OFF](media/ot-mute-off.png)

Turn A to OFF to keep ducking while T5 is muted.

### Earlier grid controls (0.5.0)

![DUCK in the FX2 setup list](media/ot-chooser.png)

Hold FUNC and press FX2, turn LEVEL to DUCK, then press YES.

![Track 2 FX2 with DUCK selected](media/ot-controls.png)

Turn D to choose the pulse. At normal track speed, 1/8 repeats every two steps, 1/4 every four and 1/2 every eight.

![HOLD highlighted on the DUCK envelope](media/ot-hold.png)

The horizontal axis spans one cycle. The bottom is silence and the top is unity gain. The short slope on the right makes space for the next kick. All three images came from the MKII LCD during the 0.5.0 test.

## Tests and measurements

The insert uses 225 DSP program words and six X words per slot, with no delay buffer. The MKII ran DUCK in FX1, FX2 and both slots on T2. Only the earlier 0.4.0 build was tested across a restart with eleven other modules. See [the test report](TESTING.md) for the exact build, coverage and limitations.

### Reproduce the checks

Run from the checkout with Node 24, the cross-toolchain and DSP tools available. Keep the output outside Git.

```sh
python3 -B sdk/octatrack/modules/duck/generate.py --check
python3 -B sdk/octatrack/modules/duck/verify.py
python3 -B sdk/octatrack/modules/duck/build.py ~/.modwerk/duck.mwrm
npm run module:doctor -- duck
```

Use build.py for the private USB package. It runs the development builder and declares the programs feature through the SDK’s ABI 9 packager. The plain development builder omits this feature declaration. Requires the base's per-slot stream channel. No firmware input is needed.

The ColdFire callback publishes a timing word and a mute/solo mask per frame through ot_dsp_effects, cached per track for dual inserts. The DSP folds eight steps to the selected rate and calculates the stereo envelope. Timing units, sequencer records and stream layout follow the MIT-licensed examples Euclid by Sam Banks and Dub Johnson by repeat98. The base must supply programs and KEYBUS. The bus reader follows Nathaniel Pawelczyk’s SC Ringmod (MIT) and the Sidechain Compressor bus by Zac-Kyoti.

## Authorship and licences

DUCK was written by louiskoehler. The code is under the [MIT licence](LICENSE). The timing and display access follow the MIT-licensed examples Euclid by Sam Banks and Dub Johnson by repeat98. The LCD images document the Octatrack interface under LicenseRef-OT-UI-Documentation.
