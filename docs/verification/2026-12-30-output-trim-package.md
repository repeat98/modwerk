# Output Trim's package in the elekloader catalog, 30 December 2026

The Analog Rytm MKII module Output Trim 0.1.0-experimental ([#3305](https://github.com/repeat98/modwerk/pull/3305)) joins the vendored elekloader catalog as a module record. Nothing upstream changed.

## What changed

- Package `sdk/imports/packages/output-trim/output-trim-0.1.0-experimental-os1.74.elemod`, SHA-256 `562488efc75e206cfdef3bd9c173755272ff98c8950dbc8d49dd59fc56172440`, compiled from commit `a711b7d7c` and exported with `scripts/package-elemod-recipe.mjs`.
- Pin record `sdk/imports/elekloader-output-trim-2026-12-30.json`, which names commit `f618c8f51c35d3a4448586c6d6a11f625940cac5`.
- `npm run elekloader:update -- --overlay` with that record added the file to `vendor/elekloader/catalog/` and verified the notices and copies. The upstream revision is unchanged.

## Checks

- **Compiler:** the author's own GCC 16.2.0 and binutils 2.47, not the pinned Docker toolchain. Two builds are identical, and the same compiler rebuilds the committed TURING, Wavefolder and Voice DAC packages byte for byte. The pull request's `elemod-source` job has not confirmed it yet.
- **Image:** linked on the send-bus base (`modwerk-base-analog-rytm-mkii-644850ab.elemod`) and stock OS 1.74, the package gives SHA-256 `4771414d45d8023bb0389a2ff0551c188a7a663bb4e1c3b56262cc63fb0e2044`, byte for byte the image the author's unit results are about.
- **Beside others and the procedure:** [TESTING.md](../../sdk/analog-rytm-mkii/modules/output-trim/TESTING.md).

No firmware, stock code or linked image is committed.
