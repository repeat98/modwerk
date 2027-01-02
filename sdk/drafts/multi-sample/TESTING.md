# Multi testing

## On the unit

Version 0.8.0-experimental: this exact package has not been run on a unit. A Force Truly Evil uses their own build on one MKI; it shares
the sample reading and the voices, but not the project file or the keyboard hooks of this package.

Not tested yet: everything in the edge cases below marked open, several instances, MKII, and the build on the published base.

## On the host

`python3 -B test_multi_keep.py`: the borrowed tracks and `multi.work` through a power cycle, SAVE PROJECT, RELOAD PROJECT, SAVE TO NEW, PROJECT >
CHANGE, a new project, USB DISK MODE, a full table and a damaged file; and that `multi_core.s` matches `multi_machine.c`.

## In the emulator

27 December 2026, this package alone in the set, on a development base, 1.40C. VOIC 4 on T1; chords of three and four keys, a fifth key that takes
the oldest voice, keys released in another order, and a chord recorded: each note on its own track, with its slice and pitch. Multi wrote
`multi.work` by itself. After a power cycle VOIC 1 gave T2, T3 and T4 back, equal to what they held before, scene locks included. The
sliced sample was made up for the test; no audio was judged.

## Edge cases

| Case | Host | Emulator | Unit |
| --- | --- | --- | --- |
| VOIC 4, power cycle without a save, back to VOIC 1: the borrowed tracks return | pass (the originals) | pass | open |
| The same track borrowed in two Parts, given back in each | pass | open | open |
| SAVE TO NEW with borrowed tracks, nothing changed since the last save ([edge case 22](../../../docs/OCTATRACK_MODULE_EDGE_CASES.md)) | pass | open | open |
| USB DISK MODE and back with borrowed tracks ([edge case 23](../../../docs/OCTATRACK_MODULE_EDGE_CASES.md)) | pass | open | open |
| RELOAD PROJECT after borrowing more tracks | pass | open | open |
| Two projects with borrowed tracks, changed back and forth | pass | open | open |
| `multi.work` damaged: not written over, VOIC borrows nothing | pass | open | open |
| Keys pressed, held and recorded at VOIC 1 and 4 | - | pass at VOIC 4; VOIC 1 open | open |

## Stock flows

Not compared one by one.

## Performance

One MKI, 16 December 2026, mean share of the frame interrupt, the same sliced sample:

| Playing | One track | Five tracks |
| --- | --- | --- |
| Nothing | 23.7% | |
| Stock Static | 29.0% | 40.8% to 42.4% |
| Multi | 29.3% | 41.7% |

One voice adds 5.6 points, so `resources.cpuPrice` is 6. The five-track figure is after a vibrato shortcut the one-track figure did not have
yet. Both are from before SFZ reading was added: the measurement with an SFZ instrument streaming, with this package, is open.
