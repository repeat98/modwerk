# Mute Modes measurements

Recorded 7 October 2026 for `0.1.0-experimental`; 0.2.0 to 0.2.4 below, upstream `6f9e5bc9db0ae9fa99fa2f2a0f4de1fdb8e9a136` (0.2.2: sambanks/octabam `08bffd529c0f301708bcb2d48759e54e11f59858`).

## 0.2.5: NEIGHBOR chains, THRU / PICKUP, a muted trig's locks, keyed chains (2 and 3 December 2026)

### Test procedure on the package that ships (11 December 2026, no unit)

Run by the owner's agent while finishing this pull request, after `main` was merged in: `npm run test:procedure -- mute-modes --no-unit --no-emulator --package public/octatrack-modules/mute-modes/0.2.5-experimental.mwrm`, on package `0c80d1a1b69e4909b3de1f558ed576d8a006ebc892863de396eae9455864bd11` (3,222 bytes; the isolated rebuild on the merged branch gave the same bytes).

- **Step 1, software checks:** stopped on two lines that are not about the module: the record this very entry is (an owner-approved update has no qualification record for `module:doctor --procedure` to set aside), and the author's own board claim on this pull request, which the doctor does not tie to it. Every other line was green, including the package at 0.2.5, the USB package, the price at rest (0 points, it answers `ev_in_use`) and installing beside every other active module and the base (`modules:compat`).
- **Steps 2 to 12:** not run here. The unit steps rest on the author's MKI record on this same package (below) and on the owner's waiver of 3 December 2026 (`sdk/approvals/mute-modes-build-approval.json`) for a run on a released base, an MKII, and a muted SIDE-CHAIN KEY track or keyed chain on the Modwerk base.
- **Edge cases:** the author's, below; none run in this pass.

Not tested on a unit in this pass.

