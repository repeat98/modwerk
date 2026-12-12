# MIDI Velocity LFO — prototype testing

Release version: **0.1.0**. Target: Digitakt mk1, stock OS **1.54**. Earlier receipts retain the pre-release version **0.1.0-experimental**.

## Release-version binding

The regenerated `midi-velocity-lfo-0.1.0-os1.54.elemod` has SHA-256 `19edf2b65458263dc29638d5e54f5e79c7253e33afb3dcccd2f5bc943f6b2168`. A parsed comparison to the superseded export differs only in the package `version` field. Rebuilding both browser sets with the new package, the same stock OS and companion packages, and the original VD01 and VD02 labels produces SysEx files **byte-for-byte identical** to the images the author tested. Runtime source, hardware image hashes, and the VD01 capture pixels are unchanged. The capture record retains the original package and capture version and binds them to the published version by this parity check.

This qualification record covers the assistant's software/emulator checks and the private handoff. The author's hardware report is recorded separately below; emulator observations are not hardware results. The PR remains a draft.

## Implementation and candidate scope

The module reads the current MIDI track's depth-scaled stock LFO result in the MIDI task, with no second oscillator, channel-to-track lookup, polling, MIDI driver call or deferred queue. Its independent six-byte note-preparation hook is **0x400e1998**, before stock buffer append. Six other guarded sites adapt destination lookup, reverse lookup, list eligibility, row-label callback creation, compact-label registration and the MIDI project-record reader. The MIDI LFO entry and note-append entry used by MIDI Expression are untouched. Static non-overlap is not runtime compatibility; any downstream velocity-sensitivity ordering still needs physical qualification.

Destination slots **41/42** are stored in the existing destination word; **164/165** are UI-only IDs. The MIDI record-reader adapter preserves only 41/42 and delegates every other byte through stock's lookup. There is no new SysEx command or incoming SysEx consumer. Zero/invalid inputs and unrelated destinations bypass unchanged. Valid sounding notes clamp to 1–127; note-offs use the separate stock path.

MV04 is a private first-hardware candidate, not an approved public release. The complete LFO matrix, live MIDI, locks/chords/retrig extremes, runtime companions, timing, load and physical persistence remain qualification work. Earlier MV01–MV03 images are rejected. The supplied private handoff requires backups, stable power, the original OS restore file and DIN MIDI recovery access: a persistent OS flash is not a RAM trial. Startup recovery cannot use USB. No physical flash, sound or reboot result is established by the checks here.

## Observed locally

