# Digitakt II USB packages and the Settings screen

On base 0.3.0, a player reported that selecting Chord Arp with YES under
Settings → Modwerk → Settings left the menu on screen, even with only
Chord Arp installed. The USB adapter called the module's UI tick with a null
pointer. Chord Arp uses the view controller to check which panel is open.
Euclidean Scale uses it to request a redraw. Mute Latch ignores the argument.

## Host checks

The package builder and [tick test](../../sdk/tests/test_dt2_build_package.py)
use the OS 1.17 interface. The loader API stays unchanged. No module source
or base changed. The three rebuilt packages have these SHA-256 digests.

| Module | USB package |
| --- | --- |
| Chord Arp 0.1.1-experimental | `ef25f2ce7d3c7cc3311242248e60caf2c7bdd7ff6544882d0549819c17399e44` |
| Euclidean Scale 0.2.1-experimental | `25686d8af3b9be8f32bbcde7bc50ea71cfc81d8752b85d0771d8da1b589fb621` |
| Mute Latch 0.1.0-experimental | `ec893e28f6acfc3c55038ec759e5a1b7ae11b21c8bc1c70c82f25a38f5e39b46` |

With the changes on top of `f96be294d`, `test:procedure --no-unit` passed
software checks and identified each package. The runner has no automated
Digitakt II compatibility, DSP, emulator or unit steps. The package check
rebuilt all 18 packages byte for byte with m68k-elf GCC 16.2.0.

After merging main at `ac888160c`, the builder produced the same three
packages byte for byte, with the digests above. The package check rebuilt
all 19 listed packages byte for byte with the same compiler.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| YES before the first draw | The next tick checks the open view | Host harness with Chord Arp's Settings callback, tick, key and draw code and simulated stock functions | The old adapter passed null. The new one kept the heading visible on all four pages, closed on NO, reopened and closed when the parent view changed. |
| Missing or replaced controller | A stale pointer could request a redraw on the wrong screen | Host C test of the generated adapter | Passed. It skipped a missing Brain and updated the active controller on each call. |
| Existing installation and cached packages | The module versions stay the same | Site sync functions with the old hashes and old bytes on the first fetch | Passed. Chord Arp alone offered one update. A 17-module set offered three. A second review with the new hashes offered none. |
| Panel, mute timing and Undo on the shipped base | All three packages use the tick adapter | Digitakt II over USB, base 0.4.0 | Reported pass, apart from one Undo that could not be confirmed. See below. |

## Unit test (reported)

A Digitakt II owner reported on the pull request on 18 December. They used OS 1.17,
base 0.4.0 with release controller `3d09c70b`, and the three packages above
(`ef25f2ce`, `25686d8a`, `ec893e28`).

- Chord Arp alone passed. YES opened the panel and it stayed open. All four pages and
  the encoders worked. The values were kept after NO and YES.
- With other modules, Chord Arp opened and reopened. Euclidean Scale updated SCF, LO
  and HI as the encoders turned. Mute Latch showed MUTES ARMED and muted on the
  pattern boundary.
- Undo worked after the trial with Chord Arp alone. In the mixed trial the USB link
  stopped answering before the Undo. After reconnecting, the original set was back
  and Chord Arp was gone. The Undo reply itself was not confirmed.

Base 0.3.0 was not tried. Load, project recall and restart were not reported.
