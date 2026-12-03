# Module resource gauges

An Octatrack module page shows three gauges, **CPU, DSP core and DSP memory**, and every figure on them comes from the module's pricing run on a unit (`npm run device:price -- --write`, [performance](MODULE_PERFORMANCE.md)), which every new module and every update repeats (owner, 3 December 2026). Nothing on them is an estimate: a figure the run did not read shows **Not in the run** until the next run reads it. When the last run was of an earlier version, the gauges keep showing it and name that version (`· v0.1.6`).

- **CPU** is the share of an audio frame the ColdFire's frame interrupt gains, from installed and used nowhere (at rest) to in use, as a lit range on the arc. An effect is in use on one slot (`--slot`); any other module by the workload its manifest names in `resources.inUse`. A machine shows what the base books for one to four tracks of it (`first` + 3 × `each` from its curve, `frame-costs.json`).
- **DSP core** is the load the busier DSP core gains, in percentage points, from at rest to in use (an effect's slot names its core). A package without DSP code shows 0: what the cores read at rest is then the readings' scatter.
- **DSP memory** is what the priced package takes on the DSP: its program words, the X/Y words it claims, and per instance its state and the slot's delay buffer, from one instance on one core to its code on both cores and an instance in every slot it can take (an engine at the base's hook sites: once). `scripts/module-dsp-memory.mjs` reads it from the package as the loader does; three bytes a 24-bit word. `device:price` writes it into the run's record (`result.dspMemory`, and a curve's `dspMemory`), and `modules:check` recomputes it from the published package.

### What puts a module in use

`resources.inUse` in `octamod.module.json` names the workload, so every release is read the same way; `--in-use` overrides it for one run:

- `{"kind": "host", "name": "a Mac recording all 16 channels", "command": "…"}`: a command on the computer that runs during the reading (USB Audio).
- `{"kind": "keys", "name": "…", "steps": "…", "undo": "…"}`: session steps that switch the module's feature on, and back.
- `{"kind": "same", "name": "…", "reason": "…"}`: the module does no more in use than at rest, and why.

A release dated from 4 December 2026 needs an in-use reading, the memory map and `result.dspMemory` in its run (`IN_USE_FROM`, `scripts/module-cpu-price.mjs`); earlier releases show what their run has.

The catalogue assigns CPU badges from the published version's CPU price and version-matched hardware evidence. **High CPU** starts at 10% of an audio frame, or when [a stacked hardware workload](verification/2026-11-21-octatrack-stacked-cpu-limits.json) drops renders or hits CPU FULL. **Heavy CPU** starts at 30% of an audio frame for one instance or an active project-wide mode.

## Relative ratings (`resources.impact`)

The gauges no longer show these tiers, but a release still declares them. Declare `resources.impact` in `sdk/octatrack/modules/<id>/octamod.module.json`. Start with [the incomplete template](../public/module-resource-impact.example.json); its null levels intentionally fail validation until assessed. Include:

- `conditions`: the workload, mode/modulation assumptions, active instance count and treatment of shared allocations.
- `cpu`, `dsp`, `memory`: each requires a `level` (`minimal`, `low`, `moderate`, `high`), `basis` (`source-estimate` or `measured-comparison`), nonempty `rationale`, and a module-local text `source`.

Explain what performs the work and why the tier is reasonable relative to simpler/heavier modules or a named comparison. A static instruction count or emulator comparison can inform a tier without being promoted to a hardware percentage. Memory tiers may be approximate, but must mention material buffers, code/state/tables and whether a reservation is shared or reused. The owner reviews the rationale and cited record before merging; schema validation does not establish the truth of a rating.

`scripts/modules.mjs` validates every module, verifies the referenced records exist and are nonempty, and rejects missing/incomplete gauge ratings. This gate runs in `modules:check`, `modules:generate`, `npm run check`, `npm run build`, PR CI and release CI. Draft manifests remain parseable without ratings, but cannot enter a release. There is no build flag or UI fallback that supplies generic ratings for missing metadata.

These ratings **do not replace** the existing [qualification requirements](MODULE_QUALIFICATION.md) for worst-case cycle evidence, exact memory inventory and real-hardware evidence. The existing cycle budget is an explicitly documented test basis, not a gauge claiming an exact whole-chip headroom percentage.

## Existing frozen versions

[sdk/module-resource-estimates.json](../sdk/module-resource-estimates.json) adds initial source-backed ratings for the eleven existing versions without editing their frozen module folders, version pins, evidence or qualification baseline. Entries pin the exact version and complete-folder SHA-256 from the existing baseline. The generator checks the unchanged folder before resolving this companion into the generated page metadata.

This companion can only reference the original baseline versions; it cannot provide ratings for a new or changed folder. PR checks preserve it once committed. A later module update needs an increased version, `resources.impact` in its own manifest and all normal qualification/OT UI evidence. Current pending-build and suspended-module restrictions continue to apply. All initial ratings remain explicitly estimated; none add measured cycle, total-memory or hardware claims to old records.
