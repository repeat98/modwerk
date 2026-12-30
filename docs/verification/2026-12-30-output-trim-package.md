# Output Trim's package in the elekloader catalog, 30 December 2026

The Analog Rytm MKII module Output Trim 0.1.0-experimental ([#3305](https://github.com/repeat98/modwerk/pull/3305)) joins the vendored elekloader catalog as a module record. Nothing upstream changed.

## What changed

- Package `sdk/imports/packages/output-trim/output-trim-0.1.0-experimental-os1.74.elemod`, SHA-256 `a666ccc2b9b70daa4714971b430852ee0df891cfc89478825d7661f94b253e2e`, compiled from commit `8d5330003` and exported with `scripts/package-elemod-recipe.mjs`.
- Pin record `sdk/imports/elekloader-output-trim-2026-12-30.json`, which names commit `85d0932cc3a97727dfb84a177b46a9ea29f38622`.
- `npm run elekloader:update -- --overlay` with that record added the file to `vendor/elekloader/catalog/` and verified the notices and copies. The upstream revision is unchanged.

## Checks

- **Compiler:** the author's own GCC 16.2.0 and binutils 2.47, not the pinned Docker toolchain. Two builds are identical, and the same compiler rebuilds the committed TURING, Wavefolder and Voice DAC packages byte for byte. The pull request's `elemod-source` job has not confirmed it yet.
- **Image:** linked on the send-bus base (`modwerk-base-analog-rytm-mkii-644850ab.elemod`) and stock OS 1.74, the package gives SHA-256 `5b7fd959d598aff2419ab2f6daf22623edfd5bd9cb1fcaa5de68e8310c7ee4e3`, byte for byte build XX05, which ran on the author's unit.
- **Beside others and the procedure:** [TESTING.md](../../sdk/analog-rytm-mkii/modules/output-trim/TESTING.md).

No firmware, stock code or linked image is committed.
