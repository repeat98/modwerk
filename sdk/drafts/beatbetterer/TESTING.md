# Beatbetterer test record

Status on 2026-12-16: **experimental, host-render qualified, hardware untested**.

## What ran

From `/home/user/modwerk/sdk/drafts/beatbetterer`:

```
python3 -B verify.py
```

All gates passed:

```
[PASS] 1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu
[PASS] 1 state inside X:(r7+$00..$53) highest $53
[PASS] 2 defaults, stereo noise
[PASS] 2 the dearest setting, a loud tone and noise
[PASS] 2 knob automation
[PASS] 2 a trig split every block
[PASS] 2 a knob word with an LFO's fraction bits
[PASS] 2 garbage state before init
[PASS] 2 the same output from state filled with two seeds: nothing read before it is written
[PASS] 2 two instances: the first
[PASS] 2 two instances: the second
[PASS] 3 AMT 0 copies odd samples bit for bit in MODE 0
[PASS] 3 AMT 0 copies odd samples bit for bit in MODE 1
[PASS] 3 AMT 0 copies odd samples bit for bit in MODE 2
[PASS] 3 AMT 0 copies odd samples bit for bit in MODE 3
[PASS] 3 silence in, silence out at {'AMT': 0, None: 0, 'MODE': 0}
[PASS] 3 silence in, silence out at {'AMT': 127, None: 0, 'MODE': 0}
[PASS] 3 silence in, silence out at {'AMT': 0, None: 0, 'MODE': 0}
[PASS] 3 a burst's tail ends in silence
[INFO] cycle meter: 7.0 a sample at the defaults, 364.7 at the dearest setting
[PASS] reference.py models the DSP, not the scaffold's pass-through
[PASS] beatbetterer
```

The render uses `sdk/octatrack/tools/dsp_gate.py`, a synthetic memory image and locally built
`dsp_asm`, `dsp_host` and `dsp56kDisassemble`. No firmware, stock OS file, extracted routine or table is
read by the gate. What it cannot see: the composed image, the real dispatcher, the panel, played
automation or the sound on a unit.

## Coverage notes

- `MODE` is swept through all four labels, including a block where it steps to each value while audio
  is playing, with and without a 5-frame trig split every block.
- `AMT` is swept `0`, `127` and `64`; the dearest setting is `AMT 127`, `MODE PUNCH`. A whole word with
  an LFO's low 16 bits set is rendered to prove the knob mask.
- The state block is filled with garbage before `init`, then with two different seeds. The outputs agree,
  so nothing is read before `init` or `proc` writes it.
- Two instances with different knobs and audio are rendered together to confirm no shared state.
- Exact passthrough is checked with odd and full-scale samples in all four modes: `AMT 0` takes a
  separate sample-copy loop and touches no audio state.
- Silence in gives exact silence out at `AMT 0`, at the dearest setting and with every knob at zero; a
  burst's tail settles to exact silence.

## Resources

- `engine.asm` assembles to **568 DSP program words**.
- State is **84 words** per instance, `X:(r7+$00..$53)`, cleared by `init`. No buffer, no absolute Y,
  no allocation and no ColdFire callback.
- The static loop floor is **416 cycles/sample** (10 loop words and two inlined `bb_chan` calls at 199
  words plus 4 call/return cycles each); the dry loop is 4. The cycle meter reads **7.0 executed
  instructions/sample** at `AMT 0`, **364.7 unsplit** and **368.9 with a one-frame trig split** at the
  dearest setting. That is about 1.17x stock SPRING REV's 314.19 in the same harness. These are executed
  instructions, not measured chip cycles.

## Sound quality

Ran `npm run fx:audit -- plan /tmp/bb-fx/plan`, rendered every signal with
`python3 -B verify.py --fx-audit /tmp/bb-fx/plan /tmp/bb-fx/renders`, then
`npm run fx:audit -- check /tmp/bb-fx/plan /tmp/bb-fx/renders` at `AMT 127`,
`MODE PUNCH`. No check failed:

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -11.7      -63.9     -94.0    -120.9    -135.0       0  ok
tone-1100hz-1db             -1.8      -52.4     -82.5    -111.9    -135.2       0  ok
tone-2701hz-12db           -11.9      -77.6     -96.0    -120.9    -135.0       0  ok
tone-2701hz-1db             -1.8      -66.0     -84.5    -111.6    -135.2       0  ok
tone-5301hz-12db           -12.1      -81.0     -89.8    -121.2    -135.0       0  ok
tone-5301hz-1db             -1.9      -69.5     -78.2    -111.7    -135.2       0  ok
tone-9102hz-12db           -12.1      <-140     -80.2    -123.1    -135.0       0  ok
tone-9102hz-1db             -2.0      <-140     -65.9    -110.3    -135.1       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -58.6 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -60.1 dBFS after 1.5 s (limit -45)  OK
```

`npm run fx:audit -- compare` on the plan's `noise` signal at `AMT 0`, `AMT 64`,
`AMT 127` and each of the four MODEs returned `differs` for all 15 pairs, with
neighbouring levels within 0.06 dB. So both knob ends and all four presets are
audibly distinct, without a level jump between them.

`python3 -m unittest -v test_reference.py` passed 8 tool-free tests: coefficient
rounding, four distinct mode tables, signed-product arithmetic, 24-bit word
round trips, exact bypass in all modes, exact silence, and bounded gains with
all four modes at `AMT 127`.

Not judged here: played hardware audio, speaker/monitor voicing, and clicks from
fast knob moves on the real panel.

## Performance

Static floor from `sdk/octabam/tools/build/cycle_count.py` on this draft's `engine.asm`
(with its source map pointed at the draft and its assembler pointed at the locally
built tool): 10 words of per-sample loop plus two inlined `bsr bb_chan` calls at
199 words each plus 4 call/return cycles each = **416 cycles/sample**, wet; the
dry loop is 4. Four instances a core cost 1,664 of the 3,120 usable static cycles,
leaving 1,456 for stock effects and other modules.

`python3 -B perf.py` rendered 112 cases in dsp_host: the defaults, `AMT 127` in
each MODE, the manifest dearest setting and a moving pattern, each unsplit and
with a trig split at every position 1-15. Unsplit wet cases read 364.30-364.70;
the worst was **368.90 executed instructions/sample** at `AMT 127`, `MODE PUNCH`
with a split of 1 frame. `python3 -B perf.py --stress` ran eight instances, four
a core, with a different stereo stem each, all twelve parameter words moving
every block and splits of 1, 3, 7, 8, 12 and 15 frames under `-guard -dirty`:
dsp_host exited 0, 0 clobbers, 0 stray writes, no hang; peak core meters 1473.9
and 1466.8. The instance at core 1 position 2 receives dsp_host's own word a
block, so its silence is not the module's.

`npm run perf:audit -- check sdk/drafts/beatbetterer/evidence/performance.json --stamp`:

```
✓ record          dsp record for beatbetterer@0.1.0-experimental
· cycles          4 x 416 = 1664 of 3120 per sample per core (53%), measured 368.9 per instance; over half a core: say what stays free for stock effects and other modules
· stock benchmark 368.9 vs COMPRESSOR 72.06 (5.12x); the dearest stock effect is 330.94; justified in the record
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang

