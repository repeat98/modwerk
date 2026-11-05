# Euclid Notes testing

## 4 November 2026 — portable implementation

Baseline Modwerk `dc9d8c30`, working branch `module/a4-euclid-notes`. The complete firmware adapter is unimplemented. Private native UI/storage probe packages and images were built and run in the emulator; no complete module image exists and nothing was flashed. Hardware testing: **not run**. These results must not be represented as a native or hardware qualification tier.

Command from the repository root:

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/run.py \
  --cross /opt/homebrew/bin/m68k-elf- --out /tmp/modwerk-a4-research/checked
```

Host: macOS, Clang, C11 with `-Wall -Wextra -Werror` and AddressSanitizer/UndefinedBehaviorSanitizer. All checks passed:

- All **91,520** valid step/hit/rotation combinations: exact hit count, inactive tail, cyclic inter-hit gaps differing by at most one.
- Every supported scale, all 12 roots and all 66 ordered octave-limit pairs: all generated notes in scale and inside bounds, MIDI 0–127.
- Every integer change percentage 0–100 on a 20/64 rhythm: exact rounded number of changed active notes; inactive notes preserved; pitch and velocity streams independent; singleton velocity range fixed.
- No first-pass reroll, one reroll on a new loop, duplicate position suppression, restart, STOP, HOLD and bypass. Synthetic stock-position inputs only: **not physical timing/swing evidence**.
- Snapshot round trip, identical continued randomness, every truncated length and single-byte corruption rejected without changing prior state.
- All 20 control labels/value formatting, disabled velocity controls, bounded lower/upper knobs, extreme encoder deltas and action direction.
- Two 128×64 pages rendered from the same C display code. Rectangle callback asserts every write stays in bounds. Pixel previews visually reviewed on the host; **not device screenshots**.

## Partial ColdFire memory measurements

GCC **16.2.0**, binutils **2.47**, `-mcpu=54418 -Os -ffreestanding -fno-builtin -fno-common`, no warnings:

| Object | Code/constants | Data | BSS |
|---|---:|---:|---:|
| engine.o | 2,893 B | 0 | 0 |
| ui.o | 2,200 B | 0 | 0 |
| display.o | 960 B | 0 | 0 |
| Total | **6,053 B** | 0 | 0 |

ColdFire pattern struct: 154 B; cursor: 6 B; four active instances: 640 B. Host alignment instead gives 156/8 B. Snapshot: 164 B. Native objects still require C support for compiler-generated structure copies. Largest individual compiler stack frame observed: 248 B in the variation selection routine; **not a measured whole-call-chain or interrupt stack peak**.

Object sum plus four active states is 6,693 B (about 5.1% of the 131,072-B shared area), before adapter/core/support code, alignment and stack. This is not the final module footprint. `resources.memoryBytes` remains null until an actual complete link exists. No cycles, render-interrupt headroom, audio quality or hardware compatibility is claimed.

## Open gates

- OS-specific loop timing, save/reload and complete module integration: not implemented/verified. UI registration and preference write/read passed a separate probe.
- Full native build: deliberately blocked by `src/main.c`.
- Browser package/catalogue: absent.
- Native emulator UI captures reviewed; parameter locks/LFOs, complete stock workflow comparisons and companion compositions: not run.
- Module doctor cannot be green without the native package and required evidence; checks are not relaxed to conceal that.

## Native bridge probes — 4 November 2026

Ran the following against the same stock SHA-256 and emulator revision recorded
below. All twelve stock UI setter probes, four compiled native bridge probes and four native pattern-generation probes passed. Results: `evidence/stock-setters.json`. This is partial native
integration evidence; the full module has not run in the emulator or on hardware.

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/probe_stock.py \
  --stock firmware/Analog-Four_MKII_OS1.56.syx \
  --emulator /tmp/modwerk-analog-emu \
  --cross /opt/homebrew/bin/m68k-elf- \
  --out /tmp/modwerk-a4-research/native-patterns
```

The harness checks the local firmware hash, keeps firmware-derived artifacts
outside the checkout, and uses stock panel events. It verifies selected track
identity, note/velocity/encoded-length setter arguments, actual writes, and the
absence of other raw track changes during each isolated setter test. Compiled
bridge tests additionally verify note and velocity writes and rejection of
invalid/stale requests. They redirect one call only in the emulator's private
RAM; this is not an installable firmware image or a module's declared hook.

