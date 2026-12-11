# Digitakt II effects in the repository: sdk/effects, the vendored Selache and shared state (11 December 2026)

Status: built in development bases, checked by host and simulator tests and in the emulator, not yet on a unit. It
follows [the insert effects record](2026-12-10-digitakt-ii-insert-fx.md), whose proofs it builds on.

## In the repository

The effects, their build and the composer are now part of the repository and of the development base's build, so a
development image with the effect list builds from a clean checkout with no local tools.

- **One folder an effect** under `sdk/effects/` ([README](../../sdk/effects/README.md)): `effect.json` (list entry,
  knobs, price, sound code), the C port, its tests against the reference model, LICENSE and credits. Fuzzbox,
  Mackity, Phaser, Flanger and Transient have code; the other seven list entries have none yet and pass their tracks
  unchanged (a gap in the dispatcher's list keeps every other effect's number).
- **The list is generated.** `node scripts/dt2-effects.mjs records` writes `base/fx-fixture.c` and base.json's
  core_fx contributions from the `effect.json` files; `--check` fails on a stale file. The twelve records came out
  byte for byte as the hand-kept ones. Every price is marked provisional until measured on a unit.
- **The code is built with the vendored Selache** (`scripts/selache.mjs` builds selcc, seld and selsim with cargo once
  a pin, about 50 s, cached outside Git). `machine-base.py` compiles every effect on each development base build
  (about a second; compiled code is not cached), links it at fixed L2 addresses and stores it in the package as
  `build.dt2_inserts`, which `composeDt2MachineBuild` (website and `link-image.mjs`) composes beside the machines.
- **Fixed places** (`DT2_INSERT_SHARC`, `src/engine/elekloader/dt2-effects.ts`): dispatcher `0x20020000`, its data
  `0x20024000`, effect code from `0x20025000`, statics (initialised and zeroed, as Fuzzbox's mode table and scratch)
  from `0x20045000`, state from `0x20055000` to `0x200c0000` in L2; small state (a block of at most 1 KB) and the
  4 KB C stack in L1 block 1's free tail. Per-track state has 19 blocks (16 tracks, 3 sends); a send-only effect has
  one. A set-style port's block holds the glue's last twelve values too (48 bytes). Today: Fuzzbox 240 bytes a
  block, Mackity 160, Phaser 344, Transient 88 in L1; Flanger 8,328 in L2. Used of each range: code 18,936 of
  131,072 bytes, statics 432 of 65,536, L1 state 15,808 of 79,872, L2 state 158,232 of 438,272.
- **Same code as the day before.** The insert test (`insert.c`) built by the vendored tools gives the same code bytes
  as the local build did; the vendored and local selcc give the same assembly for Fuzzbox.
- **Tests.** `scripts/dt2-effects.test.mjs` (records), `src/engine/elekloader/dt2-effects.test.ts` (ranges, state
  placement, the part's checks, the dispatcher with the owner's OS), and `sdk/tests/test_effects.py`: each effect
  built for the host and with selcc under selsim gives the same output bits through the dispatcher's calls (initial,
  zero and full knobs, every knob moving with fraction bits, a re-init). All five pass. With `-ffast-math` added to
  the host build, four of the five differ, so the comparison does catch a changed result. The selsim half links with
  Selache's own linker file, not the image's.
- **From a clean clone** of the branch with the tools built from nothing: the development base
  `modwerk-base-digitakt-ii-dev-37c27400.elemod` and the image
  `b601c122583cf69ebc94d908707bf5f08335a9f294521110ef5fa5571420d26e`, the same as from the working tree. The
  release base still matches its pin (`af1dd2ab`).
- **In the emulator** (that image): FX Setup lists DEFAULT, FUZZBOX, MACKITY, PHASER, FLANGER, TRANSIENT and further;
  Fuzzbox's setup shows MODE SUST and SPUT, its FX page DIST, TONE, VOL and MIX. In the coupled emulator (track 2, a
  short pattern, each take aligned on the onset against one with no effect chosen) every take ran without a halt or
  a missing block and with no non-finite sample. Level and residual: Fuzzbox -0.4 dB / -4.5 dB, Mackity 0.0 / -25.5,
  Phaser -5.3 / -1.5, Flanger (L2 state) -4.8 / -1.8; Transient at its neutral settings gives the same samples, bit
  for bit; DEFAULT chosen from the list: 0.0 / -64.4 dB, the emulator's jitter floor. Not run on a unit; the sends
  with these effects not run in the emulator.

