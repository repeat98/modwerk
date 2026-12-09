# MIDI Velocity LFO — prototype testing

Version: **0.1.0-experimental**. Target: Digitakt mk1, stock OS **1.54**.

## Observed locally

- `test_velocity.py`: **5 tests passed**. Compiles the authored C on the host and compares relative/absolute transforms to an independent rational-number model. Checks every fractional LFO offset for five trig velocities, every valid trig velocity on a boundary grid, monotonic relative response, exact bypass, velocity-zero preservation, invalid input and overflow bounds.
- `test_site_ownership.py`: **2 tests passed**. All six declared note/selector patch sites avoid checked-out Digitakt module/dependency and Modwerk base event sites. UI/destination/id claims agree between manifest and build and are unique among checked-out Digitakt modules. No SysEx resource is claimed. This is static ownership, not execution compatibility.
- `test_note_bridge.py`: **2 tests passed**, with Unicorn 2.1.4 and ColdFire GCC 16.2.0. Executes the authored assembly/C bridge in synthetic memory for all eight tracks, with distinct other-track states. Checks the caller's stack offset, return stack, all data/address registers, returned N/Z flags, invalid tracks, bypass, input immutability and zero/invalid velocities. These are synthetic CPU tests, not an instrument boot. The test explicitly reads SR through an authored instruction after checking registers: Unicorn's direct SR register read can expose stale lazy flags.
- `test_selector_bridge.py`: **5 tests passed**. The registration regression requires the MIDI callback operand, not the separate audio callback; the two-row draw checks rectangle/text arguments, font/flags and both row coordinates. Checks slot/UI-id round trips, list flags, fallback inputs/CCR, nonvolatile registers and stack, stock row-constructor call/delegation, and compact labels restricted to MIDI tracks A–H. OS bodies are synthetic in this suite.
- `probe_selector.py`: **passed** with the private OS 1.54 MAIN. Runs real stock parameter-map initialization, list construction and chooser stepping. Both new rows follow CC8 Value, existing MIDI rows/order are preserved, and the audio list is unchanged. Verifies all other stock slot/id/flags lookups, acceptance of both modes by stock destination validation (rejected before patching), eight forward/backward/clamped/accelerated chooser cases, both row adapters through the stock string constructor/destructor, the corrected MIDI compact-label registration and 32 authored text-call setups at stock drawing ABI boundaries. Uses a bounded synthetic allocator and minimal parameter contexts, not a booted panel or actual encoder events. The private receipt binds MAIN and authored-source hashes.
- Selected native source build: **passed** with ColdFire GCC 16.2.0, GNU binutils 2.47.20260726 and Node 24.22.1. The build contained uncommitted prototype source; it is not release evidence for the base commit passed as the inventory's source label. Outputs stay outside Git.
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

Actual panel events and read-only state inspection then reached **VEL ABS / slot 42**, with the other seven MIDI destination words unchanged. The chooser visibly includes both new rows. **This uncovered a real failure:** after closing the chooser, the compact label displayed **ERR**. The old fragment probe had exercised the audio callback, not the actual MIDI callback. The corrected source hooks the MIDI registration and draws two short rows; its CPU/probe tests pass, but its new full-image run is pending. MV01 is a rejected development candidate, not a firmware recommendation.

`test_optional_tools.py`: **2 tests passed**. Simulated missing Unicorn and missing ColdFire tools each produce seven explicit CPU-suite skips, without import errors. With tools present, all **16 regression tests pass**. The source and test changes do not waive any release gate.

## Not tested / release blockers

The developer reports owning a Digitakt mk1 on OS 1.54. **No module build has run on that unit.** No flash or hardware write was performed.

- **Booted selector/panel qualification remains pending.** Adapters are implemented and fragment-tested; actual encoder events, push-to-close, FUNC acceleration, lock editing, redraw and active-track changes remain unverified. Slots 41/42 are not a released persistence contract.
- Stock LFO output/depth interpretation, waveform polarity, fade, phase and trigger modes on a running image.
- Actual sequenced trigs and velocity locks, chords and MIDI Retrig; live MIDI input pass-through.
- Simultaneous tracks with different modes, including shared output channels, and MIDI Expression V.SNS/route combinations.
- Pinned-toolchain release build/export and public browser-download path. The local 16-set link matrix passes, but no pinned public package exists.
- Tempo and track-speed changes, swing and micro-timing, start/stop/continue and pattern changes at loop boundaries.
- Note-offs and held notes on stop, pattern/channel changes, bypass and removal, including running status and interleaved real-time messages.
- Pattern/project copy, paste, clear, save/reload and physical power-cycle persistence with saved baselines and unsaved edits.
- Safe behavior when loading a saved project without this module.
- Hardware timing, added latency, worst-case event cost, MIDI flood/overflow behavior and shared-memory measurements.
- Reviewed, version/source-matched UI capture provenance. The signal-art thumbnail and matching module sleeve concept are now authored; real panel captures remain pending.

`module:doctor` is **not green**: it reports the missing browser package and complete documentation/capture provenance. `npm run check -- --base origin/main` passed prepare, licences and machine profiles, then stopped at the same documentation/capture gate in modules:check; the remaining suite did not run. No qualification item has been waived. Do not mark the module ready or flash it on the basis of these tests.
