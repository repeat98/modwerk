# Listing status (3 Dec 2026)

**Draft only.** `module/cx-osc` now merges `main` and FM take hooks from [#2352](https://github.com/repeat98/modwerk/pull/2352). CX OSC subscribes to hooks 69–90 at order 45 (`machine-ports.json` + `cx_runtime.py`); shared detours drop via `replaces`. Keep `conflicts: ["synth"]` until coexistence claims exist.

## Deferred (do not ship on the module PR yet)

- `sdk/catalog.json` and `src/catalog/module-documents.json` entry
- `public/octatrack-modules/cx-osc/` and committed `.mwrm`
- `src/community/module-changelogs/cx-osc.json`
- `requested-packages.json` / dev import rows tied to catalog listing

## Ready in draft

- Source under `sdk/drafts/cx-osc/` (manifest, standalone bake, evidence, host tests)
- Import destPaths under `sdk/drafts/cx-osc/upstream/`
- FM hook subscribe at order 45; MIDI note takes stay in `runtime.json`

## Next

1. Draft package rebuild and host/doctor on this tip.
2. USB trial CX alone on a hooks twin; later beside FM Synth once claims allow.
3. Catalog listing after hooks fold into the published base.
