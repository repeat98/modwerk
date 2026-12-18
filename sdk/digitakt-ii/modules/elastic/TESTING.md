# LOOP checks, 18 December 2026

## Digitakt II 0.4.0 candidate on hardware

The author installed the 0.4.0 candidate on a Digitakt II running OS 1.17 and reported that LOOP looked and sounded right on A02 T1. USB confirmed the release controller, sound-chip acknowledgement and all six live package hashes. Reinstalling the standalone package returned the same saved set. All 226 monitored requests during the shortened stereo recording received replies.

| Check | Result |
| --- | --- |
| OS transfer | The instrument accepted 1,142 packets. The owner confirmed the installation on the unit and reported a normal restart. |
| Identity | Release controller 3d09c70b, 150328 bytes, version 0.4.0. No development or RAM boot flags. |
| Restore | Six packages enabled and live at saved generation 174. The player received the sound-chip acknowledgement. |
| LOOP over USB | The same 50,200-byte standalone package was uploaded, activated and accepted. The full active digest and all six stored hash prefixes matched. The unchanged set returned SAVED without rewriting the index. |
| Playback | MIDI START did not increase the measured playback load. The author started A02 from the panel. The peak reported during playback was 78.9% on the controller and 359,915 sound-chip cycles per block for the whole pattern. |
| Recording | The owner ended the run early. 3,104,768 stereo frames at 48 kHz, about 64.7 seconds. The recorder noted no input warning. Identity and load each returned 113 matching replies. The local stop interrupted normal file finalization. |
| Site | The local preview recognized the real six-module inventory with no changes. Preparing a set with only LOOP missing produced one identical USB package. No live website sync was performed. |

The release recording lasted about 65 seconds on one repeating pattern. A different development build lost USB during recording. The underlying fault remains unconfirmed. Other USB modes, changing patterns under load, project recall, removal and cold starts after reinstall were outside this release check.

The base came from 97e3d0b01 with version 0.4.0 and USB machines enabled. OS image SHA-256 `3bb0eb0071b115021bd83e70a89583c0b0950b4a69d5f876af0310c0ea89a540`. LOOP 0.1.0-experimental.3 came from the module sources at 77dd836ec. USB package SHA-256 `d4810532623725ad9c11b5bbde03381ca02713c28bf49fd48ab84ea62f9ceb38`.

## Standalone USB on UM03

**Earlier development build.** LOOP 0.1.0-experimental.3 installed over USB on the
Digitakt II development base UM03, OS 1.17. During the A02 stereo recording
the unit stopped answering MIDI. The remote STOP could not be confirmed.
The owner reported a normal panel after restarting. The cause remains open.

| Check | Observation |
| --- | --- |
| Test in RAM | Seven USB trials. The five original modules were restored after rollback. |
| Install | LOOP loaded as the sixth enabled module. The five original package fingerprints and switches matched. |
| SRC | Both pages worked. AUTO showed four bars at 124.0 BPM in a 120 BPM project. The three mode choices were visible. |
| Whole sample | In BEAT the recorded forward pass lasted 8 s. FWD.L crossed both 8 and 16 s. Double STOP returned to silence. |
| Pattern | A short run with USB audio closed returned to idle. The longer stereo recording failed before a pattern switch. |
| Normal restart | The saved set reported restored while the machine transfer was still pending. After the player acknowledgement all six enabled modules were live and their saved fingerprints matched. |
| Local website | The private preview built the same standalone package as the unit. Simulated replies checked transfer progress, failure, readback and removal preparation. |

The failed recording continued to deliver samples while MIDI timed out.
The repeating sound changed from a half-second period to a quarter second.
The click scan reported candidates on both channels. A stock comparison
and listening check are still needed. Do not count this as an endurance pass.

The earlier private 0.4.0 candidate (5477588b) changed both the controller and sound
chip. The same image rebuilt byte for byte. It booted in the paired
emulator, where a USB install verified the saved hash prefix and removal
restored the empty list. Digikit needed provisional SYNC decoding at
the end of the transfer. That earlier candidate did not run on the unit.

**Experimental build LP13.** OS 1.17, development base 0.3.1
`a4bf77b4`, module `0.1.0-experimental.3`. Full qualification pending.

## LP13, active kit

On the physical LP12 unit, copy A01 T1's LOOP preset to A02 T1 and T2.
With the sequencer stopped, T2 showed a MODE knob instead of the selector
and no BPM, BARS or SYNC on the waveform. T1 briefly showed GRAIN on a
turn but highlighted BEAT when the label cleared. Returning to A01
restored the original SRC screen. Stopped the test before playback, saving
or opening USB audio.

In Digikit on LP12 the active kit changed but the base kept sending
A01's machine types. After selecting GRAIN on A02 T2, the sound chip
received C at 127 but type 0 and the LOOP playhead did not move.
Both the controller and the base need the live kit pointer.

