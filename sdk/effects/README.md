# Digitakt II insert and send effects

Each folder here is one effect for the Digitakt II's sound chip (ADSP-21569, 32-bit float, 48 kHz, 32-sample
blocks). The folders are read by `scripts/dt2-effects.mjs`, which the base build runs when the machine's
`elekloader/base.json` lists `"effects": ["sdk/effects"]` (today in `"dev"` only).

From these folders the build makes two things:

- **The FX Setup list** (`sdk/machines/digitakt-ii/elekloader/base/fx-fixture.c`, the `core_fx` records): every
  folder, whether it has sound code yet or not. The file is generated; do not edit it by hand.
- **The sound code** (`build.dt2_inserts` in the base package): every folder whose `effect.json` has `"sound"`,
  compiled with the vendored selcc, linked at fixed L2 addresses and handed to the insert dispatcher. A folder
  without `"sound"` is a gap: it is listed and its knobs work, but choosing it leaves the track unchanged.

## Commands

```sh
npm run selache:build                          # build the pinned selcc/seld/selsim once (cargo; cached by pin)
node scripts/dt2-effects.mjs records           # rewrite fx-fixture.c from the effect.json files
node scripts/dt2-effects.mjs records --check   # fail if fx-fixture.c is stale (the tests run this)
node scripts/dt2-effects.mjs build --out part.json   # compile and link only; prints each effect's state placement
npm run machine:base -- digitakt-ii --stock <OS 1.17 .syx> --dev   # the dev base, with the effects
python3 -B -m unittest discover -s sdk/tests -p test_effects.py -v   # host against selsim, every effect with sound
```

The compiled code is rebuilt on every base build (a few seconds); only the tools are cached, under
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

Where the knobs sit: on a track's FX page the six main values are on knobs B, C, D and F, G, H (the delay and reverb
sends stay on A and E). On a send page they are on A, B, C and E, F, G, except on the chorus send, where G is stock's
routing and the sixth value is on D. The setup values are on B, C, D and F, G, H of the effect list. On a send, a
value labelled exactly `MIX` is held at 127 and not shown: the send's level is the dry/wet balance. So a send-only
effect gives its wet part alone and labels no knob `MIX` (Air Chorus's depth is `DEP`).

Blocks are shared. A track or a send runs one effect at a time, and the dispatcher calls `init` before the first
block whenever the effect there changes (a switch away and back included), so the build puts every effect whose block
is at most 1 KB in one L1 pool (in L1 block 1's free tail) and every bigger one in one L2 pool, each 19 blocks (16
tracks, 3 sends) of its largest member's size. A `sendOnly` effect keeps one block of its own after the L2 pool. So
`init` must set every byte of the state it reads and never read what the block held: it may be another effect's.
`test_effects.py` runs each init over two different fills and requires the same output. The L2 range for the pool and
the send-only blocks is 0x20055000-0x200c0000 (438,272 bytes); `build` prints each effect's place and the room left.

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