- `test_velocity.py`: **5 tests passed**. Compiles the authored C on the host and compares relative/absolute transforms to an independent rational-number model. Checks every fractional LFO offset for five trig velocities, every valid trig velocity on a boundary grid, monotonic relative response, exact bypass, velocity-zero preservation, invalid input and overflow bounds.
- `test_site_ownership.py`: **4 tests passed**. The tool-free registration regression requires the MIDI callback operand, not the separate audio callback. All seven declared note/selector/project-reader patch sites avoid checked-out Digitakt module/dependency and Modwerk base event sites. UI/destination/id claims agree between manifest and build and are unique among checked-out Digitakt modules. No SysEx resource is claimed. This is static ownership, not execution compatibility.
- `test_note_bridge.py`: **2 tests passed**, with Unicorn 2.1.4 and ColdFire GCC 16.2.0. Executes the authored assembly/C bridge in synthetic memory for all eight tracks, with distinct other-track states. Checks the caller's stack offset, return stack, all data/address registers, returned N/Z flags, invalid tracks, bypass, input immutability and zero/invalid velocities. These are synthetic CPU tests, not an instrument boot. The test explicitly reads SR through an authored instruction after checking registers: Unicorn's direct SR register read can expose stale lazy flags.
- `test_selector_bridge.py`: **5 tests passed**. The two-row draw checks rectangle/text arguments, font/flags and both row coordinates. Checks slot/UI-id round trips, list flags, fallback inputs/CCR, nonvolatile registers and stack, stock row-constructor call/delegation, and compact labels restricted to MIDI tracks A–H. OS bodies are synthetic in this suite.
- `probe_selector.py`: **passed** with the private OS 1.54 MAIN. Runs real stock parameter-map initialization, list construction and chooser stepping. Both new rows follow CC8 Value, existing MIDI rows/order are preserved, and the audio list is unchanged. Verifies all other stock slot/id/flags lookups, acceptance of both modes by stock destination validation (rejected before patching), eight forward/backward/clamped/accelerated chooser cases, both row adapters through the stock string constructor/destructor, the corrected MIDI compact-label registration and 32 authored text-call setups at stock drawing ABI boundaries. Uses a bounded synthetic allocator and minimal parameter contexts, not a booted panel or actual encoder events. The private receipt binds MAIN and authored-source hashes.
- Selected native source build: **passed** with ColdFire GCC 16.2.0, GNU binutils 2.47.20260726 and Node 24.22.1. The corrected MV02 candidate was built from committed module runtime source `7d801b1d87d06b4bd89556bcbe5803ce70ff3a3b`. That earlier source-only recipe had one 788-byte `.run` section and no `.fast` section; MV04 below adds the project-reader adapter. This is a local native build, not a pinned public release package or a hardware performance measurement. Outputs stay outside Git.
- `probe_link.mjs`: **16 link cases passed**. Exports the authored source-built package, then compares the Modwerk compatibility linker and browser package linker under the actual machine DDR profile, including reversed input order. Cores 4.4/5.0 and every subset of MIDI Expression, MIDI Retrig and CC Names (plus its existing shared dependency) produce matching hashes. Static linking does not prove execution compatibility. The private report records package provenance, image hashes and layouts, not firmware bytes.
- `probe_note_stage.py`: **80 cases passed** using the owner's private decoded OS 1.54 MAIN. It checks the stock caller and buffer-append fragment with/without the separate patch, all eight tracks deliberately sharing one channel, bypass destinations, neutral/negative relative offsets and neutral absolute output. The output velocity and return stack match expectations. An additional stock-producer fragment check verifies that the bridge reads the field the stock LFO writes, rather than only testing a mirrored fixture address. Waveform input is synthetic and EMAC numerical correctness is not qualified; this does **not** verify a running LFO. The private receipt includes MAIN and authored-source hashes; no stock bytes or receipt are committed.

Commands (from checkout root):

```sh
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_optional_tools.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_velocity.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_site_ownership.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_note_bridge.py
python3 -B sdk/digitakt/modules/midi-velocity-lfo/test_selector_bridge.py
# Both bridge suites need Unicorn and ColdFire tools and otherwise report explicit skips.
# Full-image panel regression; reviewed patched digiemu and a private candidate:
python3 -B sdk/digitakt/modules/midi-velocity-lfo/probe_panel.py \
  --emulator /private/digiemu-reviewed --firmware /private/candidate.syx \
  --out /private/new-panel-regression
# Local-only fragment probe, with the same Python environment:
python3 -B sdk/digitakt/modules/midi-velocity-lfo/probe_note_stage.py \
  --main /private/MAIN.raw --report /private/note-stage-probe.json
python3 -B sdk/digitakt/modules/midi-velocity-lfo/probe_selector.py \
  --main /private/MAIN.raw --report /private/selector-probe.json
node sdk/digitakt/modules/midi-velocity-lfo/probe_link.mjs \
  --main /private/MAIN.raw \
  --package /private/source-build/digitakt/midi-velocity-lfo/1.54.json \
  --report /private/selector-link-matrix.json
```

## Full-image emulator investigation

The private **MV01** image (module runtime source `2845e8d77`, core 4.4, OS 1.54; SHA-256 `bcefb4abe8d9f1e6566023c396491c41d790d9a18f5bcdcf257cdd46650067b9`) was generated by the Modwerk firmware writer and checked with reviewed digiemu `c1b5735835923e328f8b4950d6ba927875e5b669`, its six patched Unicorn 2.1.4 patches, and fresh disposable stock/custom projects. The bootstrap reached MAIN with matching bytes and no flash writes; both images reached settled UIs. The strict custom run passed relative to stock, which also reports one null-address read. The emulator lacks the separate SysEx/content checksum checker, and cycle timing was disabled. The writer validates its generated container; this is not physical flash or timing evidence.

