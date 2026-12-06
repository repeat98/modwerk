# FET Limiter testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit: `npm run module:dev -- fet-limiter` (a RAM trial), then the test procedure (`npm run test:procedure -- fet-limiter`) and `npm run device:price -- --curve T1,T3,T6,T7`.

## Stock flows

Not tested. The module patches no stock code and declares no UI claims; it is reached through the base's FX list only.

## Host and render gates (6 December 2026, macOS, Python 3.12, octabam's dsp_asm and dsp_host)

| File | SHA-256 |
| --- | --- |
| `engine.asm` | `965bfd601e25aef9f74c34fc8c9f9538cc5a596e91e756c8258bd06b68a2c05c` |
| `reference.py` | `4b248f2dbb33b4b7bdedd987a41862290d60471df95ac756d1f754461fb188c4` |
| `verify.py` | `8fadcf8961825319a47471237690471fcac5a213be849e38811e066b91ed6d94` |
| `test_reference.py` | `d5999f6ed37c1f0ef5744c746baa88f1994c87a406bdbb0037d3ef02b73c90b8` |
| `perf.py` | `c11e5a17fbe316cbc7d81b58f6f64d73f46fddab5a5505d183885220ae97c9c9` |
| `sdk/octatrack/tools/dsp_gate.py` | `4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96` |

- `python3 -B test_reference.py`: 12 tests OK. The constants round their formulas; the ATK and REL cubics are within 6 % of their one-pole coefficients at every knob value; log2 and 2^x within 0.1 dB; unity gain below the threshold; each ratio within 15 % of 4, 8, 12 and 20:1 between 4 and 10 dB over its threshold; ALL turns a louder input down; INPT limits and OUT sets the level; ATK 127 catches a step harder than ATK 0 in the first 2 ms; 100 ms after a 5 ms peak the gain is back more than 3 dB higher than after 0.5 s of limiting (the two-stage release); MIX 0 is the input exactly; no wrap with INPT and OUT at the top on a full-scale step; silence stays silence.
- `python3 -B verify.py`: every gate passes. Decodes as written (signed `mpy`/`mac` x0,y1 and `mpy y0,x0`, no `rep`, no `mpysu`), state inside X:(r7+$00..$47); bit for bit the model at the defaults, the dearest setting, each RAT step on a loud tone, a full-scale step at INPT and OUT 127, every knob swept, a 5-frame split every block, LFO fraction bits, garbage state before init, two seeds, two instances; exact silence at the defaults, the dearest setting and every knob at 0; a burst's tail ends in silence.
- Cycle meter: 172.0 executed instructions a sample at every setting.

## Sound quality

`npm run fx:audit -- plan`, renders with `python3 -B verify.py --fx-audit PLAN RENDERS` at the dearest setting (INPT 127, OUT 64, ATK 127, REL 127, RAT ALL, MIX 64), then `npm run fx:audit -- check`:

| signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails | verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| tone-1100hz-12db | -16.4 | -50.8 | -75.7 | -98.3 | <-140 | 0 | ok |
| tone-1100hz-1db | -6.6 | -62.4 | -80.6 | -101.2 | <-140 | 0 | ok |
| tone-2701hz-12db | -16.4 | -58.2 | -62.8 | -98.4 | <-140 | 0 | ok |
| tone-2701hz-1db | -6.6 | -69.8 | -73.5 | -101.8 | <-140 | 0 | ok |
| tone-5301hz-12db | -16.4 | -63.9 | -61.4 | -98.5 | <-140 | 0 | ok |
| tone-5301hz-1db | -6.6 | -75.6 | -72.7 | -100.5 | <-140 | 0 | ok |
| tone-9102hz-12db | -16.4 | <-140 | -61.7 | -99.7 | <-140 | 0 | ok |
| tone-9102hz-1db | -6.6 | <-140 | -72.8 | -104.9 | <-140 | 0 | ok |

- idle: digital silence after the input stops, OK.
- dc-tone: -66.2 dBFS after 1.5 s, OK.
- dc (-60 dBFS DC alone): -41.8 dBFS, the audit's FAIL. This is not a feedback loop gaining DC (there is no feedback and no filter in the audio path): -60 dBFS sits far below the threshold, so it gets the plain gain INPT 127 gives, +23.6 dB, at MIX 64. Any signal that quiet is raised the same way; the limiter passes DC as a gain stage does. Left as it is.

Aliasing stays under the -60 dBc default: the gain moves smoothly, and the harmonics are those of the gain following a loud tone at the fastest attack and release.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`:

| check | result |
| --- | --- |
| cycles | 4 x 178 = 712 of 3120 per sample per core (23%), measured 180.3 per instance |
| stock benchmark | 180.3 vs COMPRESSOR 72.06 (2.50x); the dearest stock effect is 330.94 |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

Measured unsplit 172.00 in every case, worst 180.30 with a trig split of 1 frame. The cost over COMPRESSOR buys per-sample work it does not do: a log2 of the detector, a two-stage release on 48-bit states, a 2^x of the gain and three knob glides a sample, so the 20 µs attack and the gain move per sample without zipper. It is 0.57x SPRING REV's 314.19, the target for a new FX.
