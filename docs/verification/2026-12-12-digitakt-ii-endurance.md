# Digitakt II playback and headroom, 12 December 2026

**Development only.** See the [USB effects record](2026-12-12-digitakt-ii-usb-effects.md)
for the receiver, transfer tests and earlier boots. This run uses the owner's Digitakt II,
OS 1.17, USB Audio/MIDI, 48 kHz stereo main output. Overbridge was unavailable.
Scratch project 023 was active. The stored set started empty at generation 104.
The [separate hour of isolated notes](2026-12-12-digitakt-ii-isolated-usb.md)
used the later 0.3.0 candidate, two kept modules and a second hub.

The first controller ran from RAM on `a048189e` with identical sound-chip code. FX20 development
image `25911b99` SHA-256 `ec7018521f87ca3402d0b3bfc44b200aa8ef020436761e511998cddd70ce2483`.
Running CRC32 `c6667539`, 120,872 bytes, boot CRC32 `98fee628`.

## A03 at 120 BPM

The base's LOAD meter reads the SHARC cycle counter. Each consecutive half-second window
below includes 750 measured blocks of 32 samples. The first, possibly partial, window of
each capture is excluded. Each block has 666,667 cycles. The release target leaves at
least 100,000 free. The [release procedure](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md)
also specifies a separate counted-load ladder. No ladder images were run. These figures
describe observed playback and cannot establish the point of failure under artificial load.

| Reference | Blocks | Mean | Busiest block | Cycles left | USB scan, L + R |
| --- | ---: | ---: | ---: | ---: | --- |
| No packages, A03 | 90,000 | 61.01% | 67.70% | 215,351 | 60.416 s, 0 clicks, 0 dropouts |

The package was ready but unassigned for six seconds, followed by ten seconds on
track 16 and ten more on tracks 16 and 15 together. There were two exceptions.
Midiverb's second instance is tested separately below. Airwindows Chorus replaces
the Delay send and supports one instance. Encoder events were sent while the effects
ran. The first four rows had a stereo USB capture open. The remaining ten were
measured with recording stopped, after the USB failures below. Each completed
trial finished by comparing the stock panels, then Undo and an inventory check.
Flanger needed a restart to return to stock. Columns show mean
and highest block as a percentage of the whole DSP. The last two columns give changes
in mean cycles from the previous configuration. They include any stock processing displaced.
They do not bound the cost of the most expensive program or parameter settings.

| Effect | Default | One | Two | First Δ | Second Δ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fuzzbox | 61.02 / 67.39 | 62.60 / 69.22 | 63.64 / 70.07 | 10,568 | 6,934 |
| Mackity | 61.05 / 67.57 | 62.10 / 68.53 | 62.72 / 69.18 | 7,014 | 4,083 |
| Phaser, repeat after restart | 61.05 / 67.34 | 62.24 / 68.76 | 63.00 / 69.45 | 7,990 | 5,065 |
| Flanger | 61.05 / 67.36 | 62.78 / 69.35 | 63.98 / 70.42 | 11,554 | 7,963 |
| Transient | 61.01 / 67.59 | 62.25 / 68.68 | 63.12 / 69.56 | 8,252 | 5,787 |
| VCA160 | 61.00 / 66.54 | 62.06 / 68.40 | 62.76 / 69.52 | 7,008 | 4,667 |
| FET76 | 61.01 / 67.34 | 62.37 / 68.70 | 63.30 / 69.87 | 9,093 | 6,189 |
| Resonator | 61.01 / 67.28 | 62.28 / 68.65 | 63.04 / 69.37 | 8,488 | 5,071 |
| Tuned Comb | 61.00 / 67.58 | 62.66 / 69.03 | 63.92 / 70.51 | 11,061 | 8,376 |
| Vibrato | 61.01 / 67.39 | 62.49 / 69.02 | 63.37 / 69.68 | 9,894 | 5,857 |
| Lofi2 | 61.00 / 67.28 | 62.48 / 68.74 | 63.25 / 69.61 | 9,842 | 5,161 |
| Scat Johnson | 61.05 / 67.44 | 62.75 / 69.63 | 63.76 / 70.09 | 11,372 | 6,717 |
| Midiverb | 61.05 / 67.70 | 67.81 / 74.45 | — | 45,114 | — |
| Airwindows Chorus | 61.06 / 66.81 | 61.31 / 65.23 | — | 1,626 | — |

