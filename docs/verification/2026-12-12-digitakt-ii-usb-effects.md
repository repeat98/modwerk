# Digitakt II USB effects, 12 December 2026

**Development only.** Fourteen effects build separately. The first thirteen passed individual
USB trials and Undo on the revised receiver. Scat Johnson passed a separate trial on the
14-slot receiver. All 14 restored twice on the unit. Assigned updates passed after
the inventory fix. The released base still lacks this receiver.

## Build

- OS 1.17 input SHA-256 `26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5`.
- Development base `a95e78de`. Linked image SHA-256 `fba28bda2483044651756ab42be86ac1fccae01ea4d5d8e3c538c80a471477e7`.
  Running set CRC32 `3927b2df` over 114,756 bytes. Retired after the two failures below.
- Revised development base `addaa6b2`. Linked image SHA-256 `6292faa5ed9d68f438c667c63a0b01086ebb9879c6a2190a499d80a2833a514a`.
  Running set CRC32 `35f977c2` over 115,076 bytes. Installed for the USB checks below.
- Controller `11b8e192` in RAM, linked SHA-256 `e43eb1006f5c4eed61dab6c7bafad8ab8a031e20a422ae161adebe59fc04adc6`.
  Running set `0de5771b` over 115,860 bytes. The controller and menu checks on interim `343605c1` confirmed a different stock widget still drew an unrelated label.
- Controller `f2422041`, linked image SHA-256 `acf501e78b5ec49bfd36eb086d9f0a86f93a8d30aeb7d27c8e1f34f40312f6a0`.
  Running set `6ff90044` over 116,224 bytes, RAM boot CRC `98e2d2e3`.
- Recall fix `1f2c0a86`, linked image SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.
  Running set `92ea33af` over 116,996 bytes, RAM boot CRC `b8b4e99d`. Both sound-chip images match `addaa6b2` byte for byte.
- Missing-insert fix `3fe36c4e`, linked image SHA-256 `554e8e204d1cec079081d3432327a1391f119b1767ffb1153dfa9bbf751abbf2`.
  Running set `29b05376` over 117,644 bytes, RAM boot CRC `2f4117c2`. This preview checked both the identity and the development flag.
- The [effects build](../../sdk/effects/README.md) now emits 14 USB packages totalling 165,952 bytes.
  [Scat Johnson](../../sdk/digitakt-ii/scat-johnson/README.md) adds 14,528 bytes in the last slot.
  [Midiverb](../../sdk/digitakt-ii/midiverb/TESTING.md) carries the engine and 225 programs in 59,552 bytes.
  Its [licence](../../sdk/digitakt-ii/midiverb/LICENSE) distinguishes program data from the engine.
- The installer in this branch still pins 0.2.1 `af1dd2ab`. A separate release build matched its pinned hash. Its loader lacks the package feature.

## Building without an external SDK

A temporary source tree omitted the entire legacy vendor catalogue and used an empty home.
An isolated Python process refused imports under the old SDK name and reads of the old checkout.
A deliberately invalid legacy compiler setting had no effect. Modwerk's builder reproduced
`af1dd2ab` byte for byte after moving the development kit edit into the existing overlay.
That move changed the development package's source metadata to `f7e39be8`. Linking with
the local TypeScript builder still reproduced the exact `3fe36c4e` test image above (FX17).
The four published USB modules and all thirteen initial effect packages matched their hashes.

The base-only installer fetched just its own catalogue and bound package over local HTTP.
The worker service, independent preflight and direct SDK link agreed on the MW01 release image
`e95f5154dcdafef042793fc66abce27c9d9c5bea41397698921b56becef83521`.
Shared catalogue tooling for other builds, historical source records, credits and compatible
file formats remain in the repository. The Octatrack package rebuild check passed unchanged.

## What ran