Actual panel events and read-only state inspection then reached **VEL ABS / slot 42**, with the other seven MIDI destination words unchanged. The chooser visibly includes both new rows. **This uncovered a real failure:** after closing the chooser, the compact label displayed **ERR**. The old fragment probe had exercised the audio callback, not the actual MIDI callback. The corrected source hooks the MIDI registration and draws two short rows; its CPU/probe tests pass, but the corrected full-image results are below. MV01 is a rejected development candidate, not a firmware recommendation.

### Corrected MV02 candidate

Module runtime source: **`7d801b1d87d06b4bd89556bcbe5803ce70ff3a3b`**. Firmware label: **MV02**, core 4.4, OS 1.54. Private image SHA-256: **`8b59ab973523addd52044ca5d4f9bb1f65180f69390cbc3117c76da45279c783`**. Subsequent documentation and main-merge changes do not change these runtime inputs.

- Fresh full-image boot and strict run: **passed relative to the previously observed stock strict findings**. Bootstrap MAIN matching and zero flash writes pass. The stock null-address finding remains; no additional strict finding occurred. Cycle timing is disabled and the emulator's independent container checksum implementation is absent. This run uses the earlier stock boot baseline, not a matched-script audio comparison.
- Actual chooser events reach **42 (VEL ABS)** and **41 (VEL REL)**; both rows follow CC8 Value. Both compact labels were rendered and reviewed, without ERR. Other seven MIDI destination words stay unchanged, switching to MIDI B retains its stock destination, and audio LFO remains stock. FUNC acceleration, lock editing and all eight tracks are not yet qualified.
- Native sequencer and UART9-model output, one MIDI track on channel 1: five neutral-absolute notes **100 → 64**, five neutral-relative notes **100 → 100**, and eight positive-offset relative notes **100 → 103** (stock amount 441). All **18** preparations match the independent arithmetic model and the captured wire messages, with **18 corresponding note-offs**. Transport and note output run through stock code; no parameter memory is injected. Only local emulated MIDI is captured; no host MIDI port or physical instrument is opened.
- Additional exploratory positive/negative-depth runs emit **26** paired notes/offs overall. Neutral cases repeat; modulated samples at the note instants have fixed amounts 10 and -42 and output 100. These observations do not establish varying waveform output, mode semantics or complete LFO qualification.
- `probe_panel.py` is a reusable full-image regression: the rejected MV01 fails specifically on the native compact ERR label, while MV02 passes both chooser/compact labels and track isolation. It uses native events and read-only state/text inspection; it does not inject parameter values. Screens and receipts stay private. The source remains hardware-unqualified.
- A readback-driven run uses successive small encoder events, not large-delta assumptions: stock waveform index 6, mode 0, speed word 0x4800 and depth words 0x4400/0x3c00 are reached through native UI events. Seven steady positive-depth relative notes vary **90–111**, seven negative-depth relative notes **91–112**, and six absolute notes **58–69**, all from base velocity 100. Every steady-phase wire velocity matches its note preparation. Including notes during configuration, all **78** preparations match the independent arithmetic model and the complete wire capture has **78 note-ons / 78 note-offs**, with no outstanding channel/key balances after STOP. This demonstrates varying stock-LFO output in these cases, not every waveform/mode or physical timing.
- The corrected source still passes all **16** source/browser companion-link cases. Native UI/MIDI behavior with those companions remains untested. Public capture provenance and the browser package remain pending.

### Project-load regression: MV02/MV03 rejected, MV04 passes software checks

Native save/reload runs retain stock destination 29 but reset new slots 41/42 to NONE. Read-only tracing shows SAVE keeps both new words in the kit and record; the actual MIDI reader then indexes past its closed stock remapping table and writes NONE. An initial adapter for a different, unused legacy conversion path did not fix this; that speculative change was reverted. Neither image is a handoff candidate.

The corrected adapter intercepts only the observed MIDI record-reader lookup and preserves bytes 41/42. The real stock writer plus patched reader now pass **46** complete-record comparisons: all 41 legacy destination bytes, both new bytes, and three invalid/boundary bytes. Only the two intended destination words differ; every other decoded byte matches stock. The updated **18** host/ABI/ownership tests pass. The source recipe measures **812 bytes .run, zero .fast**. The same **16** source/browser companion-link cases also pass with the corrected package.

