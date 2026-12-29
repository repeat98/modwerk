# Beat Scope 0.1.0-experimental

## Optimized draft, 29 December 2026

Native revision `dfa41e2b4a898d9da8af7c8613c49f4fdfdbcd8b`.
The unique link label beat_scope replaces unit, which Déjà Vu uses.
Rebuilding produced the identical bytes as 3a50c2321.
Private package SHA-256 `2773f730c54edc1722725873af6049b6fd77c4774c8a2bc7aad00f0f2fa4536c`.
4,552 bytes including 3,772 bytes of code and data, no BSS, 116 relocations,
four shared callbacks and no stock patches. The generator flags with
-fstack-usage report 52 bytes for beat_frame, 48 for edge, 16 for
capture and 96 for beat_draw, excluding callees. See [the full inventory](evidence/memory.md) for
nested calls, the pool descriptor and the separate draw budget.

The price and MIDI procedure started from 2900b5da5 with local changes.
The measured file was called next.mwrm. Only the filename-derived ID
was normalized to beat-scope when importing the price. Compared the
original file, the later CF qualification file and a fresh module:dev
build from the committed native source byte for byte. All three share
the SHA-256 above. The original procedure still records a dirty tree.
Repeated the procedure from a clean checkout of dfa41e2b4. The
published price evidence uses that second run with beat-scope.mwrm.

### Clean resource run

MKII, 1.40C. The shipping-base test used image
`acdc9d41e00508b348de47249cc3a27ec1b96519143e606ec22dfa522cd9e952`.
The automated run used development image
`60c9b0f0ac4a8747fb55aa91b27ed78287264819c47903b5ac667bbce16801a6`.
Both received the same USB module identified above.

Run test:procedure on the isolated twin with H02 Part 1 stopped and
clean. Use --pick-pattern 2 --measure-pattern 1 --soak-programs 112-115
--soak-pc-channel 11 --soak-auto-channel 11. The separate emulator
comparison below replaces the optional rehearsal for this run.
The procedure saved the identical clean test Part once for RELOAD.
Scripted checks, 2400 MIDI actions over 122 seconds including
722 pattern changes, pricing and restoration passed.
H02 without trigs, playing, panel closed, 3 × 8 seconds per
condition. Mean frame share was 22.3% without the module and
22.3% with it. This figure covers the closed hook only.
All twelve Part switches passed. During the soak the first one-second
poll reported 141 USB refusals and the last 7341. The soak reported
no failure. Verified the four working and saved Part digests and audio
trig masks on the first four patterns of A and H before leaving the
twin. Returned stopped to A01, T2. After the RAM boot the base and
whole-set identities, twelve inventory entries, handles and occupied
slots agreed with the fresh preflight, including Duck on T2 FX2.

### Shipping base, 29 December 2026

On MKII 1.40C, shipping base 027aa40c, checked that Scope was free
to remove. Ran a single 15-second device test-set with two changes,
removing Scope and adding Beat Scope in RAM. The other eleven modules
remained loaded. All 15 polls reported active, with no USB refusals.
No crash, stall, freeze or skipped track was logged. Automatic rollback
returned the exact base and set identities, saved and live counts of
12, inventory, handles and in-use slots including Duck on T2 FX2.
No card write. Stopped transport throughout. This exercises admission
and rollback on the shipping base. The display, load and musical
checks below ran on the development twin.

### Whole-project emulator comparison

Adapted ot_emu f7d7290, development twin 9c07f49a, MKII, DSP and
frame interrupts enabled. The same scratch project used synthetic
44.1 kHz stereo tones at 440 and 660 Hz. Injected the relocated module
into the emulator's live slot, UI dispatch bits and frame event row at
one second. No simulated package admission. PLAY at 1.8 s. The panel
sequence alone left the window closed. For the open measurement set
ui.open at 2.6 s and checked the final state. This exercises the
renderer separately from the shortcut tested on the unit.