The twelve completed recordings in these first four rows had no flagged clicks or
dropouts using `scripts/octatrack-clicks.py --channels 0,1 --grid 0.125`. No run of
32 all-zero or repeated stereo frames was detected. Flanger's second mean change
was 61 cycles above the provisional 7,902. Playback variance and the short captures
make this worth repeating before setting a price.

## Two Midiverbs

Six seconds of reference playback, eight with one instance, then eighteen with two
where admitted. MIDI notes and encoder events were sent. The USB recorder was closed.

| Pattern and placement | Default mean / peak | One | Two | Next pick |
| --- | ---: | ---: | ---: | --- |
| A03, tracks 16 and 15 | 61.03 / 67.45 | 67.79 / 73.89 | Refused | Second showed DSP FULL +5% |
| A04, tracks 16 and 15 | 44.55 / 48.64 | 51.31 / 55.94 | 57.40 / 61.54 | Third on 14 showed Max 2 Midiverbs |
| A04, Delay and Reverb | 44.56 / 48.73 | 49.22 / 51.16 | 48.61 / 53.61 | Third on Chorus showed Max 2 Midiverbs |

The insert panel comparisons stopped when a temporary numeric value changed back
to its label. Both before and after the second pick, track 16 showed MV1 program 4.
Undid both trials and explicitly restored Default on track 16. These comparisons
do not establish exact level recall. The send check returned to the same Delay panel
including MV1 program 28 after moving the second send's bank and program controls.
Restored both stock sends, undid the trial and verified generation 104 empty.
Replacing a send displaces its stock processing. The net change cannot price an insert.

## USB interruptions

At 16:53:24.477 CET macOS logged USB transaction errors for this unit on
endpoints `0x81` and `0x00`, then on `0x01` 127 ms later. The error reached the
control endpoint as well as both MIDI directions. MIDI stopped answering
and Core Audio could no longer start a new stream. The owner reported that the panel
remained responsive. The last Phaser window contained 750 measurements, mean 415,145 and
peak 437,782 cycles. The 2.389 s partial recording had signal on both channels and no
click or dropout flagged. It is excluded from completed trials. The trace cannot
distinguish a host, cable or device fault. There was no Keep during this trial.

After a cable reconnect, the unit did not enumerate again until the owner cycled power.
The stored set was empty at generation 104. Track 16 showed PHAS MISSING. Reselected
Default and confirmed the stock panel. Repeated Phaser on the same RAM image with one
continuous USB recording stream. Undo succeeded.

At 17:09 the link stopped answering after both Flanger takes, before the stock selections
and Undo could be checked. macOS again logged transaction errors on USB endpoint 0x81.
The last complete window had 750 measurements and a peak of 448,191 cycles. The audio
callback had reported no warning. The owner power-cycled on the same connection. The
stored set was still empty at generation 104. Restored Default on tracks 15 and 16 and
verified both stock panels against their pre-trial captures.

In a separate A02 reference the first window at PLAY had a 99.0% controller peak
with no packages. The recorder stopped on its early warning. On the repeat, started
steady readings 1.25 s after PLAY, keeping the boot peak. The SHARC peaked at 451,543
cycles (67.73%). The USB recording lasted 182.016 s with no stream warnings, clicks
or dropouts. The only zero run began at the start of the file, before playback.
The Mac sampled LOAD about every eight seconds instead of several times a second.
The load counter advanced by 360 half-second windows. This cannot isolate the cause
of the two previous failures.

## Playback on the owner's unit

This was a split session in USB Audio/MIDI mode. The controller changed after a USB
failure. The SHARC image matched byte for byte. The unit kept Fuzzbox, Mackity,
Phaser and Scat Johnson in generation 108. A02 used one Scat Johnson, two Phasers,
one Fuzzbox and four Mackitys. A03 used two of each. Both filled all eight insert
records. These scratch patterns are playback examples. The full worst-case pattern
specification and linked voices were not verified.