**MV04**, runtime source **798f9a888bb2759899bafd41da3b21d44c1752ce**, core 4.4, OS 1.54, private image SHA-256 **812bd6e03358ff313eb4683fe8b412df31069382f51ae979dd4f835b1d141b1e**:

- Independent SysEx framing, product ID, packet/content checksums and source-package relink/readback pass. The writer's non-MAIN preservation, both MAIN images and in-place bounds pass; the decompression gap is 526,422 bytes.
- Fresh bootstrap, settled UI and strict run pass relative to the stock null-address finding, with no additional finding. Timing remains disabled. The emulator's missing checksum checker is covered separately, not silently reported as its own check.
- Native SAVE PROJECT AS stores REL on MIDI A, ABS on B and stock destination 29 on C. After clearing all three working destinations to NONE, native reload restores the canonical kit words **41/42/29**. A fresh MV04 boot on an independently copied, flushed card also loads **41/42/29** and renders both compact labels.
- A separate fresh boot of the **original unmodified OS 1.54** on another copy of that saved card loads **0/0/29**: the two new destinations become NONE while the stock control survives. This is an emulator removal rehearsal, not physical rollback evidence.
- The native readback-driven waveform-6/mode-0 sequencer run repeats the positive relative **90–111**, negative relative **91–112** and absolute **58–69** cases. All **78** preparations match the arithmetic model and emulated UART velocities in exact order, with **78** balanced note-offs after STOP. No host MIDI port or physical instrument is opened.

For persistence, assert the current kit words: the playback cache can be empty after a stopped project load. Bind a session to `FirmwarePaths.env()`, assert its actual card path matches that namespace, then explicitly flush its overlay before copying it; closing a session discards unflushed writes. Earlier cold attempts with an unbound/in-memory session card did not persist their project and are excluded. The public panel probe now enforces the binding, and its fresh-output MV04 regression passes. These observations justify a private first-hardware candidate only, never a public release or a claim of physical flash, sound or reboot qualification.

### Combined MIDI Retrig investigation and stock LFO trigger setting

Private **VR01** combines core 4.4, MIDI Retrig 2.0.1 and the unchanged Velocity LFO runtime above; image SHA-256 **b6a472a4d8670359ba9a4a935a1a0398d0a342b0660bd64780dc740103133e67**. Read-only execution/state hooks and emulated UART capture check actual events, not just linked-site ownership. Native controls with identical 18-byte LFO settings in MV04 and VR01 produce varying triangle/FRE/absolute velocities. The combined case has **21 note-ons/21 offs**, including **9 confirmed repeat events**; all note outputs match the arithmetic model and wire order. Earlier attempted retrig fixtures never set the enable bit and are excluded: small encoder events plus readback are required, not assumed large-delta settings.

The developer then reproduced depth-only behavior in an instrumented interactive VR01 session. With unchanged settings, **2,280 notes** have amount **8895** and velocity **99**, despite changing phase words. Replaying that exact saved state reproduces the failure. The TRIG page shows **LFO.T OFF**; read-only tracing locates a stock output-hold state that notes with that switch off do not clear. Changing only **TRIG → H → LFO.T to ON**, through native controls, restores **16 varying notes (1–127)**. The entire LFO-page parameter block remains byte-identical. No module or firmware code changes are used, and the original failing snapshot/card are preserved separately. The README now includes this stock-control setup. This identifies the captured failure; it is not blanket companion, transport or hardware qualification.

All snapshots, stock analysis, raw receipts and complete images remain private. The interactive test's normal host MIDI routing is retained; no firmware is sent to a physical device.

### Browser package and documentation captures — 10 December 2026

The authored source-only export is now committed at `sdk/imports/packages/midi-velocity-lfo/midi-velocity-lfo-0.1.0-experimental-os1.54.elemod`, SHA-256 **c7afd8ac550e8fc55a64c6358f47ca6d05c5056378a1608eeb135d87bf3fd7a8**, package commit **498441974574f080fc317e7c21e1cc0f96aeee9d**. Its catalogue overlay pins that commit and hash. The existing exporter reproduces it with `--check`; every runtime section, symbol, import/export, resource and patch recipe agrees with the tested MV04 source recipe. Only the package description changed. The 50 `src/engine/elekloader/digi-build.test.ts` tests pass, including the formerly missing OS 1.54 pin. Compilation here used the installed GNU toolchain; fresh isolated CI reproduction is separate.

