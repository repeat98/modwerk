# TZ Flanger testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit: `npm run module:dev -- flanger` (a RAM trial), then the test procedure (`npm run test:procedure -- flanger`) and `npm run device:price -- --curve T1,T3,T6,T7`.

To check there, beyond the procedure: the through-zero cancellation with POL NEG (MAN 0, DEP 0, MIX 127: the track goes silent); SYNC 1BAR following a tempo change while playing; the sweep on FX1 with SYNC on (the FX1 tempo offset r6+$19 is derived, not seen); FX1 and FX2 of one track both on Flanger; eight instances on one core; parameter locks and an LFO on every knob; a Part switch and a stop and restart leave no ringing; a project that picks it on a build without the module.

## Stock flows

Not tested. The module patches no stock code and declares no UI claims; it is reached through the base's FX list only.

## Host and render gates (6 December 2026, macOS, Python 3.14, octabam's dsp_asm and dsp_host)

| File | SHA-256 |
| --- | --- |
| `engine.asm` | `df310fd3c94cf482490afece74b7a48ed453dcc6b5e59cc0898e3dd7bcde8d22` |
| `reference.py` | `b6104d56837105d5aefdedabe83622857043d86c60fa0609c6aae5f0e44a02e4` |
| `verify.py` | `1e39acd7e2cd81de0125ef68c6509cf16e690f1ba16327cd5b7711178e067072` |
| `perf.py` | `2244b2473b9c417863fa3d5e6a8f1e7880fdeca9d105ff78675aec8073219f70` |
| `sdk/octatrack/tools/dsp_gate.py` | `4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96` |

`python3 -B verify.py`: every gate passes (31 lines).

- Decodes as written: signed `mpy`/`mac` x0,y1 only, no `rep`, no `mpysu`; state inside X:(r7+$00..$3f) (highest $1f).
- Bit for bit `reference.py` at the defaults; the dearest setting at 120 BPM; every SYNC value at 120 BPM; SYNC 1/16 at 20, 87.5, 300 and 400 BPM (clamped to 30-300; a word under 30 BPM reads as 120); every knob swept 0, 127, 64 and SYNC/POL stepped; a 5-frame trig split every block; knob words with LFO fraction bits; an FX1 slot (allocator base $1c00, not 1,024-aligned, tempo at r6+$19, `-alloc 0 -r7 1`); garbage state before init; state and Y buffers filled from two seeds; two instances on their own buffers ($4000, $8000).
- Through zero (MAN 0, DEP 0, MIX 127): POL NEG cancels a −1 dBFS 440 Hz tone to 59 LSB (about −103 dBFS; MIX 127 is h = 0.49999, not exactly a half); POL POS returns the tone exactly, 128 samples late.
- Exact silence out for silence in at the defaults and at every knob 0. A noise burst's tail at the dearest free setting (FB 120) is at most 1 LSB after 2.5 s.
- `-guard 0x800` with two instances at the dearest setting: no write outside each instance's 2,048 words.
- Cycle meter: 177.1 executed instructions a sample at the defaults, 177.9 at the dearest setting.

## Performance

`python3 -B perf.py` (48 cases: defaults, dearest and a moving pattern, unsplit and split at 1-15), then `npm run perf:audit -- check sdk/drafts/flanger/evidence/performance.json`:

```
✓ record          dsp record for flanger@0.1.0-experimental
✓ cycles          4 x 187 = 748 of 3120 per sample per core (24%), measured 183.8 per instance
✓ stock benchmark 183.8 vs FLANGER 131.06 (1.40x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

Unsplit 177.10-177.90; worst 183.80 (a 1-frame split, the setup twice a block). Stress: eight instances, four a core on stock's buffer layout, all twelve parameter words changing every block, splits 1-15, `-guard -dirty`: exit 0, no stray write, no clobber, peaks 735.0 and 723.2 a sample per core. The stock FLANGER, SPRING REV and DJ EQ figures are Vibrato's record on the original 1.40C image, not re-run here. Executed instructions in dsp_host, not chip cycles; the CPU price on a unit is not measured.

## Sound quality

`npm run fx:audit -- plan PLAN`, renders with `python3 -B verify.py --fx-audit PLAN RENDERS`, then `npm run fx:audit -- check PLAN RENDERS`.

With the sweep off (DEP 0, SYNC FREE, FB 120, MAN 127, MIX 127, POL NEG: a fixed comb at its strongest feedback), as effects.md asks so sidebands do not read as aliasing:

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -15.4      <-140    -127.6    -116.6     <-140       0  ok
tone-1100hz-1db             -4.4      <-140    -127.7    -117.4    -139.5       0  ok
tone-2701hz-12db           -12.8      <-140    -129.3    -116.8     <-140       0  ok
tone-2701hz-1db             -1.8      <-140    -138.7    -127.0     <-140       0  ok
tone-5301hz-12db           -16.6      <-140    -135.0    -111.0     <-140       0  ok
tone-5301hz-1db             -5.6      <-140     <-140    -118.7     <-140       0  ok
tone-9102hz-12db            -3.9      <-140     <-140    -124.3     <-140       0  ok
tone-9102hz-1db              0.2      <-140     -18.7     -67.8     <-140    5080  FAIL
idle                    after the input stops: idle activity of 1 LSB value(s), peak -138.5 dBFS  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC none after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -79.1 dBFS after 1.5 s (limit -45)  OK
```

The one FAIL: the 9.1 kHz tone at −1 dBFS sits on a comb peak, where FB 120 lifts it by about 13 dB and the line's store limits it, a hard clip (5,080 samples on the rail). Below that level, or with less feedback, there is no clipping. It is listed as a limitation in the README; a soft limit in the loop is the fix if it matters on a unit. The idle note is one LSB of truncation in the feedback loop.

With the sweep on (`--swept`, the dearest setting: SPD 127 at 10 Hz, DEP 127), every tone FAILs aliasing at −3.7 to −11.1 dBc with residuals of +1.6 to +7.0 dBc: those are the sweep's own sidebands (±2.9 ms at 10 Hz is a deep pitch wobble), which the audit cannot tell from folds. The same run clips 86 to 1,140 samples at −1 dBFS at FB 120. Not judged further; listen on the unit.

Not run: `verify_knob_clicks.py` (needs a remix), the MIX-sweep `compare`, scenes and the crossfader.