No check failed.
Stamped ... measured on source d5561e73370b9c11885ea783b9e34d7259d8e48ba9629f72d5e20cb2a85eaef9.
```

The stock figures and image hash were copied unchanged from Flanger's record;
`out/stock_dsp_bench/results.json` was not regenerated for this draft and no
stock image is kept in the checkout. COMPRESSOR is the closest single-band
function but costs 72.06; Beatbetterer's extra work is the two one-pole splits,
four peak envelopes and five gain glides per channel. It is 1.17x the 314.19
SPRING REV new-FX target and only 37.96 above DJ EQ, the dearest stock effect,
so the note is deliberate. `node scripts/cycle-scan.mjs record beatbetterer` is
not run yet: the tool scans listed modules under `sdk/octatrack/modules`, not a
draft, and needs a built tree with the module present. It belongs to listing.

## File hashes

```
21d70687c348a3b75b991cfbd5603f92d3a2bbb37277abd240b7716d6ebd9d67  engine.asm
0fbc194eaacfa06e2f2f3125c49cc625615cc378f62f80e6eb97c3a4cfd66eee  reference.py
84f3835c52da5231c2a63f0c19c3cf23c1fc5834f8dcb8f2c886f174bc79581b  verify.py
7fe7c792453590167dc07a7058a3366d509efacf2a26af6009dfd6c27f3f0990  test_reference.py
0b467888b9958e1f8c67f21a2c0e4f215748f71bf5bcbe8d7dbaba8d69eb42b0  perf.py
b9a056519ffbe9b57dfc166b096729c0814f08e5b2491d6d6c409f1415c6ce71  manifest.py
71a1eb968e1ae0ebc00f8e3caa2ba03da44232f5b8e1e2f552b05fbb70cce769  octamod.module.json
50e5553b132d5f91b4aaecf0602eabea7122039922316f5aec5ea037171a5485  README.md
4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96  sdk/octatrack/tools/dsp_gate.py
f6235a06a9c2f0f5da656975a6d615de229f87bccd93fb06078d54c5d0158d61  dsp_asm
42c1f138e22ffbe66deab7adfe67a3daa6a97d9760e1854c6a75cf6da436b8de  dsp_host
d960b20b3a4c93a6789f34a55469b58dcf8a0683869d592efc6f37dffbb6685b  dsp56kDisassemble
```

## Not run yet

- `node scripts/cycle-scan.mjs record beatbetterer` after listing the module (the scan needs a built tree
  with the module present, not a draft).
- `npm run test:procedure -- beatbetterer` and `npm run device:price -- beatbetterer` on the owner's
  Octatrack MKII (OS 1.40C) with the USB bridge running.
- Keep, Part/project reload and power-cycle persistence.
- Packaging, sleeve screenshots, qualification, review and publication.

## Hardware checklist for the owner's unit

1. Connect the MKII and start the bridge:
   `cd ~/modwerk && python3 -B scripts/octatrack-usb-bridge.py ~/.modwerk/modwerk-ot.sock`.
2. Run `npm run module:dev -- beatbetterer` on a development twin, not the flashed base.
3. Run `npm run test:procedure -- beatbetterer` and record every step here.
4. Run `npm run device:price -- beatbetterer`; record frame-interrupt and CPU-meter readings.
5. By ear: all four MODEs, `AMT 0` against the dry track, `AMT 127` on kick, bass, vocal and a drum bus,
   fast knob and MODE moves, both FX1 and FX2, several tracks and both DSP cores.
6. Keep on the flashed base, reload a saved Part, power-cycle, and confirm the settings survive.

No hardware claim is made until those steps are recorded with the twin/image hashes and the unit's
date, OS version and owner review.
