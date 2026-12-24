# Octatrack base: FM engine hooks for CX OSC and FM Synth (28 November 2026)

Status: proposed on branch `prop/cx-osc-fm-engine-hooks` for cumulative base `base/octatrack-next`. Stock tail guards for indices 69 through 90 are verified against original Octatrack OS **1.40C** (`main_load` `0x40000400`). Committed `octatrack-base.elemod` regen with `--write` stays with the owner after merge.

## Problem

FM Synth and the draft CX OSC module (`module/cx-osc`, PR #2293) detour the same 22 ColdFire sites (Tim Hastie FM engine lineage). `npm run modules:compat` reports 23 clashes while both stay on guarded `Detour`s. A `group-owned` row in `compatibility.json` only covers the listing window; the shared ownership points are hooks in `sdk/machines/octatrack/events.json`, with synth at order 40 and CX OSC at 45.

`ev_midi_note_on` and `ev_midi_note_off` (indices 8 and 9) already own `0x4000e746` and `0x4000dfd4`. This change adds 22 shared engine sites. The existing MIDI pair remains the migration target for the separate note-on and note-off detours.

## What changed

Indices **63 through 65** are owner tables on the rebased base (`ot_lfo_pmtr_dest`, `ot_reserved_64`, `ot_dsp_effects`). Indices **66 through 68** are neutral call placeholders (`ev_hook_reserved_66` … `_68`) with no subscribers: all three are reserved for CLYPS (#1997), as confirmed by the owner on 28 November. Placeholders stay in `unused-hooks.json` until the owning pull request replaces them.

Twenty-two new events, indices **69 through 90**: nineteen takes with `room` 8, one STOP notification and two MIDI mask calls:

| Index | Event | Site | FM Synth replaces | CX OSC replaces |
| --- | --- | --- | --- | --- |
| 69 | `ev_fm_lfo_depth` | `0x40003ca4` | `po_lfo3` | `cx_lfo_standalone` |
| 70 | `ev_fm_lfo_depth_frame` | `0x4000d03e` | `po_lfo3b` | `cx_lfo_frame` |
| 71 | `ev_fm_lfo_page` | `0x40031e62` | `po_lfopage` | `cx_lfo_page` |
| 72 | `ev_fm_amp_release` | `0x4000b51a` | `po_rel` | `po_rel` |
| 73 | `ev_fm_transport_stop` | `0x4000b2c8` | `po_stop` | `po_stop` |
| 74 | `ev_fm_sequencer_retrig` | `0x4000c634` | `po_retrig` | `po_retrig` |
| 75 | `ev_fm_voice_kill` | `0x4000685c` | `po_kill` | `po_kill` |
| 76 | `ev_midi_chromatic_on_gate` | `0x4000e452` | `po_mgate` | `po_mgate` |
| 77 | `ev_midi_chromatic_off_gate` | `0x4000de10` | `po_mogate` | `po_mogate` |
| 78 | `ev_midi_live_record_event` | `0x400625e0` | `po_mrec` | `po_mrec` |
| 79 | `ev_midi_live_record_trig` | `0x4006262a` | `po_mtrig` | `po_mtrig` |
| 80 | `ev_fm_amp_setup_stage` | `0x40059d56` | `po_ampstage` | `po_ampstage` |
| 81 | `ev_fm_amp_draw_names` | `0x4003685a` | `po_ampdraw1` | `po_ampdraw1` |
| 82 | `ev_fm_amp_draw_nibbles_a` | `0x400368ac` | `po_ampdraw2` | `po_ampdraw2` |
| 83 | `ev_fm_amp_draw_nibbles_b` | `0x40036946` | `po_ampdraw3` | `po_ampdraw3` |
| 84 | `ev_fm_amp_edit` | `0x4003ae40` | `po_ampedit` | `po_ampedit` |
| 85 | `ev_fm_amp_live_lane` | `0x4003af0a` | `po_amplane` | `po_amplane` |
| 86 | `ev_fm_octave_func` | `0x40051fce` | `po_octave` | `po_octave` |
| 87 | `ev_fm_slot_assign` | `0x400795ba` | `po_assign` | `po_assign` |
| 88 | `ev_fm_load_selector` | `0x40022686` (`jsr`) | `po_loadsel` | `po_loadsel` |
| 89 | `ev_fm_frame_source` | `0x4000d514` | `fm_source_dispatch` | `po_fmsource` |
| 90 | `ev_playback_page_resolve` | `0x40031ece` | `pg_resolve` | `pg_resolve` |

## Stock tails (guards and continuation)

Each site `guard` is the SHA-256 of the first `length` stock bytes at the hook. Addresses use Elekloader `main_load` `0x40000400`.

The earlier stock check recorded all **22** FM guards matching original **1.40C** MAIN, SHA-256 `164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e`. No new stock check was run for the documentation and adapter corrections below.

Twenty tails replay `{"stock": length}` then jump to `site+length`. Two replace a displaced relative branch with an absolute jump to the resolver epilogue:

- `0x40031e62` (`ev_fm_lfo_page`): replay the first 6 of the site's 8 bytes, then jump to `0x40031ed6`.
- `0x40031ece` (`ev_playback_page_resolve`): replay the first 4 of the site's 6 bytes, then jump to `0x40031ed6`.

The live recorder at `0x400625e0` continues at `0x400625ea`, which is `site+length`.

Guards are the same hashes as `sdk/octatrack/modules/synth` `stock_guard` entries on 1.40C.

**`build_core.py --site-events` (same check as `octatrack:base --beta`):** every `events.json` `guard` on this branch matches **1.40C** stock (57 `base_sites` plus 69 owned table sites, including FM hooks 69 through 90). A contributor `npm run octatrack:base -- --stock <private 1.40C> --beta` run linked with “stock bytes as expected”; without `--write` it stops at `octatrack-base.elemod` drift, which is expected until the owner regenerates the committed base package after merge.

`machine-ports.json` lists **synth** `subscribe` / `records`; **cx-osc** cites draft sources only (`sdk/drafts/cx-osc/`, #2293). Hook coverage passes: every hook has a declared user; placeholders cite `unused-hooks.json`.

Regeneration: `python3 -B sdk/machines/octatrack/events.py --write` (already run on this branch).

**FM Synth on hooks dev twin (29 Nov 2026):** RAM-boot `configurationHash` `2069ca4365b8b4247848fc15611091d71d3378f350bb3c6dc8bae7f6b450a311`. Package SHA-256 `d9c105d2687b59688b3c9860d821ddf57f4bed91cb19632b798745188b1d32d1` (0.1.6 subscribe build, not catalog 0.1.5). `device try`: refusals 0, inventory FM Synth. T1 machine via `FUNC+SRC UP*7 DOWN*5 YES` (Part sig `464d01`); steps 1–8 trigs (mask `00ff`); PLAY audible on MKII. Catalog 0.1.5 on this base: `RUNTIME_EVENT` refusal 9 (expected). `device:test` on 29 Nov: trial committed, self-test passed, T1/T5, all eight tracks, 12 Part switches, trial verdict clean; log `/tmp/pr2352-device-test-20261129.log`. Automatic rollback hit `needs-recovery` over USB (not a kept install). After unplug or `device recover`, inventory was empty again.

## STOP and MIDI note gates (call, every engine)

Indices **73**, **76**, and **77** use **`call`**: STOP uses `results: notify`; the MIDI gates use `results: mask`. In each case, every subscribed engine handler runs (FM Synth **40**, CX OSC **45** when both subscribe). No single taker; each module clears or gates only its own voices.

- **`ev_fm_transport_stop`** (`0x4000b2c8`): global STOP path. Each engine’s handler mirrors today’s `po_stop` for its tracks only.
- **Chromatic MIDI gates** (`ev_midi_chromatic_on_gate`, `ev_midi_chromatic_off_gate`): each handler ORs its own tracks into a shared mask. After all handlers return, the base takes stock's wide path with the union in d3 for note-on or d4 for note-off. A zero union uses the stock octave test.

The other nineteen FM sites stay **`take`** (one winner per site).
- **Stock chromatic note-on/off** (`ev_midi_note_on` / `ev_midi_note_off` at indices **8** and **9**, not in 69-90) stay the migration target for `po_mon` / `po_moff`; this change does not move them.

The published FM Synth 0.1.5 package is refused by this hooks base. The named migration-package trial above does not establish that the source adapter in this PR can build that package, or that FM Synth and CX OSC work together.

## Follow-up (not in this base pull request)

1. **Owner's FM Synth 0.1.6 release and fold**: the private adapter now emits STOP and MIDI-mask callbacks, replaces their old detours and explicitly covers the 10-byte `po_mtrig` hook. The STOP callback uses the author's release loop and leaves stock's clear to the base; each MIDI callback ORs only the engine's tracks into the shared mask. The imported module files are unchanged. The adapter drops rest declarations for the seven migrated sites and rewrites the AMP editor pointer replay with equivalent register values, so its reconstruction recipe no longer reads from the patched site. The complete engine and glue link, including cross-unit take-handler exports, is checked below. Build and qualify a release package on the folded base before shipping.
2. **FM/CX coexistence**: the nineteen new synth take records have null claim predicates. They take every invocation at order 40, so CX handlers at order 45 cannot run at those sites. Add the appropriate claims or shared dispatch design before enabling the pair. A hook also used for an engine's frame housekeeping needs that work to run for every installed engine. No combined-engine hardware test is recorded here.
3. **CX OSC module PR #2293**: same migration; keep `conflicts: ["synth"]` until both packages ship without overlapping detours.
4. **Catalog listing**: merge `owner-compat-relation.json` into `compatibility.json` only with the same commit that lists CX OSC in `sdk/catalog.json`, if an interim `group-owned` row is still needed before packages migrate.
5. **Agent board**: claim indices 69-90 with `npm run pr:ready` at fold time; a successful claim is not established by this record.
6. **Reserved 66-68**: replace neutral placeholders when CLYPS lands; re-run `events.py` if indices shift.

## Checks run locally

```text
python3 -B sdk/machines/octatrack/events.py --check
python3 -B sdk/machines/octatrack/hook_coverage.py
python3 -m unittest sdk.tests.test_hook_coverage
```

All passed on this branch after the renumber.

Stock guard check (OS **1.40C**, `main_load` `0x40000400`): 22/22 FM sites match `events.json`; full registry 126/126 sites; tail jmp targets match synth (including `0x40031ece` → `0x40031ed6`).

## Adapter correction checks (29 November 2026)

`events.py --check` and `hook_coverage.py` pass after regenerating the reservation descriptions. The 35 focused machine-events, hook-coverage and FM runtime tests passed before the later AMP replay and recipe correction, including the new span regression, the stock-continuation gate and a complete engine-plus-glue link. The final rerun is left to CI at the developer's request. The link checks the three callback trampolines against their resolved targets and verifies that STOP, both MIDI-gate detours and `po_mtrig` have been replaced.

Three ColdFire execution tests pass against authored fixtures, without firmware. They check STOP's private release state and its preservation of stock's clear word; MIDI note boundaries, channel masks, auto-channel selection, mask union and preserved registers; and the AMP editor replay's pointer and handler values. The MIDI fixture substitutes a track-membership predicate, so it does not prove the instrument's project/Part lookup.

A private source package was rebuilt against original 1.40C, and both strict stock-free scans passed. The hash-only recipe was recaptured for these exact inputs. No base firmware was rebuilt, no catalog package was released and no new unit test was performed for these corrections. Earlier hardware evidence above applies only to the named development base and migration package. FM Synth and CX OSC together remain unproven.

Private package SHA-256: `01b21edec056979fb9417a9dc33ec554959d8230617839c56920fee060b844f7`. It has 38 stock-copy records, all outside base-held sites, and two kept stock-code sites. This package is not catalog 0.1.5 and is not hardware-qualified.

The full local preflight initially found the stale AMP stock-copy source. After its correction, compatibility, typechecking and bundling passed. The remaining local full check was stopped at the developer's request to leave duplicated checks to CI; a full local readiness pass is not claimed.
