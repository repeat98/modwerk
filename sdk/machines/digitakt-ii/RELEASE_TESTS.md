# Digitakt II release tests

Name the tested build and its SHA-256. Label tester feedback as reported and missing observations as “not run”. Choose the [release plan](#choose-the-test-plan) before testing.

## Automated checks

Run from the repository root. Start with `--plan`. Without `--link` the runner leaves the unit alone. Use a fresh private output directory. Set `MODWERK_PYTHON` to a Python 3.12+ installation with `mido` and `python-rtmidi`. The [USB link](LINK.md) needs exactly one matching MIDI pair.

```sh
npm run test:procedure -- --base digitakt-ii --package /private/installed.syx --identity /private/candidate.json --link --out /private/check-a
npm run test:procedure -- digitakt-ii:track-names --published --link --dt2-trial --soak-seconds 12 --out /private/check-b
```

- **Installed image.** Use the JSON from `digitakt-ii-candidate.py` or `link-image.mjs --receipt /private/linked.json`. With `--stock`, `--elemod` and `--label` the runner generates the receipt automatically. Install separately before the USB run. A linked module's receipt must list its file. The runner matches the local image hash, controller CRC and length. USB cannot independently attest the entire sound-chip image.
- **Runtime package.** Use `--published` or `--package /private/module.mwrm`. The default check requires an enabled, live module with matching ID and 16-byte digest prefix. Supply the complete package for a separate engine export. With `--dt2-trial`, use a stopped scratch project. Steps 7 and 8 each load it to RAM, check the transaction, session and full digest, keep the trial alive, then Undo and compare the inventory. No Keep, flash or restart. If USB fails, allow the loader's 10-second rollback and check inventory again before any retry.
- **Readings.** Steps 6–10 share a queue turn. Step 6 reads the controller and every page of the saved set. Step 7 checks progress and an optional screen. Step 8 samples CPU and DSP for `--soak-seconds` (default 120). Use `--scene` to describe the actual workload. Step 9 requires 100,000 free cycles at the peak since boot. Step 10 compares the controller, saved generation, enabled and live flags, digests and USB loss counters even after a later step failed. See `procedure.json`, `procedure.md`, `dt2-start.json` and `dt2-load.jsonl`. A quiet run measures the current setup only. Check playback, bypass, the full workload and persistence separately.

### Paired emulator

Step 5 takes a linked image, `--stock /private/OS.syx` and `--emu /private/examples/sharc_live`. Point `MODWERK_DIGIKIT_PYTHON` at the local Digikit Python environment, with its checkout on `PYTHONPATH`. Build Digikit’s `dsp_cold` and `sharc_live` examples side by side. The adapter starts both processors from the linked image in a fresh temporary directory. It checks startup, replies, idle time, missing blocks and the exact stereo render length. Emulation never provides hardware evidence.

Optionally pass `--cases /private/case.json`. The file contains data only. Each section is optional.

- `screen` checks the unit. Supply `rect` as [x, y, width, height] in the top-down 128 by 64 display and `sha256` over one byte per pixel (0 or 1) in row order. Omit `rect` for the whole display. Review the saved `dt2-screen.png` on a mismatch. Development base only.
- `emulator.card` names a private card image relative to the case file. The adapter uses a copy. `emulator.audible` requires signal on both channels in the final second. For custom panel sequences, point `--emu` at a local panel-enabled driver beside the two examples. It receives the fresh paired snapshot via `CF_SNAPSHOT` and `emulator.actions` as comma-separated `ACTIONS`. Use `wait:N` (millions of instructions), `down:ID`, `up:ID`, `turn:encoder:delta` and one `frame:check`. The driver must write `check.raw` matching `emulator.frameSha256` (the packed 1,024-byte display). An unmodified example handles the default rehearsal only.

### Optional audio

`--dt2-audio` records stereo from the Digitakt II at 48 kHz during step 8 using Python `sounddevice`. It selects only an explicitly named Digitakt II input. Use Audio/MIDI mode, outside a RAM trial. Play the intended workload yourself. To audition one track automatically on a development base, add `--dt2-trig 1` through `16`. In a stopped scratch project, turn recording off and verify the whole screen, selected pattern and sound first. Supply `auditionScreen.sha256` in the case file using the full-screen format above. One press can sustain a loop until double STOP. The runner never starts transport. A USB fault during the LP12 capture stopped the check before the trig. Successful capture and audition together still need verification on a unit.

For a controlled USB comparison, hide Modwerk Status pages and pause other MIDI readers first. The audio step writes a private `dt2-usb.json` on exit, including a handled failure. Compare the last 48 command and stream events, callback gaps and audio stop times. Times are microseconds from `startUnixMs`. Each identity after the first shows the change in received requests minus the requests this test attempted. A positive `unaccounted` can indicate another reader. Lost requests, a counter wrap or a restart can invalidate the comparison. The trace adds no MIDI commands and contains no audio or MIDI payloads.

For USB isolation, compare the same playback with audio closed, audio alone and one read type at a time. Avoid polling identity during recording until the cause is understood. Delaying each request by half a second did not prevent a failure. Do not delay STOP. Check `shortestAudioReplyGapUs` and each send’s `afterReplyUs`. A regular callback can deliver repeated audio. Match a suspect WAV frame to the last 256 `inputBlocks` by its zero-based `frame` and `frames` count. Where available, `estimatedInputUs` places the start of the block on the trace clock. Add the frame offset times 1,000,000 divided by 48,000 for microseconds. `deliveredUs` measures when the callback ran. Neither proves when the instrument stopped sending audio.

Stream faults, missing frames or a silent channel fail the run. Review `dt2-main.wav` with the click scan below. A partial file cannot qualify. Reported [USB interruptions](../../../docs/verification/2026-12-12-digitakt-ii-endurance.md#usb-interruptions) have also affected MIDI. Stop on loss of identity, check the panel and reconnect before starting another run. Keep audio, card images, controller receipts and firmware local.

## Choose the test plan

Use **full testing** (sections 1–3) for first releases and modules that add sound processing. Base updates also take the full plan unless the comparison and review below support **focused testing**. An unverified build, a changed audio path or a regression always requires full testing.

For a base update, [build the private candidate](#rehearse-the-release) first. Before changing the installer pins, use the published release's merge commit and your own stock OS file. Save the output alongside the candidate.

```sh
node scripts/digitakt-ii-test-plan.mjs --from RELEASE_COMMIT --stock /private/OS1.17.syx --candidate /private/new-candidate
```

The command rebuilds the published image and relinks the candidate. It checks the images, controller identity, sections, FX slots and sends, package identities and files, shared code, source hashes and hooks. Only MAIN may differ. Errors or a full recommendation rule out the shorter run.

A focused recommendation still needs a review of **every change since that release**, including the preference header `setstore.h`, build settings and controller hooks. Record which changes reach production. A new menu, separate preference or display order can qualify. Changes to sound, real-time scheduling, USB protocols, memory ownership, loader behavior, saved set or kit formats, firmware recovery or the DSP guard require full testing even with identical sound-chip bytes. Link earlier observations with their original builds and workloads. Missing evidence cannot be carried forward. If an earlier qualification was incomplete, limit a focused update to beta and list the open checks.

## Focused update

Use the [same preparations](#before-you-start) and run [USB and Overbridge](#1-usb-and-overbridge-with-the-base-installed) on the candidate. Keep the software, compatibility, set trial, Undo and restore checks. Exercise every changed path, its failure cases and the neighboring controls. The following replaces only the hour and load ladder in sections 2–3.

1. Verify the release controller CRC and length, enabled modules, hashes and saved generation. Compare before and after normal restarts. A SETTINGS-held start must skip restore once. The next normal start must recover the saved set. Exercise the new behavior in both directions. Check the original kit and module settings after saving and reloading the scratch project.
2. Record **15–20 minutes** of playback with the same USB setup as section 2. Include at least five minutes of busy A03, pattern changes through A01–A04 and the live edits from section 2. Repeat a project switch and reload. Listen, check the panel and scan the recording. Apply section 2's pass criteria.
3. Include at least one continuous minute of A03 with the heaviest supported assignments actually processing. In the [unit queue](../../../docs/UNIT_QUEUE.md), sample `dt2_link.py load --cycles` before, during and after, allowing a full half-second window after playback. Record the workload, active effects, advancing windows, measured block count and worst peak since boot before restarting. Require at least **100,000 cycles remaining** (peak at most 566,667 of 666,667). This measures the observed run only. It cannot establish the ladder boundary.
4. An unexpected identity, incomplete measurement, load regression, bypass, audio fault, freeze or failed recall stops qualification. Investigate and return to the full plan. If the set or workload cannot be verified, leave it open. Only the owner installs or power cycles the instrument.

## Rehearse the release

From the checkout's committed HEAD, run
`python3 -B scripts/digitakt-ii-candidate.py --stock /private/OS1.17.syx --out /private/new-candidate`.
Use a new private folder outside the checkout. The command builds the committed base
in a temporary source tree. Before promotion, use `--version` with the next
release number. Base 0.4.0 includes the USB machine loader.
Use `--usb-machines --preview-module /path/to/module` to build the standalone package for
`vite --mode dt2-preview` in a checkout with a free preview cache. The preview
matches only that candidate’s version, controller CRC and length. It serves no OS.
After promotion, omit these flags and compare package and image hashes with the rehearsal. It leaves out the test machine, remote controls
and RAM boot, checks the slot contract, and writes the package, image and
digests. After installation, compare the controller reported over USB with
`run.crc32` and `run.bytes` in `candidate.json`. The package section length omits the linked
tables. The sound code stays in the [individual packages](LINK.md#development-fx-packages).
The normal release recipe and this private build share the same controller. Publish the
prebuilt image with the [hosted base publisher](../../../docs/HOSTED_BASES.md#publish).
A RAM trial of a development controller does not test the installed release.

## Before you start

- **A scratch project.** Make a copy of a real project, and back up the unit with Elektron Transfer first. Recovery is the stock OS over MIDI DIN (FUNC + TRIG 4 at power-on), so check you can do it before flashing anything ([machine.json](machine.json)'s `recovery`).
- **The test project** (keep it outside Git, beside your stock OS file):

  | Pattern | What it holds | For |
  |---|---|---|
  | A01, quiet | one track, a sustained sample, one trig | clicks and dropouts heard over silence |
  | A02, medium | a trig every four steps on six tracks, two of them long samples | the long session |
  | A03, busy | all sixteen tracks, a trig on every step, every track's FX knobs and both sends up, the filter envelope at full depth | headroom and the long session |
  | A04, short | four steps, trigs on two tracks | pattern changes landing at a pattern's end |

  When the image carries modules, put each one on at least one track of A02 and A03: a machine on a track, a filter type on a track, an effect lit on every track. On A03, the set's worst case means every voice that can use it does (for example a filter type on every track, eight effect slots busy).
- **A computer** with Elektron Transfer and Overbridge, a DAW or recorder that can record the unit's USB audio and send MIDI, and `python3` with `numpy` for the click scan.

## 1. USB and Overbridge with the base installed

The base does not touch USB, but it runs beside it: its code and memory sit with the OS's, and its sound-chip work shares the block with USB audio. So test every USB mode the unit offers (SETTINGS > SYSTEM > USB CONFIG: Overbridge, Audio/MIDI, MIDI), on the stock OS first and then on the image, with the same steps:

1. Connect, and check the computer sees the unit in that mode.
2. **MIDI** (every mode): notes from the computer play a track, the unit's clock drives the DAW's tempo, and turning a knob on the unit sends its CC.
3. **Audio** (Audio/MIDI and Overbridge): record the main output for one minute of A02 over USB, and play audio from the computer into the unit's USB input.
4. **Overbridge** (Overbridge mode): the plugin connects, shows the parameters of the active track, follows a knob turned on the unit, and streams the separate track outputs. Record two of them with the main output for a minute.
5. **Transfer**: it connects, lists the samples, and sends one sample to the unit.
6. Unplug the USB cable while A02 plays, wait five seconds and plug it back in. The unit keeps playing, and the computer finds it again.

Pass: everything works as it did on stock, and the click scan (below) finds no click or dropout in any recording that the stock run didn't show. Record the mode, the step and what you saw. Don't test the OS upgrade over USB on a contributor's unit here: that is a flash, and only the unit's owner does it.

## 2. A long session

One hour on the image, in Overbridge mode with the main output recorded over USB (in Audio/MIDI mode if Overbridge isn't available):

1. Play A02 for 15 minutes, then A03 for 15 minutes, then chain A01-A04 (each repeating twice) for 15 minutes, then back to A02.
2. While it plays, every few minutes:
   - turn the filter, amp and FX knobs on several tracks;
   - mute and unmute tracks;
   - change a track's filter type, and a machine on a track;
   - with linked voices, change VOICES on a lead and play chords from the keys;
   - send notes and CCs from the computer.
3. Twice, stop and do SAVE PROJECT, load another project, and load this one back.
4. At the end: SAVE PROJECT, power cycle, load the project, and play A02 again.

Pass: no freeze, reset or stuck note, the screen responds throughout, every setting comes back after the reloads and the power cycle, and the recording scans clean.

On a separate four-pattern take with fixed controls, a quiet end to A01
and a loud first hit on A02, compare the first hits of A02 and A03 with
their repeats. A03 can change sound at the same level. See the
[120 BPM recording example](../../../docs/verification/2026-12-12-digitakt-ii-endurance.md#a03-can-change-sound-at-nearly-the-same-level)
before using `--patterns 4 --check-a03`.

The click scan works on any WAV the recorder wrote:

```
python3 -B scripts/octatrack-clicks.py TAKE.wav --channels 0,1
```

Use `--grid` with the pattern's step length on a pattern of short drums, so the trigs' own onsets aren't counted. A long sample or a sustained sound on A01 shows clicks that drums hide.

## 3. Headroom, measured on the unit

The [live DSP guard](elekloader/base/insert-fx-setup.c) estimates the cost of a new selection from the busiest block in the last four seconds,
recent changes and provisional per-effect costs. It uses a stock floor of about 68%.
An increase of up to 2% of a block can pass even above the normal 95% selection limit.
Two consecutive half-second windows above 99% can temporarily bypass an effect.
These are playback safeguards. The release still needs **100,000 free cycles** under
the worst workload. Record which effects were actually processing throughout the test.
A clean recording after the guard bypassed an effect cannot establish its headroom.

**The ladder.** Several images, each the image under test plus a load routine on the sound chip that spends a fixed number of cycles every block, K: a counted loop of single-cycle instructions with nothing else in it. K steps through 120,000, 160,000, 200,000, 240,000, 280,000 and 320,000. The routine is development-only and never part of a release. It is not in the repository yet: it comes with the combined build, as a development base's test effect with a fixed count.

Calibrate the loop at its actual memory location before using any step.
Start with a small increment and compare measured cycles with a matched control
that uses the same loop structure. Verify the cycle cost per iteration before
setting K. The [simulated loop comparison](../../../docs/verification/2026-12-12-digitakt-ii-endurance.md#simulating-the-load-ladder)
shows how the same instruction count gave very different timings in L1 and L2.

1. Flash the image with no load routine. Play A03 for one minute, recorded over USB. That is the reference.
2. Flash the middle of the ladder (200,000), and play and record A03 the same way.
3. If it plays clean, go up the ladder; if it breaks up (clicks, dropouts, a stuck sound, the screen freezing), go down. Two or three flashes find the last clean step. At the first sign of breakup, stop playing and flash the next image; if the unit doesn't respond, power cycle it, and use recovery if needed.
4. Repeat the last clean step and the first bad step once each, to make sure the boundary holds.

The last clean K is the headroom H, in cycles, with stock at its busiest and the image's modules at their worst case. Stock's real cost in that block is then 666,667 − H cycles. Over the emulator's 342,016 instructions for the same scene, that gives the real factor. Without modules, the budget becomes 0.85 × 666,667 − (666,667 − H) = H − 100,000 cycles: the 15 % margin stays free. A set of modules costs the difference between its H and the base-only H. That difference is the figure to compare with the cost the packages declare.

Pass for the full plan: with the release's own set at its worst case, H is at least 100,000 (the 15 % margin). A set that leaves less has declared too low a cost, or the budget is too large.

## The record

Name the plan and justify it in the verification record. Separate the candidate results, earlier evidence and checks still open. Include the following for each test.

- the image's full SHA-256;
- the unit, its OS (1.17) and the USB mode;
- each step and what you saw;
- each recording's scan summary;
- for the full plan, each ladder step and measured H. For focused testing, the observed peak and remaining cycles. Mark the hour and ladder as outside the focused run.

Record a skipped step as “not run” with the reason. For [USB effects](LINK.md#development-fx-packages), also record the individual package hashes. A controller-only RAM boot cannot test a change to the sound-chip receiver.
