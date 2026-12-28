# Threshold Slices testing

0.2.0-experimental: the waveform popup, and a scan that asks for a block on every tick. Package sha256 `b6e297c6…`, 7804 bytes of code and data and 4664 of bss.

### Test procedure and timings: 0.2.0-experimental, 27 December 2026

Build: revision `ed4da0834f46`, that package. `npm run test:procedure -- threshold-slices --share 47813 --no-emulator --package <that package>`, 315 s, on the owner's MKII, OS 1.40C, on RAM-booted development twin `618011e0` of base 0.8.12.

| # | Step | Result |
|---|---|---|
| 1-4 | Software checks, beside every other module, build, DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on A01 of a scratch project, working copy equal to its saved one |
| 7 | Scripted unit pass | passed: 12 of 12 Part switches, longest frame 390 us |
| 8 | Soak | passed: 2,400 MIDI operations in 122 s, 0 pattern changes |
| 9 | Cost on the unit | passed: +0 frame, +0 CPU at rest |
| 10 | Put back | passed: nothing to put back |
| 11 | Agent by hand | the menu, a scan, the result and the stock question matched the README |
| 12 | Developer's own stage | the hand trial on the released base below |

A first run stopped at step 9 because the price tool did not know the package under its Windows short name (`.MWR`); it was run again whole.

Same twin, no other module, a 16.5 MB Flex sample on the AED SLICE page, pattern playing, 185 s a state, the scan started again every 85 s. The stream is 900 messages a second (crossfader and unmapped CCs, active sensing) with 250 BPM clock.

| State | CPU meter, mean | Longest frame | Skipped |
|---|---|---|---|
| Module absent | 74.1 % | 57.5 % | 0 |
| Module absent, stream | 86.1 % | 57.1 % | 0 |
| Scanning | 89.7 % | 57.3 % | 0 |
| Scanning, stream | 95.9 % | 55.6 % | 0 |

- Dearest of 10,230 UI ticks timed one by one over a whole scan, THR and GAP turned: 10.2 ms of 16.5 ms, wall-clock; the next 9.1 ms. Mean 2.0 ms in the scan's first minute.
- The popup opened and closed 20 times while playing, with STOP and PLAY between: no hang, stall or error, longest frame 55.3 %.
- THR 90 GAP 200: 45 slices written through CREATE SLICES?, markers drawn, then cleared with DELETE ALL SLICES.
- Crash and stall records unchanged.

| Edge case | Result |
|---|---|
| A scan under heavy MIDI | above |
| Beside a large set | 33 modules, the hand trial below |
| PLAY, STOP or pausing with the popup open, scanning | the popup closes, the scan is dropped, the transport does what the key asked; opened again it starts at 0 % |
| PLAY with a finished OVER64 result | the popup closes, nothing is written |
| PLAY, then STOP, at CREATE SLICES? | the question stays open; YES afterwards wrote the 45 slices, cleared with DELETE ALL SLICES |
| Part change with the popup open, stopped and playing | PART closes the popup and the editor, then the Part changes |
| Pattern or bank key with the popup open | the popup closes, the editor stays |
| A queued bank change arriving under the open popup | once: the popup stays and the scan goes on, same sample |
| The test ended with the popup scanning, stopped and playing | the popup closes, the editor is usable, the menu row is gone; the transport had stopped |
| Module pool nearly full; project save and reload; keeping and removing this version | passed on 28 December 2026, below |

The popup rows above: the same package on the owner's MKII, twin `618011e0`, 27 December 2026, driven over USB with the Flex sample above, two `device test` runs, rolled back. Longest frame 57.4 %, none skipped, no stall or error, crash and stall records unchanged. The CPU meter was at 90 % or more for up to 23 s while playing. The Part's two copies were byte-identical before and after.

### Kept, saved, removed and a nearly full pool: 0.2.0-experimental, 28 December 2026

The same package `b6e297c6…`, the owner's MKII, OS 1.40C. The first three rows ran on the flashed released base 0.8.10 (`0541c8f4`), the last on RAM-booted development twin `618011e0` of base 0.8.12.