Moving the effects to the release base takes: the `effects` key, `base/fx-fixture.c`, the insert-fx sources, their
subscriptions and the core_fx contributions moved from base.json's `dev` to `add`; `records` rerun; the L2 range
claimed in the release base's sound-chip layout; the effects' prices measured; then a new base version and pin.
Effects with buffers (`sdk/effects/README.md`, [the sound chip memory record](2026-12-11-digitakt-ii-sound-chip-ddr.md))
also need the unit memory test passed first and the buffer arena (`DT2_FX_MEMORY`) claimed in the same layout; the
`FX MEMORY FAULT` notice moves with the insert-fx sources, and `CMD_DDR` stays in development bases.

## All twelve effects with code (afternoon)

- **The seven new ports** (VCA160, FET76, Resonator, Tuned Comb, Vibrato, LOFI2, Air Chorus) each passed a review
  and are in their folders, all with `"api": "params"` (they read the knob words themselves). `test_effects.py`
  runs all twelve on the host and under selsim through the dispatcher's calls: identical bits, `Ran 2 tests`, `OK`.
- **Shared state.** With a block of its own for every effect the state needed about 729 KB against L2's 438 KB. A
  track or a send runs one effect at a time, and the dispatcher calls the effect's init before its first block
  whenever the number it last ran there changes: for a track the unpacked number carries an init-due mark, for a
  send slot 15 is compared with slot 14, a brake sends 0 and a kit change sends the new numbers, so every change
  passes the init (read in `dt2-sharc.ts`, `insert-fx.c` and `insert-fx-setup.c`, here and on the send page
  branch). So `placeDt2EffectState` now puts every effect whose block is at most 1 KB in one L1 pool and every
  bigger one in one L2 pool, 19 blocks of the largest member's size each; a send-only effect keeps one block of its
  own. `planDt2InsertPart` refuses effects that share blocks without an init, and `test_effects.py` runs each init
  over two different fills and requires the same output, so an init that read another effect's leftovers fails.
- **Placement** (`node scripts/dt2-effects.mjs build`): the L1 pool 344 bytes a block (Phaser the largest) at
  `0x2d7800`, 6,536 bytes, 73,336 of L1's free tail left; the L2 pool 14,112 bytes a block (Tuned Comb) at
  `0x20055000`-`0x20096760`, 268,128 bytes; Air Chorus 71,524 bytes at `0x20096780`-`0x200a7ee8`. L2 state 339,688
  of 438,272 bytes used, 98,584 left. Code 51,016 of 131,072 bytes, statics 11,224 of 65,536.
- **Prices**, still provisional. Where a port's dearest call in selsim was above the list's figure, the list now
  carries it (`first` from code in L2 with the cache off, `each` from code in L1): Resonator 16,050 -> 18,622 first;
  Tuned Comb 16,297 / 11,901 -> 24,394 / 13,439; LOFI2 23,679 / 17,157 -> 32,325 / 17,434; Vibrato 10,470 / 6,340 ->
  15,095 / 9,584; FET76 10,519 -> 11,552 first; Air Chorus 16,000 -> 16,761 first. VCA160 (9,292 / 5,734) already
  covered its figures. None is measured on a unit.
- **From a clean clone** of the branch at `806e1412b` (the shared Selache tools by pin): the development base
  `modwerk-base-digitakt-ii-dev-916c2fe2.elemod` and the image
  `eb055539de2100986b44e12066bd40e10aeadaad3288f9c72b2f2445269af46a`. The release base still builds as its pin
  (`af1dd2ab`, "Matches sdk/machines/digitakt-ii/base-binding.json").
- **Not done.** Nothing of this ran on a unit: no effect of the seven heard, no price measured, no params-api effect
  run on hardware.
