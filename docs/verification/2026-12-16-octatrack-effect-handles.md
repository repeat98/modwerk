# Octatrack sync and effect handles, 16 December 2026

[Issue #2990](https://github.com/repeat98/modwerk/issues/2990) reports a transfer that finishes but never activates. There is a reproducible way for the Octatrack to stay busy at that step.

While preparing a set, an effect can take its preferred handle when no Part uses it. The next effect can have that handle in the project map, including the default map. The old map lookup checked only live owners. Both rows then held the same handle. When the loader checked the first row again before publishing it, the second reservation changed its choice. Retrying could never make progress. The map now uses the same reservation check as every other candidate.

## Host reproduction

A temporary harness linked the shared set loader with the Octatrack DSP and map code, using host fixtures for the device and a fresh catalogue map. It passed the released packages to the set backend. The checks below compare main at `890cdc314` and the change on `980b06c48`.

| Packages in order | Before | With the change |
| --- | --- | --- |
| VCA160 0.1.0, E-Verb 0.1.2 | Both 27, zero published in 400 calls | 27 and 6, both published in two calls |
| Tuned Comb 0.1.0, Air Chorus 0.1.3 | Both 30, zero published in 400 calls | 30 and 6, both published in two calls |
| Flanger 0.1.0, Mini Verb 0.2.3 | Both 23, zero published in 400 calls | 23 and 6, both published in two calls |

All three pairs also published in reverse order with the change. Undo returned to zero active modules. A separate simulation used only the eight effect preferences and pinning in the order from #2990. It stalled after five effects before the change and published all eight after it. The original project map, other six packages and USB path were outside that simulation.

The regression in `test_dsp.c` exercises both 32 and 128 IDs. It checks that a reserved handle cannot go to a second effect, that a pinned effect cannot move, that both choices stay stable on admission for publication, and that a Part using the mapped effect keeps it. The resident source port produces the same change.

Using just the descriptors of the 31 released effects, the host simulation covered all 930 ordered pairs of different effects. The three orders above stalled on the old loader. All 930 published with the fix, with the original site order.

The full base procedure stopped at the SDK check. The unmodified draft also failed the Sidechain Compressor binding and Model:Cycles package checks. After updating the resident build recipe, the five affected resident suites passed with two skips. The draft needs a new build and relinked packages before release checks can pass.

## Release hardware, 16 December

The site planner at `a3f83094f` ran through the developer MCP against an Octatrack on OS 1.40C, released base 0.8.5 (`ddb56b72d1ac`). Transport stayed stopped. The same eight modules were installed before each offer.

| Pair in the order sent | First attempt | After trying the first effect on its own and undoing it |
| --- | --- | --- |
| E-Verb, VCA160 | Publication still in progress at 10 s | Both live at 27 and 15 |
| Air Chorus, Tuned Comb | Publication still in progress at 10 s | Both live at 30 and 15 |
| Mini Verb, TZ Flanger | Solo trial first | Both live at 23 and 15 |

VCA160 also ran alone before the solo E-Verb trial. Each took 27 alone. The three pairs ran separately. After each recovery or Undo the eight original modules, their numbers, the set digest and the saved count matched the baseline. No reboot, USB reconnect, new incident, skipped render or late entry was observed. There was no Keep, Part edit or audio test.

The original map of unused numbers was unavailable over USB. In a host replay with the seven occupied effect numbers, trying VCA160 alone and undoing it left 27 mapped to VCA160 without a live owner. The old loader then chose 27 twice even with E-Verb first. A solo E-Verb trial and Undo changed the next result to 27 and 15. The same sequence reproduced with the other pairs. With the allocator change each history published both rows in two calls. The new 32- and 128-ID tests cover a prior solo trial.

An unchanged inventory does not imply an unchanged map. Reproduce against both histories when checking an ordering fix. The released unit demonstrated the symptom. The [0.8.7 development twin](2026-12-16-octatrack-base-0-8-7.md) then ran both orders of all three pairs, the six together and all 14 versions from #2990 on the unit. All trials and Undos completed. The separate 77-package stress trial logged a late entry.

## Still to check

Repeat against the previous release and the candidate on the same bank. Exercise a Part already using E-Verb on hardware, verify effect names and sound, then test Keep and reload on a dedicated test project.
