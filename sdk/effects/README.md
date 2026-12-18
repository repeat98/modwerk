# Digitakt II insert and send effects

## Registering an effect on Digitakt II

Keep the sound engine and its controls in the effect's source folder. The registration in
`sdk/digitakt-ii/modules/<id>` exports its control record for the controller toolchain.
Its `build.json` is the controller export recipe. The sound compiler reads the engine descriptor from
the source folder. Run `node scripts/digitakt-ii-fx-packages.mjs controls <id>` into
`src/controls.c` inside the registration. This binds the record to the descriptor and source
files. The package builder rejects a stale record. Run `npm run digitakt-ii:module-packages`
to compile the independent USB files. A controller export alone cannot install a sound.


Each folder here is one effect for the Digitakt II's sound chip (ADSP-21569, 32-bit float, 48 kHz, 32-sample
blocks). On a development base the records generated from each effect.json supply the tag, controls,
and provisional prices. The sound code is installed independently in one USB module per effect.
Only acknowledged engines appear in the FX and send lists. Bases 0.3.0 and 0.3.1 use layout 3 with fourteen fixed slots.

## Development layout 4

With the VRBN descriptor in `sdk/digitakt-ii/verberation`, a `--dev` base build adds slot 15.
Only the control record goes into the base. Install the engine separately as a USB package.
A full OS update is needed when changing the sound chip layout. RAM boot changes the controller alone.
Release builds stay on layout 3. Development builds without either optional descriptor also use layout 3.

On layout 4 an effect can declare `voicings`, one row per word of the stepped Setup B selector.
Each row holds the six main and six setup values in panel order, each from 0 to 127.
Turning into a new type loads that row for the current insert or send. Send MIX stays fully wet.
Recall keeps the saved values.

The first twelve engines have one 16 KiB slot apiece. [Midiverb](../digitakt-ii/midiverb/), a package-only
port, has a 64 KiB slot for its code and programs. Updates replace only the chosen engine and its static data. Changes to the slot contract, control layout or prices still require a matching base.
The version 3 insert part contains the slot contract alone. The older version 2 part contains all engines.

## Development layout 5

For the QVerb draft, set `MODWERK_DT2_QVERB` to the absolute path of the
`qverb` source folder for a `--dev` build. The base reads the descriptor alone.
Only the separately compiled USB package needs the private bank. Both the
controller and sound chip need layout 5. RAM boot cannot upgrade the receiver.

Slot 16 uses 96 KiB of L2 from `0x200c8000` up to the USB machine players.
The [slot map](../../src/engine/elektron/dt2-fx-slots.ts) assigns each of the
16 tracks and three sends its own 260 KiB in DDR, starting at `0x9da00000`.
The existing FX guard charges every instance. Reserving state does not
guarantee playback capacity. A kit still has eight records and four tags.

Air Chorus only runs on sends, so track code 12 can carry slot 16 in the
four-bit mailbox and echo. Sends use their full number. Kit tags stay unchanged.
Slot 15 stays reserved when Verberation is absent. Run
`python3 -B sdk/tests/test_dt2_fx_slot16.py` for the controller checks.
Set `MODWERK_QVERB_PACKAGE` to a matching local MWRM to test its transfer.

## Commands