A direct call to the actual browser `build()` revealed that `link-image.mjs` defaults to the compatibility linker's older DDR profile. The earlier 16-case matrix explicitly aligned both profiles and remains valid as a static comparison; it did not establish that the unmodified command-line tool produces the browser's image. No shared linker or check was changed in this module PR. The browser builds below have different complete-image hashes and layouts from MV04/VR01, so earlier full-image or hardware qualification must not be transferred to them.

- **VD01**, browser core 4.4 plus Velocity LFO: image SHA-256 **018ad88fefdcaed76cc2f0a10db9762b51803d7316be09b0c948f4a44f16ee83**. Browser verification preserves every non-MAIN section, decodes MAIN to the linked image and verifies in-place decompression bounds. Shared DDR spare **258,948 bytes**, fast spare **2,304 bytes**, flash headroom **1,906,704 bytes**.
- **VD02**, browser core 4.4 plus MIDI Retrig 2.0.1 and Velocity LFO: SHA-256 **8eccc7554477d1b4ee0b54e8f4e2d6fed1feabc1804dac4ec5586c5e5811d8a4**. The same browser container/readback checks pass. No MIDI Retrig source was edited. Runtime and physical companion qualification remain separate.
- Fresh `probe_panel.py` runs on **both VD01 and VD02 pass**: native chooser stepping reaches both destinations, both compact labels render without ERR, other MIDI destinations remain unchanged and the audio LFO is unaffected. Each run binds and asserts its own card namespace. These are boot/UI regressions, not live MIDI, persistence or hardware tests of the new browser images.
- Five source-matched **VD01** monochrome PNGs are included with the native panel plan, image/package/source/catalogue/emulator identities and PNG hashes in `media/capture.json`. They show LFO.T ON, both chooser rows, both compact labels and NONE bypass. All five images were opened and reviewed. Read-only destination assertions verify **41 / 42 / 0**, with the other seven MIDI destinations unchanged. An earlier capture plan that failed to select ABS/NONE was rejected, not relabelled.
- Captures use reviewed digiemu **c1b5735**, patched Unicorn **2.1.4**, firmware-native drawing, a disposable project and 6× integer scaling. A host-only adapter binds the private card namespace, asserts its path and matches 128 MiB DDR; it never injects guest parameters. Network/credential access is denied. These stopped screens establish neither audible modulation nor timing, persistence or hardware behavior.

Current browser-build procedure attempt: `npm run test:procedure -- midi-velocity-lfo --no-unit --no-emulator --package /private/browser-VD01.syx --out /private/procedure-VD01`, image **018ad88f**. It **stops at step 1** because the publication gate requires measured audio/CPU load; steps 2–12 do not run. No unit command is issued. The separate boot/UI checks above are not passes of those procedure steps.

Before the load measurement below, `modules:generate` passed; the direct `requireModwerkDocumentation` validator passes the complete README, exact tutorial steps, all five monochrome PNGs and capture identities/hashes. `module:doctor` now accepts the OS 1.54 browser pin but fails module publication rules at **unmeasured audio/CPU load**. `npm run check -- --base upstream/main --rerun-failed` passes prepare, licence checks, machine profiles and changelog/document limits, then stops at that same load gate; later checks do not run. No gate was changed or waived.

### VD01 emulator instruction load

Measured on the exact browser-built VD01 image above, using pinned digiemu c1b5735 and patched Unicorn 2.1.4, firmware-native execution and a disposable project. A read-only execution hook counts only instructions in the module's 812-byte linked `.run` range; divide by elapsed emulated time and 64 million instructions/s. This excludes work outside that range and is not elapsed wall time, a cycle or audio-block measurement, a worst-case bound, or hardware CPU load.

| Workload | Emulated seconds | Module instructions | Share of emulator instruction budget |
| --- | ---: | ---: | ---: |
| Stopped | 4.000 | 2,184 | 0.00085% |
| One MIDI track, VEL ABS | 4.000 | 5,815 | 0.00227% |
| Eight MIDI tracks, VEL ABS, with audio pattern playing | 8.000 | 38,592 | 0.00754% |

