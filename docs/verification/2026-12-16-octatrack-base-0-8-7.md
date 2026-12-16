# Octatrack 0.8.7 before the timing change, 16 December 2026

For the revised candidate and the six new stopped trials, see [Octatrack 0.8.7 with 77 modules](2026-12-16-octatrack-large-set-timing.md). The hashes and results below describe the earlier build.

[Draft #2870](https://github.com/repeat98/modwerk/pull/2870) on OS 1.40C, source revision `5fc7aa45c947`. The shipped 0.8.5 unit had reproduced two publication timeouts before this change. See [the reproducer](2026-12-16-octatrack-effect-handles.md) for what the order and prior trials change.

| Build | SHA-256 |
| --- | --- |
| Published 0.8.6 .bin | `a94446288049c1dcaf25ad501da4b6f967f514535133b19491c2a0b03605f52c` |
| Candidate base identity | `0b67fe1a076fba67761cab244f8097518c2f641b36d24f268909e30bff8d8cd4` |
| Candidate .elemod | `4098a50ab5733807aa580e6b8ed572d78b1dad7600031a351535686ac5659d1c` |
| Browser and native .bin | `e709b3b1694ccdbc719723cf6cd196e028b55891290e775250d0200c11ba4f69` |
| Development twin identity | `ebc51e3debc0eb917e95876bac2153ac1e228f8cbc125c7655c4d6611e9b701d` |
| Twin MAIN for RAM boot | `c4347eca91ed7853657a720c214e66590ad6c017a73800ff1d307415f9d985a4` |

## Build and software checks

Relative to the published 0.8.6 (`e05aee5b`), this draft changes set admission, updating effects on tracks, Sidechain mode validation, card diagnostics and durable saves, parameter widgets, knob and LFO events, and sample editor reads. The packed candidate is 756 bytes smaller. The proposed release date is provisional.

- Two clean builds produced identical candidate binaries. The first layout exceeded the slot by 16 bytes. Optimizing six status menu drawing functions for size and rebuilding with the switch correction left 1,372 bytes free (850,340 of 851,712). MAIN uses 1,364,879 bytes. The bootloader copy, declared sites, and BIN/SYX comparisons passed. The larger development twin is for RAM only.
- All five base-bound packages reproduced on each build with its own bindings. The release Sidechain 0.2.2 package is `6f6f9d21`. The USB Audio recipes changed for the shared event header. The isolated Docker source build matched every committed package and version pin.
- `npm run test:procedure -- --base --no-unit --no-emulator` passed steps 1–4. SDK ran 1,215 cases with 64 skips. Compatibility covered 85 modules, 3,570 pairs and the whole set. Eleven cycle records were current. The refreshed table adds no new measurements. Seven targeted site suites passed 149 tests.
- A temporary host harness relocated all 31 published FX page recipes and used their checked donors from this candidate. All built and populated their advertised chooser slots. Of these, 23 use a standard stepped switch. The permanent regression in `test_fxpage.c` also rejects an adjacent address and a duplicate callback for the same slot.

## Emulator rehearsal

The development twin ran on an emulated MKII with both DSPs and a disposable project. Ten trials covered three solo histories, the pairs in both orders and all six effects together. Every Undo restored the inventory and digest. During a separate run, picking E-Verb on T1 FX2, undoing and loading VCA160 before E-Verb kept E-Verb at 27. The chooser and display showed E-Verb after reloading. The text UI reported NONE on the second load, so the text alone cannot establish what played.

The 14-module trial from [#2990](https://github.com/repeat98/modwerk/issues/2990) exceeded the emulator's normal verification deadline. With a longer wait in a private harness all 14 appeared. A single rollback call retired one row and reported recovery. The standard recovery command finished it. A repeat with the site's usual per-row retries restored the original digest. Shipping timeouts are unchanged.

## Hardware on the owner's MKII

Tested on a unit: 0.8.7 development twin `ebc51e3d`, boot 1325, stopped on a clean saved Part. The release image `0b67fe1a` has only had build checks. The frontend MCP used the normal site timeouts and the twin's own reviewed packages. No flash, Keep, project save or Part edits. The RAM build left the foreign card set unloaded, with one expected missing AMIGA reference.

Edge cases

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| Two effects claim the same number | Publication can stay busy forever | VCA160 solo and Undo, E-Verb then VCA160 and the reverse. Repeat with Tuned Comb and Air Chorus, TZ Flanger and Mini Verb. | All nine trials started in 61–645 ms. Every Undo restored the starting inventory, missing list, active identity and set digest. |
| All three pairs | An earlier reservation can move a later choice | All six at once, then Undo | 893 ms. Six distinct handles, no new incident, late wait or skipped render across these ten trials. |
| [#2990](https://github.com/repeat98/modwerk/issues/2990) | The eight-effect simulation omitted six other packages | All 14 listed versions in report order, Analog BD bound to the twin (`8ba0e96c`). | All 14 live in 5.201 s. Eight separate effect numbers. Undo restored the full digest with no new incident. This uses a different project and prior history from the report. |
| Step 7, full set | Transfer and publication can interfere with audio timing | All 77 packages from the procedure in one stopped 30 s trial, 854,656 bytes, set prefix `7cc5184b81f95f1a`. | **Failed.** CPU warning at +218 s, one recorded late entry at +221 s. The tool rolled back to normal, generation 24. |
| Return to the original set | A card set can disappear or an unused number can move | Compare preflight, inventory, set digest, card count and missing references before and after the RAM boots. | Part checksums matched across step 7. Boot 1326 on 0.8.5 `ddb56b72` had the original eight saved and eight live modules in order, same full digest, no missing entries. Seven unused effect numbers changed. IN USE reported each free. |
| In-use effects, sound, playback soak, cost, Keep and cold reload | A successful upload alone does not check these | Pending on a suitable test bank and on the release build | Not tested. Patterns 1–4 of the selected bank had no trigs. |

The held entry was under 110 µs late and did not follow a frame of 450 µs or more. The diagnostic total of 161 includes 160 during startup. The independent counter read after Undo saw two held entries since the previous read, latest entry 95.3 µs late, longest wait 107.8 µs. No USB reconnect, over-window entry or skipped track render was recorded on this twin. A held entry can still skip a DSP frame. No listening test was made. On the returned 0.8.5 boot the first live counters showed 47 over-window entries and zero skipped renders.

A [0.8.5 trial](2026-11-29-octatrack-base-0-8-5.md) also logged a short late entry around a large install. The first run alone could not distinguish upload, publication and Undo. The comparison below narrows the interval. Also repeat the chooser check, a live update and removal, Sidechain, the card failure paths, sample editor, icons and LFO SETUP controls before promotion. The reported USB freezes remain a separate open investigation.

The return build from `321999de0` matched the shipped 0.8.5 identity, package and fills. Browser and native builds agreed on a .bin starting `14ba0d5e`, different from the old verification note's `16126056`. The RAM boot used its MAIN (`2f728652`), and the unit confirmed the original base identity and set.

## Matched 77-module trials on the same MKII

Both builds held a DSP frame in one of three trials. The 0.8.6 comparison also shows the fault, so these runs cannot attribute it to the new allocation code. The release stays pending.

- The 0.8.6 development build from `b4171718b` had identity `3478d4b51a71521748d17fbb4d2ae829009c9574d61a1db1f7c674bb6c0d4757` and MAIN SHA-256 `3551daee1597f93ce6db99580ba1779b3ca7bcc7631d9ad7d0ff6ead6fdfbfbb`. The 0.8.7 development build was the same `ebc51e3d` as above.
- Each build ran three stopped 30 s trials on the same saved Part. The set header identifies the target build. The payload after that header had the same SHA-256, `e1608d48781f24ffb517dc63c97d6c626bbf87cc571c4a2e0c654c414b2390b9`. All 77 packages went live with the same 31 effect assignments every time. Each Undo restored the starting digest.
- The first trial sampled each phase, the second also sampled each publication and Undo operation, and the third added one-second readings during the trial. Neither build recorded a hold during transfer, verification, publication or Undo. No new over-window entries or skipped track renders occurred. A held DSP frame is separate from the track render counter. Sound was not checked.

| Development build | Startup counters before trials | Trial 1 | Trial 2 | Trial 3 |
| --- | --- | --- | --- | --- |
| 0.8.6, boot 1327 | 0 waits, 0 over window | CPU warning | 85.85 µs late between 1 and 10 s, held once | No incident |
| 0.8.7, boot 1328 | 157 waits, 3 over window | No incident | CPU warning | 88.14 µs late between 1 and 2 s, held once |

Count waits from the start of each phase. Boot totals include earlier activity. Check the second idle scan in `machine_registry.c` and the time spent updating event rows in `rest_poll_context` against the next late entry. Neither event was timed directly in these trials.

On return to 0.8.5 `ddb56b72` at boot 1329, all eight saved and live modules, their numbers, order, full set digest and empty missing list matched the pre-comparison state at boot 1326. USB settled without a reconnect. No flash, Keep, save or recovery was needed.

The owner saw **MW 0.8.4** before the animation. The [first header](../OCTATRACK_TWO_SLOT_BASE.md#layout) stays in the original startup sector on a two-slot USB update. Check PROJECT > MODWERK > STATUS for the running version. The startup animation remains unchanged.
