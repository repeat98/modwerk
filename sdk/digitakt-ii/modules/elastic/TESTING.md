# LOOP checks

## 0.1.0-experimental.4 in the emulator, 19 December 2026

**Not tested on a unit yet.** A musician reported that loops did not loop cleanly on a Digitakt II. The real `player.sharc` ran in a local Digikit SHARC core (`reference/seams.py`, boot state of the LP13 emulator, OS 1.17) on two trimmed loops: a four-bar stereo bass loop at 140 BPM and the first four bars of a 120 BPM drum loop, both converted to 48 kHz PCM16. Trigs landed on whole 32-frame blocks, as on the unit. The stock filter, amp and mix were not part of the run.

Three faults showed in experimental.3, and this build fixes each:

- **Tempo.** The base sends whole samples per sixteenth (`machine-frame.c`: 7,200,000 / tenths of a BPM, rounded down). At 140 BPM that is 5,142 instead of 5,142.86, so each four-bar pass ended 55 frames early. A free-running FWD.L drifted ahead by 53, 108 and 163 frames over three passes, and a retrig on the downbeat came after LOOP had already restarted the loop: a flam. Only tempos whose step is a whole number (120, 128 BPM and a few others) were exact. The player now restores the exact step from the 0.1 BPM tempo grid. Above 268 BPM two tempos can share a step and the result stays inside it.
- **End of a pass.** BEAT and GRAIN keep reads clear of the sample end for the next grain, so the last frames of a pass repeated earlier audio at full level until the wrap or retrig cut it. The last block before a pass ends now fades to silence one block before the end. The incoming downbeat is untouched. A held voice (E) never fades.
- **Wrap.** A free-running wrap moved the read to the other end of the sample without emptying the stock interpolator, so the first frame of a pass carried a sample from the old end. The wrap now empties the reader's working words as a trig does (1-0x40, 0x45-0x50).

Largest frame-to-frame step within one and a half blocks of each seam, in units of the take's median step. The bass loop's own end-to-start step is 1, the drum loop's 7. Drift is where each free-running pass started against the sequencer, in frames.

| Loop | Tempo | Mode | Play | experimental.3 | experimental.4 |
| --- | --- | --- | --- | --- | --- |
| Bass | 140 | BEAT | retrig every pass | step x229 | step x5 |
| Bass | 140 | FLOW | retrig every pass | step x56 | step x4 |
| Bass | 140 | GRAIN | retrig every pass | step x228 | step x4 |
| Bass | 140 | BEAT | FWD.L, free | drift −53, −108, −163 | drift 1, 2, 1 |
| Bass | 140 | GRAIN | FWD.L, free | drift −53, −108, −163 | drift 1, 2, 1 |
| Bass | 140 | FLOW | FWD.L, free, six passes | drift −53 to −300 | 6 to 29, no drift |
| Drums | 120 | BEAT | retrig every pass | step x4 | step x2 |
| Drums | 120 | BEAT | FWD.L, free | step x4, drift 1, 1 | step x2, drift 1, 1 |
| Drums | 120 | FLOW | FWD.L, free | step x4, drift 1, 1, 1 | step x2, drift 1, 1, 1 |
| Drums | 124 | BEAT | retrig every pass | step x9 | step x2 |

A FLOW pass restarts at the sample's edge on the block where it ends, so its start moves inside one 32-frame block (under 0.7 ms) and does not add up. Drift for the drum loop stretched to 124 BPM in FLOW and GRAIN could not be read: the correlation against the source is unreliable once the content is stretched.

The HOLD regression in `reference/multitrack.py` (eight lengths, engage in flight, shorten, release) passed on both builds. All 21 host tests passed. Listening files were rendered for the author from the same runs and stay local.

Package `public/digitakt-ii-modules/elastic/0.1.0-experimental.4.mwrm`, 50,200 bytes, SHA-256 `8e56fbd10ee44ad385db82c0b4a54fb5cd7d877bfcb36d2b2f9dbce8b92e1c5e`, built twice to the same bytes.

The owner released this version without a hardware test (`sdk/approvals/digi-release-waivers.json`). Only the sound-chip player changed, so the screens are unchanged and the experimental.3 screenshots stay, with their original capture version and hashes. The library shows it as hardware untested.

Still to do on a unit: the test procedure on this exact package, a retrig at a non-integer tempo (for example 124 or 140 BPM) and FWD.L running for several minutes against a kick.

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

### Test procedure: elastic 0.1.0-experimental.3, 2026-12-18

Ran `npm run test:procedure -- digitakt-ii:elastic --package public/digitakt-ii-modules/elastic/0.1.0-experimental.3.mwrm --no-unit` at `f745915e1d3e`. Step 1 passed the module checks and step 3 identified the package above. The 50,200-byte download uses 48,624 bytes of the base's module pool, including alignment and loader overhead. The earlier linked image had a different layout.

The generic runner has no automated Digitakt II checks for steps 2 and 4–10. No new unit work ran. The manual USB checks and the author's listening report above are the separate evidence for steps 11 and 12.

| Case | Risk | How checked | Result |
| --- | --- | --- | --- |
| MODE boundaries | Display disagrees with player | Ran `python3 -B -m unittest discover` in this folder | All 21 passed. The native knob returns BEAT at 0–42, FLOW at 43–84 and GRAIN at 85–127. The previous assertion expected retired rate banks. |
| Identical reinstall | Lose another module | Earlier 0.4.0 USB check | Six hashes unchanged |
| Device loss during sync, removal with a saved kit and project reload | Missing machine after restore | Release hardware | Not run at the owner's request |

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

LP14 used the linked export. The 0.3.1 loader could not install the player
separately. The 0.4.0 check above used the standalone USB package.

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

## Earlier Elastic prototypes

[EL06 through EL09 observations, costs and limits](https://github.com/repeat98/modwerk/blob/6709113dbe61de6457afd9da1a8ff9d9b9437cdd/sdk/digitakt-ii/modules/elastic/TESTING.md#previous-elastic-checks-17-december-2026) cover the retired rate banks and earlier play modes. They describe the original experimental release only.