The single-track run prepared seven notes at velocities 57–64. In the busy run, all eight MIDI tracks had a trig on every step, VEL ABS and positive depth; read-only playback checks and 53 note preparations per track (424 total) confirmed varying velocities on each, overall 32–96. The synthetic sample was loaded through the native sample browser and verified in a separate playback preflight. Eight audio tracks were programmed and mixed PCM was non-silent; individual audio voices were not verified. Runs with failed settings readback or silent mixed audio were rejected. No physical unit, audio output port or MIDI output port was used. After recording this emulator measurement, `npm run module:doctor -- midi-velocity-lfo` advanced past the load gate and stopped at the separate `author-hardware` evidence requirement.

### Edge cases

| Case | Observed result / remaining limit |
| --- | --- |
| Both selector rows and compact labels | MV02 emulator: passed; MV01 exposed ERR and is rejected. |
| Other MIDI tracks / audio destinations | MIDI B and audio-track return checked; seven cached MIDI destinations unchanged. Full eight-track runtime matrix not run. |
| Neutral absolute / relative velocity | MV02 emulator: five wire notes each, 64 / original 100. |
| Positive LFO offset and note-offs | MV02 emulator: eight wire notes at 103, matching stock amount 441; 18/18 offs in the basic run. |
| Negative depth / varying wave | Readback-driven waveform-6/mode-0 run varies both relative and absolute wire velocities; all 78 notes in that run balance. Other waves/modes and full-range depth/polarity coverage pending. |
| Invalid/zero inputs and note ABI | Host/synthetic tests pass, not physical MIDI-input qualification. |
| Companion modules | 16 static link cases pass; one VR01 triangle/FRE/absolute case includes 9 genuine repeats with matching output. Full runtime matrix pending. |
| Locks, chords, retrigs, transport extremes | Limited VR01 repeat/stock-LFO.T investigation above; full locks/chord/rate/transport matrix remains unqualified. |
| Project/pattern lifecycle and removal | MV04 emulator: project save, forced reload, fresh-boot reload and stock removal pass. Copy/clear and physical reboot remain untested. |
| Hardware timing, flood, latency and sound | Initial listening reported by the author; timing, flood and latency have not been established. |

`test_optional_tools.py`: **2 tests passed**. Simulated missing Unicorn and missing ColdFire tools each produce seven explicit CPU-suite skips, without import errors. With tools present, all **18 regression tests pass**. The source and test changes do not waive any release gate.

## Author-reported hardware testing

**Author report (grav), physical Digitakt mk1, OS 1.54, listening test.** The author confirmed both exact private images and reported checking VEL REL, VEL ABS and repeated notes with MIDI Retrig.

| Image | Configuration | SHA-256 |
| --- | --- | --- |
| MV04 | Core 4.4 + MIDI Velocity LFO 0.1.0-experimental | `812bd6e03358ff313eb4683fe8b412df31069382f51ae979dd4f835b1d141b1e` |
| VR01 | Core 4.4 + MIDI Velocity LFO 0.1.0-experimental + MIDI Retrig 2.0.1 | `b6a472a4d8670359ba9a4a935a1a0398d0a342b0660bd64780dc740103133e67` |

VEL REL and VEL ABS were checked by ear; repeat was checked in the combined build. The author reported that the combined build seemed to work. This was not an assistant-observed run or a device firmware readback. Tested on **2026-12-10**, approximately **10 minutes total**. The report binds the tested module source with SHA-256 `0b116640b122df08a11f4d1b6a519d486bee12cb58637d5c67b76d9cd974dab9` (canonical sorted compact UTF-8 JSON `{build,sources}`, with SHA-256 values for files under `src/`). These results do not qualify the distinct browser images VD01/VD02, hardware load, timing, physical persistence or recovery.

### Browser-built images on hardware

Reported by **grav** on **2026-12-11**, on the physical Digitakt mk1, OS 1.54. The author reports that both browser-built images worked and that MIDI Retrig continued to work in VD02. Image identities are listed in the browser-build section above. The author also reported passes for **NONE bypass**, **Stop → Play**, and **save → power-cycle → reload** in the browser-build test session. The author confirmed all three passed on **both VD01 and VD02**; the session duration was not reported. No device firmware readback or assistant-observed hardware result is claimed.

