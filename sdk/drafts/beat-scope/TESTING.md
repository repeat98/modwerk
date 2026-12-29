# Beat Scope 0.1.0-experimental

## Release candidate checks, 29 December 2026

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
The generated display captures are in [media](media/capture.json).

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

## DOWN + TEMPO

Build bbb62da59757481246598bb1fbbc507b4b99c9da80f0bf140cc3a12316002ace.
Host checks cover physical DOWN (0x20), release before TEMPO, plain
TEMPO, the former LEFT gesture and closing the overlay. The UI gate
reports a collision with Scope without compatibility.conflicts and
accepts the declared conflict. The Octatrack USB package does not prove
that a saved configuration excludes both modules. Test with Scope absent.
The user's current set contains Scope, so no USB trial of this shortcut
was run. Recapture the current header and gesture before publication.
