# Threshold Slices

Version: `0.2.0-experimental` · author: @jonathanwardle1992-beep.

## Overview

CREATE THRESHOLD SLICES chops the current trim where the level rises. It is on the audio editor SLICE menu, under DELETE ALL SLICES and above CREATE SLICE GRID. With Beat Slicer installed, this row sits under CREATE BEAT GRID.

A slice starts about 2 ms before a hit and ends at the next start. A hit is a rise after the level has fallen to half of the last hit, and it counts when it peaks above the threshold. Turning the threshold down never finds fewer slices. A held note stays one slice. The last slice ends at the trim. The first start stays at the trim, so the audio before the first hit is still a slice.

## Controls

Select the sample, open AED, press AMP for SLICE, then YES, and choose CREATE THRESHOLD SLICES.

| Control | Behavior |
| --- | --- |
| Encoder A | THR: threshold, 10 to 100 in steps of 10, as a percent of the loudest point in the trim. Higher keeps fewer hits. |
| Encoder B | GAP: minimum gap, 10, 20, 50, 100, 200 or 400 ms. |
| Encoder C | CH: L+R uses the louder side. L and R use that side only. |
| YES | When the scan has finished, opens the stock CREATE SLICES? or REPLACE SLICES? question. Markers change only after that second YES. |
| NO | Close the popup. Nothing is written. |

The right side shows the scan as a percent, then CREATE or REPLACE, or EMPTY, SHORT, OVER64, CHECK, WAIT, REFUSED or NO READ. EMPTY means no hit peaked above the threshold, or the trim is empty. OVER64 means the result would pass 64 slices; raise the threshold or the gap. The slice count shows once a scan finishes with CREATE, REPLACE or EMPTY, and also beside WAIT or REFUSED when the scan itself finished; while scanning, and after OVER64, SHORT or CHECK, it is left blank. NO READ means this base cannot hand the module the waveform yet.

The lower box shows the trim's waveform on the chosen channel, scaled to its loudest point. It fills in from the left as the scan reads. When the result is CREATE or REPLACE, a line marks where each proposed slice would start; turn THR or GAP to see the lines move before you write anything. The dotted line above and below the middle is THR: a hit has to pass it. The box is eight pixels high each way, so THR 10 and 20 look alike. Slices closer together than one column, a 114th of the trim, share a line, so count them by the number above. Slices the sample already has are not drawn.

## Usage

1. Stop recording into the buffer you are editing. Press STOP before you open the popup: starting or stopping the pattern closes it.
2. Open the popup and set the threshold and the gap. A drum loop often starts well at 40 and 50 ms. Then wait for the result: a loop of a few seconds scans in a few seconds, but a long sample takes longer: about two minutes for a 16.5 MB one, or three while a pattern plays beside many modules. Turning THR or GAP during a scan does not start it again, and after it the answer usually changes at once. Turning CH starts the scan again, and a low THR on a long, busy sample reads it a second time.
3. Press YES, then YES at the stock question. Play the slices with slice mode on. DELETE SLICE and DELETE ALL SLICES clear them the usual way.

### Quick tutorial: chop a loop on its hits

1. Press STOP. Pick a Flex or Static sample, or a finished recorder buffer that is not recording.
2. Open AED, press AMP for SLICE, then YES, and choose CREATE THRESHOLD SLICES. The scan starts and shows its progress.
3. Turn A for THR, B for GAP and C for CH. For example, raise GAP to 200 for fewer, longer slices.
4. When the popup shows CREATE or REPLACE and a count, press YES, then YES at the stock question. The markers appear on the waveform.
5. Press NO to leave without writing. DELETE ALL SLICES in the same menu clears them.

## Compatibility and limitations

- OS 1.40C and a Modwerk base whose sample editor can copy peaks. The module installs beside Beat Slicer. Card firmware cannot include it.
- At most 64 slices. A result past that is refused.
- Replacing slices can change the slice numbers parameter locks point at, on every track that uses the sample.
- Slices written while the sequencer plays don't reach that playback: the track keeps playing the old slices, also after STOP and PLAY. Stock's CREATE SLICE GRID does the same (MKII, base 0.8.7, 19 December 2026). Write slices with the transport stopped.
- PLAY and STOP close the popup and drop a running scan, and so does NO at the stock question. Press STOP before you open it.
- A start on a rise can still click. Nothing is saved on its own.
- A scan adds about 15 points to the CPU meter while a pattern plays, and about 10 under heavy MIDI (on a MKII). No audio was skipped. The editor page itself already reads about 74 % with a pattern playing and touches 100 %, so a heavy project has little room to spare there. Above about 85 % the panel can lag, so expect slower keys and screen updates during a scan. With the transport stopped there is more room.
- Tried by hand on a MKII only, not on the MKI. Installed to keep over 0.1.5, it came back after a power cycle. Slices saved with the project were still there after a project reload and a power cycle, and still played after the module was removed (tester's report, 28 December 2026).

## Tests and measurements

Host scan of synthetic peaks: `python -m unittest sdk.tests.test_threshold_slices`. The base host fixtures cover the peak read. Hand trials on a MKII are in [TESTING.md](TESTING.md). They include timing runs of the scan, its dearest single tick and `npm run test:procedure` on this version.

## Authorship and licences

Original module by @jonathanwardle1992-beep, MIT ([LICENSE](LICENSE)). The popup lettering is adapted from Beat Slicer's device font by @twwwy, MIT. No Elektron firmware, extracted routines or tables, factory samples, memory dumps or built firmware images are included.

## Screens and audio

Every screen was checked against this README on a MKII on 20 December 2026, and the waveform added in 0.2.0 on 27 December ([TESTING.md](TESTING.md)). The captures below are the unit's own LCD, read over USB on 27 December 2026 ([capture.json](media/capture.json)). The module makes no sound of its own.

![The SLICE menu with CREATE THRESHOLD SLICES under the cursor, between DELETE ALL SLICES and CREATE SLICE GRID.](media/ot-threshold-slices-menu.png)

Open the sample in AED, press AMP for SLICE and YES, then choose CREATE THRESHOLD SLICES.

![The THRESHOLD SLICES popup with THR 40, GAP 50, CH L+R and 42% on the right. The waveform fills the left part of the lower box.](media/ot-threshold-slices-scan.png)

Turn encoder A for THR and B for GAP; the percent and the waveform show how far the scan is.

![The THRESHOLD SLICES popup with THR 90, GAP 200, CH L+R, CREATE and 45 SLICE. Lines through the waveform mark where the slices would start.](media/ot-threshold-slices-result.png)

When CREATE and a slice count show, each line is a slice start. Press YES, or try a lower THR for more slices.