From 3 s, send one three-byte message per ms for 12 seconds. Alternate
note-on (48, velocity 80), CC1 and matching note-off. Advance channel
1–8 after each triplet. Add F8 every 10 ms, FC at 7.999 s and FA at
8.750 s. Count completed interrupts between first and last MIDI handler.
Use the first wrapper hit before each epilogue, ignoring repeated
entry hits. See evidence/performance.json for the time conversion.

| Setup | Longest interrupt (model µs) | Idle (model %) |
| --- | ---: | ---: |
| Twin alone | 122.826 | 64.924 |
| Beat Scope closed | 122.900 | 69.318 |
| Beat Scope open | 124.951 | 67.52 |

The open run reached beat_frame 33072 times and beat_draw 817 times.
All 128 column validity bits were set at the end. There were 4000
hits each at note-on, CC and note-off plus 1200 at MIDI clock.
The idle estimate includes scheduling variation. The closed run alone
differs from the baseline by over four points. Use the paired MKII
measurements below for practical load. No hardware dropout conclusion
follows from emulator timing.

### What the earlier 98.5% meant

The earlier guard reported a single maximum across 11,276 audio frames.
The mean interrupt share over that window was 31.4%. It included stopped
time and PLAY. To isolate the cost, the agent used a single MKII running
OS 1.40C, development base `9c07f49a84d45532`, with no modules, then with
one timed RAM package at a time. No other modules or effects were loaded
by the test. A01 has a regular kick on T5. A03 has trigs on all eight
tracks for each of the first 16 steps. Neither pattern was edited.

Three starts per condition. Select T5 on A01 or T8 on A03. For module
runs open DOWN + TEMPO, default TRACK, 1/4, 0 dB. Reset late and guard.
Press PLAY, wait 550 ms and read late and guard. Wait 1,350 ms and read
stats, late and guard. Take one LCD capture on the first repetition.
Press STOP, wait 350 ms and read late and guard again. The mean is the
average interrupt share of the three middle windows. Peak covers all
three phases. CPU averages three meter samples and is indicative only.

| Scene | Package | Mean interrupt | Peak frame | CPU |
| --- | --- | ---: | ---: | ---: |
| A01 | Base only | 29.37% | 79.5% | 45.7% |
| A01 | Earlier 53f0c6ab | 31.57% | 73.8% | 55.2% |
| A01 | Current 2773f730 | 31.30% | 76.3% | 54.0% |
| A03 | Base only | 42.07% | 98.0% | 70.7% |
| A03 | Earlier 53f0c6ab | 45.63% | 99.0% | 73.6% |
| A03 | Current 2773f730 | 45.00% | 97.2% | 73.7% |

The busy pattern alone comes close to the deadline. The new capture
reduced the added mean interrupt time on A03 from 3.56 to 2.93 points.
Individual peaks varied. Neither a guaranteed peak reduction nor a
reduction in total CPU on A03 follows from these readings. The T8 trace
was nearly flat. Repeat with a strong signal before generalizing.
No waits or skips were observed in the sampled windows. The intermediate
build c85dd9a4 reached 99.7% on A03 and averaged 45.47% in playback.

### Signal and display checks

The capture reads the high signed halfwords of all 16 stereo pairs.
It averages only the extrema, skips unchanged peak writes and reuses
the scale for unchanged step spans. The display fills vertical spans
a byte at a time. Compared with 2900b5da5, a local replay of 262,144
generated blocks yielded identical peak snapshots and LCD bytes at
4,096 checkpoints. Host checks include signed extremes at every sample,
odd sums, clearing a repeated column and all 1,431 inclusive line spans.
AddressSanitizer and UndefinedBehaviorSanitizer passed.
On the MKII the agent checked the T5 kick, MAIN, gain, offset, FREE,
resync and a one-bar view. See [current captures](media/capture.json).

### Scripted checks on 2773f730

