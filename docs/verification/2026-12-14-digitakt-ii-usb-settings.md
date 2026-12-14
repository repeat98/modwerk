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

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| YES before the first draw | The next tick checks the open view | Host harness with Chord Arp's Settings callback, tick, key and draw code and simulated stock functions | The old adapter passed null. The new one kept the heading visible on all four pages, closed on NO, reopened and closed when the parent view changed. |
| Missing or replaced controller | A stale pointer could request a redraw on the wrong screen | Host C test of the generated adapter | Passed. It skipped a missing Brain and updated the active controller on each call. |
| Existing installation and cached packages | The module versions stay the same | Site sync functions with the old hashes and old bytes on the first fetch | Passed. Chord Arp alone offered one update. A 17-module set offered three. A second review with the new hashes offered none. |
| Panel, playback and Undo on base 0.3.0 | All three packages use the tick adapter | Digitakt II over USB | Not run. No Digitakt II MIDI ports were present. |

## Unit test still needed

Try the packages above on a Digitakt II running base 0.3.0. With Chord Arp
alone and then with other modules, press YES on its Settings row, check
all four pages with RIGHT, turn an encoder, exit with NO and reopen.
Check Euclidean Scale redraws after a turn and Mute Latch still applies mutes
on the pattern boundary. Undo the trials and verify the original set.
Playback, load, project recall and restart remain unverified on these packages.