The readings below sample a half-second window about every eight seconds. Only the
windows after the initial reading contribute to mean and peak. The unit also holds
the highest measured block since boot, including time outside the take. The recorder
captured both channels throughout playback. Scans used the repository script in
roughly one-minute sections, 250 ms overlap, 125 ms onset grid. Zero and repeated
32-frame stereo runs were also checked.

| Build and take | Recorded | Sampled blocks | Mean / peak | Boot peak | Click flags / dropout flags |
| --- | ---: | ---: | --- | ---: | --- |
| FX20 A02 | 902.144 s | 78,750 | 68.37% / 74.78% | 504,646 | 960 / 0 |
| FX20 A03 | 902.229 s | 78,750 | 69.14% / 75.75% | 510,210 | 0 / 0 |

Neither completed take had a stream warning or an internal zero or repeated block.
A02 had 480 flags per channel in the first section. Its first detected onset was
395 samples after sound began. The subsequent onsets were at the same offsets as
the empty-set reference, alternating 5,984 and 6,016 samples. The scanner locks to
the first onset. This explains the regular flags but leaves the initial transient
unresolved. A03 needed one retry of the panel query before recording.

During both takes the Mac sent notes and CCs, muted and unmuted tracks and moved
filter, amp and FX controls. Track 8 alternated filter types and source machines.
Each return to the original selection was checked on the screen. After each take,
saved 023, loaded 024 (A04 track 16 showed MVRB MISSING as expected), then reloaded
023. After each return, all sixteen main FX page bodies on tracks 9–16 across A02
and A03 matched their own pre-save captures. This compares visible controls only.
No save to 024 was requested.

The first chain hit full scale in the right channel near A03 → A04 at 11.95 s.
After changing two A04 track levels, a repeat lost MIDI during A01, 6.4 s into the
recording. At 18:10 CET macOS again logged error `0xe00002ed` on endpoint 0x81.
After the owner's power cycle on the same connection the flashed `a048189e`
restored generation 108. All four hashes and all sixteen pre-save FX screens matched.
The first inventory read preceded DSP acknowledgement. The pending mask cleared.