The same test:procedure settings as the previous package below,
with the optimized package and H02 labelled playing during pricing.
Self-test, all 12 Part changes and 2,400 MIDI actions over 122 seconds
including 694 pattern changes passed. The test reloaded the clean
H02 Part and restored mutes. The four working and saved Part digests
and first four patterns' audio trig masks in H matched. USB refusals
increased during polling. No crash, skipped track or stall was logged.
Three eight-second readings per condition on empty H02 averaged 22.3%
in the frame interrupt both without the module and with it closed.
The measured CPU difference rounded to zero. The rebuilt package
matched byte for byte. No emulator was used. The separate installation run is below.

### Developer trial and return

The developer tested 2773f730 in a separate 120-second RAM trial
starting on A01 with T5 selected. They reported stable timing and
no audible clicks. This was a listening check. Live tempo and swing tests and MKI
coverage remain open. No permanent changes to the installed set.
After rollback, the four working and saved Part digests in A and the
first four audio trig masks per track matched their initial values.
The sequencer was stopped. Returned to A01, T2 and RAM-booted the
original base. Base and set identities, 12 live modules and slot usage
matched the readings taken before the test.

### Release test with card writes, 29 December 2026

Agent run on the same MKII, 1.40C, development base `9c07f49a84d45532`,
package `2773f730` above. The original 12 packages were recovered from a
local backup and verified against the device's whole-set digest before
writing. Scope was absent on the test base.

Ran `npm run device:qualify -- --writes-ok --soak 60 --testing-entry run.md beat-scope.mwrm`
on H02, Part 1, with the owner's explicit permission. Install and removal
both returned saved status 7. The card and live counts went from one to
zero. All 12 Part switches passed, including a separate queued change
to A01 and back. The initial playback meter read 33.2% CPU with core
peaks of 33.9% and 42.9%. The highest core peak during the 60-second
soak was 48.3%. No failures reported. Beat Scope has no FX placement.
This checks the lifecycle with the panel closed. It does not test
cold boot with Beat Scope installed or deliberate crash recovery.

### Digital output comparison

A separate timed USB trial paired the same Beat Scope package with
USB Audio 0.4.3-experimental (`3c3c996d`). Both were confirmed live.
No USB Audio installation was saved. Recorded A01 at 120 BPM with
T5 cued, 44.1 kHz, 20 channels, 32-bit PCM. Checked MAIN and CUE
using `python3 scripts/octatrack-clicks.py TAKE.wav --channels 16,17,18,19 --grid 0.5 --expect SECONDS`.
The grid excludes expected kick onsets. Counts below are per channel.

| Signal | Overlay | Seconds | MAIN flags | CUE flags | Dropouts |
| --- | --- | ---: | ---: | ---: | ---: |
| Mix | Closed | 8 | 4 | 0 | 0 |
| Mix | MAIN | 8 | 4 | 0 | 0 |
| T2 muted | Closed | 10 | 0 | 0 | 0 |
| T2 muted | TRACK | 10 | 0 | 0 | 0 |

All four recordings carried signal throughout. MAIN flags repeated at
two-second intervals with the overlay closed and open, disappearing
when T2 was muted. No additional event was isolated to the overlay.
Neither stereo pair contained simultaneous zero samples or adjacent
identical blocks of 16–64 stereo frames. The longest DSP frame gaps
during the takes were 399, 389, 391 and 391 µs in table order.
These short musical takes do not cover every signal or load.

### Recovery after the release test

The timed companion trial rolled back to zero modules. Cue and mute
bits returned to zero, with A01, T2 selected and playback stopped.
All working and saved Part digests in A and H and the audio trig masks
of their first four patterns matched the starting values.

The original base initially loaded zero modules, as expected after
the two card writes. Reinstalled the 12 exact packages together.
The card confirmed the save. On a further RAM boot for verification
the Mac no longer saw the device after the 60-second timeout, while
the developer reported a normal display. This matches the symptom
in OCTATRACK_HARDWARE_TRAPS.md on RAM boots without USB. Beat Scope
and USB Audio were both absent. The developer power-cycled the unit.
USB returned on the original base. The restored card status was 1,
12 in the set and 12 live. The base and whole-set identities, inventory,
handles and slot assignments all matched the initial readings.
The power cycle tested the restored set, not the Beat Scope package.