| Case | Result |
|---|---|
| Installed over 0.1.5 with `node scripts/device.mjs install`, beside 32 modules | saved to the card, no fault logged during the transfer; after a power cycle 33 of 33 modules live, the same list as before |
| Slices written, the project saved, another loaded and the first loaded back, then a power cycle | the slices were still there (developer's report; the count was not noted) |
| Kept module removed with `uninstall` | 32 modules live and saved; the menu row was gone and the slices still played (developer's report). Installed again: after another power cycle 33 of 33 live |
| Module pool nearly full: ten test-only fillers and this module, 624 of 2,097,152 bytes free | menu row, scan, THR and GAP, REPLACE SLICES? and a scan while playing all worked; longest frame 55.6 %, none skipped; the 330 s test rolled back |
| A set 276 bytes too large for the pool | refused by the base (`RUNTIME_MEMORY`), nothing loaded, the pattern kept playing, none skipped |

On the twin the crash and stall records were the same before and after. A released base answers no request for them, so they were not read there.

### Before the release

The owner's MKII, 27 December 2026: released base 0.8.10 (`0541c8f4`), 33 modules installed, two 900 s `device test` runs, both rolled back with no crash, stall, freeze or skipped track logged, and all 33 modules live afterwards. The screen was read over USB on change; the captures are not committed.

- First run, package `f96d1e1d…` (waveform and slice lines): Amen loop, 9 slices at THR 40 GAP 50, 23 at THR 10, 31 at THR 10 GAP 10, the same counts as 0.1.5; CH turned mid-scan started a new waveform; 31 slices written. Then "Beat warp" (16.5 MB, Flex): its own waveform replaced the Amen's; THR 50 GAP 50 read the sample again from 0 and answered OVER64 at 14 %.
- Second run, package `530bbfa0…` (threshold line, more waveform between close slices, OVER64 from the remembered hits): Beat warp at THR 50 GAP 50 went from 99 % to OVER64 with no second read; THR 90 answered CREATE 47 SLICE. Amen, GAP 10: THR 10 to 100 gave 31, 27, 17, 12, 9, 8, 6, 4 (THR 80), 0 (THR 100); slices replaced from the popup. The owner used the popup with a pattern playing and heard no dropouts.
- Asking on every tick, package `b6e297c6…` (before: every third tick, `530bbfa0…`), 27 December 2026, RAM-booted development twins of the base with Level Scroll, timed tests ended early and restored, driven over USB. Beat warp (Flex, 4,337,152 frames, 98 s) stopped: 102 s on twin `e563d23e`, where `530bbfa0…` took 285 s. With the pattern playing, 60 s of scanning ran at 34 frames a millisecond, no frame skipped, longest frame 56.5 % (55.6 % without the popup); three minutes each, the CPU meter averaged 74.3 % with the popup closed and 88.7 % scanning (restarted every 90 s), longest frame 56.7 and 57.7 %, none skipped. Dearest of 2,661 UI ticks timed one by one, THR and GAP turned, 9.1 ms of 16.5 ms, mean 2.3 ms. Opened and closed 20 times while playing, with a STOP and PLAY between: no hang, stall or error.
- The same package `b6e297c6…` by hand on the released base 0.8.10 (`0541c8f4`), 27 December 2026, beside 33 installed modules, a timed test ended after 8 minutes and rolled back, the same 33 modules live afterwards. The owner scanned Beat warp with a pattern playing: 0 % to OVER64 in 181 s; turning THR and GAP afterwards gave 47 (THR 90 GAP 50), 45 (GAP 200) and 37 (GAP 400) with no second read. The Amen followed, up to the REPLACE SLICES? question. Their report: no dropouts. No crash or stall was logged.
- The same day with `530bbfa0…` on twin `6f41cccb`, pattern playing, three minutes each: CPU meter 74.9 % with the popup closed, 77.9 % scanning; longest frame 55.4 and 56.6 %; none skipped. Dearest of 2,681 UI ticks timed one by one 8.2 ms of 16.5 ms, mean 0.7 ms. Opened and closed 20 times while playing, with a STOP and PLAY between: no hang, stall or error.

0.1.5-experimental: a cheaper scan. Package sha256 `cb319537…`, 6628 bytes of code and data and 4680 of bss.

Timing run on the owner's MKII, 25 and 26 December 2026: the same twin `e9794944`, sample, page and pattern as the 0.1.4 run below, no other module, THR 100 GAP 400. `device test` runs of 900 s and 520 s, rolled back, no crash, stall, freeze or skipped render (notes only: the CPU at 90 % or more for 22 and 39.5 s). The Part's two copies were byte-identical before and after. Each run is 40 meter readings, one a second.

| State | CPU meter, mean (each run) | Longest frame interrupt |
| --- | --- | --- |
| Module not installed | 77 % (81, 60, 83, 83) | 57.2 % |
| Scanning | 78 % (73, 77, 91, 71) | 56.3 % |
| Module not installed, stream | 87.5 % (94, 90, 78, 93, 93, 78) | 61.8 % |
| Scanning, stream | 91.0 % (94, 85, 94, 94, 84, 96) | 57.5 % |

- The meter swings by about 15 points in a cycle of about three minutes, with or without the module, so only runs that cover a whole cycle compare. Two stream runs of a scan alone read 93 and 95 %, and the finished popup read 89 % in its one run while the module's tick work was 0.01 ms: both fell in the high part.
- The module runtime took 0.69 to 0.75 ms a UI tick during a scan (0.1.4: 1.8 to 2.3), about 4.5 % of a tick. The dearest single tick is in the release run below.
- The scan took 338 s for the whole sample (0.1.4: about 270 s).
- THR turned to 90 after the scan answered at once with CREATE 37 SLICE, the same 37 as the five-tick build below. On this sample a THR of 70 or lower reads it a second time, since more hits pass than are remembered. THR and GAP turned during the scan did not restart it.
- `evidence/performance.json` holds the matched load figures and, from the release run below, the dearest tick and the presses.
- An earlier 0.1.5 build that asked every five ticks (`0f3c2f74…`, 1300 s, rolled back, no fault) took 581 s for the sample at 0.45 ms a tick, so the shipped one asks every three.

- Why 0.1.4 was dear, from the source: every call to the base's `read()` checks the whole source again, all 64 slice records included, and the base holds one block at a time, so the module mostly asked for blocks that were not ready. The sample was also read twice, once for the peak and once for the hits.
- 0.1.5 remembers up to 256 hits while it finds the peak and applies THR and GAP at the end. It asks for one block of 32 ms every three ticks and leaves the engine alone in between: two calls a block.
- When more than 256 hits could still pass, the quietest are dropped, and a THR under them reads the sample a second time.
- Host checks (`sdk.tests.test_threshold_slices`): the remembered hits answer like a second pass for every threshold and gap on twelve random loops; against a model of the base that needs 1 to 9 ticks a block, a scan makes two calls a block while the engine keeps up, and THR and GAP make none after it. Seven deliberate faults were each caught. A one-off comparison with 0.1.4's scan (not committed) gave the same slices in 4,800 random runs, 723 of them through the second pass.

0.1.4-experimental: only how the popup reaches the screen changes; the scan and what the popup shows are the same as 0.1.3. 0.1.3 drew the whole popup for every composed frame, about 2,100 single-pixel writes. 0.1.4 draws it into its own copy when something shown changes and otherwise copies 122 columns, two words each. Host check (`test_popup.c`, run by `sdk.tests.test_threshold_slices`): over 200,000 random state changes the copied popup equals the drawn one, with the rest of the screen untouched, and leaving any of six tested fields out of the change check fails it. The package builds (module `768a69b3`, sha256 `a3e8ec0d…`, 6416 bytes of code and data, 2620 of bss).

0.1.4 timing run, the owner's MKII, 25 December 2026: package `a3e8ec0d…` on a RAM-booted development twin `e9794944` of base 0.8.11 (built from `86515a3e5` with `--dev --sample-editor`), no other module installed, two 1500 s `device test` runs, both rolled back. "Beat warp" (16.5 MB, Flex), pattern A01 playing, audio editor on the SLICE page, THR 100 GAP 400. The stream is about 1,000 USB MIDI messages a second (900 crossfader, unmapped CC and active sensing, 100 clock, which is 250 BPM). The meter is `stats` read once a second; every run is 30 or 40 readings.

| State | CPU meter, mean (each run) | With the stream | Longest frame interrupt, quiet / stream |
| --- | --- | --- | --- |
| SLICE page, module not installed | 77 % (88, 63, 74, 85) | 88 % | 55.8 / 56.6 % |
| SLICE page, module installed, popup closed | 73 % (61, 82, 75, 59, 84, 77) | 78 % | 57.0 / 57.5 % |
| Popup scanning | 89 % (87, 95, 87, 87) | 97 % (96, 98) | 57.2 / 56.4 % |
| Popup open, scan finished | 73 % | 84 % | 56.9 / 57.4 % |

- A scan adds about 12 to 16 points to the meter, and 9 to 18 under the stream. The meter swings by more than 10 points between equal runs, so no single pair is a measurement. The finished popup costs nothing that shows above that.
- `profile` puts the module runtime's part of the UI tick at 1.8 to 2.3 ms a tick during a scan (means over 5 or 10 s), against about 0.01 to 0.07 ms with the popup closed: 11 to 14 % of a 16.5 ms tick. That agrees with the meter. Under the stream it fell to about 0.4 ms. The dearest single tick was not measured, so there are no worst-case cycles.
- The audio side does not change: the longest frame interrupt stays at 53 to 58 % of a frame in every state, 0 renders skipped, no entry later than 11 µs, no new crash or stall record.
- The release audit refuses a module that takes more than 10 points of idle time from stock under the same stream (`perf:audit`, `idleFail`). This scan is at or over that, so 0.1.4 got no `evidence/performance.json`. `READS_PER_TICK` is not the cause: the base answers one block at a time, so the limit of 8 is not reached. 0.1.5 above changes how the module reads.
- The same scan took about four and a half minutes here, once, with the stream running for part of it.
- PLAY pressed with the popup open: the popup was closed when next looked at. Whether PLAY closes it was not tested on its own.
- The Part's working and saved copies were byte-identical before and after. Notes and lost messages were not counted.

0.1.4 on the owner's MKII, 25 December 2026: the same flashed base 0.8.10 (`0541c8f4`) and 31 modules, that package, a 900 s `device test`, rolled back, the same 31 modules read back: no crash, stall, freeze or skipped render. A long Flex sample at THR 100 GAP 400 scanned to EMPTY in about five and a half minutes with the pattern playing. The unit's log keeps five-minute CPU averages; matched to the popup's state in the two trial logs and solved for each state, with the same sample, pattern and screen reads:

| State | CPU meter, 0.1.3 | CPU meter, 0.1.4 |
| --- | --- | --- |
| Popup scanning, pattern playing | about 96 % | about 92 % |
| Popup open, scan finished, pattern playing | about 87 % | not measured (20 s only) |
| Stock audio editor, no popup, pattern playing | not measured | about 87 % |
| Stock audio editor, module rolled back, transport stopped | not measured | about 76 % |

These are one trial of each version and are derived from averages, not read directly. The timing run below replaces the conclusion first drawn from them, that a scan adds only about 5 points: the editor's own load differs by page and swings from run to run, and a direct comparison on one page gives 12 to 16.

0.1.3 on the owner's MKII, 25 December 2026: flashed base 0.8.10 (`0541c8f4`), 31 modules, package sha256 `0f4d5cec…` (the source of the `43e8c1b3…` build below; the output file's name is part of the package, so its checksum differs). A 2400 s `device test`, rolled back, the same 31 modules read back: no crash, stall, freeze or skipped render. The screen was read over USB every 3 to 4 seconds while the tester drove; the captures are not committed.

- CH reads L+R and the scan shows its % sign: the two characters 0.1.3 added.
- A long Flex sample at THR 100 GAP 400 took about six minutes a scan (359 s for the one timed from 0 % to the end with the pattern playing) and ended EMPTY.
- CPU: with the pattern playing and the popup open, the CPU meter averaged 88 to 94 % in each five-minute window, with peaks of 100 %. The 88 % window was mostly a finished scan with the popup left open, so the scan is not the only cost. The window in which the popup was closed averaged 52 %, with the pattern playing for under half of it. The 0.1.4 trial above shows most of this is the stock editor. The tester heard no stutter or dropout.
- THR turned up and down for about 75 s with the pattern playing: each turn restarted the scan at 50 %, and nothing stuck.
- CREATE, on an Amen loop with no slices, transport stopped, THR 10 GAP 400: CREATE 6 SLICE, stock's CREATE SLICES? question, then the markers. The project was saved afterwards.
- The loader's refusal count is not this module's: without it installed, the same base and 31 modules gave 43 refusals in 170 s, about one every 4 s, which matches the device session's 4 s ping.

Afterwards, with the module rolled back, the 6 saved slices were still there after a Part reload, a project reload and a power cycle (tester's report; not captured).

0.1.3-experimental: only the popup's lettering and the count beside a one-hit EMPTY change; the scan is the same as 0.1.1. The popup font gains + and %, so CH reads L+R and the scan reads `53%`, not `L R` and `53`. A single hit now reads EMPTY 0 SLICE, never EMPTY 1 SLICE. Host checks pass (`verify.py`, `sdk.tests.test_threshold_slices`, `module:doctor --draft`: the experimental lines green), and the package builds (module `4f049e73`, sha256 `43e8c1b3…`). Not on a unit yet: the two new characters on the screen.

0.1.2 source on the owner's MKII, 20 December 2026: flashed base 0.8.7 (`34f819c1`), the same 24 modules as 19 December, Track Mutes' setting on. The 19 December package was not kept, so it was rebuilt from this branch: `python3 -B sdk/runtime/loader/build.py device_module.c threshold.c device_font.c --subscribe ot_sample_editor_actions:ts_sample_action:60` gave module `11e570be` (sha256 `05a0c584…`). The `--subscribe` flag carries `runtime.json`'s table entry, which a build from C sources does not read. A first build without it (`10608ce0`, sha256 `c6fb82ea…`) loaded, but the SLICE menu had no CREATE THRESHOLD SLICES row; its 1800 s `device test` was rolled back with no crash, stall, freeze or skipped track. The 1800 s `device test` of `05a0c584` was rolled back with no fault logged, and noted the CPU at 90 % or more for 32 s, starting about 196 s in, during the scan of the long sample below. The 24 modules read back afterwards. Step 11 (the screen read over USB about once a second while the tester drove; the captures are not committed):

- The row sits under CREATE BEAT GRID and above CREATE SLICE GRID (Beat Slicer installed), on a Flex loop and on a one-shot.
- First open: THR 40, GAP 50, CH L+R. THR stops at 10 and 100, GAP at 10 and 400; CH goes L+R, L, R and stops.
- Two drawing faults, fixed in 0.1.3: CH L+R read `L R`, and the scan's percent had no % sign. The popup font had neither character.
- A 19.9 MB Flex sample (about two minutes of audio) took 2 min 16 s to scan at THR 100 GAP 400 (peaks to 50, then hits to 100) and ended EMPTY 0 SLICE. Turning THR or GAP after the peaks were read restarted at 50; turning CH, or opening the popup again, restarted at 0. At THR 40 GAP 50, THR 40 GAP 400 and THR 10 GAP 10 it read OVER64 alone, with no count.
- A 0.10 MB kick at THR 100 GAP 10: EMPTY 0 SLICE.
- The Amen loop (0.77 MB) at THR 40 GAP 50 scanned in a few seconds to REPLACE 23 SLICE, the same 23 as 19 December. YES opened stock's REPLACE SLICES?, and YES there drew the markers. Opened again, the popup read REPLACE 23 SLICE, and NO left the markers alone. THR 100 read EMPTY 0 SLICE.

Not seen: CREATE (the Amen loop already had slices), a single-hit EMPTY, NO READ, SHORT, CHECK, WAIT and REFUSED. Nothing was saved. Step 12's worst-case cycles while scanning were not measured; the CPU note above is the only reading.

0.1.2-experimental: only the page changes; the scan is the same as 0.1.1. The slice count now shows only when a scan finishes with CREATE, REPLACE or EMPTY, so an OVER64 refusal no longer reads 0 SLICE. The host scan passes again (`sdk/drafts/threshold-slices/verify.py`, 15 December 2026). On a unit since 19 December (below): the new page, a scan with the pattern playing, and the old slices after an OVER64 refusal. Not tested on a unit yet: a project save and reload with slices written.

0.1.2-experimental on a released base, 19 December 2026: package `4f32db3d` (sha256 `64f34bbb…`, built with `sdk/runtime/loader/build.py` from this branch merged with `main` at `6914f6192`) on the owner's MKII running the flashed Octatrack base 0.8.7 (`34f819c1`). Modules installed at the start (24): Amiga, Arp Key Locks, Cassettebox, Euclid, Fuzzbox, Kits, Micro Timing, Midiverb I/II, Mini Verb, Mute Modes, Play Start, Quant Live Rec, RINGBANK, Repitch, Resonator, Shatter, Slow LFO, TapeHead, Track Mutes (its setting on during these trials, unlike 14 December trial 3), Track Solo, beat-slicer, screen-off, syntiz, ungemach. A 1500 s `device try`, rolled back: verdict no crash, stall, freeze or skipped track, so the freeze 35-38 s into the 14 December trials did not recur with Track Mutes installed. The page was not opened in this trial (the tick value stayed `0x54530000`), so no scan ran. The loader's refusal count rose steadily, about one every 4 s from the start to the end (386 in all), with no CPU record in `diaglog` naming them; not explained. Host scan and `python -m unittest sdk.tests.test_threshold_slices`: PASS (WSL gcc).

Second trial the same day, same package, base and modules (tester's report; the trial was rolled back): on T1's Amen loop with the transport stopped, THR 40 GAP 50 found 23 slices and wrote them; THR 20 found 33 and THR 10 found 38, so a lower threshold found more. THR 10 with GAP 10, the busiest setting, found 48 and wrote them: this loop never reaches 65 slices, so the OVER64 page change was not exercised. With the sequencer playing, a THR 40 GAP 50 scan finished and wrote 23 slices, but the track kept playing the previous 48 slices, also after STOP and PLAY again. Stock's CREATE SLICE GRID written while playing does the same (tester's check on the same unit), so this is stock's behaviour, not the module's; the README's limitations say so. Not checked: whether AED showed the 23 markers after that write.

Third trial the same day, same package, base and modules, 1114 s, rolled back (tester's report; the trial log shows the page open): on a busier loop, with slices written first at THR 40 GAP 50, THR 10 GAP 10 read OVER64 alone, with no 0 SLICE beside it, and YES wrote nothing: the earlier slices were unchanged. That confirms the 0.1.2 page change on a unit.

0.1.1-experimental: the host scan passes, including a sweep showing a lower threshold never finds fewer slices and the busy-loop THR 10 shape (THR 10 finds all 12 hits, THR 40 the 8 loud ones; 0.1.0 found none at THR 10). On a unit, 14 December 2026: a clean 20-minute trial on a MKII with the transport stopped, after two earlier trials froze (see "Hardware and audio quality"). Nothing was kept.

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
- 14 December 2026, package d78d6a7c (0.1.1) on RAM-booted beta base b6581da6, trials 1 and 2: the unit froze and left USB 38 s and 35 s in, before the page was opened (the trial log never shows it open). No crash, stall or freeze record. Between them it also froze on its flashed base e05aee5b, without this module. Before trial 2's freeze the tester pressed FUNC and double-pressed T7 to open the sample list, a gesture the author's unpublished Track Mutes draft handles. That draft was installed for all three freezes and has a bug on that path (a track number passed with its upper bytes not cleared). Cause not proven.
- 14 December 2026, trial 3, same package and base, 24 modules installed, TRACK MUTES set to OFF before the boot: 1200 s, verdict no crash, stall, freeze or skipped track, 0 refusals, rolled back. Transport stopped throughout. Amen loop, GAP 50: THR 40, 30, 20 and 10 gave 28, 48, 57 and 63 slices; each was written through the stock question and played as expected (tester's report). THR 10 with GAP 10 showed 0 SLICE; the module's state in the trial log has four scans ending OVER64 and none ending EMPTY, and the page prints 0 for every refusal. Creation was refused at OVER64; whether the old slices were unchanged was not reported. CREATE BEAT GRID still worked beside it. One scan ended in a failed read (CHECK) for about 2 s and recovered on the next change; cause not known.

## Stock flows

Not tested. The menu row is added in the creation group under DELETE ALL SLICES and above CREATE SLICE GRID. Stock rows, their callbacks and the remembered stock index are left to the base. DELETE SLICE and DELETE ALL SLICES are unchanged. Not compared on a unit.

## Performance

CPU price, measured on the owner's MKII on 19 December 2026 (`npm run device:price` within the test procedure, 3 readings of 8 s, package `78d89ec0`): +0 points of the frame interrupt and +0 of the CPU meter at rest, with the page closed. The cost while the page scans is in the 0.1.4 timing run above; worst-case cycles are not recorded. During a scan the module asks the base for one block of up to 32 peaks of 1 ms windows every three UI ticks; the base reads them on the engine task. Closed, the module does not read.

## Resources

The 0.1.5 USB package `cb319537`: 6628 bytes of ColdFire code and data and 4680 bytes of bss, from its header. The remembered hits are 2048 bytes of that. The popup's copy of the screen is 1024 bytes of that. No DSP memory.

## Hardware

See "Hardware and audio quality". Not yet run: the MKI and an audio capture.

### Test procedure: threshold-slices 0.1.5-experimental, 26 December 2026

Build: revision `d3933462dfd4`, package SHA-256 `cb3195371bd7ca40f31b101b96760855d896d4c61f04209937611d3e7a65b35d`. `npm run test:procedure -- threshold-slices --share 47813 --no-emulator --package <that package>`, 309 s, on the owner's MKII, OS 1.40C, RAM-booted on development twin `e9794944` of base 0.8.11, a scratch project, A01. The listing's build of the package, from this folder, is byte-identical.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | not run by the procedure (a draft); `npm run modules:compat` with it listed: 0 problems |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on A01, working = saved |
| 7 | Scripted unit pass | passed |
| 8 | Soak | passed: 2,400 MIDI operations in 122 s, 0 pattern changes; the Part put back |
| 9 | Cost on the unit | passed: +0 frame, -0.1 CPU at rest. The tool named the reading `ts` after the file; `evidence/cpu-price.json` has the id corrected by hand, the figures and package hash as read |
| 10 | Put back | passed |
| 11 | Agent by hand | the cases below, in four timed tests that rolled back (660, 780, 620 and 450 s) |
| 12 | Developer's own stage | the hand trial below; kept over a power cycle on 27 December, further below |

| Case | How run | Result |
| --- | --- | --- |
| The dearest UI tick | 9,566 ticks timed one by one over a scan, knob turns, the result and a second read | 8.6 ms of 16.5, wall-clock, other tasks included |
| Popup opened and closed while playing | 20 times, a STOP and a Part change between | answered every time, nothing skipped |
| Notes during a scan | notes 72 to 95 with offs on channels 1 to 8, crossfader CC and clock at 250 BPM, 900 messages a second for 60 s | the scan ran on, nothing skipped, latest frame entry 11 us; STOP with eight notes held: no fault. Not heard, so a note left sounding was not ruled out |
| Other notes | the same with notes 48 to 71, which the unit takes as commands | the popup closed at once: they move the editor to another source |
| PLAY or STOP with the popup open | pressed once each | the popup closes and the scan is lost. README updated |
| NO at CREATE SLICES? | after a scan with 37 slices | back in the editor, nothing written, the result dropped |
| Write | THR 90 GAP 400, stopped, 16.5 MB sample without slices | CREATE 37 SLICE after 306 s, YES, the markers drawn; DELETE ALL SLICES cleared them |

No crash, stall, freeze or skipped render in any of them; the crash and stall records were unchanged.

### Hand trial on the released base: 0.1.5-experimental, 26 December 2026

The same package, `cb319537`, on the owner's MKII, OS 1.40C, on the flashed released base 0.8.10 `0541c8f4` after a power cycle, beside 31 installed modules: `node scripts/device.mjs test <package> --seconds 900`, rolled back. The test procedure cannot run on a released base, which answers no development requests, so this was by hand.

- The developer followed a list: scan stopped, NO and then YES at the stock question, play the slices, open the popup while playing, STOP with it open. Their report: "works as expected". They gave no slice count.
- The log shows the popup opened three times, each scan finishing in about 4 s; the second went on to the stock question.
- Verdict: no crash, stall, freeze or skipped track. Crash and stall records unchanged, 0 renders skipped, all 31 modules present afterwards.
- The developer asked why LEVEL does not move the cursor in this menu. Stock's menu gives no encoder a handler; the module does not change that.

### Kept over a power cycle: 0.1.5-experimental, 27 December 2026

The same package, `cb319537`, on the owner's MKII, OS 1.40C, the flashed released base 0.8.10 `0541c8f4`, beside 32 installed modules. `node scripts/device.mjs install <package>` saved it to the card, then the developer switched the unit off and on.

- After the start the base reported the card's set restored: 33 of 33 modules loaded, this one among them, none refused and none missing.
- Then the developer used it by hand on a loop that already had slices, with the screen read over USB about once a second. Three writes went through REPLACE SLICES? and new markers were drawn: 9 slices (THR 40), 6 (THR 50) and 14 (THR 30), all at GAP 50, L+R. The pattern was played after the last one.
- Results at GAP 50, by THR: 10 gave 23, 30 gave 14, 40 gave 9, 50 gave 6, 60 gave 5, 80 gave 3, 100 gave EMPTY 0 SLICE. At THR 10, GAP 100 gave 17 and GAP 10 gave 31.
- Their report: "worked as expected". All 33 modules were still live afterwards. A released base answers no request for its crash and stall records, so those were not read.
- Not done: the slices saved with the project and reloaded, and removal of the kept module.

### Test procedure: 0.1.2-experimental, 19 December 2026

Build: revision `07139b448ce0`, package SHA-256 `78d89ec0c591153042fd6265a1b4b950c47d73b3d6ec00dffadcceb83e0a05c2`. `npm run test:procedure -- threshold-slices --share 47813 --no-emulator --package <that package>`, 293 s, on the owner's MKII. The base was a RAM-booted development twin `a96505574f6d9019`, built from main at `07139b44` with `build_core.py --dev` and the beta flags without `--stream-channel`.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | not run: a draft is judged by `module:doctor --draft` (step 1) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on A01 of a scratch project, its working copy equal to its saved one (saved once by the developer at the unit) |
| 7 | Scripted unit pass | passed |
| 8 | Soak | passed: 2400 MIDI operations in 122 s, 0 pattern changes, module active throughout, no crash or stall. The base's USB refusal count rose by about 60 a second while the soak ran and stopped when it ended (7338 in all). This looks like the soak's own USB traffic being turned away, but that is not confirmed |
| 9 | Cost on the unit | passed: +0 frame, +0 CPU at rest |
| 10 | Put back | passed: nothing to put back |
| 11 | Agent by hand | not done: the page's screens have not been checked against the README |
| 12 | Developer's own stage | not done |

Edge cases: the OVER64 refusal, lower THR and GAP, writing while the pattern plays and the soak's MIDI ran on the unit earlier on 19 December (above). Not run: the page open during a Part or bank change, the pool nearly full, a Part, project or power-cycle reload with slices written, USB unplugged mid-transfer.

The first attempts on 19 December were refused with loader refusal 10, which the tools describe as a lost key bus. The twins had been built without `--sample-editor`, and a base without it refuses any package that adds a sample editor action with the same refusal number. A twin for this module needs `--sample-editor`.