| Check | Observation |
| --- | --- |
| Software procedure | 1,121 SDK tests executed and 84 skipped in 173 jobs on `f2422041`. The procedure has no Digitakt II hardware driver. USB identity and meter readings below were taken separately through the unit queue. |
| Controller emulation | Main UI reached. Identity matched the linked build. FET76 and Midiverb each entered trial. With no sound chip, Keep returned busy. Undo restored zero live modules. The pending reset still needed the sound chip. |
| Combined boot | The linked development image reached the main UI with both processors running. The simulated audio link reported no missed blocks or processor halt through startup. |
| Paired trials | Sent Mackity and Midiverb separately through the emulated controller's SysEx router. Waited for the sound-chip acknowledgement and compared each complete engine in its slot. All 3,168 and 59,456 bytes matched respectively. Undo after each returned to zero active modules with both status masks clear. No physical USB, Keep or listening test. |
| Sound-chip format | The boot stream check reported no errors on the stock and development images. |
| Host loader and simulated receiver | 4,693 blocks matched the installed images and both acknowledgement locations. Checked gaps, reordered and corrupt data, retries, cache operations and dispatch. A host rollback during a Midiverb update restarted the previous payload with a new token. |
| Private program bank | Rebuilt all 13 packages byte for byte with the standalone bank input. The table generator worked outside the checkout and refused a different input. |
| Independent instances | Two L1 delay lines. Interleaved renders matched separate runs. Insert and send tests kept a playing instance in its own buffer when the other moved. A third simultaneous choice was refused. |
| Kit recall | The host fixture switched kits, removed and reinstalled an effect, saved an unrelated change and restored the original settings. The second Midiverb waited for eight complete load windows in playback after recall. |
| Website | Local HTTP served the 13 package hashes and matching payloads. The preview's inventory test requested only Phaser when only its installed hash differed. Ordinary builds omit the preview. |
| Real unit, earlier build only | Digitakt II development 0.2.1, set `eb82d003`, 108,636 bytes, zero live modules. Across 13 half-second windows of 750 blocks each, DSP averaged 41.69% and peaked at 45.08%. Playback was left as found. This is not a pattern benchmark or a Midiverb price. |

## On the instrument

On the first receiver, with a scratch project and no modules kept (generation 16), Mackity entered
trial and Undo returned to zero live modules. The unassigned Midiverb and VCA160 trials each
stalled the DSP block meter. Their failure masks were 0xe4000000 and 0xe0080000 respectively.
The controller took Undo but the DSP did not acknowledge the reset. After each owner power cycle
the meter moved, the masks cleared and the original empty inventory was still present.

On the same unit, the owner reported that NO could not leave the empty MODULES page. A remote NO
left the frame unchanged. The owner supplied a photo of a controller exception. The meter had been
moving and there were no modules or trial. After a restart the original inventory was intact.
The controller simulator reproduced a fault on NO from empty MODULES and STATUS. With a row in
SETTINGS, NO returned to the parent.

## Corrections

- Run cache maintenance from L1. After each cache register access, leave twelve unrelated full
  instructions. Write back and invalidate both data caches together, then invalidate the instruction
  cache. See the SHARC+ Core Programming Reference rev 1.4, chapters 8, 9 and 32. The paired simulator
  used its optional type 26a handler for SYNC. It models instruction flow without hardware cache timing.
  VCA160, Mackity and Midiverb matched byte for byte and Undo cleared both masks with the revised
  receiver on controller build `b4b95dc8`. The final menu build has an identical sound-chip image.
- Give the stock key handler an inert item on empty pages. The simulated controller on `addaa6b2`
  returned to the selected parent row after NO from STATUS, MODULES twice and SETTINGS, then to the
  main screen. The host regression exercises empty and populated lists, including without Remote Ctrl.

## Revised receiver on the instrument

On `addaa6b2`, each of the 13 packages was the only module in a USB trial. Each reported
one matching live module, no DSP pending or failure bits and a moving audio meter. After each Undo
the DSP acknowledged reset and the previous empty inventory was still generation 16. The longest
receipt was Midiverb at 3.77 seconds after controller acceptance. These were unassigned transfers.
They cannot establish processing cost or audio quality. NO returned to the parent from STATUS,
empty MODULES twice and SETTINGS. With the insert and send fixes in RAM the logo clipped like the
other headings. The small list icon was unchanged.

On scratch pattern A04 with `11b8e192`, the first PROG step moved from 1 to 2 on both a send
and an insert. The send also reached 102 and the middle bank could be selected from either direction.
The old mapping rounded some of the 102 positions back a step. The regression checks every position
for 1 to 128 choices, both directions for PROG and at least ten detents in MV2 on the send. The two
send names distinguish the Delay return's routing to the Reverb return. Both returned to stock and
track 16 returned to its stock FX page before Undo.

| A04 during playback | Half-second windows | Mean DSP | Peak block |
| --- | ---: | ---: | ---: |
| Stock sends with the package ready | 4 | 44.33% | 48.63% |
| Delay replaced by MV1 program 1 | 10 | 49.38% | 51.31% |
| Delay replaced by MV2 position 102 | 5 | 52.50% | 54.05% |
| Delay replaced by MV2 position 54 | 5 | 45.24% | 47.25% |
| Delay MV2 position 54 and Reverb MV1 position 43 | 6 | 45.63% | 47.45% |