- **The change** (Modwerk #2002, #2537, #2502). `pre` reads the current Part's machine types once a frame. A track that feeds a NEIGHBOR keeps stock's mute (stock: muting it does nothing you hear); a silenced chain end silences its chain's source voice, so every insert in the chain rings out in OTFX. It publishes one silenced set, VSIL, that every trig hook and `mm_trig_muted` now test, instead of each re-deriving it from the mute word. THRU and PICKUP tracks (CMASK) get OTFX's dry cut in OTFX-T and DT-T, since neither stops by itself: DT-T never silenced a THRU, and OTFX-T's note-off left one silent after an unmute until its next trig. A new hook, `lockflags` at `0x4000c42c`, sets a sounding trig's own no-restore and no-apply flags for a track silenced in OTFX-T or DT-T, so a DT-T tail keeps the pitch of the step it played. The sequencer prepares each step a whole step before it sounds (345 frames at 120 BPM, measured), so the decision is taken when the trig sounds: a trig right after an unmute plays its own locks, and a trig prepared before a mute leaves the ringing note alone. With Sidechain Compressor, a NEIGHBOR chain with a KEY track anywhere in it mutes with OT's cut, as a muted KEY track already does. `lockflags` rests with the other five detours.
- **Source.** The author's files byte for byte at Zac-Kyoti/octatrack-kyoti-fw `d72b49c` (`modwerk-modules/mute-modes/`), `sdk/imports/mute-modes-d72b49c.json`. Native units: plain 1,134 B (`a855615e…` at 0x400d7400), SC_KEY 1,266 B (`b4484d1c…` at 0x400d6d38), menu unchanged.
- **Package.** `0c80d1a1…` (3,222 bytes): the isolated build and `build.py --octabam-tables mute-modes` give the same bytes. Table-owner declaration `8683b095…` (recipe in `table-owners/mute-modes.recipe.json`); `table_declarations.validate` passes on it. A base must admit it before this version publishes.
- **Emulator.** The author's harnesses (Zac-Kyoti/octatrack-kyoti-fw `tools/emu_mm_chains.py`, `tools/emu_mm_dtt_renders.py`), on his native images:
  - NEIGHBOR chains, solo and THRU per mode (route A; the factory OT DEMO's THRU on T8, a NEIGHBOR made in RAM): all pass, including a COMPRESSOR keyed from the chain on T1, T4 or T7 in either FX slot.
  - DSP renders (ot_emu `--dsp`, the OT DEMO with its samples): a muted DT-T tail holds its pitch (0.2.4 followed every later trig's PTCH lock); unmuted in the sixteenth before a trig, the trig has its own pitch; muted there, the ringing note keeps its pitch through the trig.
- **Load and stress** (`evidence/performance.json`, `perf:audit -- check` passes and is stamped): 0.2.3's flood method and scripts, on a module-alone native image of this source (`2fd6d58b…`, built from 0.2.3's vendored octabam tree: the same build from current main's tree booted neither DSP under the port, with 0.2.4's sources too). Against the original OS under the same input, per pair:

| flood | mode | longest frame (us) | idle drop (points) | hook mean (instr./frame) | hook longest |
|---|---|---|---|---|---|
| flood.py | OT | -0.8 | 0.27 | 14 | 14 |
| flood.py | OTFX-T | -15.5 | 0.07 | 142 | 308 |
| flood.py | DT-T | -17.4 | 0.02 | 136 | 136 |
| flood.py | OTFX | +3.3 | 0.64 | 225 | 328 |
| held | OT | -0.7 | 0.27 | 14 | 14 |
| held | OTFX-T | -8.5 | 0.27 | 140 | 239 |
| held | DT-T | -9.8 | 0.25 | 134 | 233 |
| held | OTFX | +4.2 | 0.57 | 209 | 306 |
| flood.py + events | OTFX-T | +0.1 | 0.05 | 134 | 503 |
| held + events | OTFX-T | -0.2 | 0.25 | 132 | 306 |
| held + events | DT-T | +2.1 | 0.23 | 126 | 134 |
| held + events | OTFX | +10.2 | 0.54 | 196 | 211 |

  No message was dropped in any run. The hook costs more than 0.2.4's (mean up to 225 instructions a frame in OTFX, against 132), the price of the per-frame machine-type read and the dry cut.
- **Hardware.** The author's MKI, KYOTI V1.8BC with this `mm_softmute` source (SC_KEY), 2 December 2026, images MM025 BC1-BC3: every mode; a NEIGHBOR chain muted from its end in OTFX, OTFX-T and DT-T, a mute of its source changing nothing, a solo of the NEIGHBOR; a THRU track in OTFX-T and DT-T, back at once after an unmute; a DT-T tail holding its pitch; a mute and an unmute in the sixteenth before a trig; a COMPRESSOR keyed from the chain on T4 and on T7; a muted KEY track ducking in every mode.

### USB package on the Modwerk base (MKI, 2 December 2026)

The author's Octatrack MKI (OS 1.40C) with the Modwerk base flashed. A development twin of it that admits this package as the PERSONALIZE table owner (identity `f4a7ce48…`, MAIN `93d69652…`, built without `--sample-editor`, which overflowed the slot) was booted from RAM over USB. The release package `0c80d1a1…` was installed through the development session and kept. Nothing was flashed.

- **Install, mode and sets.** Accepted, no refusals, crash or stall. The install restored MUTE MODE from the battery shadow (GATE 2, DT-T). In DT-T a mute of T1 put T1 in VSIL (0x01); CMASK read 0x80 (the project's THRU on T8), NMASK 0. Both `0x40004dc6` and `0x4000c42c` jumped into the module.
- **Rest.** With MUTE MODE set to OT in PERSONALIZE, all six rest sites (`0x40004dc6`, `0x40006844`, `0x4000f4dc`, `0x4000d498`, `0x40004c72`, `0x4000c42c`) held stock's bytes.
- **CPU price** (`npm run device:price -- --write`, the author's project KYOTI/OT DEMO, pattern A01 playing, MUTE MODE OT, three readings of 8 s each state, the package on a rolled-back trial): frame interrupt 56.8 % before and 56.8 % at rest (longest frame 97.6 and 96.6 %), CPU meter 68.0 and 68.1 %, no render skipped. `resources.cpuPrice` stays 0.
- **Removal.** Accepted with no crash or stall; the MUTE MODE row left PERSONALIZE, and both hook sites held stock's bytes. Installed and kept again, it came back resting on OT (the battery shadow kept OT through the removal).
- **Power cycle.** MUTE MODE set to DT-T and T1 muted, the unit switched off and on (it started on the flashed base, set generation 0), and the twin RAM-booted again: the card set restored the module by itself (1 saved, 1 live), GATE read 2 (DT-T), the mute word still had T1 muted, and both hook sites jumped into the module.
- **Captures.** The five PERSONALIZE pictures retaken with this package (`media/capture.json`) are byte-identical to 0.2.3's.
- **Listening** (reported by the author, every step passing; T1 a long pad with different PTCH locks, T3 a THRU with a DELAY, T5 a sample, T6 a NEIGHBOR with a DELAY):
  1. DT-T, T1 muted right after a trig: the note kept its pitch to the end; after the unmute the next trig played with its own lock.
  2. DT-T and OTFX-T, T3 (THRU) muted: the input cut at once and the DELAY rang out; after the unmute the input was back at once. A PICKUP loop likewise.
  3. OTFX, OTFX-T and DT-T, T6 (NEIGHBOR) muted: T5's sound followed the mode; a mute of T5 alone changed nothing; a solo of T6 played the chain.
  4. A plain sample track behaved as before in each mode, and OT as stock.
  5. DT-T: T1 unmuted in the sixteenth before one of its trigs, that trig played with its own pitch lock; T1 muted in the sixteenth before a trig, the ringing note kept its pitch through it.
  6. DT-T (#2504): a long-tail sample muted after a trig and left to end; its later trigs stayed silent.
- **Not tested on the Modwerk base.** A muted SIDE-CHAIN KEY track and a keyed NEIGHBOR chain (the Sidechain Compressor package was not in the set; the author's native KYOTI V1.8BC passed both, above), a machine that asks `ev_trig_muted`, an MKII, and the base rebuilt with this table owner.

## 0.2.4: Mute Modes rests while MUTE MODE is OT (25 and 26 November 2026)

- **The change.** `mm_in_use` answers the base's `ev_in_use`, which the base asks once a UI tick (`runtime.json`, order 50). While GATE is 0 (MUTE MODE OT, the default) it answers 0, after doing `pre`'s OT path itself (one `clr.w` of UNHELD and SHADOW), so a track still muted when MUTE MODE leaves OT is held as before (`p1_key` / `p1_hold`) when the module wakes at the next tick. OTFX, OTFX-T, DT-T and any unknown value answer 1, as `pre` treats them. `runtime.json` lists five detours as `"rests"` (`0x40004dc6`, `0x40006844`, `0x4000f4dc`, `0x4000d498`, `0x40004c72`): while the module answers 0 the base skips its handlers and puts stock's bytes back under them. `fresh_bind` (`0x40006820`) is not one, as `ev_voice_bind` replaces it, and the PERSONALIZE table pointer and count sites never rest, so MUTE MODE's row stays and can always be switched back. At most 5 instructions a UI tick. 0.2.3 cost about a point of the frame interrupt at rest, among the five modules that still did.
- **Source.** `patch_softmute.s` and `runtime.json` change; `patch_mutemode.s` and `manifest.py` do not. They are byte for byte `modwerk-modules/mute-modes/` at `72d115f01299ce518dc4ada580b1adde96813e89`, the head of the owner's pull request Zac-Kyoti/octatrack-kyoti-fw#5 (branch `mute-modes-0.2.4-rest` of repeat98/octatrack-kyoti-fw). That pull request is **not merged**. The owner waived the author's upstream merge for this version on 26 November 2026, so `sdk/imports/mute-modes-72d115f.json` pins the pull request's head, not the author's main.
- **Native units unchanged.** The new code assembles only under `MODWERK_EVENTS`, which the native build never defines. Assembled from 0.2.3's and 0.2.4's `patch_softmute.s` with `m68k-elf-as -mcpu=5475` (an empty `remix.inc`), the plain unit (996 bytes) and the SC_KEY unit (1,106 bytes) disassemble identically, relocations included. The events build grows from 1,148 to 1,172 bytes. So `evidence/probes.json`, `evidence/source-identity.json` and the ot_emu load and stress record (`evidence/performance.json`, measured 19 November 2026 on 0.2.3's native image) describe 0.2.4's native code as well. The record is carried to this version unstamped, and the owner's approval binds it with the source.
- **Package.** `7542f10c56b431761bdd9b4f44a7a3ccb6d4851f31e2c4bb519281dd5d0b6b8c` (3,026 bytes). It is rebuilt with `scripts/build-modules-isolated.sh` from this branch and imported. It is the package the 0.8.2 base admits as its third reviewed Mute Modes table owner, beside 0.2.2 and 0.2.3, with declaration `64253fe3…` (tables at 1,412, 1,480 and 1,548, `module-adapters/table-owners/mute-modes/0.2.4/`). Earlier bases have no table-owner admission for a package with resting sites, so 0.2.4 needs base 0.8.2 or newer.

### Owner's measurements (MKII, 25 November 2026)

Octatrack MKII, OS 1.40C, the owner's unit. A development twin of base 0.8.1 (`eb667962` with `--dev`, identity `493c9cc5dbcb6351…`) was booted from RAM. It admits Mute Modes 0.2.2, 0.2.3 and this package `7542f10c` as table owners. Every trial rolled back, and nothing was flashed.

- **At rest** (`npm run device:price`, the project as the twin booted it, pattern C04 playing, MUTE MODE OT, three readings of 8 s each state), against the same scene without the module:

  | Package | Frame interrupt at rest | CPU meter at rest |
  |---|---|---|
  | 0.2.3 (`d460c7e2`) | +0.9 (32.2 → 33.1 %) | +0.9 |
  | 0.2.4 (`7542f10c`) | +0.0 (32.2 → 32.2 %) | +0.2 |

  No render was skipped. `evidence/cpu-price.json` is that run's 0.2.4 result. The tool's own price writer (`writePrice`, as `--write` would have done) wrote it from the run's saved output, so `resources.cpuPrice` is now 0. In OTFX, OTFX-T and DT-T the module is awake and costs what 0.2.3 did: +1.7 on the author's MKI, nothing muted (0.2.3 below).
- **Wake and rest.** The same twin and package, on a trial, with C04 playing. T1 was muted with [FUNC] + [T1], then MUTE MODE was changed in PERSONALIZE by keys over USB. The rest site `0x40004dc6` was read 300 ms after each change. Stock's bytes there mean the module is resting; its jump means it is awake.

  | MUTE MODE | GATE | Rest site | T1 |
  |---|---|---|---|
  | OT (start) | 0 | stock's bytes: resting | muted |
  | OTFX | 3 | jump: awake | still muted |
  | OTFX-T | 1 | jump: awake | still muted |
  | DT-T | 2 | jump: awake | still muted |
  | OT again | 0 | stock's bytes: resting again | muted |

  There were no stalls, errors or crashes (the base's counters did not change), and the trial rolled back cleanly.
- **UI tick.** On a development twin of base 0.8.2 with the UI-tick caching (`cd450fed…`), `profile:3` (stopped) with the package on a trial: the module UI ticks took 117.8 µs, against 116.4 and 115.5 µs with no module before and after, about +1.8 µs (0.2.3: 119.3 µs).

### Not run

- **A listen.** Nobody has listened that a muted track stays silent right after a mode change. "Still muted" above is the mute word, not the sound. There is no per-track level reading over USB, so this needs an ear on the unit. `mm_in_use`'s OT clear is what keeps it working, as in 0.2.2's OT-exit hold (`pre`'s own clear, which the author's MKI passed on 3 November).
- **The test procedure on the release package with released base 0.8.2** (`device:qualify`), a power cycle, removal, and the release cost procedure on this version.
- **An MKI**, a muted SIDE-CHAIN key track, and a machine that asks `ev_trig_muted` while the module wakes.
- **Static cycle count of `mm_in_use`.** It is five instructions on the UI tick and none in the frame interrupt, but no static count was made.

The owner approved the release without these (`sdk/approvals/mute-modes-build-approval.json`). The screens are unchanged, so 0.2.3's five LCD captures stay.

## 0.2.3: Mute Modes answers `ev_trig_muted` (16 November 2026)

- **The change.** A machine that starts its own note from a trig, before stock binds the track's voice (FM Synth), asks the base's raised `ev_trig_muted` which tracks' new trigs are dropped (#777). `mm_trig_muted` answers it: in OTFX-T and DT-T, the muted tracks, or with any track soloed the tracks that are not, less a SIDE-CHAIN key track (KEYMASK). That is `fresh_bind`'s per-track test applied to the whole mute word at once; OT and OTFX answer 0. `runtime.json` subscribes it at order 50. A first draft asked `mm_voice_bind` for all eight tracks: 305 instructions per ask, too much for a machine that asks once per trig in the frame interrupt, so the answer is one mask (16 at most).
- **Source.** The author's files byte for byte at Zac-Kyoti/octatrack-kyoti-fw `00897f0` (`modwerk-modules/mute-modes/`); `sdk/imports/mute-modes-00897f0.json` replaces `mute-modes-bb9bead.json`. The handler sits under `MODWERK_EVENTS` only, so the native units do not change.
- **Native probe.** `qualification/run.py` in the toolchain container (a Linux build of this checkout's `ot_emu`, mc68k `4a6d0d17`; `emac`, `periph`, `mc68kColdFireTimingTest` and `mc68kColdFireDivideTest` pass): `evidence/probes.json` and `evidence/source-identity.json` come out byte for byte as 0.2.2's.
- **Emulator** (`loader_mute_keep_fixture`, run by `sdk/tests/test_mute_modes_runtime.py`; synthetic, as for 0.2.1): after every frame of every MUTE MODE, mute and solo state and KEY layout, with and without an `ev_mute_keep` provider, the base's `modwerk_raise_ev_trig_muted` answers exactly the tracks whose reset `mm_voice_bind` dropped in that frame: 244 asks, 94 of them non-zero, 0 failures in 6,561 checks; d2-d7/a2-a6 and the stack are kept; nothing installed, or only the provider, answers 0. At most 34 instructions per ask through the raise, 16 in the handler. A mask without KEYMASK, or without the solo term, fails. The fixture's `ev_trig_muted` checks follow in their own pull request (they are base files).
- **Package.** `d460c7e2…` (2,922 bytes). `build.py --octabam-tables mute-modes` and `npm run octatrack:module-packages` build the same bytes.
- **Table owner.** The declaration and recipe for this package are in `module-adapters/table-owners/` (tables at 1,388, 1,456 and 1,524; `table_declarations.validate` accepts it; SHA-256 `334e3290…`). Its approval and the base rebuilt with it are the owner's, after #1418.

### Hardware report (MKI, 16 November 2026)

The author put the Modwerk base on an Octatrack MKI (OS 1.40C) from a development build of the site (`npm run dev`, base `1625fef6…`). A development twin of base 0.7.5 with this version as the PERSONALIZE table owner (`4b375949…`, MAIN `a9cbf819…`) was booted from RAM over USB, and the release package `d460c7e2…` installed through the development session (accepted, no refusals). The author played a project and reported every step passing; the MUTE MODE word and the mute word were read back over USB at each step:

- With T1 muted while playing: OT cuts at once with its tails (word 0); OTFX cuts the dry sound and lets the FX tails already running ring out (3); OTFX-T also drops new trigs (1); DT-T lets the sounding note finish its amp envelope and drops new trigs (2).
- In DT-T, soloing T2 silences the other tracks as muted.
- After a power cycle (the unit started on the flashed base) and a new RAM boot of the twin, the twin restored the module from the card by itself, with MUTE MODE still on DT-T.
- Removal from the main page was accepted; the MUTE MODE row left PERSONALIZE and a mute cut as stock. With PERSONALIZE still open the base refused it (loader refusal 7, the table owner guard).

The five pictures in `media/` are the unit's own LCD, read over USB during this run (`media/capture.json`).

Not run on a unit: a machine that asks `ev_trig_muted` (FM Synth 0.1.4 has no package yet), a muted SIDE-CHAIN key track (Sidechain Compressor's package is bound to the flashed base, not the twin), an MKII, and the base rebuilt with this table owner.

### CPU price, load and stress (19 November 2026)

- **CPU price** (`resources.cpuPrice`, 1.7 points of the frame interrupt). The author's MKI on the Modwerk base flashed from a development build of the site; a development twin of base 0.7.9 with this version as the PERSONALIZE table owner (the beta flags plus `--dev`, the empty-row pass, then `--controller-policies` and `--controller-layout`; identity `fc4b7abd71ac05e2…`) booted from RAM; `serve --share`; his project, bank A pattern A02 (12 steps) on Part 1. `npm run device:price -- mute-modes` with the package `d460c7e2…`, nothing muted, MUTE MODE at the installed default, 8 s per reading while the pattern played: frame interrupt 48.9 % before and 50.6 % installed (longest frame 87.2 and 90.2 %), CPU meter 60.3 and 62.1 %; again: 49.2 and 50.7 %, 60.3 and 61.7 %. Each trial rolled back; no render skipped. The price is the larger, +1.7.
- **The muted case on the unit.** T1-T4 muted with [FUNC] + track key. Without the module (stock's mute), two readings: frame interrupt 49.3 % and 49.3 %, CPU 61.3 and 61.2 %. With the module on a rolled-back trial and MUTE MODE set to OTFX-T in PERSONALIZE (the menus left; the MUTE MODE word at `0x800000dc` read 1): 33.9 % and 33.9 %, CPU 46.8 and 46.9 %. OTFX-T starts no new notes on a muted track, so the tracks stop rendering once their tails end, where stock's mute keeps rendering them unheard. During that trial the author listened: T5-T8 played, T1-T4 stayed silent; unmuting T2 and T3 while the pattern played brought each back at its next trig, and mutes and unmutes of T1-T4 repeated brought every track back.
- **Load and stress** (`evidence/performance.json`, `perf:audit -- check` passes; ot_emu, not chip timing). The module-alone native image (`006aca91…`, the same bytes built from this source and from 0.2.2's) against the original OS under Direct Jump Kyoti's 15 s MIDI flood (1,000 messages a second, clock at 250 BPM), its CC 49-51 (track mute, solo and cue, which would mute, solo and cue every track within 10 s) moved to CC 46-48, with T1-T4 muted, T4 toggled every second, a Part change and back, a STOP and PLAY, and MUTE MODE switched to OT and back: longest frame interrupt 175.0 µs against 168.3 µs (+1.8 % of a frame), idle 54.65 % against 54.87 %, every message reached its handler, no hang. Across all four MUTE MODEs, with and without the events and under the unchanged flood (12 pairs): -5.9 to +6.7 µs, idle 0.00 to 0.49 points lower. The frame hook itself: at most 407 instructions a frame. After the unchanged flood, in OTFX-T, the release bits of tracks 2 and 3 (`0x8000184a`) stayed set after the unmute for the 2 s traced; the original OS keeps a release bit written by hand after the same flood too. On the unit, without a flood, unmuted tracks came back (above).
- **Not measured on the unit.** The SC_KEY variant (Sidechain Compressor is not on the twin), a machine that asks `ev_trig_muted`, an MKII.

## 0.2.2: OT-exit hold, a track still muted when MUTE MODE leaves OT stays cut (3 November 2026)

- **The change.** In MUTE MODE OT, stock plays a muted track's trigs under its post-FX cut. When MUTE MODE was switched to a soft mode while a track was muted, the track went to that mode at once: DT-T leaves a sounding voice alone, so the note started in OT played to its end at full level (a looping sample kept going), and OTFX-T and OTFX let one frame through. Now OT holds every track: a track still muted when MUTE MODE leaves OT keeps stock's post-FX cut until it is unmuted, and its trigs are dropped as for any silenced track. KEYHOLD becomes UNHELD, the same hold stored inverted (bit set = not held) and placed before SHADOW, so OT's `clr.b SHADOW` became one `clr.w` over both. The plain unit (without Sidechain Compressor) gets the hold too. The question came from sambanks/octabam#1013.
- **Source.** The author's files byte for byte at Zac-Kyoti/octatrack-kyoti-fw `bb9beada9248fdae13bee32684a7f2564e586f6c` (`modwerk-modules/mute-modes/`); `sdk/imports/mute-modes-bb9bead.json` replaces `mute-modes-826d23e.json`. Assembled without `MODWERK_EVENTS`: plain softmute `64d876ca…` (996 bytes at 0x400d7400, was 970), SC_KEY softmute `e622ca6b…` (1106 bytes at 0x400d6e54, was 1100), menu `4c6702aa…` (unchanged).
- **Native probe.** `probe.cpp` takes every unit address from the new units' symbol tables, and frame cases start with UNHELD = 0xff (nothing held). New checks in both units, for each soft mode and mute mask: an OT frame clears UNHELD and SHADOW; the next soft-mode frame keeps the post-FX cut for every track that was muted; unmuting some tracks while muting others keeps the hold only on held tracks that are still muted, and the new mutes follow MUTE MODE (or stay cut as a KEY); unmuting all releases it. Changing any of the new expectations makes the probe fail. 4,353,132 cases pass. The hold adds three instructions to the SC_KEY frame path (worst bound 3,392 to 3,440, in OTFX) and nine to the plain one (2,032 to 2,176); the per-trig paths are unchanged. The opt-in emulator test `sdk/tests/test_mute_modes_runtime.py` passes with this source.
- **Tested image.** A static native octabam build of Sidechain Compressor and Mute Modes with every stock effect kept, made the same way as MW_MMKH1 below: MAIN OS SHA-256 `d8267756d27485d51032e4b231538c397afc227d38664a788b258572063dcbeb`, `mm_softmute` (SC_KEY, 1106 bytes) at 0x400d7280. Wrapped with Elektron's firmware tool, OS VERSION `MW_MMOH1`: card file `2e55f106…`, syx `ef1077cd…`.

### Hardware report (MKI, 3 November 2026)

The author flashed MW_MMOH1 (above) on his Octatrack MKI. He reported every step passing:

- A track muted in OT stays silent when MUTE MODE is switched to DT-T, and plays normally when unmuted.
- An ordinary DT-T mute of a sounding track still lets the note play out.
- In DT-T, a muted track resting as a COMPRESSOR's KEY stays silent when KEY moves to another track.
- MUTE MODE survives a power cycle.

The same `mm_softmute` source passed the same checks on that unit as his standalone image, its Bugbuild, KYOTI V1.7 and the octabam form (OCTABAM39).

## 0.2.2: KEYHOLD, a muted side-chain KEY track stays cut (2 November 2026)

- **The change.** With a module that answers `ev_mute_keep` (Sidechain Compressor), a muted track that a COMPRESSOR uses as its KEY plays its trigs, cut after the FX as on stock. When KEY moved to another track, the muted track went back to its MUTE MODE: DT-T leaves a sounding voice alone, so the note it had started as a KEY played out at full level (a looping sample kept going), and OTFX-T and OTFX let one frame through. KEYHOLD is one byte after KEYMASK: a muted track that has been a KEY keeps stock's post-FX cut until it is unmuted, and its trigs are still dropped. Reported on sambanks/octabam#934; the same change is pinned there by PR #1013.
- **Source.** The author's files byte for byte at Zac-Kyoti/octatrack-kyoti-fw `826d23e16334285edee9c073426bfe76fcca463c` (`modwerk-modules/mute-modes/`); `sdk/imports/mute-modes-826d23e.json` replaces `mute-modes-c5b24d0.json`. Assembled without `MODWERK_EVENTS`: plain softmute `ca7792be…` (970 bytes at 0x400d7400, unchanged), SC_KEY softmute `ac03f559…` (1100 bytes at 0x400d6e54, KYOTI V1.7's placement), menu `4c6702aa…` (unchanged).
- **Native probe.** `qualification/run.py` with the new SC_KEY reference; `probe.cpp` loads the SC_KEY unit at its new origin, clears KEYHOLD with SHADOW before each case, and adds three checks per mode and mask pair: the hold is set for silenced key tracks, a frame with the keys gone keeps their post-FX cut, and unmuting releases it. 3,563,628 cases pass. KEYHOLD adds three instructions to the SC_KEY frame path (worst bound 3,344 to 3,392); the plain paths are unchanged.
- **Port.** In the author's octabam emulator, the native image below in DT-T with T1 COMPRESSOR, T7 muted and resting as KEY, then KEY moved mid-pattern: T7 stays silent until it is unmuted (the 0.2.1-era unit plays it at full level).
- **Tested image.** A static native octabam build of Sidechain Compressor and Mute Modes with every stock effect kept (`scripts/export-composition-proofs.py --select sidechain-compressor+mute-modes:true --image-dir`, in the `modwerk-source-tools` container): MAIN OS SHA-256 `2dfce546cb1eb5e854ab69c7089c87e169355510f888baf9637a18e5f12b0e40`, `mm_softmute` (SC_KEY) at 0x400d7280. Wrapped with Elektron's firmware tool, OS VERSION `MW_MMKH1`: card file `d5d658d4…`, syx `ea08ce11…`.

### Hardware report (MKI, 3 November 2026)

The author flashed MW_MMKH1 (above) on his Octatrack MKI. He reported every step passing:

- In DT-T, with T1 COMPRESSOR and T7 muted, KEY resting on T7 past step 1 and then turned to T6 or T8: T7 stays silent.
- With KEY on the muted T7, T1 still ducks to it.
- Unmuting T7 brings it back normally.
- A non-KEY track muted while its sample plays still plays to its end (DT-T as before).
- MUTE MODE sits after PREVIEW WITHOUT FX and survives a power cycle.

The same `mm_softmute` source passed the same KEYHOLD checks on that unit in an octabam image (OCTABAM37) and in KYOTI V1.7.

## 0.2.2: SHADOW out of the stock timestretch task's SRAM (27 October 2026)

- **The change.** Hook 1 (`pre`) keeps a one-byte silenced set, SHADOW. Until 0.2.1 it was SRAM `0x80006c66`, inside the work area of a stock ColdFire task that runs the timestretch splice search and transient detection while tracks play, and refills that area with audio on every grain. In OTFX an audio byte read back as the previous frame's silenced set could swallow a newly muted track's note-off, so the mute did not take; and `pre`'s per-frame write landed in the task's search window. SHADOW is now a byte inside `mm_softmute`, right after KEYMASK (it takes KEYMASK's alignment pad, so the SC_KEY unit stays 1086 bytes). Every SHADOW operand is absolute long, so only those seven operands and, in the plain unit, the new byte and its pad (968 to 970 bytes) differ from 0.2.1. sambanks/octabam pins the same change at `a1e0288` (PR #928).
- **Source.** `patch_softmute.s`, `patch_mutemode.s`, `manifest.py` and `runtime.json` are the author's files byte for byte at Zac-Kyoti/octatrack-kyoti-fw `c5b24d0763698c6775757cce15b6971af952bfb3` (`modwerk-modules/mute-modes/`, the author's Modwerk copy: 0.2.1's sources with Modwerk's `MODWERK_EVENTS` blocks, plus this change). `sdk/imports/mute-modes-c5b24d0.json` records their Git blobs and SHA-256s. Assembled without `MODWERK_EVENTS`: plain softmute `ca7792be…` (970 bytes at 0x400d7400), SC_KEY softmute `9be6df77…` (1086 bytes at 0x400d74e4), menu `4c6702aa…` (unchanged), the `reference` hashes in `manifest.py`.
- **Native probe.** `qualification/run.py` with this version's references; `probe.cpp` now clears the unit's SHADOW byte before each frame case instead of the SRAM address. 3,170,412 cases pass, with the same instruction counts, model cycles, core-cycle bounds and stack peaks as 0.2.1 on every path (`evidence/probes.json` is unchanged; `evidence/source-identity.json` names the new references). Emulator build: this checkout's `sdk/octabam/tools/emu/ot_emu`, mc68k `4a6d0d17a1f2b30077ab726c27fe9bb770fa0456`, in the reviewed container.
- **Tested image.** A static native octabam build of this module alone with every stock effect kept (`scripts/export-composition-proofs.py --select mute-modes:true --image-dir`, in the `modwerk-source-tools` container, from Modwerk commit `0d0566ff5d060a7f1272a2b0bdf7ee81a53f9ebb`): MAIN OS SHA-256 `446ece69c1fcf7d19a2c726d8fa1029f218e01780e3ac4c194d4c9a61e527573`, `mm_softmute` placed at 0x400d6b80 with SHADOW at 0x400d6f48, and no word of the image points into the stock task's area. Wrapped for the card with Elektron's firmware tool, OS VERSION `MW_MM022`: card file SHA-256 `ebc5c3e3bd95f15f13928338258cb4e5e511736507f54ea2a41c5bacebdcbbb4`. The captures and the hardware report below are on this image. Under the octabam port (route A, OT DEMO project) the author's logic check passes on it: OT keeps SHADOW at 0 and never writes the old address; OTFX with T2 muted gives one note-off for T2; with `0xff` poked into the old address (what the timestretch task can leave) a following mute of T3 still gets its note-off.
- **Screenshots.** Re-captured on the tested image with `scripts/capture-module-ui.py` and 0.1.0's plan (`media/capture.json`); the pages are unchanged.

### Hardware report (MKI, 27 October 2026)

The author flashed the card image above on his Octatrack MKI and used it for about ten minutes. He reported every step passing:

- PROJECT > SYSTEM > PERSONALIZE: MUTE MODE sits after PREVIEW WITHOUT FX and cycles OT, OTFX, OTFX-T and DT-T.
- In each mode, muting and unmuting audio tracks while a pattern plays behaves as described: OT the stock cut; OTFX the dry cut with FX tails; OTFX-T the same with new trigs suppressed; DT-T the sounding note playing out on its amp envelope.
- Solo in OTFX silences the other tracks the OTFX way.
- With timestretched loops (TSTR AUTO or NORM) on several tracks, 20 to 30 mutes and unmutes in OTFX of one of them all took.
- Part save and reload, and project save, load and reload, keep the behaviour and the MUTE MODE setting.
- MUTE MODE survives a power cycle.

### Not tested in 0.2.2

- An MKII; the USB package on a unit; Mute Modes beside modules other than Sidechain Compressor on a unit (beside Sidechain Compressor: MW_MMKH1, above).
- Chip timing, frame-interrupt load or a stress run. The cycle figures in `tests.qualification` are conservative V4 core-path bounds from the probe, not wall-clock measurements.
- `sdk/machines/octatrack/module-adapters/loader_mute_keep_fixture.cpp` still seeds and reads SHADOW at `0x80006c66`; its test runs only with a private stock image and the native emulator archives, and was not run for this version.

## 0.2.1: ev_mute_keep and the install-time MUTE MODE restore (prepared 14 October 2026, not released)

- **Native builds unchanged.** Every addition is under `MODWERK_EVENTS`. Assembled without it (`m68k-elf-as -mcpu=54455`, GNU Binutils 2.46) and linked at the author's addresses: plain softmute `d56d848e…` (0x400d7400; also `-mcpu=5407`), SC_KEY softmute `8814aa2c…` (0x400d74e4), menu `4c6702aa…` (0x400d7800), the `reference` hashes in `manifest.py`.
- **One package for every combination.** The events form always assembles the SC_KEY exemption (Session 116), and `p1_key` takes its tracks from `modwerk_raise_ev_mute_keep()` (sdk/machines/octatrack/EVENTS.md) instead of scanning for COMPRESSOR's KEY: whichever installed module reads a track's audio answers. Its `runtime.json` raises `ev_mute_keep`: the package asks for the base's entry by the event's hook index (order 255, `RUNTIME_RAISE`) and the loader writes it into the zero word `raise_ev_mute_keep` at install, so the same bytes install on any base that has the event.
- **MUTE MODE after a power cycle.** The kept set is reinstalled from the card after boot, when boot's 'ANDY' restore (0x4001fb24, inside the boot routine) has already run with stock's length 0x64, so `GATE` (0x800000dc) was never restored. `mm_restore` (`module_tick` in `runtime.json`) copies it once per install from its battery shadow 0x100fff6c. By then the block is valid: boot checks its checksum and writes the defaults (GATE 0) when it fails, and while the module is absent stock only clears 0x100fff6c with the rest of the block (defaults), after which GATE 0 is what boot would restore. The three pokes stay: they keep the other mirror paths (0x4001f322 defaults, 0x4001f3be validate) covering GATE while the module is installed.
- **PERSONALIZE roots, cursor and widgets** (read from a private disassembly of the user's 1.40C; addresses only). The three arrays are read only inside 0x40068e00..0x4006907c (renderer, count function, key handler). The menu descriptor at 0x400cbe9c (index 12 of the table at 0x400cbdac) is entered only through 0x40064e20, which calls its init first; init (0x40068fa8 → 0x4007ec60) sets the row count and clears the list's top, cursor and scroll (0x460e4668..0x460e4678). Opening the SYSTEM window starts at index 1. So a cursor left on the inserted row or on LED BRIGHTNESS is never read after removal until the next open resets it. Install and removal are refused while the window is open on index 12 and while a paused task holds an address in the arrays, the consumer range or the old image (table_admission.c, TABLE_MUTES; loader_table_fixture.cpp).
- **Removal.** The pokes go back to 0x64; GATE keeps its last value in RAM, which stock never reads; the battery shadow keeps the setting for the next install.
- **Emulator comparison** (`sdk/tests/test_mute_modes_runtime.py`, `loader_mute_keep_fixture.cpp`, 14 October 2026; synthetic mute/solo/mode words, per-track DSP records, battery shadow and a note-off stub at 0x40008f84): 405 scenarios, 5,314 checks, 0 failures. For MUTE MODE OT, OTFX-T, DT-T and OTFX, five mute/solo states and four KEY layouts, hook 1 (frame word, SHADOW, REL_STATE, note-offs, VOL words of both record halves) and every single- and all-track fresh-voice bind match the raw plain build when nothing answers `ev_mute_keep`, and the raw SC_KEY build when a provider running Sidechain's KEY scan does, in either install order, KEYMASK included. The first tick after an install restores GATE from the shadow once (3, then unchanged by a later shadow change; a value set afterwards stays). The raw plain packet built here is `d45a1b21…`, the held 0.1.0 packet; the subscriber packet `a48be767…` (2,706 bytes, image 1,516, 14 sites) is the same whether built for the fixture's base or prepared against a private `--site-events` base (native/base guards pass; the strict run scan passes with the hook-word array zeroed, see the lane report). Receipts: private.
- Not run: hardware, audio, a physical power cycle, a real Sidechain package answering the event.

## 0.2.0: the fresh-voice-bind event (prepared 14 October 2026, not released)

- **Native builds unchanged.** `patch_softmute.s` assembled without `MODWERK_EVENTS` (`m68k-elf-as -mcpu=54455` and `-mcpu=5407`) gives the same `.text` bytes and relocations as 0.1.0; linked at the author's addresses the plain unit is `d56d848e…` (0x400d7400) and the SC_KEY unit `8814aa2c…` (0x400d74e4), the `reference` hashes in `manifest.py`.
- **Runtime package.** `runtime.json` replaces the `fresh_bind` detour with `mm_voice_bind`: it enters `fresh_bind` on the stock function's own frame, and `FB_BACK`/`FB_EPILOGUE` become two returns (0 pass, 1 drop) that pop its displaced pushes as stock's epilogue would. The package has 14 sites (was 15) and one hook word; a base without site events refuses it. Its build needs the runtime-unit adapter to assemble with `MODWERK_EVENTS` after the native reference check (loader-integration `runtime_units.py`).
- **Emulator comparison** (loader-integration `loader_events_fixture.cpp`, 14 October 2026; synthetic mute/solo and MUTE MODE words): for MUTE MODE OT, OTFX-T, DT-T and OTFX, two muted tracks, single-track and all-track resets, the 0.1.0 raw package on a base without events and this package on an events base start exactly the same voices. Beside POLY8's subscribers, in either install order, a muted track's reset is dropped and POLY8's extension voices are kept, as in the native POLY8 + Mute Modes composition. The 0.1.0 package is refused on an events base (`RUNTIME_EVENT`).
- Not run: hardware, audio.

## Source identity

`evidence/source-identity.json` records source-only GNU assembly checks. The assembler is GNU Binutils 2.47.20260726. No stock image was read by the source oracle. The plain softmute, SC_KEY variant and menu hashes all match the author references. The import record `../../../imports/mute-modes-6f9e5bc.json` binds the original and vendored source bytes; only guard handling and attribution change in the declaration.

## Reproduce the source-only measurements

Run the probe in the reviewed toolchain container with its network disabled, read-only root, dropped capabilities and a private temporary directory. Mount this checkout read-only at `/repo`, the SDK emulator CMake build at `/native`, and its pinned vendor directory at `/vendor`. Use `--tmpfs /tmp:rw,exec,nosuid,nodev,size=128m` for the temporary compiled probe. Mount a new private output parent at `/results`. The inner command is:

```sh
python3 /repo/sdk/octabam/modules/mute-modes/qualification/run.py \
  --emulator-build /native --vendor /vendor --output /results/mute-modes
```

The CMake build uses this checkout's `sdk/octabam/tools/emu/ot_emu`, with mc68k revision `4a6d0d17a1f2b30077ab726c27fe9bb770fa0456`. GNU source checks read manifest literals with AST and never import the declaration. The runner compiles `qualification/probe.cpp`, loads only authored instructions and deletes all binaries automatically. It writes sanitized `source-identity.json` and `probes.json`. Exit 0 is a behavioral pass; exit 2 preserves a measured qualification failure. A nonzero exit must not be hidden by a shell pipeline. No firmware is needed for these probes.

Before measuring, four port regressions passed: `emac`, `periph`, `mc68kColdFireTimingTest`, `mc68kColdFireDivideTest` (4/4 via CTest).

## Native execution measurements

`qualification/probe.cpp` executes the actual assembled instructions in the reviewed ColdFire port, not a reimplementation of the algorithms. It loads only authored assembly bytes. `evidence/probes.json` records the assertions and path maxima.

| Path | Cases | Instructions max | Model cycles max | V4 core bound | Extra stack bytes max |
|---|---:|---:|---:|---:|---:|
| dispatch | 57344 | 21 | 37 | 336 | 12 |
| frame-mode-0 | 131072 | 13 | 26 | 208 | 16 |
| frame-mode-1 | 131072 | 127 | 222 | 2032 | 24 |
| frame-mode-2 | 131072 | 39 | 64 | 624 | 16 |
| frame-mode-3 | 131072 | 136 | 182 | 2176 | 24 |
| fresh-bind | 57344 | 22 | 33 | 352 | 8 |
| hold-frame-mode-1 | 512 | 124 | 218 | 1984 | 24 |
| hold-frame-mode-2 | 512 | 36 | 60 | 576 | 16 |
| hold-frame-mode-3 | 512 | 133 | 178 | 2128 | 24 |
| hold-ot-frame | 768 | 13 | 26 | 208 | 16 |
| hold-release-frame-mode-1 | 256 | 36 | 65 | 576 | 16 |
| hold-release-frame-mode-2 | 256 | 36 | 60 | 576 | 16 |
| hold-release-frame-mode-3 | 256 | 37 | 64 | 592 | 16 |
| menu-get | 54 | 12 | 26 | 192 | 0 |
| menu-set | 54 | 24 | 46 | 384 | 0 |
| mt-trig | 57344 | 21 | 34 | 336 | 4 |
| rebind | 57344 | 20 | 32 | 320 | 0 |
| sidechain-frame-mode-0 | 65536 | 13 | 26 | 208 | 16 |
| sidechain-frame-mode-1 | 65536 | 206 | 390 | 3296 | 24 |
| sidechain-frame-mode-2 | 65536 | 142 | 240 | 2272 | 20 |
| sidechain-frame-mode-3 | 65536 | 215 | 350 | 3440 | 24 |
| sidechain-fresh-bind | 2097152 | 17 | 35 | 272 | 8 |
| sidechain-hold-frame-mode-1 | 65536 | 206 | 390 | 3296 | 24 |
| sidechain-hold-frame-mode-2 | 65536 | 118 | 232 | 1888 | 20 |
| sidechain-hold-frame-mode-3 | 65536 | 215 | 350 | 3440 | 24 |
| sidechain-hold-ot-frame | 196608 | 13 | 26 | 208 | 16 |
| sidechain-ot-exit-frame-mode-1 | 131072 | 206 | 390 | 3296 | 24 |
| sidechain-ot-exit-frame-mode-2 | 131072 | 142 | 240 | 2272 | 20 |
| sidechain-ot-exit-frame-mode-3 | 131072 | 215 | 350 | 3440 | 24 |
| sidechain-ot-exit-release-mode-1 | 65536 | 142 | 245 | 2272 | 20 |
| sidechain-ot-exit-release-mode-2 | 65536 | 142 | 240 | 2272 | 20 |
| sidechain-ot-exit-release-mode-3 | 65536 | 143 | 244 | 2288 | 20 |
| sidechain-release-frame-mode-1 | 65536 | 118 | 237 | 1888 | 20 |
| sidechain-release-frame-mode-2 | 65536 | 118 | 232 | 1888 | 20 |
| sidechain-release-frame-mode-3 | 65536 | 119 | 236 | 1904 | 20 |
| trig-flag | 57344 | 19 | 30 | 304 | 0 |

Model cycles use mc68k `4a6d0d17a1f2b30077ab726c27fe9bb770fa0456`, its MCF5206E timing model, cache-hit and zero-wait assumptions. They are not MCF5445x wall-clock measurements. V4 core bounds charge 16 cycles per ordinary instruction and 38 per long divide: a deliberately conservative envelope over the actual supported forms, branch misprediction, return prediction and up to three pipeline stalls per instruction. Sources use aligned data except documented stock accesses. The basis is [MCF54455 Reference Manual](https://www.nxp.com/docs/en/reference-manual/MCF54455RM.pdf), section 3.3.5, tables 3-12 through 3-20 (long divide <=35, return <=9, conditional branch <=8, MOVEM at most six registers in these hooks). External stock function bodies, their stack, cache misses, memory-bus waits, interrupt nesting and allocation contention are excluded, so the bound must not be presented as a complete interrupt deadline measurement.

Plain frame probes cover every combination of eight-bit mute and solo masks, all four modes and both SOLO_FLAG states. They assert preserved CUE bits and d0-d3, balanced stack and the exact OTFX dry-gain words in both frame banks. Dispatch/rebind tests cover every mute mask, seven solo edge masks and every audio track, including the caller d3 preservation fix. Setter tests cover valid/corrupt values, both deltas, clamp/wrap, label translation and battery-shadow writes. Sidechain probes cover every key/mute mask in all modes and 2,097,152 fresh binds. Stock note-off and per-machine callbacks are synthetic returning fixtures; real envelopes and FX-tail audio still need full-project rendering.

## Memory

Authored code: 1176 bytes; relocated tables: 204 bytes. No extra DSP code or owned audio pool is declared. Probe stack peaks cover the module and synthetic callback return frames; they exclude stock callback stack and the surrounding caller. Reused state includes the 4-byte PERSONALIZE gate, 4-byte battery shadow, 1-byte frame shadow and existing release mask. The SC_KEY variant adds a key-mask byte to its ROM unit, writable after load. These counts are not a complete placement/lifetime inventory. `evidence/local-image.json` identifies the locally composed standalone image used for captures; it does not assert common-builder parity.

The locally composed image's exact range ledger is [evidence/memory-layout.json](evidence/memory-layout.json): 1380 bytes of code/tables plus 224 bytes of alignment gaps, 1604 bytes from first allocation to last end. These are exact for that local layout; complete stock lifetimes and callback stack remain null.

## Upstream hardware reports

Upstream records author MKI use of the standalone and KYOTI builds, and an octabam SIDECHAIN_COMPRESSOR build on 4 October 2026. These reports describe upstream images, not hardware testing of this Modwerk import. Current-image physical hardware testing is not claimed. A read-only CoreMIDI inventory returned no exposed sources or destinations on this machine.

## Current release limits

Hardware frame timing, full-project audio/stress, persistence/recovery and physical canaries have not been measured. Model bounds cover added source paths and stack changes; inherited stock callback timing and stack remain outside those bounds. Publication uses the owner's exact-source approval for absent hardware evidence. The frozen baseline is unchanged. Native/browser composition is recorded separately in `../../../native-comparisons/mute-modes.json`.

Native source and firmware execution ran in a disposable Docker container, with network disabled, read-only root, no credentials, dropped capabilities and private scratch inputs. Only sanitized JSON, original probes and reviewed LCD PNGs may enter the repository.

## Published software integration, 7 October 2026

The original staged source and its historical measurements remain under sdk/drafts/mute-modes. This module folder contains the released adaptation. The current native probe is `evidence/probes.json`; its source-only runner exits 0. Both native and browser builders support the module, with stock guards, ROM-space refusal and native composition comparisons. Existing LCD captures retain their original image provenance; the release uses the same stock pages and controls. No new physical evidence or audio result is claimed.

Both plain and SC_KEY variants retain their author hashes. Menu insertion preserves LED BRIGHTNESS as the final MKII-only row. The shared builder selects the sidechain variant automatically. Maximum observed path: 382 model cycles; conditional path bound 3344; additional stack peak 24 bytes.

`evidence/performance.json` preserves conditional/model event costs. Stock frame-load measurements, physical flood stress, full callback/audio behavior and current hardware remain absent. The exact-source owner approval waives missing hardware evidence only.