The fourteen-package build and preview use the [private Midiverb bank](../digitakt-ii/midiverb/README.md#local-bank-for-the-developer-build).
The base and the other engines build without it.

```sh
npm run selache:build                          # build the pinned selcc/seld/selsim once (cargo; cached by pin)
node scripts/dt2-effects.mjs records           # rewrite fx-fixture.c from the effect.json files
node scripts/dt2-effects.mjs records --check   # fail if fx-fixture.c is stale (the tests run this)
node scripts/dt2-effects.mjs build --out part.json   # compile and link only; prints each effect's state placement
node scripts/digitakt-ii-fx-packages.mjs package mackity <directory>  # just Mackity, no bank or OS needed
node scripts/digitakt-ii-fx-packages.mjs packages <directory>  # the fourteen USB packages, with SHA-256 on stdout
node scripts/digitakt-ii-fx-preview.mjs                # stage the local catalogue in node_modules/.cache
npx vite --mode dt2-preview --host 127.0.0.1  # local development preview with the beta interface
npm run machine:base -- digitakt-ii --stock <OS 1.17 .syx> --dev   # receiver with empty slots
python3 -B -m unittest discover -s sdk/tests -p test_effects.py -v   # host against selsim, every effect with sound
```

For the [local install and update rehearsal](../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md#local-base-installation-rehearsal),
use the loopback launcher in place of the Vite command above. It keeps both steps on one origin so the browser retains the set.

For a sound update, use `package <id> <directory>` with the original folder name and a private
output directory. The command keeps the runtime ID and slot, builds only that engine and prints
a single package row in a JSON array. Only Midiverb needs the program bank. The site checks
the installed digest, so a version change alone does not resend identical sound code.
Keep the usual [module release checks](../../docs/ADD_A_MODULE.md) for publication.

Building the packages recompiles the engines. The tools are cached under
`node_modules/.cache/selache/<pin>` (or `$MODWERK_SELACHE_CACHE`), keyed by the vendored Selache commit.

## A folder

```
<name>/
  effect.json        the list entry, its price, and where its sound code is
  LICENSE            the licence the code is under (required once there is "sound")
  src/               the C port: fx_<name>.h and fx_<name>.c, plus any generated tables
  tests/             the port's own tests and tools (host drivers, comparisons with the reference model)
  README.md          optional: mapping, differences from the original, results
```

`<name>` is the folder name with `-` replaced by `_` (`tuned-comb` → `fx_tuned_comb`).

### effect.json

| Key | What it is |
|---|---|
| `version` | Optional USB package version, e.g. `0.1.1-experimental` or `1.0.0`. Defaults to `0.1.0-experimental`. |
| `tag` | Four characters, unique (`FUZZ`) |
| `name` | The list name, at most ten capitals (`FUZZBOX`) |
| `order` | Position in the list, unique; choice number k runs the k-th effect in this order |
| `main`, `setup` | Six values each, in knob order (below), `null` for an unused one: `name`, `label` (≤ 4), `kind` (`plain`, `bipolar`, `stepped`), `initial` (0-127), and for `stepped` its `words` (2-128 words of ≤ 5 characters) |
| `sendOnly` | `true` for an effect that only runs on the send buses (one state block instead of 19) |
| `price` | Sound-chip cycles a block: `first` for the first track running it, `each` for every further one. `provisional: true` with a `note` until it is measured on a unit at its dearest settings |
| `sound` | `null`, or `{ sources, api, stateBytes }` and, for an effect that acts in time, `tempo` (below) |
| `license`, `credits`, `reference` | Licence name, the credit line, and the path of the reference model it was checked against |

`sound`:

- `sources`: the C files to compile, relative to the folder (headers are found in `src/`).
- `stateBytes`: `sizeof(struct fx_<name>)`. The build checks it (`_Static_assert`).
- `api`: how the dispatcher reaches the code.
  - `"set"`: the port has `fx_<name>_init(s)`, `fx_<name>_set(s, index, 0..127)` and `fx_<name>(bus, s)`. The
    build wraps it in `include/fx_insert.h`, which calls `_set` for every knob whose value changed since the last
    block. The knobs' fraction bits are dropped. The state grows by 48 bytes.
  - With `"tempo": true` the glue is `FX_INSERT_TEMPO`: it also calls `fx_<name>_tempo(s, bpm)` at init and whenever
    the timing record's tempo or step changes (below), with the tempo the track's steps run at. The state grows by 8
    bytes more. The Flanger's SYNC and the Phaser's BEAT use it.
  - `"params"`: the port has `fx_<name>_init(s, params)` and `fx_<name>(bus, s, params)` and reads the knob words
    itself. `entry` and `init` name other functions if the port uses other names.

### The contract

The dispatcher calls `c(bus, state, params)` once a block for every track (and send) set to the effect, and
`init(state, params)` when the effect is chosen. `bus` is 64 floats, 32 left then 32 right, processed in place.
`params` is the track's 16 words: slots 0-5 are the main values, slots 6-11 the setup values, each value 0..127
shifted left by 8 (the low 8 bits carry a modulated fraction), slots 12 and 13 the timing record (below). `state` is
the track's (or send's) block.

The module guide shows the panel value. A bipolar control displays the stored value minus 64.
A stepped control displays the word at zero-based index `floor(initial * words.length / 128)`.

Where the knobs sit: on a track's FX page the six main values are on knobs B, C, D and F, G, H (the delay and reverb
sends stay on A and E). On a send page they are on A, B, C and E, F, G, except on the chorus send, where G is stock's
routing and the sixth value is on D. The setup values are on B, C, D and F, G, H of the effect list. On a send, a
value labelled exactly `MIX` is held at 127 and not shown: the send's level is the dry/wet balance. So a send-only
effect gives its wet part alone and labels no knob `MIX` (Air Chorus's depth is `DEP`).

A track or send runs one effect at a time. Its next effect can inherit the same state block.
Each `init` must set every byte it reads. The dispatcher calls it before the first block after a change.
The offline version 2 build chooses pool sizes from the effects. USB packages use fixed reservations
in `dt2-fx-slots.ts`. Each of the 16 tracks and three sends has 384 bytes in L1 and 14 KiB in L2.
Air Chorus has its own L2 block for one send. Midiverb has two private L1 blocks of 35 KiB each.
A second Midiverb needs about five seconds of playback to measure headroom. On kit recall the second
assignment waits until the current kit has headroom. Changing a program can still trigger the DSP brake.

The code runs with the C runtime's registers as selcc leaves them, on a 4 KB stack shared by all effects. Use no
heap, no libsel helpers that need setup, and no SIMD (`SELCC_NO=simd_edges` is set). File statics are allowed
and live in L2; the dispatcher runs tracks one after another, so scratch arrays may be shared between instances.

### Timing

An effect that acts in time (a tempo-synced sweep, a repeat on the grid) follows the instrument's tempo and its
track's speed and never runs a clock of its own ([sequencing.md](../../docs/module-guides/sequencing.md)). The base
writes a timing record into every track's and send's row each frame; `include/fx_time.h` reads it:

| Slot | Bits | What |
|---|---|---|
| 12 CLOCK | 0-15 | the tempo, BPM × 120 (`fx_tempo120`); 0 means no record (an older base) |
| | 16 | playing (`fx_playing`): 0 while stopped or RECORD armed |
| | 17-23 | PLAY count mod 128 (`fx_play_count`): one more for every PLAY, a restart included |
| 13 STEP | 0-23 | samples per 1/16 at the track's speed (`fx_step_samples`); 0 means 86,400,000 / tempo120 (also while no machine is registered: the step comes from the machine wire) |
| | 24-31 | NOTE count mod 256 (`fx_note_count`): one more for every frame with a note-on on the track, a muted track's not |

`fx_time_speed` gives the track's speed (2X to 1/8X as 2 to 0.125) and `fx_time_bpm` the tempo its steps run at,
both without a division. Keep the last counts you saw and compare (`init` starts from the row's), rather than
waiting for a flag. Sends get the project's tempo at 1X (their STEP is the 1X step) and no NOTE count. The tempo is
the pattern's; in song mode the last one stays and every track reads as 1X. Swing and the pattern's own step are not
in the record yet.

With no record (tempo120 0) an effect either runs at `FX_TIME_FALLBACK_BPM` (120), as the Flanger and the Phaser do
so their sweeps still move, or passes the track dry, as an effect does whose whole point is the grid. The record
costs the sound chip's receiver about 280 instructions a frame, and the tempo glue about 75 cycles a block in the
simulator while the record holds still.

## Adding an effect

1. Put the port's `src/` (and `tests/`, `LICENSE`, a README) into the folder. If there is no folder yet, add one
   with an `effect.json` like the others and a free `order`.
2. Fill in `"sound"`, `license`, `credits` and `reference`.
3. Run `node scripts/dt2-effects.mjs records` (only if the list entry changed) and
   `node scripts/dt2-effects.mjs build --out /tmp/part.json`.
4. Run `python3 -B -m unittest discover -s sdk/tests -p test_effects.py`: it builds the effect for the host and for selsim and
   requires the same output bits on the same input.
5. Measure the price on a unit at the dearest settings and clear `provisional`.

## Credits

| Folder | Original | Licence |
|---|---|---|
| `fuzzbox` | Octatrack module Fuzzbox by jrs1717 | MIT |
| `mackity` | Mackity by Chris Johnson (Airwindows) | MIT |
| `airwindows-chorus` | Chorus by Chris Johnson (Airwindows) | MIT |
| `phaser` | Octatrack module Phaser by repeat98 | MIT |
| `flanger` | Octatrack module Flanger by repeat98 | MIT |
| `transient` | Octatrack module TRANSIENT by Ignorato, from octabam | MIT |
| `resonator` | Octatrack module Resonator by Jannik Aßfalg (repeat98); the Colundi frequencies are Aleksi Perälä's (colundi.net), used with permission | MIT |
| `tuned-comb` | Octatrack module TUNED COMB by Bryan T, contributed to octabam (Sam Banks' SDK) | MIT |
| `lofi2` | Octatrack module LOFI2 by Bryan T, contributed to octabam (Sam Banks' SDK) | MIT |
| `vibrato` | Octatrack module VIBRATO by Bryan T, contributed to octabam (Sam Banks' SDK) | MIT |
| `vca160` | Octatrack module VCA160 by MaMarko (Marko Brajković), contributed to octabam (Sam Banks' SDK) | MIT |
| `fet76` | Octatrack module FET76 by MaMarko (Marko Brajković), contributed to octabam (Sam Banks' SDK) | MIT |

Each folder's `LICENSE` holds the full text.