Booted [FX21](2026-12-12-digitakt-ii-usb-effects.md#local-base-installation-rehearsal)
in RAM, boot CRC32 `9b024969`. The same four hashes returned. The chain again hit
full scale around 11.95 s. Restored tracks 1 and 2, then reduced the scratch pattern
volumes on A03 and A04 to 93 and 95 for the next run. The two clipped recordings
and the aborted USB take are excluded from the playback duration.

## Pattern transitions

The guarded rerun stopped after 244.992 s of recording. At 243.03 s into the
timed interval, the controller reported a 103.6% frame. The SHARC peaked at
487,338 cycles in that half-second window, with 508,829 as the highest since
boot. The [controller probe](../../sdk/machines/digitakt-ii/elekloader/base/load.c)
measures the frame handler against the average frame period. A late frame is
a timing failure even when the recorder reports no USB error. The Mac showed
the instrument on a hub during the repeat. The cause of the USB failures is open.

The 901.291 s diagnostic repeat kept recording with the timing warnings logged.
The controller check **failed**. Of 438 sampled half-second windows (one about
every 2.05 s), 32 exceeded the frame period. The sampled maximum was 104.9%.
The highest since boot reached 106.5%. The warnings fell near the changes to
A02 (17 windows) and A03 (15). The SHARC mean and peak in 328,500 measured
blocks were 60.36% and 76.52%. Its maximum since boot was 510,630 cycles.
The USB stream signalled no error.

Across 56 complete 16-second cycles, the first 125 ms of A02 had a stereo RMS
of about 0.031 on 16 entries and 0.342 on 40 entries. The following step was
about 0.343 in both groups. The timing samples are too sparse to attribute the
quiet first step to a late frame. The scan had 7,924 click flags and no dropout
flags. Of those flags, 7,699 fell at the same sample offset on the same channel
in at least three cycles. Repetition alone cannot establish that they are clean.
In complete cycles the runs of zeros and repeated blocks were confined to A01.

Discarded the temporary A01 trig and pattern level changes by reloading the saved
projects. Back on A02 with FX21, USB stopped responding during a track 8 filter
change. The 113.067 s capture reported no stream warnings. At 18:39 CET macOS
logged transaction errors on endpoint 0x81 again. After the owner cycled power
on the same connection, generation 108 returned. Verified OneShot and Multi-mode.
Stopped the next recording at 43.179 s for a requested intro replay. Rebooted
FX21 from RAM again and verified boot CRC32 and all four package identities.
Neither short recording counts toward the final segment.

## Final A02 and cold comparison

The final A02 retry omitted the periodic screen captures and machine swaps.
At 18:47 CET USB failed on endpoint 0x81 a fifth time. The 129.109 s file had no
stream warning, and the last LOAD window held 750 measurements with a peak of
502,462 cycles. The owner restarted on the same connection. The installed base
`a048189e` restored generation 108. The four package identities and all sixteen
main FX page bodies matched the second save. This is a cold recall of the previous
save. The final quarter-hour, final save and uninterrupted one-hour run remain open.

On the installed base with eight inserts, A01 → A02 → A03 produced controller
peaks of 103.8% and 103.7% with USB recording. The 6.656 s recording reached full
scale at 5.948 s. A01 → A02 alone showed 103.5% and reached full scale at 3.911 s.
Stopped both tests at the level warning. These runs used the saved pattern levels
with A01 silent. They cannot establish whether the same transients occur on stock.

## Comparing the transitions

On the installed base `a048189e`, two 23 s A01 → A02 → A03 runs without USB audio
recording returned 46 half-second windows each. With eight inserts on A02 and A03
the controller peaked at 100.1% and SHARC mean and peak were 62.82% and 77.71%.
With no packages the controller peaked at 101.1% and SHARC mean and peak were
57.80% and 67.57%. Each had one controller window above 100%. With recording,
A01 → A02 reached 103.5% with inserts and 102.7% without. The latter recording
stopped at 3.925 s with a peak of 0.6894. This is a Modwerk base in both cases.
One recorded change each cannot establish a difference in the first step.

On FX21 in the 56 complete cycles above, the first step of A02's **second**
pass was normal all 56 times (stereo RMS 0.3427 to 0.3429). The first 125 ms
of the 451 two-second periods in the separate FX20 A02 take also stayed above
0.34. An earlier 244.992 s chain take had five quiet entries in sixteen.
The two first-step waveforms in the FX21 chain correlate at 0.165, so a simple
gain change cannot explain the difference. Their second steps have similar
levels. A change of pattern and looping a pattern need separate checks.

After the comparisons, restored the stock FX panels on 023, including sample
rate reduction and routing values that selecting Default had changed. All sixteen
main FX page bodies on A02 and A03 matched the saved reference. SAVE PROJECT
returned OK on 023. Removing the four checked packages with Keep returned
the empty inventory at generation 112. No writes to 024 in this comparison.

### Aligning the quiet hits with the controller windows

Rechecked the 901.291 s FX21 take against the first 5,984 stereo frames
of each A02 entry, ending at the next trigger. The 16 quiet entries form one
repeatable waveform. Their first signal above four PCM counts starts 33
frames after the usual onset. Subtracting their median waveform from the
median of the 40 full-level entries gives a normalized dot product of
0.995 with the median second pass. The earlier 244.992 s take had the
same two shapes in its 15 entries with complete repeats. The FX19 case
below was silent for the full 5,984 frames.

Each 16 s cycle spans 32 controller windows of 750 audio blocks each.
Grouping the recorded LOAD replies by window number modulo 32 puts the
17 sampled overruns near A02 in one position. The host timestamps place
all 17 in separate cycles, between 3.70 and 4.17 s into the cycle.
The other 39 entries have no reading for that position.

| A02 entry | Paired windows | Controller peak | Mean DSP cycles per block in each window |
| --- | ---: | ---: | ---: |
| Quiet | 4 | 103.9–104.9% | 404,174–406,768 |
| Full level | 13 | 102.5–103.8% | 424,357–426,947 |

All 17 windows exceeded one controller frame. The four highest peaks
coincided with the quiet entries, when the sound chip did less work on
average. This small, retrospective comparison cannot tell which event
came first. On the next run, record the window counter and audio at
every A01 → A02 change, including the first pass, before changing any
effect cost. Keep a second pass for comparison.

## Isolating a missing step on FX19

The owner's 023 on the same connection reported FX19, CRC32 `3002b8c3`, 118644
bytes, from flash. Generation 116 held Midiverb, Scat Johnson, VCA160 and Air
Chorus. All four IDs, enabled flags and reported hash prefixes matched. This
differs from the earlier eight-insert test. A01 was silent. The host started
recording before PLAY. Times below are elapsed recording times including STOP.

| Order | Queries during playback | Take | A02 entries with missing first hit |
| --- | --- | ---: | ---: |
| A01, A02 | None | partial, 34.7 s | 0 of 9 |
| A01, A02 | LOAD | 47.872 s | 0 of 12 |
| A01, A02 | LOAD and a MIDI note during A01 | 47.872 s | 0 of 12 |
| A01 twice, A02 twice | LOAD | 95.744 s | 1 of 12 |
| A01 twice, A02 twice | None | 63.744 s | 0 of 8 |

The first take ended when the host script timed out after 35 seconds without a
query. STOP worked over MIDI. The completed recordings reported no stream
warnings. The controller exceeded one frame period in each of the 24 sampled
single-pass changes, even with full-level hits. During the two-pass run with
LOAD the first change peaked at 105.0%. The first 5,984 stereo samples were
zero relative to the other entries. Audio resumed on the next step. Align each
entry to the repeated pattern grid, since aligning to the first audible sample
of the whole recording hides this failure. The evidence cannot establish whether
the first note was missed by the sequencer, rendered silently or lost later.

The last check returned the original A04 track 5 panel and generation 116.
No project or module write. The host still saw the unit on the same hub.
No USB failure on these short takes. The controller's insert refresh loop had
been walking 96 positions when no insert was active. The new
[host trace](../../sdk/tests/test_dt2_refresh.py) compares 65,536 frames including
empty and loaded kits against the previous mailbox output.

To compare the entries, record just before PLAY at 120 BPM with two passes
of each two-second pattern. Use a quiet A01 and an A02 with a loud first hit.
Run `python3 scripts/digitakt-ii-transitions.py take.wav` for the pair or add
`--patterns 4` for A01 through A04. This compares the RMS of each first step
with the same step one pattern later. It flags changes over 6 dB down. It
found 1 of 12 on FX19 and 16 of 56 on FX21. The offset is measured once from
the first strong transient across entries. A missing or unstable timing
reference stops the comparison. The last half-second of A01 before each
expected change must stay below 0.05 stereo RMS. This catches a loop that
stays on A02 even while the USB recorder continues normally.

If all entries are silent, add `--reference good.wav` using an earlier
recording of the same chain with a clear first hit. The tool matches the
repeat waveform instead of anchoring to the missing entry. Each repeat
must score at least 0.95 by normalized dot product and beat any match
more than 32 frames away by at least 0.10. The inferred offsets must
agree within 32 frames across the take. Unmatched, quiet or ambiguous
repeats stop the comparison.

Replaying nine existing captures with a separate reference for each
chain preserved the classification of all 136 entries, including 22
quiet ones. One short take shifted by five frames, changing its measured
difference by less than 0.004 dB. The stalled chain still failed the quiet
A01 check. [Synthetic recordings](../../sdk/tests/test_dt2_transitions.py)
also exercise fully silent entries and a drifting grid.

### A03 can change sound at nearly the same level

On the earlier FX21 recordings of 023, the first A03 hit sometimes had a
different waveform from the one two seconds later. The level changed by
less than 0.7 dB in every pair. Checking only for a quiet hit misses this.

| FX21 chain | A03 pairs | Different waveform | Similar waveform |
| --- | ---: | ---: | ---: |
| 244.992 s | 15 | 6 | 9 |
| 901.291 s | 56 | 27 | 29 |

To repeat on the same four-pattern fixture, run
`python3 scripts/digitakt-ii-transitions.py take.wav --patterns 4 --check-a03`.
Use the A02 timing grid. Compare both channels together over the first
5,984 frames of A03, ending at the next trigger. The normalized dot product
was −0.028 to −0.023 for the different hits and 0.987 to 0.990 for the others.
The tool flags silent hits and scores below 0.90 for listening. An incomplete
pair or repeat below 0.02 stereo RMS stops this comparison. The
[synthetic tests](../../sdk/tests/test_dt2_a03.py) include a displaced hit
and a changed waveform at the same level.

In the longer chain, 15 sampled controller overruns coincided with the A03
change. Nine were on entries with the different waveform and six were on
similar entries. The peaks overlapped. These results identify a repeatable
difference on FX21. They do not identify its cause. Compare stock and the
final build with the same project and both passes. Varying samples, effects
and live controls can also change the result. Use fixed settings for this
comparison.

## Short comparison on FX32

Controller package `b47ced26`, image SHA-256
`903effabad52550b46a5c29730270cfd41a6e3697a5786b011ddba5dbbd3674d`.
The site builder produced the same file. The SDK procedure ran 1,130 cases
with 84 skips in 178 jobs. Paired boot reported zero missed audio blocks.
A Midiverb trial matched the payload in its sound-chip slot and Undo left
the simulated inventory empty. The physical unit booted from RAM with
CRC32 `b0a70b54`, controller `7321cdfc` over 150,632 bytes. Its sound-chip
image matched FX19 byte for byte. The original controller remained in flash.

Same unit, project 023 and hub, with the same four packages restored.
A04 track 5 showed MV1 program 27 before and after the restart.
Each take ended with STOP, a check of generation 116, all four reported
hash prefixes and flags, and a matching A04 track 5 FX panel body.
No project or module write. No stream warnings or USB loss on these takes.

| Order | Queries | Take | A02 quiet entries | Controller peak FX19 → FX32 | FX32 DSP peak |
| --- | --- | ---: | ---: | ---: | ---: |
| A01 twice, A02 twice | LOAD | 95.829 s | 0 / 12 | 105.0% → 98.6% | 66.82% |
| A01, A02 | LOAD | 47.787 s | 0 / 12 | 103.3% → 98.9% | 67.71% |
| A01 twice, A02 twice | None | 63.744 s | 0 / 8 | — | — |

The first 125 ms of the first change in the two-pass comparison went from
28.79 dB below the repeat to 0.04 dB below. Across both metered runs, 24
of 24 changes had crossed the controller frame period on FX19. None did on
FX32. Median controller load during steady A02 playback in the two-pass
take fell from 59.3% to 55.7%. The sound-chip mean there stayed near 62%.
191 and 95 windows returned 750 DSP measurements each. The highest block
left 215,297 cycles. This is a short comparison after a restart. It cannot
establish the cause of the dropped first note or the USB failures. Repeat
the full chain with eight inserts and compare to stock before release.

The regular stereo click scan with a 0.125 s grid flagged transients in
both builds. In table order it counted 2,225 → 2,215, 1,616 → 1,602 and
1,461 → 1,461 across both channels, with zero dropout flags in all six
files. For each pair, trim to the same grid origin and compare whole stereo
frames before STOP. The 47 s and 63 s overlaps were bit-identical. In the
95 s overlap exactly 5,983 frames differed, all between 4.000 s and 4.125 s,
the hit absent on FX19. The flags after A02 returns to A01 appear in both
builds. This does not establish that the recordings sound clean against stock.

## USB comparison on FX33 and FX19

On FX33 (`561b94c0`), generation 116, the first recording stopped at
7.595 s during an A01 twice, A02 twice chain. The first entry was 0.034 dB
below its repeat. The controller peak reached 100.3%. The link reported two
dropped replies, then recovered on the same connection. While the test was
idle the Mac received duplicate status replies with the same sequence and
command. The unit counted eight additional requests in five seconds.

In the next take the recorder made no meter requests during playback.
Other status replies were present at first. The four complete changes at
4, 12, 20 and 28 s had the same first-step RMS as the repeat. A01's quiet
section did not return after 32 s. From 28.290 s to the end of the 156.416 s
recording, the waveform matched itself exactly every quarter second. No
stream warning. Remote STOP was unconfirmed. The owner reported STOP
worked on the panel. macOS logged USB transaction errors on 0x81 at
20:15:23 CET, after recording ended. Their timing cannot explain when
or why the pattern stopped changing.

After the owner restarted the unit, installed FX19 (`3002b8c3`) restored
generation 116, including the same four package hash prefixes and flags.
One status reader was still active. The panel was on A01 track 16. The
following runs read the pattern number at 2 s and 6 s of every 16 s, plus
the controller and DSP peaks since boot. The recorder used 48 kHz stereo.
No changes to saved kits, packages or projects.

After the two FX19 runs, FX33 booted from RAM with the same four packages
and the same A01 track 16 screen. Each run lasted 96 seconds and played
A01 twice, A02 twice. Peaks are cumulative since each boot.

| Controller | Mac recording | Controller peak | DSP peak cycles / 666,667 | Pattern checks | Dropped replies |
| --- | --- | ---: | ---: | ---: | ---: |
| FX19 | Closed | 98.9% | 451,391 | 12 / 12 | 0 |
| FX19 | Stereo | 102.5% | 451,785 | 12 / 12 | 0 |
| FX33 | Closed | 93.3% | 451,520 | 12 / 12 | 0 |
| FX33 | Stereo | 98.9% | 451,520 | 12 / 12 | 0 |

All four runs returned to A01 with the original inventory, hash prefixes,
flags and generation. Each counted 73 additional requests. The recordings
lasted 96.341 and 96.427 seconds with no reported stream errors. On both,
all 12 first hits matched the RMS of their repeats. The first 95 seconds
aligned to the same grid matched sample for sample in both channels.
The untrimmed click scans flagged 2,162 and 2,172 events and no dropouts.
This pair did not reproduce either the missing hit or the USB failure.
The short runs do not establish endurance or a stock comparison.

## Midiverb program sweep

Ran the [SHARC simulation](../../sdk/digitakt-ii/midiverb/tests/sel_vectors.py) with
`--limit 175000 --jobs 3`, L2 placement, 1,024 blocks per program and 240 switches.
Every output hash matched the host renderer, including all 225 unpacked programs.
Simulation cycles are separate from the unit's LOAD counter. The peak is the highest
observed call in this sweep, not a bound for every input.

| Stimulus | Mean cycles | Highest | Where |
| --- | ---: | ---: | --- |
| Level and mix at 127 | 82,015.0 | 132,565 | zero-based index 78 |
| Level and mix moving each block | 89,381.7 | 141,352 | zero-based index 78 |
| Program changes across banks | 51,263.7 | 136,605 | switch 240 |

## One hour of samples on the host

These are accelerated C renders at 48 kHz, with 5,400,000 blocks of 32 frames per
instance, compiled at `-O2 -ffp-contract=off` with AddressSanitizer and UndefinedBehaviorSanitizer.
They exercise state and isolation. They do not measure SHARC costs or replace real-time
playback, USB recording or power-on recall.

| Engine | Test | Result |
| --- | --- | --- |
| Midiverb | [Instance test](../../sdk/digitakt-ii/midiverb/tests/instances.c) with `INSTANCE_BLOCKS=5400000` and `FX_MIDIVERB_TEST_KILL_SLOT=14`. Two independent renders, then the same two interleaved, with bank switches, level changes and a tail kill. | Both interleaved output hashes matched their isolated runs. The two tracks differed. No sanitizer errors. |
| Scat Johnson | Local driver using the [track ring layout](../../sdk/digitakt-ii/scat-johnson/tests/track_rings.c). Eight interleaved instances, alternating active and silent. Tempo changed every 30 seconds among 120, 300, 30 and 138 BPM. Track speed switched between 1× and 2×, with moving controls. | Every ring lookup matched its assigned address. Only the four driven tracks changed their audio. All output stayed within ±1. No sanitizer errors. |

## Two Midiverbs on the host

The [controller test](../../sdk/tests/dt2_fx_voices_host.c) tried all 342 ordered
pairs of distinct inserts and sends with 128 sets of control values each.
Across 43,776 cases, both assignments and independent settings returned after
the package disappeared, another effect changed and the kit was saved.
Clearing one absent instance left the other intact. With the first control
set, all 5,814 attempts to add a third instance were refused.

The test supplies synthetic half-second peaks. After recall the higher slot
stayed bypassed until the first had enough consecutive playback measurements.
A gap restarted the count. At the second selection a recent peak of 458,271
cycles blocked the extra voice, while 458,270 allowed it once the higher
reading expired. Two consecutive full-block peaks triggered a bypass.
These are checks of the guard and saved kit data. They do not measure DSP cost,
audio continuity or reboot persistence.

## Simulating the load ladder

A local test placed the same loop in simulated L1 and L2, before the insert
dispatcher with a NOP in place of displaced stock code. At each placement
a control used the same loop with two iterations. Each step added 120,000 to
320,000 NOPs in increments of 40,000. Five track masks covered no inserts,
either end track alone, alternating tracks and all sixteen. All 60 comparisons
preserved the saved loop counter, visible arithmetic and address registers,
MODE1, the dispatcher data page and 1,024 audio words against the control.
The test effect halved just the selected tracks.

The instruction deltas matched at both placements. Selache counted one extra
cycle per NOP at L1 and 5.375 at L2 with its uncached fetch model. The same
200,000 extra instructions therefore cost 200,000 or 1,075,000 simulated
cycles. No placement or cache behavior was verified on the instrument.
No load image was built or run on it.

After correcting the assembler's universal register encodings for LCNTR,
USTAT1 and USTAT2 at `bddcb186e`, the rebuilt [0.3.0 base and OS image](2026-12-12-digitakt-ii-isolated-usb.md)
and all 14 effect packages still matched the recorded hashes.

## Package SHA-256

| Module | Digest |
| --- | --- |
| fuzzbox | `d9128d716a35008d0f980c3e7ff0bb1a6c6517acd96cbf580c9d13d1d16706b0` |
| mackity | `e2f998851e0e4822eec09230e63ef0b215e6ff7fad28d09d718119158bbec29e` |
| phaser | `a131c2553f376fb34ce22a37d0a92239e5ba22a893a9eed24c6c5f78f98f94eb` |
| flanger | `8bac6d73851da4ec7a0326d6592137e2879dbf9b4f524d576b192fc18a2ee1fb` |
| transient | `b06f5fd378f171bda6a95dbf2cd0a2d976f1f276fd5a891bfd462fc5014e391f` |
| vca160 | `4e9fc4b98cfd1b8bb16c0cf64e11e49640b64d16e71f013e8a2bf30bc1caa858` |
| fet76 | `9294c91cf205513f865097c5fa90a4221459663a75cf79f4beaf4fee8763a340` |
| resonator | `52509536f0194dc306a6544bcaa524f4c8953d56ec4832db67ac9a8eee7c9f8f` |
| tuned-comb | `df9d7ea4e8b2611af01d7e7f7aef87bb3359993feecbeadcfd678422ba183a63` |
| vibrato | `c32e1f4dc005f49cf233ffcbfd711509108b29459f7ddac5c543ed82754e77fc` |
| lofi2 | `349d5b4d6e5a041739d4789a1c4c0b41b8d73d1048e2aef42a4af004e21fde27` |
| airwindows-chorus | `d768b3f75801582a0e3cdabc37df0764d557f8de2008e8540ec05dc848fbc816` |
| midiverb | `6f5b1be4c5c3af47d3e3ab120134380eba2dd992f9cce768986260240a27832e` |
| scat-johnson | `e9a05f0b120a277ddfe5b8cf2b14f0409f15d48d72eaa4d9925d23fba87dfa8e` |
