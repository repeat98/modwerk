# Octatrack base: rest unused FM take hooks (4 December 2026)

Status: measured on branch `fix/fm-take-events-rest` (tip `7c329fd6f`) for cumulative base `base/octatrack-next`. PR #2603.

## What this proves

Call **or take** hooks may declare `rests` in `events.json`. The seven FM frame-path hooks (LFO depth / frame LFO, release, STOP, retrig, kill, frame source) are marked `rests: true`, so a take-only machine that is installed and unused leaves those rows.

## Unit run

- Machine: MKII OS 1.40C
- Twin: `/Users/iliamurzinov/modwerk-builds/fm-take-rest-midi-20261204` (lean `--dev` USB MIDI + USB Audio MAIN/CUE, module-sets, table-owners), RAM identity `3dfbce8a59b70570…`
- Package: CX OSC `0.1.0-experimental` SHA-256 `24712ac8509ece68…` (`public/octatrack-modules/cx-osc/0.1.0-experimental.mwrm` on `module/cx-osc`)
- Bank A: A01 medium (trigs 1/5/9/13 on T1,T2,T3,T5,T6,T7; samples on T2 and T5), A02 empty, Part 1 stopped
- Command: `npm run device:price -- --write --curve T1,T3,T6,T7 --pick-pattern 2 --measure-pattern 1 --base 3dfbce8a59b70570 …`

### Results

| State | Frame add | Notes |
| --- | --- | --- |
| CX installed, unused (at rest) | **+0** (cpu +0.1) | Was **+20.4** on twin `292a5d1b` without these rests |
| Curve adds (T1, T3, T6) | +20.2, +24.8, +33.8 | first 20.2, each 9; stopped after T6 at 115.1 % (1 skip) |
| First instance on medium | 101.5 % of a frame | Module cost; release gate still fails without a `release-cost` waiver (#2293) |

Trial left `needs-recovery` after the unclean curve stop. Cleared with `machineToStatic` on T1–T8, then `recover`, then a 1 s `set` of the same package. Inventory empty; status `normal` on `3dfbce8a…`.

Logs: `/tmp/cx-osc-price.log`, `/tmp/cx-osc-price.json`, `/tmp/cx-osc-price-summary.json`.

### Not run

- FM Synth at-rest remeasure on this twin (unit went away after the CX run). Synth still uses Detours + `ev_in_use` for its own rests; this change only adds take-hook rests.
- Ear check of Synth wake/rest behaviour on this tip.

## Software checks

- `python3 -B sdk/machines/octatrack/events.py --check`
- `SiteEventTests.test_modules_rest_out_of_the_per_frame_events_only`
