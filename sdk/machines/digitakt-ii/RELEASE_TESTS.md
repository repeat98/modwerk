# Digitakt II: release tests a unit runs by hand

Use the [USB link](LINK.md) for identity, inventory, load and trials during [steps 6 to 10](../../../docs/TEST_PROCEDURE.md). A base release or module that adds sound processing still needs these three checks on the exact image identified by its SHA-256.

1. USB and Overbridge with the base installed.
2. A long session.
3. Headroom, measured on the unit.

They prove what they measure on the unit that ran them, nothing else. "Not run" is a valid result. Write down what you saw, and keep what a tester reports labelled as reported.

## Rehearse the release

From the checkout's committed HEAD, run
`python3 -B scripts/digitakt-ii-candidate.py --stock /private/OS1.17.syx --out /private/new-candidate`.
Use a new private folder outside the checkout. The command builds the committed base
in a temporary source tree. Before promotion, add `--version 0.3.1` (or the next
release number) to change only that tree’s version. After promotion, omit
the flag and compare the rebuilt package and image hashes with the rehearsal. It leaves out the test machine, remote controls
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

The 0.3.0 candidate uses the [controller’s live DSP guard](elekloader/base/insert-fx-setup.c).
It estimates the cost of a new selection from the busiest block in the last four seconds,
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

Pass for a release: with the release's own set at its worst case, H is at least 100,000 (the 15 % margin). A set that leaves less has declared too low a cost, or the budget is too large.

## The record

Put the results in the release's verification record, one table per test:

- the image's full SHA-256;
- the unit, its OS (1.17) and the USB mode;
- each step and what you saw;
- each recording's scan summary;
- for headroom, every ladder step you ran with its result, and the H you found.

Record a skipped step as “not run” with the reason. For [USB effects](LINK.md#development-fx-packages), also record the individual package hashes. A controller-only RAM boot cannot test a change to the sound-chip receiver.
