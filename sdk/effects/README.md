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
| `main`, `setup` | Six knobs each (A-C, E-G), `null` for an unused one: `name`, `label` (≤ 4), `kind` (`plain`, `bipolar`, `stepped`), `initial` (0-127), and for `stepped` its `words` (2-128 words of ≤ 5 characters) |
| `sendOnly` | `true` for an effect that only runs on the send buses (one state block instead of 19) |
| `price` | Sound-chip cycles a block: `first` for the first track running it, `each` for every further one. `provisional: true` with a `note` until it is measured on a unit at its dearest settings |
| `sound` | `null`, or `{ sources, api, stateBytes }` (below), with `buffers` for large memory ([Large buffers](#large-buffers)) |
| `license`, `credits`, `reference` | Licence name, the credit line, and the path of the reference model it was checked against |

`sound`:

- `sources`: the C files to compile, relative to the folder (headers are found in `src/`).
- `stateBytes`: `sizeof(struct fx_<name>)`. The build checks it (`_Static_assert`).
- `api`: how the dispatcher reaches the code.
  - `"set"`: the port has `fx_<name>_init(s)`, `fx_<name>_set(s, index, 0..127)` and `fx_<name>(bus, s)`. The
    build wraps it in `include/fx_insert.h`, which calls `_set` for every knob whose value changed since the last
    block. The knobs' fraction bits are dropped. The state grows by 48 bytes.
  - `"params"`: the port has `fx_<name>_init(s, params)` and `fx_<name>(bus, s, params)` and reads the knob words
    itself. `entry` and `init` name other functions if the port uses other names.

### The contract

The dispatcher calls `c(bus, state, params)` once a block for every track (and send) set to the effect, and
`init(state, params)` when the effect is chosen. `bus` is 64 floats, 32 left then 32 right, processed in place.
`params` is the track's 16 words: slots 0-5 are main A-C, E-G, slots 6-11 setup A-C, E-G, each value 0..127
shifted left by 8 (the low 8 bits carry a modulated fraction). `state` is the track's (or send's) block.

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

### Large buffers

The state lives in L1 or L2 and is small. Delay lines, loopers and reverb tanks declare **buffers** instead, which
the build lays out in the sound chip's DDR (27 MiB above stock's sample pool) or in L1 block 2 (112 KiB, fast):

```json
"sound": { "sources": ["src/fx_echo.c"], "api": "set", "stateBytes": 64,
           "buffers": [ { "name": "line", "bytes": 1048576, "per": "track", "memory": "ddr" } ] }
```

| Field | What it is |
|---|---|
| `name` | A lower-case C name (≤ 24 characters), unique in the effect |
| `bytes` | Its size, a multiple of 4. If the effect's header defines `FX_<NAME>_BYTES`, the build checks they agree |
| `per` | `track`: one on every track and every send it runs on; `send`: one on every send (a `sendOnly` effect); `single`: one for the effect, shared by every place it runs (scratch, undefined at every call) |
| `memory` | `ddr` or `l1` |

Every track (16) and every send (3) can run an effect with buffers at once: each has its own slot, as large as the
largest effect's need, and effects share the slots the way they share state blocks (one effect at a time on a track).
`single` buffers are each effect's own. The build fails when an arena cannot hold them; `build` prints the layout and
what is left. The layout and its checks are `src/engine/elekloader/fx-buffers.ts` (the Digitakt II's map:
`DT2_FX_MEMORY` in `dt2-effects.ts`).

In C, include `fx_buffers.h`. The build compiles the effect with `FX_BUFFERS` (the count) and `FX_BUF_<NAME>` (each
one's index), and the dispatcher writes the addresses of the buffers of the track or send in front of the state before
every init, so `fx_buffer(state, FX_BUF_LINE)` is one load: read it once a block, or keep it in the state at init,
and nothing is paid per sample. An address of 0 means there is none: pass the input through.

Nothing clears a buffer, and a megabyte cannot be cleared in one block. Either **write before read** (`fx_fill_mark`
after writing, `fx_fill_ready` before reading: a delay line reads silence until it has written that far), or **clear
in slices** (`fx_fill_clear` with a few KiB a block, passing the input through until it says the buffer is clear).
`test_effects.py` fills the buffers with rubbish before every init and requires the same output as for another fill.

The sound chip keeps guard lines between the buffers and checks one each block. If one is ever spoilt (an effect
wrote past its buffer), every effect with buffers stops until a restart: its tracks pass unchanged, a send running one
goes silent, and the screen shows `FX MEMORY FAULT`. When a project is loaded or made, every effect with buffers
starts afresh (its init runs again); effects without buffers are not affected.

**Moving a buffer** between DDR and L1 is a one-field change: `memory`. **Moving an effect's line out of its state**
into a buffer: take the array out of `struct fx_<name>`, declare it in `buffers` with the same size (and
`FX_<NAME>_BYTES`), read it with `fx_buffer`, make its first reads write-before-read, and lower `stateBytes`. No
effect of the base uses buffers yet; `tests/fx_buffers_demo.c` is a worked echo.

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
