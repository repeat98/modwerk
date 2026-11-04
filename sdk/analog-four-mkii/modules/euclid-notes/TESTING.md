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