Two LP13 links produced SHA-256
`da0fbce196483e02f806eaa1f949181b71411594b69b72c0697a71bae9214ac5`, controller
`6bcc570c`, 163,272 bytes. Only MAIN differed from LP12. Module
controller 9,149 bytes plus 1,424 zero-initialized, player 6,860 bytes
plus 28,416 data. The player image matched LP12.

| Check | Observation |
| --- | --- |
| Coupled emulator | A01 T1/T2 types 9/0, empty A02 0/0, paste T1 9/0, paste T2 9/9. Set T2 C to 127, open both SRC pages and trigger. Both stereo voices used GRAIN and the playhead advanced. A01 restored 9/0 and A02 restored 9/9 |
| Stereo player | 24 generated ramp cases passed, both directions, one-shot and looping, all mode boundaries |
| HOLD, release and STOP | Same generated stereo controls as LP12. Both loop directions sustained into the fourth pass after release and went silent after double STOP. Peak 235,520 DSP instructions per block in the single-track runs. No halt, missing blocks or blocks that failed to idle |
| Host | 20 of 21 passed. The obsolete rate-bank expectation below still fails. The separate base regression checked the two kit layouts across 16 track indices and invalid pointers |

### LP13 hardware

**Agent-run RAM trial on Digitakt II.** The LP12 and LP13 linked
sound-chip images matched byte for byte. LP13 booted from RAM with
image CRC `1e9de32f` and the controller above. All five modules
restored at generation 173 with matching hash prefixes. Active packages
do not establish that the effects were processing. No Keep or flash.

- On changing to A02, T1 highlighted GRAIN and T2 highlighted BEAT.
  T2's waveform showed A17, AUTO, 124.0 BPM and four bars at 120 BPM
  project tempo. This repeated the LP12 failure case on the same unit.