`stock_a4.o`: 594 bytes code, zero data/BSS with the compiler flags above. This
is additional to the earlier partial object total; it is not yet wired into the
module build. The probe itself is test-only and is excluded from module memory.
The extended probe also generated a 20/64 rhythm on each synth track: all trigs, notes, random velocities and default length matched, with all five other raw tracks unchanged. This proves UI-context writes, not audible output, automatic reroll or persistence.

## Emulator environment baseline

Built headless analog-emu at `4177ad4c90626b61f1ebef311664f15496648bab` with Rust 1.99.1. Ran the developer's **stock** OS 1.56 for 3 billion emulated instructions with dtboot, saved a local snapshot and inspected its final PNG: T1 oscillator page, BPM 80.0, pattern A01. No module was loaded. This establishes a working baseline only; it does not qualify Euclid Notes or reproduce analog hardware.

Elekloader research checkout: `9ae9aee85bd37fbad50ee5d007a48f7b0f8e37dc`. All stock firmware, extracted image, emulator snapshot, disassembly and boot PNG remain outside the module source tree.

## Repository checks

Direct shared-schema validation passed. Module doctor now completes: manifest and module rules pass; browser builder remains red because A4 has no pinned package. The board check was unavailable in the network-restricted run (ENOTFOUND). No doctor/check success is claimed. The missing complete native adapter, pinned package and hardware evidence remain open gates.

## Native UI and shared storage probe

`tests/probe_ui.py` built against pinned elekloader revision `f02be99b631f4869133dc014af5b290d372b8a4a`, core-a4 0.2. Source hashes, private image hash and linker output: `evidence/native-ui.json`. All settings/encoder assertions passed, along with per-track isolation and compact preference write/read on two tracks. All six captured screens were visually reviewed; native stock sound-name overlay briefly replaces the title after track selection. FX and GLOBAL remain stock pages. Save/reload, trig-held editing and hardware remain untested.

The probe uses the emulator's verified stock profile, then replaces the linked main image in RAM before the first instruction. It does not modify the emulator or flash hardware. Private images and snapshots stay outside the checkout.

Linked UI-only module: 8,605 B code/constants and 944 B BSS. Core plus probe/alignment: 18,668 B of shared 131,072 B. Compact storage layout: 3,493 of 4,352 B, including header and 129 slots. These are probe budgets, not the full sequencer footprint.

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/probe_ui.py \
  --stock firmware/Analog-Four_MKII_OS1.56.syx \
  --elekloader /tmp/modwerk-core-a4-pinned \
  --emulator /tmp/modwerk-analog-emu \
  --cross /opt/homebrew/bin/m68k-elf- \
  --out /tmp/modwerk-a4-research/ui-current
