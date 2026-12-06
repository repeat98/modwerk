# Ladder Filter testing

What ran, where, and what it showed. Everything here ran on the author's computer in dsp_host (the DSP emulator) with a synthetic image: no firmware, no unit. Nothing below is a hardware result.

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit: `npm run test:procedure -- ladder-filter`, then the edge cases below by hand.

Edge cases to run on the unit:

- Defaults on FX1 and FX2: the track is unchanged (bit for bit in dsp_host).
- Each MODE at FREQ 40, 64, 100 with RES 0 and 127; a MODE change while a loop plays (expect a short fade from dry, no bang).
- The LFO on FX1 and on FX2 at 120 BPM and after a tempo change while playing, RATE 1/16 and 1BAR: the sweep must follow the tempo on both slots. FX1 reads the tempo at r6 + $19, inferred from the track record's layout (FX1's knobs at +6, FX2's at +12), not yet seen on a unit. If FX1 sweeps at 120 BPM whatever the tempo, that offset is wrong.
- ENV on a drum loop, both directions.
- Parameter locks and the Octatrack's own LFOs on FREQ and RES: smooth, no clicks.
- Several instances: four tracks with it on FX1 and FX2 at once.
- Self-oscillating LADR (RES 127, FREQ 70) and then stop the track: it should stop ringing within about half a second.
- Part reload, pattern change, stop and PLAY: no stale ringing.

## Stock flows

Not tested. It is an insert on its own effect id: it patches no stock code and claims no keys or screens.

## Software gates

`python3 -B test_reference.py` (no tools): 12 tests, OK. The constants round their formulas to 1 LSB; 2^f within 0.27 %; the 1BAR LFO period at 120 BPM is 2.000 s; defaults and MIX 0 are exact passthroughs; LADR falls about 24 dB and LP12 about 12 dB between 4 and 8 kHz at FREQ 64; BP12 and HP12 cut what they should; RES 100 raises the cutoff by more than 9 dB; full noise at full resonance and drive stays inside full scale; ENV opens the filter by more than 20 dB at 3 kHz; the LFO moves a 2 kHz tone by more than 10 dB; silence stays silence and every MODE's tail ends in exact silence.

`python3 -B verify.py` (dsp_host): every gate passes. `engine.asm` matches `reference.py` bit for bit on: the defaults (and they equal the input exactly), the dearest setting, each MODE on noise with resonance, drive, ENV and LFO, each MODE on a full-scale tone at full resonance and drive, automation over every knob and every MODE, a 5-frame trig split every block, a knob word carrying an LFO's fraction bits, the LFO at 120 and 173 BPM at every RATE, garbage state before init, state from two seeds, and two instances. Silence in is exact silence out, and a burst's tail ends in exact silence at full resonance in every MODE. Every product is the signed `x0,y1` or `y0,x0` form; no `rep`; state inside X:(r7+$00..$45). dsp_gate.py SHA-256 `4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96`.

What dsp_host cannot show: the composed image, the real dispatcher, the panel (labels, the FUNC+turn behaviour of the BIPOLAR ENV knob), FX1's tempo word, and the sound on a unit.

## Sound quality

`npm run fx:audit -- plan`, rendered through `engine.asm` in dsp_host with `verify.py --fx-audit` (and the same renderer at other settings), then `npm run fx:audit -- check`. Modulation off (ENV 64, LFO 0) unless said, since sidebands read as aliasing.

| Setting | Aliasing (dBc) | Rails | DC | Idle | Note |
|---|---|---|---|---|---|
| LP12, FREQ 126, RES 0, DRIV 0 | -64 to <-140; -42 on the 9.1 kHz tone at -1 dBFS | 0 | ok | silence | the drive stage's clipper folds the loud 9.1 kHz tone's 3rd harmonic |
| LADR, FREQ 126, RES 0, DRIV 0 | the same pattern, -41 on the loud 9.1 kHz tone | 0 | ok | silence | |
| LP12, FREQ 126, RES 0, DRIV 127 | -7 to -69 | 0 to 7666 samples | DC gained to -39 dBFS | silence | full drive: the clipper is hard at work and unoversampled; heavy aliasing above 2 kHz |
| LADR, FREQ 126, RES 0, DRIV 127 | -7 to -69 | 0 | DC gained to -39 dBFS | silence | as above |
| LADR, FREQ 64, RES 127, DRIV 127 | dBc readings meaningless (the low-pass removes the fundamental) | some on the 1.1 kHz tone | | silence | the resonant peak reaches full scale |

The DC row is the drive's gain on DC, not a feedback loop: DRIV 127 is +24 dB on everything, DC included; at DRIV 0 DC passes at its level (-60 dBFS in, -60 out). Aliasing at full drive is a known limit of this first version: no oversampling. If the owner wants it lower, the fix is a 2x-oversampled clipper or an antiderivative clipper, at roughly 20 more instructions a sample.

Not tested: the noise-render `compare` across knob ends and MIX steps, `verify_knob_clicks.py` and `octatrack-clicks.py` (both need octabam's full harness), and listening on a unit.

## Performance

`python3 -B perf.py` (about 40 s) then `npm run perf:audit -- check evidence/performance.json --stamp`:

```
✓ record          dsp record for ladder-filter@0.1.0-experimental
✓ cycles          4 x 203 = 812 of 3120 per sample per core (26%), measured 241.5 per instance
✓ stock benchmark 241.5 vs FILTER 236 (1.02x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

Unsplit it costs 215.6 at the defaults and 221.2 with everything moving; the worst, 241.5, is a trig split of 1 frame, where the per-call setup runs twice a block. It costs the same at the defaults: the filter keeps running so it can fade in without a click. Stock comparisons are not re-run here; they are other modules' records (evidence/performance.json says which). Not measured on a unit: no CPU price, cost at rest or frame curve yet (`npm run device:price`).
