# Threshold Slices testing

0.1.1-experimental: the host scan passes, including a sweep showing a lower threshold never finds fewer slices and the busy-loop THR 10 shape (THR 10 finds all 12 hits, THR 40 the 8 loud ones; 0.1.0 found none at THR 10). Not yet on a unit: the hand trials below are 0.1.0, whose scan re-armed only at half the threshold.

- `python -m unittest sdk.tests.test_threshold_slices` — PASS, 2026-12-10, MSYS2 mingw64 gcc as `cc` (`-std=c99 -Wall -Wextra -Werror`).

0.1.0-experimental. The host scan passed. Hand trials on a MKII scanned loops and wrote slices; see "Hardware and audio quality". Nothing was kept.

## Commands and exact revision

The host scan and the 12-second USB try below are commit `f96425206d5b209701cb0d4c05c7a03084612dee`.

- `python -m unittest sdk.tests.test_threshold_slices` — PASS, 2026-11-06, host gcc. Spikes, silence, 64-slice refusal, a held rise and a short trim.
- The sample-editor host fixtures (service, board, menu, actions) were compiled with the same gcc and each printed PASS, including the new peak read.
- Host scan again on 2026-11-07, WSL gcc (`-std=c99 -Wall -Wextra -Werror`): PASS, including one rectified tone burst staying two starts (trim start plus one hit). Windows `python -m unittest` skipped because this machine has no `cc`.

Private ColdFire package SHA-256 `a020a947cfdad3ad42b3e5566ec78e88a1e769942926f20fd897e6e9b145d3e7`, subscribed at order 60. Not committed.

On the unit, 2026-11-07, OCTATRACK 1.40C, base `671f0afd406290cb`: `device try` of that package for 12 seconds, then rolled back (not kept). While it ran, the slot was running, refusals stayed 0, and the tick value stayed `0x54530000` (the editor was not opened). About 60 ticks a second. After rollback the unit was normal, generation 2, the same base, and no slot running. The menu, scan time and CPU were not tried.

## Hardware and audio quality

MKII, OS 1.40C, hand trials only (each rolled back, nothing kept). No MKI run, no audio capture.

- 6 December 2026, head 7e0ac93c3 on a RAM-booted base from #2699 85728d3db: the row and page opened and NO returned to the editor, but a scan read 32 frames a round trip and stopped at 76% after about 4 minutes. Nothing was written.
- 6 December 2026, package 0acae5fc on twin e572c345 (#2699 with 1 ms windows): a full scan of an Amen loop took about 8 s, and YES wrote 23 slices on its hits (tester's report, screens seen).
- 7 December 2026, package 0acae5fc beside Tempo LFO on twin 6ac5d297 (#2699 a807403f6 with #2751): while Tempo LFO's TMPO moved the tempo, the page closed within a second, sequencer running or not. The module's state in the trial log shows the page open for 1 s in 550. With the LFO's depth at 0, a scan finished in about 14 s and reached the REPLACE question.
- 7 December 2026, package 34d927ca (this head, with `MODWERK_SAMPLE_ACTION_TEMPO_FREE`) beside Tempo LFO on twin 215a01e9 (#2699 a22e0bbf8 with #2751): with TMPO moving the tempo, two scans finished, each 8–9 s waiting for the engine and then the stock question (tester's report, and the module's state in the trial log). No fault or refusal in the 15-minute trial.

## Stock flows

Not tested. The menu row is added in the creation group under DELETE ALL SLICES and above CREATE SLICE GRID. Stock rows, their callbacks and the remembered stock index are left to the base. DELETE SLICE and DELETE ALL SLICES are unchanged. Not compared on a unit.

## Performance

Not measured. While the page is open the module asks the base for up to 8 requests a UI tick, each up to 32 peaks of 1 ms windows; the base reads them on the engine task. Closed, the module does not read.

## Resources

Unmeasured.

## Hardware

See "Hardware and audio quality". Not yet run: more than 64 slices on a unit, beside Beat Slicer, the test procedure, the CPU price and an audio capture.