```

The host tests additionally pass every lossless preference encoding, invalid-record rejection, all 63 representable length values, and full LEN control traversal. Native track-length setter rejects NORMAL scale mode rather than changing the other tracks; mode conversion is not implemented.

## Stock transport observation

`tests/probe_transport.py` ran stock PLAY at 3.1G, STOP at 7G and PLAY at 8G through a 15G final emulator clock. The candidate dispatch produced 292 calls each for tracks 1/3/4/FX/CV and 147 for track 2. Ordinary wraps were 63→0; restart instead jumped 40→0 on the normal-speed tracks and 52→0 on track 2. The observer delegates to the original function through a trampoline derived locally from the supplied firmware. No stock instruction bytes are stored in the repository.

This confirms that treating every step-zero event as a completed loop is incorrect. It does not yet qualify transport edge detection: restart exactly at the last step, continue, pattern changes, other lengths and swing remain open. The probe records bounded call arguments and performs no note writes in the sequencer task.

## Minimal manual implementation

The reduced native package compiles successfully against pinned core-a4 0.2: 8,111 B run code/constants, 948 B BSS, no imports. The production entry now binds the core-managed views and reads existing stock length. Only GENERATE calls the pattern writer, guarded by stopped transport and all 128 flag bytes being zero. No compact storage fields or sequencing hooks are requested. Prior UI/automatic-mode tests describe the earlier prototype and require replacement for this reduced interface. This package has not yet been run as an integrated emulator image or on hardware.

## Integrated minimal emulator test — 4 November 2026

`tests/probe_minimal.py` built production sources with pinned core-a4 0.2 and ran the linked image. The first run found fixed velocity incorrectly taking the random buffer; apply_a4.c now explicitly selects VEL when V-RND is off. The corrected build passed: four hits at steps 0/16/32/48 of the stock 64-step track, C major notes in MIDI 60–71, velocity 100, half-step gates, and all five other raw tracks unchanged. Occupied-track, repeated-generation and running-transport attempts preserved pattern data. Confirmation/refusal screenshots were visually reviewed.

The empty-track setup zeroed flag bytes in emulator RAM; stock track-clearing UI was not tested. Native saving, random-velocity mode in the integrated build, audible analog output and hardware remain untested. Evidence is in evidence/minimal.json. Module code/constants 8,123 B, BSS 948 B; linked core plus module/alignment 18,188 B of 131,072 B (13.88%).

## Expanded minimal tests

The expanded integrated emulator run passed on all four synth tracks: eleven hits, rotation three, C major within −3/+2 octaves, random velocities within 80–120, and five other raw tracks unchanged per test. The eleven-hit control input uses seven detents from the default four; oversized emulator encoder events are not used as a control-accuracy assertion. The earlier fixed-velocity and occupied/running guards also passed in the same run. Source/image hashes and per-track results are in evidence/minimal-expanded.json.

Host sanitizer, scale/rhythm, snapshot/codec and reduced-interface checks passed. Module doctor completes: manifest and module rules pass, browser builder fails for missing pinned A4 package, board lookup is unavailable in the restricted network run. Native save/reload and power-cycle persistence remain unverified; the stock shortcut experiment did not establish saving. A hardware test checklist is in HARDWARE-TEST.md; no unit was used. Browser packaging requires the owner-reviewed A4 package/catalog support described in vendor/elekloader/README.md, separately from this module release.

## Stock quick-save/reload

`tests/probe_reload.py` passed against the integrated minimal build: YES+PTN saved the generated pattern, a deliberate raw note mutation changed it, and NO+PTN restored all six raw tracks byte-for-byte. This is stock pattern quick-save/reload, not project reload or power-cycle evidence. The earlier FUNC+YES attempt used the wrong shortcut for this instrument. The shortcut was checked against Elektron's Analog Four MKII OS 1.55 manual; behavior was tested on local OS 1.56.

Stock Clear Track (grid recording, FUNC+PLAY) leaves default accent flags on cleared steps. The empty-track guard was corrected to reject note/lock trig bits rather than any flag byte. The integrated regression now includes stock clear and regeneration. That new exact build's test result must be recorded separately before hardware testing.

The corrected empty-track guard passed the expanded integrated suite, including stock clear/regeneration, on the image recorded in evidence/minimal-expanded.json. Stock-regenerated confirmation screenshot was visually reviewed. No hardware installation has occurred.

## Emulator cold boot persistence

The exact corrected minimal image in evidence/power-cycle.json was powered off through the emulator power-fail input. The OS handler finished after 13M instructions, wrote 4,032 sectors and produced valid state slot 0x7a000. A fresh machine attached that saved private card, loaded the same linked main image before instruction zero, and cold-booted for 3.5G instructions. All six raw tracks matched the generated pre-shutdown state byte-for-byte (zero changed bytes). Initial parameter placeholders were observed after cold boot; pressing OSC1 and running another 2G instructions displayed normal oscillator controls, visually reviewed. This establishes emulator working-state recovery; explicit project-file save/load and real hardware power-cycle behavior remain distinct, untested paths. No firmware, card or snapshots are committed.

## Explicit project save/load

`tests/probe_project.py` passed on the corrected integrated build: GLOBAL > PROJECT > SAVE PROJECT AS saved to empty private emulator slot 003. After deliberately changing a generated pitch, LOAD PROJECT of that slot restored all six raw tracks byte-for-byte. This is project-file save/load evidence, distinct from quick-save and power-fail recovery. No personal project or hardware storage was accessed. The input generated snapshot and linked image are the same corrected build used by the expanded suite.

## Stock UI compatibility

The corrected minimal build passed tests/probe_compatibility.py. FX and CV NOTE cycling plus encoder turns preserved all four synth tracks. GLOBAL-menu encoder turns preserved all six tracks. A held-trig encoder event on the custom generator page preserved pattern data; cycling back to native NOTE allowed ordinary held-trig pitch editing, changing only the first pitch byte. FX, CV, GLOBAL and native held-trig screens were visually reviewed. These are emulator results, not hardware qualification.

The full integrated minimal suite passed again under the real package id euclid-notes and version 0.1.0-experimental. The exact linked image and source hashes are recorded in evidence/minimal-final-package.json. The source is unchanged from the earlier stock save/reload, project and compatibility checks; package identity differs. No hardware installation has occurred.

## Initial developer hardware report

The developer approved installation of EU01 / Euclid Notes 0.1.0-experimental, SHA-256 d01c04da4d07f998c4235f8e2b95308dd183d29d1e430888eb03494b97112e7e, reported transferring it to their Analog Four MKII (previously stock 1.56), then reported “It worked so far” after receiving usage instructions. This is an initial user report only: exact boot/page/generation/audio observations have not yet been separately confirmed. Full hardware qualification, persistence and recovery remain open. No testing-complete approval or push authorization is inferred.

The developer then explicitly confirmed hearing four notes and matching trig positions 1/5/9/13 for a requested 16-step test with HITS 4, ROT 0, C major, octave bounds 0/0, fixed velocity 100 and V-RND off. This is user-reported hardware behavior on the approved EU01 build; individual pitch/velocity values were not independently read from the unit.

The developer confirmed the second hardware test: 20 trigs across 64 steps with wider pitches and varying velocities after requesting C major, octave bounds −3/+2, V-RND on and bounds 80–120. Exact per-note scale membership, octave endpoints and velocity numbers remain unmeasured on hardware; this confirms the described visible/audible result, not exhaustive field validation.

The developer confirmed hardware protection/reload checks: generating again on the occupied stopped track showed TRACK USED without changing notes; after YES+PTN save and stock clear, attempting generation during playback showed STOP FIRST without adding notes; stopping and NO+PTN restored the saved 20-note pattern. These are user-reported results on EU01. Project reload after restart, other-track isolation and stock recovery/removal are not yet hardware-confirmed.

The developer confirmed hardware project/restart persistence: saved the disposable test project through SAVE PROJECT AS, powered off/on, recovered the 20-note pattern with correct playback, and could still reach EUCLID through NOTE. Generator settings are session-only and their restoration was not requested. This is user-reported hardware evidence; no direct device dump or capture was obtained.

The developer confirmed hardware track isolation: retained the first synth track's 20-note pattern, generated a separate four-note/16-step pattern on another empty synth track, then returned and found the first pattern unchanged. This is a user-reported two-track isolation result, not exhaustive verification of every track pair.

### Correction: hardware track-isolation report is unresolved

The developer corrected the prior confirmation: the original pattern was on T4, the second generation on T3. Returning to T4 showed missing note-trig indicators and default EUCLID settings, although the pattern continued playing. The earlier two-track isolation pass is superseded and must not be used as qualification. It is not yet established whether native trig data changed or the custom page/stock LED presentation is misleading. Generator settings resetting after a power cycle is expected, but the time of the reported reset relative to restart is not yet known. Do not push/release or mark hardware qualification complete until reproduced and resolved.

## Track-switch defect investigation — 5 November 2026

The developer clarified that trigs also do not appear on stock NOTE/grid pages and there was no intervening power cycle during the reported switch. A sequential emulator reproduction started from a generated T4, selected/generated on T3, and returned to T4: zero T4 raw-track bytes changed at either stage, and the original eleven trigs remained at steps 4/10/16/22/28/34/39/45/51/57/63. T4 random-velocity and octave-related session state remained visible on return. This does not resolve the hardware report. A current test-project SysEx dump is needed to distinguish persisted track data from presentation or edit/playback-context mismatch. No release or hardware pass is inferred.

### Hardware report withdrawn by developer

The developer subsequently clarified: “Nevermind. I was looking at the wrong track. Move on”. The apparent missing-trig/settings-loss defect is withdrawn as a track-identification mistake, not a firmware defect. The earlier unresolved designation is closed by that clarification; no code fix was made or claimed. Previously confirmed generation, protection, pattern/project persistence and two-track isolation observations remain user-reported hardware evidence. Stock FX/CV/menu compatibility is emulator-confirmed; no exhaustive hardware compatibility or removal/recovery test is claimed.

## Additional developer hardware compatibility confirmation — 5 November 2026

The developer explicitly reported being able to edit individual generated notes using stock controls, and confirmed that the generator pages do not appear on FX or CV. These are user-reported hardware passes on the approved EU01 build. OSC1/GLOBAL operation and stock removal/recovery have not yet been separately hardware-confirmed. No new firmware was installed for these checks.

The developer also explicitly confirmed that OSC1 and GLOBAL open and work normally on EU01. The planned functional hardware checks are therefore developer-reported passes: basic and wide-range generation, random velocity variation, protections, stock clear/pattern reload, saved project/restart, track isolation, native individual note editing, FX/CV exclusion and stock OSC1/GLOBAL access. The mistaken track-loss report was withdrawn. This does not establish measured timing/stack headroom, exhaustive compatibility, or hardware stock removal/recovery.