## Previous package, 29 December 2026

Native revision `3237bdede645be38e0f2766d4bd131860de79c44`.
Private package SHA-256 `53f0c6abd494b4421f80c12b7c6c014487addd1124393808a1a26b204a543222`.
Two offline builds produced the same bytes. The package is 4,404 bytes
including 3,620 bytes of code and data, no BSS, 117 relocations, four
shared callbacks and zero stock patch sites. These sizes do not measure
total memory consumption on the device.

**Agent tested on a unit**, Octatrack MKII, OS 1.40C, development
base `9c07f49a84d45532`. Timed RAM trials only, Beat Scope alone.
No emulator, owner acceptance or persistent install result is claimed.

Run from the repository root with Node 24 and the Modwerk build tools.
Keep the package outside the checkout.

```sh
python3 sdk/drafts/beat-scope/verify.py
python3 sdk/drafts/beat-scope/generate.py --check
npm run module:dev -- beat-scope --build-only --out /tmp/beat-scope.mwrm
npm run test:procedure -- beat-scope --package /tmp/beat-scope.mwrm --no-unit --no-emulator
```

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| DOWN held, released or absent | Capturing normal tempo presses | Host key events including LEFT | Pass |
| Track timing and wrap | Drift at seven speeds and odd lengths | Synthetic clock crossing 32-bit wrap | Pass |
| Short master length | Wrong last step or swing mask | Different local and master speeds, finite and infinite master | Pass |
| Switch during a step | Earlier source peaks could reappear | Switch to MAIN and back after column zero | Pass |
| A and C | Rapid turns, reversal and partial steps | Host event sequences | Pass |
| Mono peaks, clipping, labels | Display overflow or sign errors | All 73 gains and 128 offsets, UBSan | Pass |
| Source switching | Stale peaks after a change | T5 TRACK, MAIN, T2 and a track change | Distinct traces, no previous source visible after a sweep |
| Beat alignment | Drift or restart offset | Repeated T5 kick at 120 BPM on A01, STOP and PLAY | Stable by eye at 1/4, four peaks per bar. No sample-level claim |
| Other inputs | Missing audio | T1, T8, empty H02 and busy A03 | Flat on H02, small T8 trace on A03. Repeat with known signals on T1 and T8 |
| Panel | Intercepting stock controls | TEMPO alone, DOWN + TEMPO, NO, reopen and TEMPO to close | Passed. Menus, modifiers, Tuner and dialog conflicts not covered |
| Controls | Lost steps or clipped header | A at ±36 and ±6 dB, B at −64, −8 and +63, all eight C positions, both D positions, E and F | Passed. STOP held the synced trace. FREE continued while stopped |
| Load | Frame overrun | Play A01 and briefly A03 | No waits or skips observed. Busy peak 98.5%, limited margin |
| Audio continuity | Clicks, dropouts | No active USB audio endpoint. A combined test would retain a cost table in battery RAM | Not run. Needs sustained MAIN and CUE signals |
| Project and set | Persistence and recovery | RAM only | No install, removal, project reload, power cycle, full pool or combined set test |

### Scripted and manual trials

Draft doctor, UI claims, cycle scan, ColdFire object guard and the C suite
passed. There is one global monitor with no FX slots or DSP instances.
The gallery now shows the optimized build.

Ran `npm run test:procedure -- beat-scope` with the package above,
`--no-emulator --soak-programs 112-115 --soak-pc-channel 11
--soak-auto-channel 11 --pick-pattern 2 --measure-pattern 1` on H02.
Preflight, self-test, 12/12 Part switches, rollback and restoration passed.
The MIDI soak (seed 1293140518) passed 2,400 actions in 122 seconds
including 722 pattern changes. The Part and mute checks passed afterwards.
USB refusal counters rose during polling. No cause established.

