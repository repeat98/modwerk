# QVerb for Digitakt II

This is a source prototype of the [Octatrack draft](https://github.com/repeat98/modwerk/pull/2203) for the Digitakt II sound processor. It plays 76 programs offline. The current base has no QVRB slot, so there is no USB package or library entry.

**Sixteen tracks.** Each instance keeps its own delay history and modulation. On a computer, 16 instances played exactly as they did separately. On the simulated sound processor, just one took most of the available effects budget even with fast code. The practical next test is a single send shared by all tracks, with a different send level for each. All tracks would share the program and tail. See [measurements and blockers](controller/TESTING.md).

## Listen

The demo plays a four-second pluck and snare phrase four times. First dry, then program 10 (room), 15 (hall) and 19 (plate). It mixes the fully wet return back into the original at up to twice the return level. This is a host render. See the [proposed FX controls](controller/README.md).

The engine averages the two input channels and reads separate stereo returns. The dry path stays stereo. Each sample runs one 96-step frame of the integer model with a full 65,536-word delay memory. At 48 kHz, fixed delays are about 8% shorter than the OT draft at 44.1 kHz and 12.5% shorter than at the original's approximate 42 kHz. There is no sample rate conversion or OT streaming stage.

Programs 51 and 60 fit here. Programs 03, 23–29, 31, 32 and 86–88 need a gate or onset detector, and 73 needs further work. These are absent from the selector.

## Reproduce locally

Use Node 24, Python 3.10 or later, a host C compiler, Cargo and an authorized copy of the OT research exports. Set `MODWERK_QVERB_BANK` to the directory containing `programs.json`, `knobs.json` and `lfo-all/lfo.json`. It defaults to `~/.cache/modwerk-local/quadraverb/engine`. Keep that directory outside Git. The generator verifies each digest and loads the MIT model and control code from [the pinned OT commit](https://github.com/repeat98/modwerk/tree/6e604a631de3305afdfff47b3212c2b25a437f2b/sdk/drafts/quadraverb/engine) in the local Git object store.

```sh
# From the repository root, fetch the OT branch if the pinned commit is missing.
git cat-file -e 6e604a631de3305afdfff47b3212c2b25a437f2b^{commit} || git fetch origin module/quadraverb
npm ci
npm run selache:build
cd sdk/digitakt-ii/development/qverb
node build.mjs
python3 -B tests/host.py
python3 -B tests/simulator.py --blocks 32
python3 -B tests/simulator.py --blocks 32 --fast-code
python3 -B tests/demo.py /tmp/qverb-dt2.wav
```

`build.mjs` checks the generated control record and links the SHARC code in a temporary sizing window. It prints sizes and discards the result. Run `node build.mjs --controls` after source or control edits. The program data is generated in temporary storage only. The controller and sound source stay together here because the regular FX and module directories are picked up by the package and library builds.

## Credits and rights

Jannik Aßfalg (repeat98) wrote the Modwerk engine. Alesis created the Quadraverb. The OT research credits Fast Forward Designs (Marcus Ryle, Michel Doidic and Carol Nakahara) for software and Keith Barr and Alan Zak for hardware. Wavefront Semiconductor's AL3201 notes AN3201-04 and AN3201-06 informed the arithmetic model.

On 18 December 2026 the project owner confirmed permission for the factory bank on Digitakt II and authorized the same project exceptions as for the OT draft, including the mixed program bank. The [MIT licence](LICENSE) covers the original engine and tools. The generated control record is GPL-3.0-or-later. The factory programs and mappings retain their own rights and are excluded from this source draft. No affiliation with Alesis or Elektron.
