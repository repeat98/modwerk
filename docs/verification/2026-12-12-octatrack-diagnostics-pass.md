# Octatrack diagnostics pass, 12 December 2026

This follows the [7 December pass](2026-12-07-octatrack-diagnostics-pass.md). The window starts at 14:12 UTC on 7 December and ends at the pull at 13:30 UTC on 12 December. The site's base was 0.8.6. Counts exclude the development unit. One person can upload under more than one identity, and a log can describe a boot before its upload. No unit was available for a reproduction.

## Reading the summary

A burst of browser errors with the same classification can fill the 30 newest problems. The summary now prints their count and duration together, within one minute per identity, client, event, site area and error kind. The test puts a sync failure before 41 errors and checks that it remains visible. This grouping leaves the records alone. The fixed categories cannot distinguish two causes that share them.

## What needs a unit

- **DSP stall.** One on 0.8.6 in 196 starts and 257.3 logged hours. The last 128 frame intervals were at most 370 µs. No change was in progress when the stall was found. The waiting job had not been sent. This matches [#2289](https://github.com/repeat98/modwerk/issues/2289). Include steady playback alongside Part changes in the next reproduction. No crash was recorded on this base.
- **Startup.** Two UI freezes until a restart on one unit, and a third that recovered after about nine seconds. All began in the first second, before the set record. The release package places the samples in the main task's idle loop. The four symbols shared by the package and its binding give the same run-section address. Offsets from [mw_idle](../../sdk/machines/octatrack/elekloader/status.s) show what was running while the UI tick waited. They cannot say what stopped the tick. Compare the first ticks and card readiness over repeated starts before attributing this to a module.
- **USB disk.** The third freeze until restart in the stability count was in a stock USB disk reply wait. A second unit showed another reply wait following the disk menu walk, excluded by the existing heuristic. Compare leaving disk mode after eject with a host that continues to poll. A reply wait alone does not establish a stuck unit.
- **Activation.** Of 22 activation timeouts on 0.8.6, 20 carried a busy loader and two carried no refusal. The busy cases included changes of just two packages. All four units later kept a sync. Contrast a small failing change with its individual packages on the same Part. Record which row waits and whether the manager advances. See finding 64 in the [beta plan](../OCTATRACK_BETA_TEST_PLAN.md). The summary's link-loss count includes these timeouts.

## Other outcomes

The old FM Synth package was common to all 15 sync refusals for a base-owned event. [The update](https://github.com/repeat98/modwerk/pull/2859) replaced it. A package linked to the previous base can still be left out at startup by design. One unreadable set was followed by a successful restore after a fresh sync. This does not tell us why the read failed or establish a failed write.

The card confirmation and short-transfer changes are separate site fixes. Only a hardware run can verify an actual saved set across a restart or whether a retry gets a particular host through.