| Scene | Mean CPU | Mean frame interrupt | Peak frame |
| --- | ---: | ---: | ---: |
| H02 without module | 35.9% | 22.3% | 32.1% |
| H02 loaded, closed | 36.1% | 22.4% | 32.3% |
| A01 loaded, closed | 45.91% | 29.87% | 71.1% |
| A01 MAIN open | 50.06% | 31.70% | 71.6% |

H02 had no audio trigs. The scene label describes the stopped start.
device:price played three eight-second readings per condition.
For A01, ten stats and guard readings per state about a second apart,
T5 selected, MAIN at +6 dB and 1/4. The open window added 4.15 CPU
percentage points in this comparison. The A03 peak above includes PLAY
and opening on T8. No matching closed baseline was taken there.

ColdFire object inspection with the generator flags and -fstack-usage
found 594 bytes of mutable data (512 peak data, 16 column mask,
46 grid, 20 controls). The frame and draw functions report 72 and 88
bytes of bounded local stack respectively. These exclude callees.
Exact total memory and worst-case cycle evidence remain outstanding.
Also outstanding are MKI, live tempo, speed and swing changes, listening
and the developer's own test of this package.

### Return to the starting set

The 240-second trial expired with the overlay open. The normal track
page returned, the test inventory cleared and no crash, freeze, stall
or skipped track was logged. Reloaded only the clean H02 test Part.
All four working and saved Part digests in each of A and H matched the
starting readings, including the pre-existing working edit on A.
The audio trig masks on patterns 1–4 in both banks also matched.
Returned to A02, T2, stopped. RAM-booted the original base
`027aa40c9bd6153f`. Base and set identities, all 12 live inventory
entries and slot use matched the original readings. No card set writes.

## Earlier track-only prototype, 29 December 2026

Draft based on 70c01ff2b076. USB package SHA-256
`c232d518f8d613aa170b4084f545458e6d0dd14e237e55e5652ca8cdae48c3ca`.
2,904 bytes of code and data, four hooks, zero stock-code sites.

- Host checks passed with python3 verify.py, including all seven speed
  settings, note windows, a seven-step loop, clock wrap, swing, transport
  restart, extrema, encoder limits and framebuffer bounds.
- Draft doctor, compatibility and test:procedure --no-unit passed their
  software steps. The build used modwerk-source-tools and m68k_codegen.
  Run python3 generate.py --check inside that image to check unit.s.
- Physical USB test on the 1.40C development twin 9c07f49a84d45532.
  A03 Part 1 differed from saved at entry. Left it intact. Selected
  P02 with four clean Parts and empty trig masks. Preflight passed there.
  First timed load stopped early because the control sender queued behind
  the test. Repeated with a queue hold for 75 seconds.
- Verified Beat Scope b421ace5 in inventory. LEFT + TEMPO opened, NO
  closed and TEMPO alone showed the native tempo window. Captured all
  eight C positions, A at 1×, 4× and 16×, B at −8 and zero, T1 and T8,
  PLAY, STOP and restart. T1 manually triggered via TRIG9 showed audio
  at 1/4 and 1/16. See evidence/track-only/capture.json.
- Observed frame maxima up to 56%, zero waits or skipped tracks in
  sampled windows. USB refusal counter rose from 6 to 18 during the
  second run. Cause unverified. No crash, freeze or stall logged.
  device:price on empty P02 with the overlay closed reported +0.2
  frame and +0.3 CPU percentage points. Indicative only. A manual guard
  read during pricing may have shortened a measurement window.
- Timed loads rolled back. All four Part digests on P and the original
  A03 Part digests matched their starting values. Restored A03, T2,
  stopped, then RAM-booted 369c74e1b37b6c3e. Card set 1, all 11 modules
  live. Inventory order changed, IDs, names, handles and layouts matched.

## Outstanding at the time of the prototype

No dedicated test bank for the full scripted unit run, MIDI soak or
dropout capture. No project edits or card installs. Check repeated
sequenced transients against the beat, live speed and tempo changes,
swing, pattern changes, busy projects and both hardware revisions before
release. No developer listening or power-cycle acceptance reported.