## Common procedure — VD01 and VD02

Reran `npm run test:procedure -- midi-velocity-lfo --no-unit --no-emulator --package /private/browser-VD01.syx --out /private/qualification-VD01` and the same command with VD02. Both runs exited zero. The runner identifies VD01 (`018ad88f`) and VD02 (`8eccc755`) by their full image hashes above; it did not send anything to a unit. A successful runner exit does not turn its unsupported steps into passes.

| Step | Recorded result |
| --- | --- |
| 1. Software checks | Pass on both: `module:doctor`, including the contract, load and author-hardware record. |
| 2. Beside every other module | Not run by the Digitakt runner. Separate 16-case static link matrix; exact VD02 also includes MIDI Retrig and passed the author's functional test. |
| 3. Name the build | Pass on both: exact standalone and combined browser SysEx files verified and named. |
| 4. DSP cost model | Not run: common cycle scan targets Octatrack. |
| 5. Emulator rehearsal | Not run by the common runner: no Digitakt mk1 adapter. Separate digiemu boot/UI probes pass on both; VD01 instruction load is recorded above. |
| 6–7. Read and script the unit | Not run: common runner has no Digitakt mk1 test link. |
| 8–9. Soak and unit cost | Not run: no Digitakt mk1 runner or unit-cost tool. Emulator instruction load is not hardware cost. |
| 10. Put back | Not run: no common test link or reported physical stock restore. |
| 11. Agent by hand | Not run on the unit. Agent performed the separate emulator checks only. |
| 12. Submitter's own stage | Author reports both builds work, including NONE bypass, Stop → Play and save/power-cycle/reload on both, plus MIDI Retrig repeats on VD02. |

## Not tested / release blockers

The author reports initial hardware coverage of both browser builds in addition to the earlier MV04/VR01 tests. The full qualification procedure remains incomplete. The assistant's automated preparation performed no flash or hardware write.

- **Complete panel qualification remains pending.** MV02 chooser, push-to-close, compact redraw and MIDI A/B/audio track changes pass in the emulator. FUNC acceleration, lock editing, all tracks and physical panel behavior remain unverified. Slots 41/42 are not a released persistence contract.
- Complete stock LFO output/depth interpretation, every waveform/polarity, fade, phase and trigger mode. The tested varying-wave cases above do not cover the complete matrix.
- Complete sequenced velocity-lock, chord and MIDI Retrig coverage beyond the limited combined case above; live MIDI input pass-through.
- Simultaneous tracks with different modes, including shared output channels, and MIDI Expression V.SNS/route combinations.
- Fresh isolated-toolchain CI reproduction and final publication verification. The source-only package and its download pin are now present; the browser container builds above pass. Actual public availability waits for review and merge.
- Tempo and track-speed changes, swing and micro-timing, start/stop/continue and pattern changes at loop boundaries.
- Note-offs and held notes on stop, pattern/channel changes, bypass and removal, including running status and interleaved real-time messages.
- Pattern/project copy, paste, clear, save/reload and physical power-cycle persistence with saved baselines and unsaved edits.
- Physical confirmation of the emulator's stock-OS saved-project fallback to NONE.
- Hardware timing, added latency, worst-case event cost, MIDI flood/overflow behavior and shared-memory measurements.
- Reviewer confirmation of screenshot page coverage and reuse rights. Five version/source-matched VD01 emulator captures and provenance are now included; they grant no hardware qualification.

The common `npm run test:procedure -- midi-velocity-lfo --no-unit --no-emulator --package IMAGE.syx` was run with both private MV02 and MV04 (812bd6e0) images. It **stopped at step 1 (software checks)**; steps 2–12 did not run, and its package-naming step was not reached. The independent emulator investigations above do not turn those procedure steps into passes. The generated procedure record stays private.

Before the browser-package/capture work above, `module:doctor` reported the missing package and documentation/provenance. The earlier `npm run check -- --base origin/main` passed prepare, licences and machine profiles, then stopped at that gate; its remaining suite did not run. No qualification item has been waived. Do not mark the PR ready or present this as a qualified public release. The exact private MV04 candidate was prepared only for a controlled hardware test, with backups and the original OS/DIN-recovery instructions. No hardware qualification is recorded here.
