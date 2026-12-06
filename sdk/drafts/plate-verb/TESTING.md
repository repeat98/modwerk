# Plate Verb testing

Source: `engine.asm` as written by `generate.py` in this pull request. Everything below ran on a computer in `dsp_host` (octabam's DSP56300 emulator host, through `sdk/octatrack/tools/dsp_gate.py`), 6 December 2026. Nothing here ran on an Octatrack.

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit: `npm run module:dev -- plate-verb --pick T1:FX2`, then the test procedure (`npm run test:procedure -- plate-verb`) and listening.

The draft's USB package builds (`npm run module:dev -- plate-verb --build-only`: 725 DSP words, 3 relocations, no hooks, no stock-code sites). Not installed anywhere.

## Render gates (`python3 -B verify.py`)

All pass:

- `engine.asm` is what `generate.py` writes; every instruction decodes as written (signed `mpy`/`mac` forms only, no `rep`, no `mpysu`/`macsu`); state stays in X:(r7+$00..$2f).
- MIX 0 is bit-exact dry under automation of every knob (MODE through all three) and a trig split every block.
- Under `dsp_host -guard 15870`, nothing is written past the 15,870-word ring, under automation and at the dearest setting with two instances; a guard one word shorter flags the ring's last word (control).
- The output is the same with the state and Y memory filled from two different seeds before init: nothing is read before it is written.
- An instance beside another (its own 16K slot, as stock allocates) renders exactly as it does alone.
- Silence in gives exact silence out at the defaults, the dearest setting and every knob at 0.
- A 0.1 s noise burst falls 60 dB in 0.35 s (ROOM), 1.5 s (PLATE) and 2.9 s (HALL) at the modes' starting values, and the last half second of a 6 s render is under -100 dBFS. The longest setting (HALL, SIZE/DECAY/PRE 127, DAMP 127) still decays: -37.1 dB in the second second, -52.5 dB in the sixth.
- GATE 40: the output is exactly silent from a second after hold and release. Turning GATE to 0 after the gate shut reopens onto at most 32 LSB (the truncation floor, under -100 dBFS); without the gate, the same window rings at 53,887 LSB: the shut gate empties the tank.
- PLATE at full wet on -6 dBFS stereo noise never reaches full scale. HALL at maximum on full-scale noise does clip at full wet (measured while designing, not a gate): a long hall builds up past the input level.

Cost: 344.2 executed instructions a sample in the worst block (knob automation and a trig split every block), one instance. Mini Verb's TESTING.md gives worst-case stock SPRING REV as 314.0 under its benchmark, so this is about 1.1 times that; the matched benchmark (`benchmark_stock_dsp.py`, both cores) was not run. Chip cycles, not measured.

## Stock flows

Not tested. The module adds an FX2 effect through the base's effect list and takes no key gesture or stock screen.

## Sound quality

`npm run fx:audit -- plan`, rendered at the dearest setting with `python3 -B verify.py --fx-audit`, then `check`:

| signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails | verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| tone-1100hz-12db | -19.7 | -93.7 | -41.4 | -24.2 | -90.2 | 0 | FAIL |
| tone-1100hz-1db | -8.7 | -93.8 | -41.4 | -24.2 | -78.9 | 0 | FAIL |
| tone-2701hz-12db | -25.8 | -110.3 | -44.9 | -15.5 | -96.1 | 0 | FAIL |
| tone-2701hz-1db | -14.8 | -114.2 | -44.9 | -15.5 | -85.7 | 0 | FAIL |
| tone-5301hz-12db | -20.6 | -118.6 | -61.2 | -9.5 | -113.4 | 0 | note |
| tone-5301hz-1db | -9.6 | -127.5 | -61.2 | -9.5 | -98.9 | 0 | note |
| tone-9102hz-12db | -23.4 | -120.0 | -51.5 | -5.2 | -100.8 | 0 | FAIL |
| tone-9102hz-1db | -12.4 | -136.4 | -51.5 | -5.2 | -90.8 | 0 | FAIL |

Idle: digital silence after the input stops. DC: -60 dBFS DC in leaves -109.8 dBFS after 1.5 s (-86.7 dBFS under a tone).

The aliasing FAILs are read as modulation, not folding: the two tank allpasses always swing (there is no knob to stop them, so the render could not turn them off as the guide asks), which spreads every tone into sidebands across the spectrum, and the audit counts the ones on fold positions as aliasing. The true harmonics are -94 to -136 dBc: the effect has no nonlinearity but the store's limit. The 5.3 kHz tone loses 7.6 dB summed to mono, the decorrelated sides of a reverb at one frequency; listen in mono on the unit. Not judged by ear.

## Performance

Not measured on a unit. `evidence/performance.json`, the CPU price and the instance curve need the unit.
