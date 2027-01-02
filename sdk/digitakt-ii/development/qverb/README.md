# QVerb for Digitakt II

QVerb runs 76 programs from the [Octatrack draft](https://github.com/repeat98/modwerk/pull/2203)
on the Digitakt II sound processor in simulation. The [development base](https://github.com/repeat98/modwerk/pull/3036)
supports both a track insert and a send. The public installer does not include this draft.

Double-tap FX for a track or use FUNC + FX and YES on a send. The [controls](controller/README.md)
include MIX on inserts. A send stays fully wet so each track can set its own send level.

**How many can play?** Every track and send has separate delay memory. The ordinary DSP guard
charges 155,000 cycles per instance pending hardware measurements. With the current guard floor,
one fits on a lightly loaded kit and a second exceeds the allowance. A send lets all 16 tracks
share one program and tail. See the [measurements](controller/TESTING.md).

## Listen

The demo plays a four-second pluck and snare phrase four times. First dry, then program 10 (room), 15 (hall) and 19 (plate). It mixes the fully wet return back into the original at up to twice the return level. This is a host render. See the [FX controls](controller/README.md).

The engine averages the two input channels and reads separate stereo returns. The dry path stays stereo. Each sample runs one 96-step frame of the integer model with a full 65,536-word delay memory. At 48 kHz, fixed delays are about 8% shorter than the OT draft at 44.1 kHz and 12.5% shorter than at the original's approximate 42 kHz. There is no sample rate conversion or OT streaming stage.

Programs 51 and 60 fit here. Programs 03, 23–29, 31, 32 and 86–88 need a gate or onset detector, and 73 needs further work. These are absent from the selector.

## Native engine

[The compiler](native.py) turns the bank into SHARC assembly in the private build directory. The 76 programs share 45 paths with common beginnings and endings. The only decisions at playback are fixed branches selected by a route word. No executable memory is modified.

Each voice streams signed gains and circular address increments. The two first reads also provide the stereo returns. The last write advances to the next sample. The renderer processes a batch up to the next modulation tick, then updates the affected taps and continues. The host keeps the original per-sample interpreter as an independent reference.

## Reproduce locally

The compiler's synthetic tests run without the private inputs. From the repository root, run `python3 -B sdk/digitakt-ii/development/qverb/tests/test_native.py`.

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
python3 -B tests/simulator.py --fast-code --blocks 48 --switches
python3 -B tests/simulator.py --fast-code --start 14 --end 15 --blocks 2200
python3 -B tests/simulator.py --fast-code --start 9 --end 19 --instructions
python3 -B tests/demo.py /tmp/qverb-dt2.wav
```

`build.mjs` checks the generated control record and links the SHARC code in a temporary sizing window. It prints sizes and discards the result. Run `node build.mjs --controls` after source or control edits. The program data and native assembly are generated in temporary storage only. Simulator ranges use zero-based selector indices, with the end excluded. The controller and sound source stay together here because the regular FX and module directories are picked up by the package and library builds.

## Private layout 5 build

Use a separate checkout of the [development base](https://github.com/repeat98/modwerk/pull/3036)
with the pinned tools. From this QVerb folder, set `BASE` to that checkout and `STOCK` to your own
Digitakt II OS 1.17 file, both absolute paths. This builds local files only.

```sh
export MODWERK_DT2_QVERB="$PWD"
OUT=$(mktemp -d)
export MODWERK_QVERB_PACKAGE="$OUT/qverb.mwrm"
node build.mjs --package "$BASE" "$MODWERK_QVERB_PACKAGE"
(
  cd "$BASE" || exit 1
  python3 -B sdk/tests/test_dt2_fx_slot16.py
  MODWERK_DT2_MACHINE_PREVIEW=1 node scripts/python.mjs -B scripts/machine-base.py digitakt-ii \
    --stock "$STOCK" --dev --out "$OUT/base"
)
```

Keep these outputs private. The package requires a matching controller and sound chip.
Controller-only RAM boot leaves the old receiver in place. No hardware trial has run yet.

## Credits and rights

Jannik Aßfalg (repeat98) wrote the Modwerk engine. Alesis created the Quadraverb. The OT research credits Fast Forward Designs (Marcus Ryle, Michel Doidic and Carol Nakahara) for software and Keith Barr and Alan Zak for hardware. Wavefront Semiconductor's AL3201 notes AN3201-04 and AN3201-06 informed the arithmetic model.

On 18 December 2026 the project owner confirmed permission for the factory bank on Digitakt II and authorized the same project exceptions as for the OT draft, including the mixed program bank. The [MIT licence](LICENSE) covers the original engine and tools. The generated control record is GPL-3.0-or-later. The factory programs and mappings retain their own rights and are excluded from this source draft. No affiliation with Alesis or Elektron.