- The separate [base draft](https://github.com/repeat98/modwerk/pull/3020)
  passed the SDK run (1,192 cases, 93 skips). A separate Digikit trace
  read the actual kit types before changes. A02 T7 was a different stock
  type from A01 T7. All 16 types delivered on LP13 matched the active
  kit at each of nine checkpoints, including both returns.

### Scratch patterns and USB

With audio capture closed, set A02 T1 to GRAIN and T2–T6 to BEAT,
A03 to BEAT, all on A17 at LEV 40 and 120 BPM. One 16-step page per
track, A02 steps 1, 5, 9 and 13, A03 every step. Reported peaks are
for the observed windows of each short run. Each window measured 750
blocks. The last column is a separate idle reading after double STOP.

| Test pattern | Windows | Controller peak | DSP mean | DSP peak | Minimum free | After STOP, mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A02, 2 tracks | 18 | 67.2% | 312,967 | 353,418 | 313,249 | 282,905 |
| A02, 6 tracks | 27 | 76.6% | 350,406 | 464,223 | 202,444 | 284,154 |
| A03, 4 tracks | 22 | 68.9% | 322,825 | 379,911 | 286,756 | 283,565 |
| A03, 8 tracks | 22 | 71.3% | 360,256 | 448,962 | 217,705 | 285,009 |
| A03, 12 tracks | 22 | 88.2% | 397,953 | 526,946 | 139,721 | 286,700 |

- **Transition.** Switching A02 to A03 with twelve tracks reached 95.5%
  controller load and 507,517 DSP cycles in one window. The local driver
  stopped at its 94.5% precautionary limit. The unit returned to idle.
  This was a test stop. No reset or USB loss was observed in this run.
- **Reduced load.** Cleared only the trigs on A03 tracks 9–12. A02 →
  A03 → A02 completed with six and eight sounding tracks. The 40.38 s
  rehearsal peaked at 86.9% and 484,119 cycles. No USB drops or refused
  commands. No claim for sixteen tracks, all FX, linked voices or the
  full endurance session.
- **USB interruption.** One attempt to record that rehearsal with
  longer sections. Opened only the Digitakt II stereo input at 48 kHz,
  PCM16. PLAY at 1.984 s. Last load reply at 4.015 s. The take aborted
  before the first pattern switch. STOP was attempted. MIDI stopped
  answering and cutoff could not be verified. The last three playing
  windows peaked at 72.7% and 464,555 cycles. The Mac still enumerated
  the USB device and both MIDI ports. Three more identity probes failed.
  No second capture. The cause is unknown.
- **Partial take only.** 286,720 frames, 5.973 s. PCM SHA-256
  `869603d939ae0adf5a89dd8c82406b17df4b1cf5f5478d24b5635f988d6ef1cc`.
  Signal from about 2.058 s to the last frame. Peaks 7.50% left and
  8.22% right. `scripts/octatrack-clicks.py --channels 0,1 --grid 0.5`
  flagged 20 candidates per side, no dropouts. No comparison recording
  or listening verdict. This does not pass the audio check.

**Stopped qualification.** The player reported that sound stopped and the
panel was frozen. macOS logged USB transaction errors for the Digitakt
about six seconds after Core Audio started, before the physical cable
disconnect. Reconnecting USB alone did not recover either MIDI port.
This is the second observed interruption around stereo capture on this
setup, across LP12 and LP13. The short intervening LP12 take succeeded.
No cause established. Do not treat the incomplete take or the MIDI-only
rehearsal as an endurance pass. No explicit SAVE PROJECT or reload ran.

**Recovery.** The player reported a working panel after a power cycle.
Read-only USB checks confirmed LP12 `4e5ca12e`, 161,840 bytes,
RAM boot status 0, all five packages active with matching hash prefixes
at generation 173. Six advancing load snapshots, no reported drops,
DSP mean 281,990 in the last window. A02 T2 showed A17 and LP12's
ordinary MODE knob again. This is recovery of the installed image,
not a save/reload test or evidence of LP13 persistence.

### Six-track playback, 18 December 2026

On the same Digitakt II, booted the identical LP13 controller in RAM.
A02 at 120 BPM used A17 at LEV 40, GRAIN on T1 and BEAT on T2–T6.
The Scarlett 18i8 was on the same hub. The player kept Modwerk hidden.
Each run used double STOP, then checked idle load, screen and saved set.
The trace counted every request during each run. Each identity check
accounted for the requests since the previous one.

| Run | MIDI requests | Controller peak | Median of DSP window means | DSP peak |
| --- | ---: | ---: | ---: | ---: |
| Nine seconds, audio closed | 92 | 68.4% | 350,894 | 464,526 |
| Nine seconds with stereo meters | 92 | 80.4% | 351,242 | 464,258 |
| One minute writing stereo audio | 262 | 79.5% | 351,324.5 | 464,269 |

- The first recorder pre-roll stopped before PLAY. A host check mistook
  buffered writes for a stall. All 49,152 silent frames reached disk.
  The replacement checked levels in the callback and counted frames after
  close. Verified the new check with 24 synthetic blocks before recording.
- Recorded 3,076,096 stereo frames at 48 kHz, PCM16 including pre-roll
  and tail. Peaks 7.51% left and 8.22% right. PCM SHA-256
  `f58e70dea14c620b3a873e02857c62d4213228e97725c96cf236566f5122e910`.
  No input warnings, unaccounted requests, refused events, reported USB
  drops or macOS USB transaction errors. Final second silent. Five live
  module hashes matched at generation 173. No save, Keep or flash.
- `scripts/octatrack-clicks.py --channels 0,1 --grid 0.5` found zero
  dropouts and 121 click candidates per channel. Each fell 373–374 ms
  into the half-second beat relative to first signal. All had a matching
  event on an adjacent beat within 3 ms. This leaves an audible, repeating
  artifact possible. No stock comparison or author listening verdict.
- This held one pattern. The previous freeze did not recur. Its cause,
  pattern changes during capture, recall and long-session stability remain
  open.

For comparison, aligned a 16 ms stereo window starting 368 ms into
the second full beat with each of three A17 passes from LP12 (BEAT,
127 BPM, single track, 17 December). Searched within 80 ms of the
tempo-adjusted position using normalized cross-correlation. The aligned
waveform correlation exceeded 0.993 on both channels in each pass.
The largest second difference in each window landed at the same sample.
Both recordings used LOOP, so this cannot exclude an artifact common
to both builds.

### Source export and private LP14 rehearsal

The source-only OS 1.17 export SHA-256 is
`edd573f91b4ac0b28918c9bfdcfc5f5e2cd9cf518c37bae8ad8fa2ad58e093c7`.
Linking it reproduced the entire LP13 hardware image above byte for byte.

Separately, rehearsed the production base recipe at `3b1b076a` with
the active-kit correction. Base package `188e591e`. Linking LOOP from
source and from the export gave identical LP14 images, SHA-256
`f6c7a9eb0c23f0f8328b8fbfcc23a8fb8dc438200a3f62e846d6030ddfcdc583`,
controller `954987e0`, 156,512 bytes. The sound-chip section matched
LP13. The paired Digikit cold boot ran 13,058 blocks with no missing
block, halt or block that failed to idle. The generic boot case did
not select LOOP or verify audible output. LP14 has not run on the unit.

The export links into an image. The shipping USB loader cannot install
the machine record and player as a standalone package. Release still
requires installer support and full qualification on the shipping build.

### Test procedure: elastic 0.1.0-experimental.3, 2026-12-18

Ran `npm run test:procedure -- digitakt-ii:elastic --package <LP14.syx> --no-unit`
at `77dd836ec272` with local evidence and export changes. Step 1
stopped on the missing browser pin and author hardware evidence.
Steps 2–12 did not run. The separate host suite passed 20 of 21,
with the same rate-bank assertion as LP13.

| Case | Risk | Result |
| --- | --- | --- |
| Source versus export | Controller and player could come from different builds | LP13 and LP14 each reproduced byte for byte |
| Cold boot with production hooks | Controller or player may stall | Generic paired emulator boot passed, no LOOP listening test |
| Installation, reload and removal | Saved kits may lose their player | Not run on LP14 |

### Test procedure: elastic 0.1.0-experimental.3, 2026-12-17

`npm run test:procedure -- digitakt-ii:elastic --package <LP13.syx> --no-unit`
stopped at step 1 on missing browser pin and author hardware evidence.
Steps 2–12 did not run in that procedure. These separate observations
on a development controller do not establish release readiness.

**Experimental build LP12.** Same machine type 9 and module id
`elastic`. Listening and full qualification pending.

## LP12, OS 1.17 on development base 0.3.1

Two independent links produced SHA-256
`0dc73a33330bb540582b49056a77cad29c8655b8ef76868669e46225140cf3d9`.
Development controller `4e5ca12e`, 161,840 bytes. The local package has
7,781 bytes of controller code and data, 1,416 zero-initialized bytes,
6,860 bytes of player code and 28,416 bytes of player data.
The installer and Python sender agreed on all 1,149 USB messages.

| Case | Check and observation |
| --- | --- |
| Host | 20 of 21 tests passed. The new check covers all C labels, both loop settings, both one-shots, custom AHD times and ADSR. The existing `test_native_mode_labels_in_each_rate_bank` still expects the removed rate banks and fails |
| Stereo player | All 24 runs of `reference/playback.py` passed. A generated 9,600-frame ramp played for 12,000 frames per pass at C positions 0, 42, 43, 84, 85 and 127. Both channels followed the correct direction in all four PLAY modes. The one-shots stopped. The loops repeated from the edge even with a nonzero stock loop point |
| Coupled emulator | Selected LOOP in the machine menu. C showed BEAT, FLOW and GRAIN. E held the musical phase at 64 ms and released it. REV moved down from the far end of the sample. The one-shot used 64/127 decay. Both looping modes sent 1.0 at the default AHD settings |
| Key release and stop | Stereo Break_174bpm, 102 BPM project, quarter-bar period of 28,232 output frames. Both FWD.L and REV.L kept producing stereo sound after key release into the fourth pass. The last 6,000 frames after double STOP were silent on both channels. All coupled runs completed without missing blocks or a halt. Peak whole-engine count was 235,520 instructions per block |

The offline procedure stopped at step 1 on the missing pinned browser
package and author-hardware evidence. No automatic qualification or
public release. The checks above ran separately.

### Unit check, LP12

The physical Digitakt II acknowledged all 1,149 USB packets. After
confirmation on the panel and restart it identified as `4e5ca12e`,
161,840 bytes. All five saved modules were live at generation 173 with
the same package hash prefixes. On A01 T1, the first SRC page showed
BEAT highlighted over FLOW and GRAIN. The second showed a stereo
waveform for A17, AUTO, 124.0 BPM and four bars at project tempo 127.

Changed B from FWD to FWD.L. Pressing the AMP encoders showed HOLD
NOTE and DEC INF already set on this track. The waveform kept its
ordinary footer. This first check ended with T1 on SRC, FWD.L and BEAT.
No remote trig, transport start, Keep or explicit project save in that check.

### After reconnecting, 17 December

This was a separate hardware run on the LP12 image above, source
`bda70c425`. The [earlier USB interruption](https://github.com/repeat98/modwerk/blob/01038c82d847690a8d4ac82baf6158db01b12476/docs/verification/2026-12-17-digitakt-ii-procedure.md)
remains unexplained. The linked base procedure stopped at step 6. The USB adapter
from `01038c82d` ran steps 6–10 separately after reconnection. These
observations do not complete the module procedure.

- **Recovery.** OS 1.17, USB Audio/MIDI, controller CRC and length matched.
  A01 T1 came up on FWD, BEAT, A17, AUTO and AMP NOTE / INF. All five
  saved modules were live at generation 173. The read-only run returned
  191 advancing windows in 120.362 s. Peak since boot was 314,988 DSP
  cycles with 351,679 free. Transport remained stopped.
- **Timing.** The stereo waveform read 124.0 BPM and four bars at 127 BPM
  project tempo. G showed 62.0 and two bars on /2, 248.0 and eight on X2,
  fractional lengths and MAN 128. The latter showed dashes for the
  out-of-range BPM. A on the waveform changed the estimate to 124.4
  and 4.01 bars. G returned it to AUTO. No 128-bar endurance claim.
- **USB audio.** One local stereo take of BEAT, FWD.L, AMP NOTE / INF.
  One T1 trig and release, 1,118,208 PCM16 frames at 48 kHz, 23.296 s.
  PCM SHA-256 `cd0bf2b84e24d5cfa4c9701ec787733615fb59e8ed6d0950202de86cd850d1b8`.
  Both channels repeated after 362,816 frames and again after 725,632
  frames. That is 7.55867 s per pass against 7.55906 s at 127 BPM,
  consistent with 64 steps of 5,669 frames.
- **Scan.** `scripts/octatrack-clicks.py` on both channels reported no
  dropouts and 67 left and 60 right click candidates. 124 of 127 had a
  same-channel counterpart one pass away within 2 ms. None fell within
  5 ms of either wrap measured from first signal. No stock reference
  or listening verdict. Repetition alone cannot rule out a repeated click.
- **STOP.** Two ordinary remote STOP presses left stereo signal through
  the end of the take. In separate MIDI-only checks, two downs 155 ms
  apart still left load elevated. The panel marks a double tap with
  flag `0x04`. Setting that flag on the second down at 157 ms brought DSP averages
  back near 283,000 from 295,000 before changing B. Verify the audible
  cutoff at the panel. No second USB recording.
- **PLAY and AMP.** FWD and REV load fell after one pass. FWD.L and
  REV.L stayed elevated past one pass until the flagged double STOP.
  Resetting only AMP DEC showed 64. With HOLD at NOTE the waveform read
  AMP NOTE / INF in both loops and kept its usual footer on FWD. The AMP
  page still read 64. At DEC 0 the loop kept the normal footer and AMP
  still read 0. Load remained elevated in both cases. In a separate
  coupled emulator run on the generated stereo sample, DEC 0 was silent
  on both channels by 1.224 s, before STOP, and remained silent through
  the end of the 2.767 s render. No missing blocks. Hardware load alone cannot prove silence.
- **Performance controls.** All three C selections appeared and were
  triggered on T1. In a GRAIN one-shot, E showed 64 ms and then OFF.
  Load remained elevated past the normal end while held, increased on
  release and returned to baseline before STOP.
- **End state.** DSP peak since boot 341,747 cycles with 324,920 free,
  CPU peak 66.6%. One track only. Original SRC pixels, controller, saved
  generation, live flags and package hash prefixes matched. Zero USB
  drops and remote refusals. No Keep, flash or explicit save. The panel
  check cannot prove byte-identical kit data.

**Open.** The host suite again passed 20 of 21. The obsolete rate-bank
expectation, standalone USB machine support, browser pin and author
evidence are unresolved. Listening, the full workload and load ladder,
USB modes and Overbridge, kit and project recall, removal and restart on
a release candidate remain open. No release approval.

## LP11, OS 1.17 on development base 0.3.1

Two independent links produced SHA-256
`c8149543faac96fd52874f86e59e5761e6b4998095980d187a9c2f74566d1558`.
Development controller `92b7f99b`, 161,384 bytes. The local package has
7,327 bytes of controller code and data, 328 zero-initialized bytes,
6,532 bytes of player code and 28,416 bytes of player data.
The installer and Python sender agreed on all 1,149 USB messages.
The binding preflight and 39 link tests passed offline.

| Case | Check and observation |
| --- | --- |
| Host timing | All 20 tests passed, including every G label, filename bounds, half and double time, ambiguous durations, the 128-bar cap and 672 power-of-two loop and tempo combinations |
| Sound-chip duration | Digikit isolated player, 19 durations from 1/8 to 128 bars at 1,200, 6,000, 7,058 and 192,000 frames per step. Both channels reached the expected period in all 152 checks |
| Stereo rendering | Short multitrack regression against EL07. Existing HOLD and tap checks passed. Largest player count across 16 stereo tracks was 261,964 instructions in delay2. G at zero exercises the one-bar fallback in this isolated player run |
| Mono | Earlier LP10 coupled emulator. One second at 48 kHz read as half a bar at 120 BPM. Turning A on the waveform page changed the estimate to 122 BPM without moving TUNE |
| Stereo | LP11 coupled emulator with a generated 264,828-frame stereo Break_174bpm in A7, project at 102 BPM. AUTO showed four bars at 174.0. Both sides used a period of 1,806,848 quarter frames. Changing A to 176.0 gave 4.05 bars and a period of 1,827,140 |
| G to 128 and back | With G pressed, the first snapshot during the change showed 120 bars in the player while the page already showed 128. Waiting for the transition gave 57,819,136 quarter frames on both sides. G fully left returned to AUTO at four bars. This checks the selected period, not an entire 128-bar performance |
| HOLD | First unpressed E turn stayed at OFF. Pushing and turning E in GRAIN gave 64 ms, then OFF. Both sides agreed. Both integrated stereo runs had finite nonzero output and no missing blocks |

The procedure `npm run test:procedure -- digitakt-ii:elastic --package
<lp11.syx> --no-unit` stopped at step 1 on the missing browser pin and
author-hardware evidence. No automatic release qualification. The tests
above ran independently. The linked player needs a sound-chip update.
The USB link acknowledged all 1,149 packets up to the physical prompt.

### Unit check, LP11

After confirmation on the instrument, USB identified controller
`92b7f99b` with 161,384 bytes. All five modules were live at generation
173 with unchanged package hash prefixes. On A01 T1, the selected
stereo A17 sample showed its waveform on a second SRC press. The
existing G position came up as MAN 128. Pushing and turning G left
gave AUTO, 124.0 BPM and four bars at a project tempo of 127 BPM.
A small turn of A changed the readout to 124.4 BPM and 4.01 bars.
G left returned to AUTO, 124.0 BPM and four bars. Left there for
listening. No transport start, audio capture, Keep or explicit project
save on LP11. These are panel observations, not a listening report.

**Still open.** Developer listening, saved projects, removal, other
machines alongside LOOP, linked voices, sample locks, song changes,
cropped and reverse loops, fades, sustained multi-track load and long-run
sync on hardware. Check old Elastic kits with G fully left before playing.

## Previous Elastic checks, 17 December 2026

Elastic 0.1.0-experimental. **Single-track hardware check only.**
The owner listening report and full hardware qualification are pending.

## EL09 on a Digitakt II, 17 December 2026

**Agent observations.** Private OS 1.17 build from `cde639af8590` with
the 0.3.1 development controller. Two builds matched. The sound-chip
section and emulated DSP image were byte-identical to EL08. The different
controller permits panel input and adds TESTGRAIN to the SRC list.

| Item | Identity |
| --- | --- |
| Development base | `a108eedbc72eb55455b7599eee06800f984fc09e29ab1ce7bd6b88738d310fe6` |
| EL09 image | `15b29882e58282f6dff020658baa7a018141c8cdf4e0f42ff3b7b8ede125b767` |
| USB controller after restart | `631317fb`, 155,872 bytes, flash boot, remote enabled |
| Original 0.3.1 controller | `94259076`, 147,276 bytes |

The same procedure as EL08 stopped at step 1 after seven seconds. No
browser package pin or author qualification. Independent checks passed
for the USB bindings, 39 link tests and the coupled emulator. The panel
test reached type 9 and paused and resumed GRAIN with no missing blocks.
The Python and site senders produced the same 1,146 USB messages.

After the owner requested installation, USB acknowledged the complete
transfer to the physical upgrade prompt. The link cannot confirm a flash.
After restart the controller reported EL09's expected identity and the
same five enabled, live modules with matching package hash prefixes at
generation 173. The image hash identifies the local file sent. USB
reports the controller identity, not a readback of the whole OS.

| Case | What ran | Observation |
| --- | --- | --- |
| Find Elastic on the panel | On T16, hold FUNC, hold SRC, release FUNC, move down to ELASTIC, press YES and release SRC | Releasing SRC early closed the list. ELASTIC followed TESTGRAIN. The page showed MODE, HOLD and BARS |
| Catch a grain in flight | A01 at 120 BPM, T16, sample A15, GRAIN, hold TRIG 16 and push and turn E up, then back | The screen showed 11 ms, then OFF. Across the held interval the left channel correlated at 1.00000 to five decimals at 512 frames (10.67 ms). After release it fell to 0.47092 in the measured window |
| Output and short-term load | Dedicated 48 kHz stereo USB input, 192,512 frames during that gesture | Both channels peaked at 0.095 full scale. No nonfinite samples or stream warnings. Whole-engine peak since boot at handoff was 331,657 of 666,667 DSP cycles (49.75%) and 67.3% controller audio load |
| Handoff | Recheck USB identity, inventory and SRC | EL09 remained on flash, all five restored modules live. T16 left on Elastic with GRAIN, sample A15 and HOLD off |

The peak includes other work since boot. It cannot measure the cost of
Elastic alone or establish a track limit. No Keep or explicit project
save. Working-kit recall, removal and restoring 0.3.1 remain untested.


The [original host results](https://github.com/repeat98/modwerk/blob/cde639af859056acee91839920456a5c4062e9d0/sdk/digitakt-ii/modules/elastic/TESTING.md#reproduce-the-host-checks) cover the retired rate banks. Run `python3 -B -m unittest discover` from this folder for the current host suite.

## EL08 performance and HOLD, 17 December 2026

**Agent checks on a private build.** OS 1.17 and base 0.3.1 (`7747115e`),
from `ddbaf6bcb` with the EL08 changes. Two independent links produced SHA-256
`275aae27cb173a6b4bb0330ec19020959d4387c4a8ca9b1a81dcc748bddbb442`.
Controller CRC `a167e09c` over 149,112 bytes. Elastic occupies 36,736 bytes
(1,832 controller, 6,488 player code, 28,416 data). The extra 1 KiB of data
is one smoothstep curve shared by all tracks. The 64-frame history now
works in either direction at unity pitch.

### Isolated player cost

Digikit `70102087e`, 16 stereo tracks, summed instructions per 32 frames.
Same generated inputs and method as EL07 below. These figures exclude the
mixer, effects and other engine work. They cannot establish hardware load.

| EL07 to EL08 | Blocks | Mean | Peak |
| --- | ---: | ---: | ---: |
| BEAT, 120 to 102 BPM | 3,528 | 140,764 → 139,812 | 342,016 → 330,096 |
| FLOW, 120 to 102 BPM | 3,528 | 141,890 → 140,568 | 161,495 → 160,614 |
| GRAIN, 120 to 102 BPM | 3,528 | 197,523 → 194,730 | 263,744 → 261,152 |
| BEAT, 120 BPM | 96 | 129,660 → 130,298 | 129,922 → 130,562 |
| GRAIN, 120 BPM | 96 | 144,309 → 138,828 | 147,712 → 143,840 |
| GRAIN, 120 to 144 BPM | 96 | 240,221 → 188,062 | 260,384 → 259,040 |
| Mixed modes, pitch changes and retriggers | 96 | 145,219 → 144,745 | 177,112 → 176,693 |
| GRAIN, 120 to 144 BPM | 2,500 | 250,404 → 193,730 | 260,384 → 259,040 |
| GRAIN, 120 BPM | 3,000 | 146,360 → 140,357 | 260,320 → 257,120 |
| Mixed modes, pitch changes and retriggers | 3,000 | 152,883 → 152,015 | 216,866 → 211,848 |

Over the entire faster GRAIN bar, mean work fell 22.6% and peak work
fell 0.5%. At matching tempo BEAT cost about 0.5% more in the short test.

All 17 original short runs and three 102 BPM bars matched EL07 exactly
for audio and playback positions. For the last three rows run each
player's `render` separately with (`fast`, 2500), (`grain1`, 3000) and
(`mixed`, 3000). Sum across voices for each block. Positions matched
throughout. Both 3,000-block runs were bit-identical. In the 144 BPM bar
the largest absolute float difference was 8 × 10⁻¹⁷, with identical
samples rounded to signed PCM16.

In two additional forward runs with noise on alternating tracks, check
each even advance from 2 to 64 frames, then change pitch during the fade.
The previous and new players agreed exactly until the pitch changes.
Restoring the outgoing interpolator produced differences up to 3.66 × 10⁻⁷
full scale (below 1/32 of one 16-bit step). All positions still matched.
The original comparisons continue to require exact samples.

### Panel and player checks

Cold boot the linked image with Digikit's one-second test tone card. Choose
Elastic on T1, press YES twice and open SRC. The images in `media/` are
the emulated screen. The coupled controller and DSP returned no missing
blocks or halts in the following takes. Each had finite audio on both sides.

| Risk | Check | Result |
| --- | --- | --- |
| E still moves the sample start | Trigger BEAT, move E through 2.7 and 11 ms, then OFF | Both sides paused at 52,608 quarter-frames. After release both advanced to 157,184 and 179,072 |
| A pitch turn moves the grain | Trigger GRAIN, move E through 2.7 and 5.3 ms, turn A and release E | Both sides held at 54,272 quarter-frames and advanced together after release |
| E near maximum causes a silent trig | Retrigger with HOLD at 11 and 64 ms | Both sides played at phase zero, including with E at 120 |
| A held repeat drifts | Isolated player, start with E active, alternate T1 and T16, compare two settled cycles at each length | All eight periods repeated exactly on both sides. OFF restored phase advance |
| Changing length while playing breaks release | Catch after note-on, shorten 64 to 2.7 ms, move TUNE, release | Isolated GRAIN test kept a common nonzero anchor. Additional sweeps across the eight C slots included tempo changes and deferred transitions |

The test procedure and the developer's outstanding checks are recorded
at the end. The EL08 runs were emulator-only.

### Reproduce the EL08 comparison

Use Node 24 and a local Digikit checkout with NumPy and its native SHARC
library built. Use the packed DSP image from stock OS 1.17 and a matching
`coupled-run --dump-dsp` state with track 1 playing a forward SAMPLE at
zero tuning. The run here used Digikit's one-second test tone card,
NO, then trig 1 held for 39 million controller instructions after a
58 million instruction wait. Keep both inputs outside the repository.
From the Elastic folder, with `DK` pointing to Digikit, run

```sh
git show ddbaf6bcb:sdk/digitakt-ii/modules/elastic/src/player.sharc > /tmp/elastic-el07.sharc
PYTHONPATH="$DK" "$DK/.venv/bin/python" -B reference/multitrack.py \
  --image "$IMAGE" --state "$STATE" --baseline /tmp/elastic-el07.sharc --full-bar
```

Omit `--full-bar` for the short comparisons. The script assembles both
sources with the repository assembler, loads their own initialized data,
and replaces the test voice's sample with generated audio. It stops on
a failed return, silence, nonfinite output, stereo drift or an unexpected
change in audio or positions. For the historical EL07 comparison, use
its checkout and the EL06 baseline from `25f36ae6b`.

## EL07 multitrack cost, 17 December 2026

The largest saving came when the loop already fit the tempo. On 16 stereo
tracks at 120 BPM, GRAIN took 40% fewer player instructions on average.
At 102 BPM the saving was under 1%. BEAT still had the busiest single
block when the drum attacks lined up.

These are isolated **player instructions per 32 frames** in Digikit
`a9ac81377`, including the linked call and stock sample reader. They
exclude the mixer, effects, controller and other engine work. Do not add
these figures to the whole-engine numbers below or use them to set a
hardware track limit.

| 16 stereo tracks, EL06 to EL07 | Blocks | Mean | Peak |
| --- | ---: | ---: | ---: |
| BEAT, 120 to 102 BPM | 3,528 | 141,176 → 140,764 | 355,008 → 342,016 |
| FLOW, 120 to 102 BPM | 3,528 | 142,358 → 141,890 | 162,129 → 161,495 |
| GRAIN, 120 to 102 BPM | 3,528 | 199,135 → 197,523 | 263,712 → 263,744 |
| BEAT, 120 BPM | 96 | 137,981 → 129,660 | 140,421 → 129,922 |
| FLOW, 120 BPM | 96 | 135,883 → 126,140 | 159,251 → 129,598 |
| GRAIN, 120 BPM | 96 | 240,075 → 144,309 | 260,160 → 147,712 |
| GRAIN, 120 BPM with pitch changes | 96 | 240,041 → 168,233 | 260,160 → 261,144 |
| GRAIN, 120 to 144 BPM | 96 | 240,075 → 240,221 | 260,160 → 260,384 |
| Mixed modes, pitch changes and retriggers | 96 | 153,606 → 145,219 | 195,894 → 177,112 |

For each block, call voices 0 through 31 in order and sum their costs
before taking the peak. The 1, 4 and 8 track rows in the script use
the first 2, 8 and 16 calls of the same block. In the mixed run the
peaks for those groups were 19,356 → 8,767, 60,532 → 60,340 and
98,106 → 92,315. The 96-block excerpts cover 64 ms from note-on.
They miss later peaks such as BEAT at block 2,300 of the full bar.

All 17 short runs and three full bars matched EL06 bit for bit on
every voice before mixing. The two sides stayed together in fractional
position, whole position and playing flag after each block. This checks
for changes relative to EL06. It cannot catch a fault common to both.

- On a coincident read, moving TUNE can make the old and new heads
  diverge. The mixed test alternates the stereo probe with seeded noise,
  changes the pitch for two blocks out of 24 and retriggers tracks one
  at a time with a different mode. Some pitch changes raise the peak
  even when the average falls.
- Short and long delays use different parts of the history buffer.
  Two 34-block runs assigned each even delay from 2 to 64 frames to a
  stereo pair and checked the tap before moving TUNE. Cutting the two-block
  warm-up changed the first samples after the next join, so both blocks
  remain. G64 and G112 retain the original reciprocal calculation.
- The tempo test changed the step length three times. G24 ran for
  96 blocks and G64 and G112 for 180 each. The 18 host tests also passed.

EL07 linked twice with the same SHA-256
`2cf2aaae5ca37bc95ac9de3cd2352c21dde0d0a115ca04cb05d97f5c11de1c85`
on base 0.3.1 (`7747115e`), OS 1.17. Total allocation is 34,266 bytes
including 1,282 controller bytes, 5,592 player code bytes and the same
27,392 data bytes as EL06. The manifest fingerprints the compact JSON
map of SHA-256 digests keyed by `build.json`, `src/main.c` and
`src/player.sharc` in that order.

In a separate coupled controller and DSP run, cold-boot EL07 with the
one-second tone on track 1. Select Elastic via FUNC + SRC, then trig 1.
From the saved boot point, repeat with C changed before triggering.
The leading voice latched BEAT, FLOW, GRAIN and G24 in separate takes.
Both sides ended each excerpt at matching read positions. Each take
produced audio with zero missing blocks, halts or nonfinite samples.
These short single-track runs check the link and panel path only.

[EL06 processing cost and regression cases](https://github.com/repeat98/modwerk/blob/6709113dbe61de6457afd9da1a8ff9d9b9437cdd/sdk/digitakt-ii/modules/elastic/TESTING.md#el06-processing-cost) remain in the earlier report.

## Test procedure and remaining work

### Test procedure: elastic 0.1.0-experimental, 2026-12-17

`npm run test:procedure -- digitakt-ii:elastic --package <EL08.syx> --no-unit`
stopped in step 1 after five seconds. The manifest and board checks passed.
`npm run module:doctor -- elastic` found no pinned browser package and the
publication check requires author hardware evidence. Steps 2–12 did not
run. The EL08 image identification, measurements, emulator runs and edge
cases above were checked independently.

On 17 December, a separate read-only USB check found base 0.3.1,
controller `94259076`, five restored modules and generation 173.
The USB package builder rejected `core_machines`. A controller-only RAM
boot cannot install the sound-chip player. Rebuilding the original 0.3.1
image locally reproduced the saved installer byte for byte.

### Developer listening and hardware checks

**Listening report pending for EL09.** Use the README's
planned check only after confirming the running build. In particular,
listen for a click when catching a transient or shortening a held grain,
and check whether release and retrigger feel predictable.

| Remaining case | Risk | Status |
| --- | --- | --- |
| Drum attacks, complex stereo recordings and pitched trigs | Flams, phase changes and audible seams | Desktop and emulator only |
| Shortened LEN, reverse and repeated loop endpoints | Native seeks use the full sample | Unsupported in this prototype |
| Tempo changes, swing, track speed, parameter locks and retriggers | Timing moves or resets | Not tested on the unit |
| Multiple tracks at the busiest setting and alongside other modules | Peak cycle cost and dropouts | Isolated 16-track player comparison only. Full mix and hardware pending |
| Kit reload, project reload, removal while selected and restart | Saved tracks lose their machine | Not tested |
| USB trial, interrupted transfer, reconnect, Undo, soak and restart | Restore the starting inventory and project | Blocked by the machine registration limit |

The EL09 installation and live gesture checks above do not qualify a release.