Replacing a stock send also removes its DSP cost. These short readings do not set admission prices.
A third concurrent Midiverb was refused. See [the digital audio checks](../../sdk/digitakt-ii/midiverb/TESTING.md#digitakt-ii-over-usb)
for silence, tail and gain measurements. These runs ended with Undo. No project was saved.

## Whole set on the unit

On `f2422041` the insert showed program 2 and MV2 after the banner cleared and after switching to
SRC and back to FX. On the send, 27 steps from 1 reached 28 and ten steps on BANK reached MV2.
The stock widgets used for choices had drawn waveforms or BPM even when the formatter was correct.
The FX page now reads the choice from the sound and draws its word.

The owner had a scratch project open. The stored inventory was empty at generation 16. Kept Mackity,
tried Midiverb and undid it, then kept the other twelve including Midiverb. All thirteen were on and live at generation 29. All 13 reported hash prefixes matched
the package files. The meter averaged 41.94% with a 44.87% peak over nine half-second windows
stopped with no assignments. Undid a removal of Mackity. When undoing a Midiverb removal the first
local driver incorrectly expected an open trial while the DSP reloaded. The unit had already returned
to normal. A fresh query confirmed all 13 packages and clear masks.

Restarted the same controller from RAM. During the +Drive restore the controller already reported 13
live modules while the DSP still had pending transfers. The site now waits before opening a trial and
checks the identity again at the end of that wait. All 13 hashes matched after restore, the DSP pending
and failure masks cleared, and load averaged 42.03% with a 45.36% peak over six windows. Repeated the
Midiverb removal and Undo. After the DSP finished reloading, the 13 hashes and generation still matched.
Removed just the test packages one by one and verified the empty set at generation 42 before and after
a second RAM restart. These are warm restarts. A physical power cycle with this full set is untested.

**Unsaved track controls on the earlier controller.** After changing Midiverb on track 16, choosing the stock
effect showed the original controls immediately. After a RAM restart the stock Overdrive and SRR
Routing controls differed from the original capture. Restored them on the stock page. After another RAM
restart the entire FX area below the header matched the original capture. No project save was issued.
Check both explicit project save and the unsaved work state before release. A correct page immediately
after choosing Default does not prove that the edit persists.

## Replacing just the sound code

With `f2422041` still running, kept Mackity and Midiverb together at generation 44. Selected
MV1 program 28 on Delay, captured A04 over USB, stopped and restored the stock send. Sent a
private comparison build of Midiverb with one pole of smoothing on each wet output. The 96-byte
header and the program data were identical. Only the sound code differed. Package SHA-256
`f24166cb34221b317cc51bf7ca0fe940f74b61bb8e032eeeb879224bda972d94`.
Two modules remained live, the running base CRC stayed `6ff90044` and the DSP acknowledged
59,456 payload bytes. Repeated the same send test, restored stock and undid the update. Both
original package hashes were present at generation 44. Removing the two test modules left the
original empty set at generation 46. The owner chose the original sound. The comparison build was removed from the beta.

The last second of each three-second stereo loop capture measured −22.76 and −22.82 dBFS RMS.
The band from 6.5 to 24 kHz measured −50.74 and −55.32 dBFS. These are measurements of the whole
mix. The high band includes musical content. The stop points differed, so the two tail recordings
cannot establish the difference in decay time. See [the matched host renders](../../sdk/digitakt-ii/midiverb/TESTING.md#digitakt-ii-over-usb).

## Working kit recall

On OS 1.17 a native Overdrive turn in simulation changed the live kit and the serialized sound
in the startup copy. A direct insert choice had only updated the live controls. On `1f2c0a86`
an accepted choice updates the six associated sound fields in both places. Setup and send
edits update only the linked FXI1 block. An edit does not issue SAVE PROJECT.

The software procedure ran 1,122 SDK cases with 84 skipped in 173 jobs. The host test compares
whole synthetic kits including an unaligned last sound, another linked block, a missing runtime
record and the archive. The paired boot reached 8,006 frames with no missed block or halt.
The preview served the same 13 package hashes. Its 59 focused tests and the normal build's
128 focused tests passed.

On the owner's Digitakt II in USB Audio/MIDI mode, the RAM controller started with an empty
set at generation 46. The checks below compare the panel area below the transient header.
Each restart used the same RAM image. The scratch project stayed open throughout.

| Case | Result |
| --- | --- |
| Unsaved insert and send | On A04, chose Midiverb on track 16, MV2 program 3. Put Mackity on Delay and set In Trim to 13. After a RAM restart both package hashes matched at generation 48. Delay matched its capture and Trim read 13. After restoring Delay, the entire insert area matched too. |
| Return to stock | Set Midiverb Input Level to 66 on track 16. Chose BR OD SRR, left the page's stock values untouched and restarted from RAM. Both the track FX area and the Delay page matched their original captures pixel for pixel. |
| Two kits | With Midiverb MV2 program 7 on A04 Delay, switched to A03. It matched its original stock Delay. Switching back to A04 restored the Midiverb page including MV2 and program 7. |
| Missing package | Removed Midiverb with Keep. Delay went back to stock. Put Mackity on Reverb, changed In Trim to 17, then reinstalled Midiverb. Both sends were present. After switching Reverb back to stock the Midiverb page matched its prior capture. |
| Put back | Restored the stock Delay and Reverb pages, removed the two test packages and confirmed the original empty set at generation 52. |

## Default settings during playback

On `1f2c0a86` the same scratch A04 played at 120 BPM with the slot empty and with one effect on
track 16. Airwindows Chorus took the Delay slot instead. The single-channel pass sent MIDI note 60
to channel 16 at velocity 48 every 250 ms. The second sent note 60 on channels 1–16 at velocity 20
every 125 ms with a 55 ms gate. The channel count says what was sent, not how many voices played.
Each condition used eight full half-second windows (750 blocks each) after dropping the first window.

The figures are percentages of a 666,667-cycle block for the whole DSP. Each peak is the highest
block reported across the windows. The mean is the average of their means.

| Effect | Single stock peak | FX mean | FX peak | 16-channel stock peak | FX mean | FX peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| airwindows-chorus | 48.37 | 44.53 | 46.47 | 56.05 | 52.11 | 55.02 |
| fet76 | 48.42 | 45.60 | 50.11 | 55.44 | 53.23 | 57.27 |
| flanger | 48.31 | 45.99 | 50.10 | 56.95 | 53.74 | 59.04 |
| fuzzbox | 48.39 | 45.84 | 50.02 | 56.62 | 53.48 | 58.55 |
| lofi2 | 48.41 | 45.71 | 49.82 | 57.04 | 53.40 | 58.05 |
| mackity | 48.35 | 45.29 | 49.48 | 56.79 | 53.01 | 58.16 |
| midiverb | 48.35 | 50.99 | 55.14 | 56.84 | 58.63 | 63.62 |
| phaser | 48.42 | 45.43 | 49.59 | 56.27 | 53.15 | 58.33 |
| resonator | 48.62 | 45.13 | 49.20 | 56.67 | 53.20 | 57.14 |
| transient | 48.39 | 45.47 | 49.68 | 57.03 | 53.10 | 58.28 |
| tuned-comb | 48.37 | 45.88 | 50.07 | 57.00 | 53.60 | 59.01 |
| vca160 | 48.30 | 45.31 | 49.61 | 55.52 | 52.98 | 57.77 |
| vibrato | 48.39 | 45.73 | 49.89 | 56.93 | 53.42 | 57.92 |

After each trial the panel returned to stock and Undo left the empty set at generation 52.
The 48 kHz stereo USB captures reported no stream warnings. These short measurements cannot
establish listening quality, absence of dropouts or a worst-case price.

## Two saved projects and an absent insert

The `3fe36c4e` software procedure ran 1,123 SDK cases with 84 skipped in 173 jobs.
The paired simulator reached 8,017 frames without a missed block. A host test checked the
six words reaching the audio frame while a saved engine was absent.

On the unit, with the controller in RAM and an empty set at generation 52, the owner authorised
two new scratch copies. The comparisons exclude the transient header.

1. Saved the stock A04 in slot 023. Kept Midiverb at generation 53 and saved A04 with track 16
   on MV2 program 3 in slot 024. Loading 023 restored stock. Reloading 024 restored the exact FX panel.
2. Removed Midiverb with Keep. The panel read MVRB MISSING. Turning B and F by 24 detents each
   and reinstalling restored the original bank and program with the same panel pixels.
3. Removed Midiverb again. Explicitly choosing the default restored the stock page. Loaded 023
   with A04 on track 5, confirmed the stock send page and the original empty set at generation 56.

These RAM restarts left `addaa6b2` in flash at the time. No cold boot or listening result follows from them.

## Scat Johnson and in-place updates on a048189e

Installed the 14-slot development build on the owner’s Digitakt II. Linked FX18 SHA-256
`48f8f88cc4e433457a60bbc9b6f295d9898f93b80aa46024919d59e4dbd8e6c5`.
The unit reported `2c11b19c` over 118,644 bytes, flash boot, empty set generation 56.
A second checkout without the external SDK reproduced the image, the four published packages
and the 14 preview packages. The local HTTP preview served all 14 matching payloads.
A paired emulator loaded and undid Scat and Midiverb separately.

- On track 16 of A04, selected SCAT JOHNS, changed SEED and DENS and opened FX Setup.
  Five half-second playback windows averaged 45.77% total DSP with a 50.60% peak.
  A three-second stereo recording of the mix had signal. This does not isolate the wet output,
  price the effect or establish DDR headroom. Reselected the stock insert and undid the trial.
- Exercised the website’s Dt2Link, package planner and MIDI protocol through a local MIDI adapter.
  Installed two packages with different display-name bytes to simulate stale versions, keeping
  their sound code unchanged. The unit saved both at generation 58. On track 16 with MV2 program 3,
  cancellation and Undo each returned to the same two hashes and unchanged FX controls.
  Updating the installed set then saved both current packages at generation 60, in place.
  The panel below the temporary title matched pixel for pixel. Track 15 showed the stock controls
  during setup and was returned to its original displayed values before the update.
- **Full-set interruption.** With that Midiverb still assigned, the frontend added the remaining
  twelve packages. It reached the last trial. The unit stopped answering during final confirmation.
  After each of two owner power cycles, all 14 hashes and the assigned MV2 program 3 came back
  (generation 72). A full page of live names stopped the older build answering again. Its reply
  array lacked space for the loader's four-byte header. The website and CLI now use SET for IDs
  and request only pool counters from MODS. The trace cannot establish the cause of the first stop.
- **Updates at capacity.** Still on the flashed build, changed only package name padding for
  Midiverb and Scat Johnson to produce different hashes. With Midiverb still assigned, the
  frontend selected exactly these two for update. Keep returned all 14 original hashes at
  generation 76. The MV2 program 3 panel below its header was unchanged. This tested replacement
  and recall, not a change to the sound.
- **Corrected inventory.** Development build `15ab3a57` (run `3002b8c3`, 118644 bytes) booted from
  RAM with the same audio image. All 14 packages restored. Read the five MODS pages twice,
  repeated both version changes through USB and read all five again. Each returned exactly the
  expected IDs. Generation 80, all 14 original hashes, identical MV2 panel. A host MIDI port
  close timed out after the checks. The next session connected and verified the set again.
  Returned track 16 to stock and track 5 to its original send page, removed all test packages
  and checked generation 94, zero live or saved, identical panel below the header. Scratch
  project 023 remained active. No new flash or project save in this test.

## The transfer screens and Default

Development base `25911b99`, linked SHA-256
`ec7018521f87ca3402d0b3bfc44b200aa8ef020436761e511998cddd70ce2483`.
Running set `c6667539` over 120,872 bytes, boot CRC `98fee628`. The isolated build
reproduced the exact image and all 18 packages. The published base still matched `af1dd2ab`.

- Software procedure passed its automated steps (1,127 SDK cases executed, 84 skips).
  The separate host transfer test used OS messages with a short last packet and covered
  timeout, the stock prompt, the starting animation and return to idle. The paired simulator
  loaded and undid Midiverb. It timed out waiting for an OS upgrade reply. The OS transfer
  result below is from the unit.
- On the owner's Digitakt II in scratch project 023, booted this controller in RAM over
  `a048189e`. The Midiverb trial showed MODWERK SYNC, RECEIVING MODULE at 48%, then
  STARTING MODULE. The box cleared on acknowledgement. Undo left generation 94 empty.
- Double-tap FX showed Default. The site's USB code added the first five inserts.
  The [guide capture](../../public/base/dt2-insert-fx.png) shows Default loaded and the
  cursor on FLANGER. The Mac test helper blocked in CoreMIDI closing its port after all
  five saves. A fresh session verified the hashes at generation 99. Removed the five
  through the site code, returning to the same send page at generation 104.
- Sent the same image again for a RAM boot. BASE UPDATE showed RECEIVING OS at 49%.
  The overlay cleared for the unit's own UPGRADE OS NOW? confirmation. RAM boot returned
  the expected CRC, zero live or stored modules and the original panel below the header.
  This did not test a flash or a website upgrade.
- Paused after one Midiverb chunk for 12 seconds. The box cleared and the partial transfer
  disappeared. A subsequent Scat Johnson trial with no host activity for 12 seconds rolled
  back. Both returned to the same panel and original empty set at generation 104.
  Neither test involved physically disconnecting USB.

## Local base installation rehearsal

Run `node scripts/digitakt-ii-install-preview.mjs /private/builds.json` in place of
Vite after staging the [effects preview](../../sdk/effects/README.md#commands).
Use a local API at the configured origin. Keep the two development packages and
the JSON outside Git. Each of `first` and `update` in the JSON holds the relative
package `file`, package `sha256`, source `commit`, four-character `version`, linked
SYX SHA-256 `image`, and `target` with integer run `crc` and `bytes`.

1. With backups and the stock recovery route ready, connect the instrument on OS 1.17
   at `http://127.0.0.1:5173/#digitakt-ii/setup`. Choose the original file if prompted.
2. After the first install, sync a set, Keep it and assign effects in a scratch project.
   Save the project. Leave the effects assigned.
3. In the same browser, open `/?dt2-update#digitakt-ii/setup`. After the update, verify
   the kept set and on/off states, play the project and check the assigned controls.
   The owner confirms each install on the instrument.

| Step | Base source | Image SHA-256 | Controller CRC32 and bytes | OS messages |
| --- | --- | --- | --- | ---: |
| FX19 | `e38d68927` | `2bd42db2bed65de9b4f86c80cc82eb8e026be74d5495c789c2e36caaacefb574` | `3002b8c3`, 118644 | 1129 |
| FX21 | `57b01908b` | `0a8a2ee5dd29bb7433ba6a5c9c49e7e74b1713a4384ada7a5596b47a1a8ef582` | `14bb5c3c`, 149760 | 1142 |

Fetched each package over loopback, built from OS 1.17, ran the independent preflight
and matched the two linked files byte for byte. In a separate DOM rehearsal, simulated
MIDI received every expected message. The guide waited on reconnect, on pending effects
and on a changed inventory. Setup offered the update only on its predecessor.
The first rehearsal missed two failures. Selection rejected the loopback pin and
the send check counted the build records as OS images. Repeated both steps with
the actual selection and worker outputs, including both JSON files before the
single SYX file. After the fixes the owner reported that the flow worked well.
Individual install stages and post-update parameter recall were not confirmed separately.

In the paired emulator, FX21 accepted the Midiverb package and returned to an
empty set on Undo. Asking for an OS transfer after Undo timed out at the first
message on FX20 and FX21. A separate attempt to exercise the progress screen
left three calls queued. Neither run showed the upgrade prompt. On the unit the
earlier base accepted the FX21 upload for a RAM boot. This tests staging only.

FX21 opens with the original 128 × 64 Spiral artwork. In a cold emulated boot, all 116
framebuffers matched the GIF sampled at 30 Hz, including the final hold. The normal UI
started after the animation. The paired controller and sound simulation reported no
missing audio blocks at startup. The owner saw Spiral in a physical FX21 RAM restart and
reported that the LEDs did not flash. FX21 changes only the display. The exact
timing on the unit was not measured.

## Spiral panel lights

FX31 development image SHA-256 `54d14c7164612dcea3c0d4846076476996e583c8f0f3f3bd8d4b48aed64f1bb7`.
The emulated cold boot matched all 116 OLED frames from FX21 and all 49 panel
positions on each tick of the light study. The last light went dark at tick 102.
The paired simulation reached the main screen with no missing blocks or halted
processor. The sound-chip image matched FX21 byte for byte. FX31 was a simulation only. The owner saw red across most of the panel
during the waves on [FX32](2026-12-12-digitakt-ii-endurance.md#short-comparison-on-fx32).

FX33 development image SHA-256 `903b3301c9a894bce9b5a94bea703b0ea92376b1fee9b13957fd861efc4aaf08`.
The [device profile](../../sdk/tests/test_dt2_spiral_panel.py) shortens each wave
to two ticks per key with the TRK highlight and leaves the eight page dots alone.
All 116 display frames matched FX31. During the simulation at most 13 keys
were lit together in a wave, down from 39. The separate chase lit at most three.
Paired startup reported no missed blocks or halted processor. The sound-chip
image matched FX19 byte for byte. On the owner's unit, RAM boot CRC `07544dc6`,
controller `561b94c0` over 150,612 bytes, the panel returned to A04 track 5,
MV1 program 27. All four module hash prefixes and flags matched generation 116.
No project write or flash. The SDK procedure passed its software checks with 1,132 tests and 84 skips in 180 jobs.

The owner reported that the waves still filled the panel red on FX33.

In the FX36 RAM calibration (`e0bb5d67`), trig 8 received the original
idle command 0x01. The owner's clip shows it red during the color check
and all eight trigs red when the other seven receive the same command.
Trig 6 (0x6a) appears pale. Changing just the off value to zero in FX37
removed the red trail. The initial FX37 boot reported RAM, CRC `f0740a8f`.
During the replay the owner pressed YES to install FX37. The Mac client
hung in CoreMIDI port disposal. A fresh read confirmed normal boot,
controller `7bd0720d` over 150,608 bytes, four modules at generation 116.
The SDK procedure passed its software checks with 1,133 cases and 84 skips.

The FX37 recording shows uneven pacing. The first red trig appears near
3.71 s. The chase ends by 4.17 s, compared with about 0.97 s in the art.
Matching the screen against the GIF shows frames 30 to 41 taking about
0.79 s, then frame 75 appearing around 4.17 s. The camera recorded about
24 frames per second. It cannot resolve the onset of every light.

FX38 development image SHA-256 `6abf2acf3d328745da5acd02780b0a2135dd6f29e7595f70627ee6c095f564d6`.
The frame counter and timer drive the OLED and panel together. A delayed
callback compares the visible keys with the current cue, skipping expired
pulses. The [pacing check](../../sdk/tests/test_dt2_spiral_pacing.py)
exercises a slow interval, a burst of callbacks, timer wrap and a skipped
chase. The [boot palette check](../../sdk/tests/test_dt2_spiral_boot.py)
covers all 99 releases on the full profile. The emulated boot matched
all 116 OLED frames and the panel went dark by tick 100. The audio image
matched FX19 byte for byte. Paired boot reported zero missing blocks.
RAM boot on the unit returned CRC `d2fdb210`, controller `1d59a69d` over
150,756 bytes. A01 track 16 returned with four modules at generation 116.
The owner reported that the FX38 timing looked right. The SDK procedure ran
1,134 software cases across 182 jobs, with 84 skips. It did not drive USB.

## Private 0.3.0 candidate

[Rehearsal](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md#rehearse-the-optional-effects)
from source revision `ac7582581`. Two independent builds produced the following files.

| Item | Result |
| --- | --- |
| Package SHA-256 | `e7320e9e1caa987143bd01f54886b471d8f5b4ff9d1959f0386289aed686a168` |
| OS 1.17 base image SHA-256 | `c688a7484202b9cf58f8b8f3164a1ec31131bff253a637a30240db817e7e0f54` (2,331,296 bytes) |
| Controller | `988309a6` over 144,180 bytes in simulation. No development fields active. |
| Sound chip | Matched FX33 byte for byte. Fourteen empty effect slots, no package installed by the base. |
| Paired emulator | Booted with zero missed audio blocks. Refused screen, key, encoder, freeze, RAM boot and storage test commands. |
| Paired trials | Scat Johnson and Midiverb each entered a trial from an empty set. All 14,432 and 59,456 engine bytes respectively matched in their sound-chip slots. Each Undo returned to zero active packages and clear masks. |
| Private storage | Read the file back and compared every byte. The public manifest stayed unchanged. |
| Site | The local worker built the same file from OS 1.17. First install and upgrade from 0.2.1 passed with simulated MIDI and a local manifest using the private download. Changing a single enabled effect hash selected just that package for each of the 14 effects. |
| Hardware | This exact candidate has not been installed. The earlier playback and recovery results belong to the development builds. |

### Local setup and the API

Use a separate local Worker for a second preview port. Its `APP_URL` must
match the preview origin and that preview's `/api` proxy must point to it.
The two previews used 5173 → 8788 and 5174 → 8794 on 127.0.0.1. Sharing the
first Worker produced a 403 on the second port even when the OS file and
catalogue checked out. Both origins then passed their own build request,
and the servers rejected each other's origins. A guest DOM test of the
candidate's build hook passed both real access requests, fetched the
catalogue and package, ran the builder service and preflight, and matched
the private image byte for byte. The local usage counter was unconfigured.
No firmware was sent.

### Spiral timing revision of 0.3.0

Built twice from `c56d26f9e` with identical results. Both private publication
dry runs matched. No public manifest changed.

| Item | Result |
| --- | --- |
| Package SHA-256 | `9db171b95515befa13561e503bb96fdf2a906d2f94dea56ea81134bc97d73331` |
| OS 1.17 image SHA-256 | `f017658dbc7b45c857a891637828524cd78ddebd55b6bd631e71cff02697106f` (2,331,424 bytes) |
| Controller | `03e93525` over 144,324 bytes. Development commands refused in simulation. |
| Boot | All 116 display frames and 198 individual panel messages, including 99 clears, matched FX38 in the emulator. |
| Sound chip | Matched FX38. Fourteen empty effect slots. Paired boot reported zero missing blocks. |
| Paired trials | Scat Johnson (14,432 bytes) and Midiverb (59,456 bytes) each matched the uploaded engine in memory. Both trials returned to an empty set on Undo. |
| Private site | Guest build matched the image. Member download used local storage. Simulated MIDI passed first install and update. Changing one enabled package selected only that update for all 14 effects. |

### Syncing more than one module

The owner's recording of the local site on port 5174 shows the unit reporting
0.3.0. Adding FET76 took the visible count from two to three. Adding Euclidean
Scale, Track Names and Air Chorus took it to six. The recording establishes
the version and counts. It cannot identify the controller CRC or confirm a
cold restart. During that second sync the old dialog resized and restarted
the progress bar at each save.

The local previews now accept the two pinned Spiral development builds for
sync independently of the exact installer target. The effects release also
accepts packages. Set review and preparation passed for all 91 pairs of
effects against a recorded four-module inventory on both development
controllers and the private release profile. DOM and simulated link tests
kept the same progress bar and Cancel control across three transfers, and
a disconnect before the final inventory read produced no success message.
A second owner recording on 0.3.0 showed a sync from zero to eight modules.
The updated review showed artwork, but the transfer said “Preparing modules…”
at 63% and dropped to zero on saves. The completion wording belonged to the
older link. A preview tab can retain that link when the view changes. The
dialog now uses the actual package order as a fallback. A DOM replay of the
eight modules kept the same dialog, bar and Cancel control through 16 send
and save states, both with and without the new link fields.

### One on-device display for the whole sync

Private 0.3.0 from `aaeb42363`. Two builds and the hosted download dry run
agreed. This changes the controller and site. No effect package changed.

| Item | Result |
| --- | --- |
| Package SHA-256 | `17ba7bc2113d920eeff9f006fff67c3dc7d448b6c9d824df593c6c162c9d7837` |
| OS 1.17 image SHA-256 | `e40cbc271e497b5ee867486634b9d1a5589654e75f8a7aef0809cd4a8c5ba073` (2,332,192 bytes) |
| Controller | `e7c906c9` over 145,548 bytes. Fourteen separate effect slots. |
| [Display test](../../sdk/tests/dt2_batch_host.c) | Eight consecutive packages with idle gaps before each save. The dialog stayed open, progress never went backwards and only the final acknowledgement showed 100%. Cancel, timeout and the OS prompt cleared the display. |
| [Link test](../../src/engine/elektron/dt2-sync-progress.test.ts) | One position per package and a single end marker after the verified list. Cancelling during package three retained the first two. Older bases received no display messages. |
| Paired emulator | Zero missing blocks on boot. Verified all eight positions, completion and abort, refused malformed requests and all six development commands. |
| Paired trials | Scat Johnson (14,432 engine bytes) and Midiverb (59,456) each matched the uploaded engine in memory. Undo returned each to zero active packages and clear masks. |
| Local installer | Site build and private download matched the file. Simulated first install, update from 0.2.1 and upgrade from controller `03e93525` passed. On that same-version upgrade a missing module prevented confirmation until the eight-package inventory matched. |
| Site checks | 339 tests passed across 28 files. TypeScript and ESLint passed. All 91 effect pairs passed set review and preparation on both private 0.3.0 controllers. |

The owner reported **one dialog and one bar for the entire multi-module sync**
on the physical Digitakt II after the local update. The report concerns the
panel. A [later USB read](2026-12-12-digitakt-ii-isolated-usb.md) confirmed
controller `e7c906c9`, the batch flag and two kept modules. Verification
after a cold restart is still open.

The SDK procedure on this candidate completed 1,135 cases across 183 jobs
with 84 skips. Its unattended steps did not drive the instrument.

The [program-data exclusion](../../sdk/digitakt-ii/midiverb/LICENSE) still
applies to the assembled Midiverb package. The private checks establish
playback and transfer behavior only.

## Hardware work remaining

See the [playback and headroom measurements](2026-12-12-digitakt-ii-endurance.md) for the split run on FX20 and FX21.

Follow [the release checks](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) in a scratch project.
The host needs the matching [USB identity](../../sdk/machines/digitakt-ii/LINK.md#development-fx-packages).

1. Verify the sound of each insert and send. Check early Keep, cable loss, retry and power-on recovery.
2. Price each effect against the same pattern with its slot empty. Measure both the worst block and
   the average under modulation. Repeat the two-instance test on independent tracks and sends, including
   bank changes, loud tails, busy patterns and the refusal of a third.
3. Save a project with an absent effect after changing a different effect. Reinstall and check
   the original tag, settings, locks and send levels.
   Check normal restart and SETTINGS held at startup. Restore the initial inventory.
4. Verify USB modes, Overbridge, the full hour of playback, stock recovery, and the website's upgrade from
   0.2.1 on the eventual release candidate. Keep the public catalogue and registration unchanged
   until the owner reviews the hardware results.
