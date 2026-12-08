# Octatrack parameter widget icons

Build under test: Octatrack base package SHA-256 `17e9064cc0fa2c16bb531eed3dab3a96d58c93bf2cc245d6e18cd488b507f289` on dirty revision `dfb9ae3675bd`. After that run, `test_fxpage.c` and a second rebuild produced tip identity `0a6bd066` / package `b0f73402` (not re-tested on the unit). Unit: Octatrack MKII, RAM-booted development twin.

## Procedure

`npm run test:procedure -- --base --package src/engine/assets/octatrack-base.elemod --share /tmp/modwerk-share.sock --no-emulator --out /private/tmp/octatrack-widget-procedure-controller --soak-seconds 120 --price-tracks T1,T3,T6,T7`

Steps 1–4 passed: software checks, compatibility across 65 modules / 2080 pairs, build identity and DSP cost model. Step 5 emulator rehearsal was omitted with `--no-emulator`. Steps 6–10 passed on the unit: read Part 1 A01 with working = saved; 58-module trial and Undo; 120-second soak (2400 operations, 122 seconds, no fault); full package cost pass; restore with empty inventory and Part 1 A01 still working = saved. The run took 6067 seconds. Full record and logs: `/private/tmp/octatrack-widget-procedure-controller/procedure.md`.

A temporary Shatter package built with the normal package builder and two relocated widget callbacks installed as handle 10, but the FX2 chooser did not expose `Shatter`. A control trial with the published Ring SC package also installed it without exposing `Ring SC`. Both trials rolled back without a crash, stall, freeze or skipped track. This points to module chooser registration in the current RAM twin; it does not isolate the widget callback. The prior screenshots show base `76ad4eea`, not this build. Temporary Shatter source and package stayed outside the PR. No Keep or power cycle.

## Edge cases

| Case | Why relevant | Run | Result |
|---|---|---|---|
| Callback relocation and copied module image | Callback pointers must follow each relocated package image | `test_fx_pages_on_the_host`, `test_cached_modules_on_the_host`, `test_the_base_at_128_effect_ids_on_the_host` | Passed after correcting the copied-image fixture callback pointer. |
| FX widget rendering on FX1 and FX2 | Both chooser pages must use the materialized descriptor callback | Temporary Shatter package, package builder reported 5 relocations; RAM trial on current build | Blocked before rendering: Shatter was absent from FX2 chooser. |
| Published module chooser control | Separate chooser failure from the new widget callback | Published Ring SC 0.2.1 package, RAM trial on same build | Ring SC was absent from FX2 chooser too; clean rollback. |
| Large module set and rollback | Descriptor updates share runtime module loading and undo | Procedure step 7, 58 packages | Passed; Undo restored empty inventory. |
| Long-running trial and Part restore | UI and loader state must remain valid after repeated operations | Procedure steps 8 and 10 | Passed; 2400 operations, no fault; Part 1 A01 working = saved. |
| Cost scan with modules installed | FX descriptors must remain readable while every package is priced | Procedure step 9 | Passed for all 65 package entries. |
| Machine-page callback on instrument screen | Same ABI is documented for machine-owned descriptors | No hardware trial | Not tested. |
| Stock page without custom callback | Stock widget must remain unchanged | No current-build hardware trial | Not tested. |

## Remaining test stages

Agent by-hand UI checks and submitter's own stage were not completed. No claims are made about rendered icons, playback by ear, Keep, or power-cycle persistence on this build.
