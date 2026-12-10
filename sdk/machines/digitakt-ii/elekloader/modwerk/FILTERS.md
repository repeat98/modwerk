# Digitakt II filter types

The base lets a module add a filter type after the six stock ones on the FLTR page (OS 1.17: Multi-Mode 0, Lowpass 4 1, Equalizer 2, Comb- 3, Legacy LP/HP 4, Comb+ 5). The design, the stock sites and the emulator record are in [the proposal](../../../../../docs/verification/2026-11-25-digitakt-ii-filter-types.md); this page is the contract a filter module works to.

A filter module needs the flashed base: it cannot arrive as a USB package. The package tool (`tools/build_package.py`) refuses a module that contributes to `core_filters`, and a package carries no sound-chip code, since the runtime base has no sound-chip loader yet. Machine modules work the same way (`core_machines`).

## The record

Contribute one pointer to a `const struct dt2_filter` (`mk2/filters.h`) to `core_filters`:

- `type`: your filter type, 7 to 126, claimed on the agent board as `filter-id digitakt-ii/<type>` and kept once released (kits save it). List it as `filter:<type>` in your manifest's `platform.claims` and `build.json`'s `claims`; `pr:ready` then asks for the claim. 7 (Vowel) and 8 (Notch/Peak) are taken.
- `stands_for`: the stock type (0-5) whose knob rows, ranges, picture and per-voice values you borrow. Knobs E, F and G are the stand-in's own parameters on sound slots 36, 37 and 35, so locks, LFO, MIDI and saving work as on the stand-in.
- `strings`: the name and short name in the type list.
- `knobs`: your names for E, F and G (a null name keeps the stand-in's).

Without the module, a kit that names your type loads with the stock default, Multi-Mode, as the official OS does.

## The routine

Name it in your `build.json`'s sound-chip part, as a machine module names its player:

```json
"sharc": { "source": "src/filter.sharc", "filters": [{ "type": 7, "entry": "vowel_filter" }], "cost": 12000 }
```

`entry` is a label in your `.sharc` source; the package build assembles it and writes the routine's program counter into the package's `build.dt2_sharc`. A filter-only module needs no `players`. `cost` is required and above 0: your worst case in instructions per 32-sample block over the stand-in's stock filter work it replaces, at the voices your type can really hold (32 when every voice uses it). At most four filter routines fit in one set. The base calls yours for each voice whose track uses your type, once per block, in place of the stand-in's stock routine, exactly as the stock case calls a stock routine:

- `R8` and `R12`: the voice's 32 samples, 32-bit floats one word apart, filtered in place.
- `R4`: the stand-in's per-voice state for this voice, where the stock filter keeps its coefficients and history.
- A linked call (`CCALL`): return with the stock epilogue (`CRET`), keep the registers a compiled SHARC function keeps, use only `R0`-`R2`, `R4`, `R8`, `R12`, `I4`, `I12`, `M4`, `M12` freely. `M5` is 0, `M6` 1 and `M7` -1, as the C runtime keeps them.
- Your own state per voice lives in an L2 range you claim as a `dsp-region`. The [SHARC code rules](../../README.md#sharc-code-rules) apply.

The builder refuses a set whose machines, filters and effects together pass the shared budget (`DT2_SHARC_BUDGET`, 60,000 instructions a block for now), a filter routine without a cost above 0, more than four routines, and module code inside the base's filter range (L2 `0x200c4000`-`0x200c4800`).

## Open

- Which words of each stand-in's state hold the cooked cutoff and resonance (after the envelope, LFO and key tracking): to read off a register dump at each stock routine, and record here.
- A unit cycle count of a stock filter per voice, to set the budget again.
