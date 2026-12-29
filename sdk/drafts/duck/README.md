# DUCK

A stereo volume shaper for either Octatrack insert. Put it on a bass line or pad to make space on the beat, even when the kick drops out. Both channels follow the same gain. No key track, shared audio bus, lookahead or delay buffer.

## Playing

Select an audio track. Hold FUNC and press FX1 or FX2. Turn LEVEL to DUCK, press YES, then press the same FX key. Start playback with a sustained sound.

| Encoder | Control | Default | Range |
| --- | --- | --- | --- |
| A | AMT | 80 | 0–100% reduction in amplitude. At 80 the low point is 20% of the input. |
| B | HOLD | 1 | 0–100% of the cycle held at that reduction. AMT 100 gives silence from the first sample. |
| C | REL | 60 | 0–100% of the cycle to return along an S-curve. |
| D | RATE | 1/4 | 1/8, 1/4 or 1/2, relative to track speed. |

Turn A, B or C on the main DUCK page to preview one cycle. The highlighted control changes as you turn. The line shows the flat hold, S-curve recovery and fade into the next beat. The display returns after 1.5 seconds or when you turn D or leave the page.

At 120 BPM and normal speed the default quarter note lasts 500 ms. The hold lasts 5 ms, the recovery 300 ms and the fade into the next beat starts at 475 ms. Shorten REL for a quick bounce. During the last 5% of each running cycle the gain eases back to the selected depth over 4%, then settles for 1%. It fades from the current level even when REL overlaps the next beat. With AMT 100 and positive HOLD, the downbeat is silent. The first PLAY or a rate reset has no preceding fade and can still click. Recovery uses a short smoothing ramp. HOLD 0 skips the plateau. Both times at zero produce no dip. HOLD 100 keeps the reduction for the entire cycle.

PLAY starts the eight-step grid on the first running step. It continues across pattern loops. STOP returns to unity. Changing RATE releases the previous dip and joins the next point on the new grid. Changing tempo or speed stretches the curve with the track. The clock reads the track's swing mask and amount. A slot without an assigned timing lane passes dry.

## Build and verification

Run from the checkout with Node 24, the cross-toolchain and DSP tools available. Keep the output outside Git.

```sh
python3 -B sdk/drafts/duck/generate.py --check
python3 -B sdk/drafts/duck/verify.py
python3 -B sdk/drafts/duck/build.py ~/.modwerk/duck.mwrm
npm run module:doctor -- --draft duck
```

Use build.py for the private USB package. It runs the draft builder and declares the programs feature through the SDK's ABI 9 packager, as a listed stream effect does. The plain development builder omits this feature declaration. Requires the base's per-slot stream channel. No firmware input is needed.

The ColdFire callback publishes one timing word per frame through ot_dsp_effects, cached per track for dual inserts. The DSP folds eight steps to the selected rate and calculates the stereo envelope. Timing units, sequencer records and stream layout follow the MIT-licensed Euclid and Dub Johnson examples by repeat98. No other module is required.