## Developer trials, 29 December 2026

On the installed 369c74e1 base the developer reported the track-only
build worked well. Ended the timed test at 374 seconds by agreement.
The original 11 modules matched after rollback.

MAIN prototype SHA-256
`08f1eb01a619cd819d5bc9704a2a6fc45d82ea0e9657e0d82eccef3235a72cc3`.
Host source selection, capture reset, software procedure and five-second
USB smoke test passed. The developer confirmed switching works and reported
the missing TRACK caption when returning from MAIN. Screenshots in media/
are of the original track-only build. They predate the source selector.

## Source caption

MAIN prototype rolled back after 337 seconds. Restored all 11 modules.
Caption build SHA-256
`9ea57d39be40217c4cc1297e2ca8c1f3ad4110d6fdb1493c3bd8af61b4dbf003`.
Host checks passed for TRACK / MAIN / TRACK switching, pixel bounds
and source labels. Verified the header at 64x, −64 and 1/16 locally.
Software procedure and three-second USB smoke test passed.
During the manual trial the developer reported that A and C were too
sensitive. No explicit confirmation of the captions yet.

## Encoder response

Caption and encoder trials each completed 120 seconds and restored the
11-module inventory. No crash, stall, freeze or skipped track logged.
Three-count build SHA-256
`b9516bd3f0d0f572b772d6e685c94f35f92c303f052323c90c3d9cbc9538fde6`.
Host checks exercise independent residuals, reversal, reopening and large
deltas. Developer feedback was positive and requested gain in dB.

## Positive dB gain

Build 2c7c1db146147376102c32ffebc8b1a87d9f5f3bc1e53573e89abbbd2b917d98.
Host test compared the 37 levels to the amplitude formula within one
pixel. Checked both source labels at maximum offset and the longest rate.
Software checks and three-second USB smoke test passed. The developer
requested attenuation during the timed hardware trial.

## Signed display gain

The positive-only dB trial completed 120 seconds on the device. All
11 original modules returned. No crash, stall, freeze or skipped track
logged. The USB refusal counter rose periodically during these manual
trials. The cause remains unverified.

Signed build SHA-256
`a2a5fd8cee3c90b12b39ac05e53bd458e943f30d425f2ad7cf570c6703678c37`.
Host checks passed for all 73 levels, unity default, both endpoints,
positive and negative symmetry, and the amplitude reference within a
pixel. Rendered the longest header with both gain signs and both source
labels. Generated assembly check, draft doctor and software procedure
passed. The signed build completed a three-second USB smoke test and
a 120-second manual trial on 369c74e1. All 11 modules returned. No crash,
stall, freeze or skipped track logged. The developer requested tighter
track and consistent gain spacing.

## Header spacing

Build 5457ad660f761970e4e4c5f12ce25ab16d2d6b709506370dd7eb23159fb3f173.
Host assertions checked adjacent track digits and one blank character
between G and its value across all 73 settings. Inspected local renders at
0, −6, +12 and −36 dB. Software procedure passed. This last display
change has not run on the unit.

Final header build eafcf7d1af090b2bdf3408a7e22b3e14e39e7ec626871fbde8e9ce684ef8895b.
The same formatter now handles B and G. Tested spacing for all 128
offsets and 73 gain levels. Inspected four host renders. Software
procedure and assembly verification passed. No device run for this build.

## DOWN + TEMPO (historical build)

Build bbb62da59757481246598bb1fbbc507b4b99c9da80f0bf140cc3a12316002ace.
Host checks cover physical DOWN (0x20), release before TEMPO, plain
TEMPO, the former LEFT gesture and closing the overlay. The UI gate
reports a collision with Scope without compatibility.conflicts and
accepts the declared conflict. The Octatrack USB package does not prove
that a saved configuration excludes both modules. Test with Scope absent.
The original set included Scope. Later isolated trials of the optimized
package and new LCD captures are recorded at the top of this report.
