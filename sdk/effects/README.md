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
| `main`, `setup` | Six values each, `null` for an unused one. On a track the main values sit on the FX page's knobs B-D and F-H (`base/insert-fx.c` `MAIN_KNOB`) and the setup values on FX Setup's B-D and F-H; on a send page the main values sit on A-C and E-G, the sixth on D on Chorus (`base/insert-fx-setup.c` `MAIN_PLACE`). Each value: `name`, `label` (≤ 4), `kind` (`plain`, `bipolar`, `stepped`), `initial` (0-127), and for `stepped` its `words` (2-128 words of ≤ 5 characters) |
| `sendOnly` | `true` for an effect that only runs on the send buses (one state block instead of 19) |
| `price` | Sound-chip cycles a block: `first` for the first track running it, `each` for every further one. `provisional: true` with a `note` until it is measured on a unit at its dearest settings |
| `sound` | `null`, or `{ sources, api, stateBytes }` (below) |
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
`params` is the track's 16 words: slots 0-5 are the main values, slots 6-11 the setup values, in effect.json's order, each value 0..127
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

## Adding an effect

1. Put the port's `src/` (and `tests/`, `LICENSE`, a README) into the folder. If there is no folder yet, add one
   with an `effect.json` like the others and a free `order`.
2. Fill in `"sound"`, `license`, `credits` and `reference`.
3. Run `node scripts/dt2-effects.mjs records` (only if the list entry changed) and
   `node scripts/dt2-effects.mjs build --out /tmp/part.json`.
4. Run `python3 -B -m unittest discover -s sdk/tests -p test_effects.py`: it builds the effect for the host and for selsim and
   requires the same output bits on the same input.
5. Measure the price on a unit at the dearest settings and clear `provisional`.
6. Give it its library page (below).

## Library page

Every effect with sound has a page in the Digitakt II library, beside the modules: `#digitakt-ii/module/<name>`,
built as `/digitakt-ii/module/<name>/`. It is not a module. Nothing is added to a set, synced or built: musicians pick
the effect on the unit. So it never enters the module list (`DIGI_MODS`), sets, compatibility or the community's module
records, and it has no Add, bookmark, version, changelog or support cup.

The page is generated. `scripts/dt2-effects.mjs` `readListings` joins `effect.json` with the folder's `listing.json`,
and `npm run modules:generate` (and `npm ci`) writes the records into `src/catalog/machine-modules.json` as
`baseEffects`. `src/devices/dt2-base-effects.ts` takes the rest from the Octatrack module of the same id: the page's
name, the author (with `DISPLAY_AUTHORS`, so a port is credited to its original author alone), the type and the sleeve.
So `<name>` must also be an `sdk/octatrack/modules` folder, and must not be a Digitakt II module's id.

`listing.json`, the only hand-written part:

```json
{ "schemaVersion": 1, "summary": "One sentence about the effect on the Digitakt II, at most 200 characters.", "screens": [] }
```

- `summary` names no knob labels: the controls, their knobs, defaults and ranges, the price, where it runs and the key
  sequences that reach it are generated from `effect.json`.
- `screens` stays empty until a capture read off a real Digitakt II exists. Never an emulator frame or a mock-up. A
  capture is committed as `public/base/dt2-fx/<name>-<show>.png` and listed as
  `{ "show": "insert" | "setup" | "send", "file": "dt2-fx/<name>-<show>.png", "captureType": "hardware", "base": "0.2.2",
  "capturedOn": "YYYY-MM-DD", "caption": "One short sentence.", "alt": "What the screen shows." }`. The key-sequence
  line under it is generated from `show`.
- `node scripts/dt2-effects.mjs captures` lists the captures each page still owes: the FX page (`insert`) unless the
  effect is send-only, FX Setup (`setup`) when it has setup values, a send page (`send`) when it is send-only.

The price on the page is `first` and `each` as a share of one sound chip block: 32 samples at 48 kHz on the 1 GHz
core, 666,667 cycles (`DT2_DSP_BLOCK_CYCLES`), one decimal. `first` is the first track running the effect, `each`
every further one, and a send pays `first`. While `provisional` is true the page says Provisional. Stock alone can take
up to 68 % of a block; the base refuses a pick past 95 % (`FLOOR` and `LINE` in `base/insert-fx-setup.c`; a test holds
the page's figures to them).

To list one more effect: add `sdk/effects/<name>/listing.json` with its summary and `"screens": []`, run
`npm run modules:generate`, then `node scripts/dt2-effects.mjs captures` for what to capture at the next unit session.
`scripts/dt2-effects.test.mjs` fails while an effect with sound has no page.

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

Each folder's `LICENSE` holds the full text. The library page's byline is the Octatrack listing's author, not this
table: Flanger and Phaser show Sam Banks there (`DISPLAY_AUTHORS`), VCA160 and FET76 their manifest's GitHub login.
