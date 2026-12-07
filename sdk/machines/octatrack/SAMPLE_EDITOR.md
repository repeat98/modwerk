# Sample-editor base service

The beta base carries this service (`npm run octatrack:base -- --beta` passes
`--sample-editor`) since the owner accepted it on 27 October 2026. It came from
[Beat Slicer #840](https://github.com/repeat98/modwerk/pull/840) and
[#914](https://github.com/repeat98/modwerk/pull/914). The physical report below
applies only to its named private build, not to the beta base.

## Why the base owns it

An independently loaded module needs a safe way to propose slice starts without
retaining instrument pointers or replacing a stock menu another module uses.
The base copies metadata, owns native confirmation and atomic marker
publication, and admits typed action records against the complete current
loader owner. Modules retain their own algorithms and controls.

**Beat Slicer is the first consumer.** The owner accepted base ownership so
that later AED SLICE actions share one menu and one confirmed marker writer
instead of patching the same stock sites. A synthetic test client proves
interface behavior, not demand from another module.

## Event allocation

`ot_sample_editor_actions` is index 36, after the MIDI events at 32–34 (#857)
and `ev_trig_muted` at 35 (#912). Packages built against the earlier
provisional indices 32 and 35 do not load on the beta base.
The target descriptor test reads the registry index instead of assuming 32.

## Boundary and scope

- `include/modwerk_sample_editor.h`: copied views, starts-only proposals and an
  explicitly aligned 64-byte action descriptor. No sample/PCM pointer crosses it.
- `module-adapters/sample_editor_service.*`: one-use source/owner token,
  revalidation, create/replacement confirmation and complete failure rollback.
- `sample_editor_actions.*`: copied labels and image-relative callbacks admitted
  against the exact current owner. Retirement withdraws menu reachability.
- `sample_editor_board.*`: the private 0.1.64 experiment extends file-backed
  Flex/Static slots 0–127 to inactive recorder buffers 128–135, and permits
  pattern playback. Recording blocks only its own edited buffer, not unrelated
  files or buffers. Empty recorder sources stay empty. Table copies, comparisons
  and row writes preserve frame/DMA interrupts. The 0.1.65 candidate briefly
  excludes level 5 only for a recorder's final state/controls/trim check and
  count store, with DMA still enabled; physical timing remains unqualified.
  Playback processing and implicit saves remain out of scope. A peak read copies
  absolute levels on the engine task; no sample pointer leaves the base.
- `sample_editor_menu.c` and `sample_editor_hooks.s`: native menu/selection and
  waveform-worker boundaries, built with `--sample-editor`. The beta base sets
  it; a base built without it leaves the stock editor sites alone and refuses
  contributions.
- Loader changes carry typed table declarations, source-built C descriptor
  alignment and the machine's reviewed MCF54455 target/code-generation guard.

The five proposed stock spans are declared in `events.json`: SLICE opener
`0x40072c30`, opener dispatch `0x40072caa`, popup selection `0x4006d8f4`, selection
tail `0x4006d91c` and waveform command dispatch `0x400858c0`. Selection entries
are broader than one row; unchanged stock dispatch and pointer lifetime need
review across normal menus, not only this client.

The ordinary-recorder emulator fixtures distinguish the selected state bank
from an inactive bank retaining state 2 after Stop. An OR of both banks would
incorrectly keep editing blocked. Completed lengths come from published source
metadata, never reserved capacity. The slot counter did not advance across the
observed re-recordings; it cannot establish the whole content lifetime by itself.
Stock can clamp several recorder rows onto the same final start after a shorter
recording. Preserve those existing rows for cancellation and replacement; new
grid proposals still require strictly increasing starts.

The candidate orders the count commit against recorder preparation: a start
before that decision cancels the edit, restores/verifies the old marker table
and consumes the intent. It never restores recorder PCM, extent or trim, and
never queues a retry after Stop. A start after the count store observes a
completed grid. Row work and rollback remain outside the short level-5 section;
queued engine cleanup remains excluded by the outer metadata lock. Timer
diagnostics record the protected body separately. Authored forced-timing tests
and complete stock-call metadata audits support this candidate, not a claim of
physical deadline qualification or all Pickup/allocator paths.

## Review and verification

The SDK test is independent of Beat Slicer: authored backend/lifetime/rollback
fixtures plus a tiny generic source-built C action verify descriptor alignment.
Beat Slicer's actual controller/grid and package tests belong in its draft.
Run `python3 -B -m unittest discover -s sdk/tests -p test_sample_editor.py -v`;
the target case needs the reviewed `m68k-elf-gcc` toolchain.

Committed beta packages are stock-free metadata, not firmware images. Full
native/browser parity, unchanged stock paths with no subscriber, all base-bound
packages, companion resource checks and exact-build hardware qualification must
remain bound to their actual source. Combined #840 prototype receipts are
historical evidence for that combined snapshot; they are not relabeled as this
split branch. No physical test, Keep, flash or project/sample save is authorized
by opening this proposal.

Creation actions are grouped immediately before stock CREATE SLICE GRID in both pinned stock variants. Stock row order and callbacks are preserved, and remembered selections remain stock indices. This placement is shared policy, not a module-name special case.

## Physical playback replacement report — 27 October 2026

A contributor's MKII ran a fresh private build from base proposal #914 commit
`5fc2c4717e3f21a7dc36e0cac05a15a3f78debc6` plus Beat Slicer #840 commit
`4a01dae04e1789e8c4d2da03704e4f871d8cb663` (0.1.66, provisional event 35):

- RAM base: `8ffc8ffefe3ecd00ca434fe67ee6e902ea0b359d0f6343a404a5bd3ec4e9c69a`.
- Module SHA-256: `5e5e1e41257b0f290110e47ee6881a485661fc1daafa0986a7dd7ae6e6ca1e03`
  (5,776 bytes). Module C sources are unchanged from the earlier .66 package;
  its longer hook list follows the move from event 32 to 35.
- Source-built native/browser BIN parity:
  `d995496790bac6429c10fcf64cdfac01f7a4ba6decc019de6a38915272367acc`
  (775,296 bytes). Private firmware and raw diagnostics are not committed.

After the contributor confirmed a power cycle, stopped transport/recording and
a disposable test project/sample copies, read-only checks verified the original
flashed base and sixteen saved module IDs. The private RAM base was then booted
and reviewed from its empty baseline. Actual singleton upload and device
self-test passed: one live/intact Beat Slicer module, zero failures and no DSP
modules. Recorder Loop Fix and all companion modules were absent.

The contributor then tested slice creation/replacement during the instructed
same-source slice-trig playback workflow and reported the following. This is
contributor-reported panel/audio evidence, not an independent audio capture or
physical interrupt-timing measurement.

| Source | Pattern BPM | Sample BPM | Sample length | Beats per slice | Contributor report |
| --- | --- | --- | --- | --- | --- |
| Flex recorder buffer, recording completed | 120 | 120 | 9.14 bars | 4 | Slicing, re-slicing and playback were flawless. |
| Flex file slot | 108 and 120 | 108 and 120 | 6 and 15.9 bars | 1 and 4 | Flawless; both settings tested. |
| Static file slot | 108 and 120 | 108 and 120 | 6 and 15.9 bars | 1 and 4 | Flawless; both settings tested. |

The contributor clarified that the bar counts are sample lengths and reported
**more than 20 minutes of testing overall**. Separate elapsed times for each
source and a full pairing of the file-slot values were not supplied; no
per-source duration or additional cross-product coverage is inferred.

The private helper recorded USB loss at 10:41 Taipei time on 27 October.
The author confirmed they deliberately powered the machine off, then unplugged
USB after testing. On the next power-on, they reported Beat Grid was gone and
the other modules returned. A fresh read-only check before the later Undo test
verified original flashed base `77226ffcdc7ebc704040c92530dfd40401896ba7567450494a1a917686f7088d`
and all sixteen saved module IDs/names. The interrupted playback run's final
USB Undo remains unverified; the separate successful run below does not relabel it.
No Keep, flash, sample/project save, persistence or final Undo result is claimed. Exact physical short-commit
timing, complete scheduler/Pickup coverage and extended cancellation remain
open. These results belong to the event-35 build above; the later merge of
#912 allocates event 35 to `ev_trig_muted`, moving this proposal to 36. They are
not relabeled as tests of a regenerated event-36 base or default beta build.
The board, service, menu, hooks and action implementation files still match
the tested snapshot byte for byte; this source comparison does not qualify
the different complete binary or its physical interrupt timing.


### Separate same-build USB Undo verified — 27 October 2026

The author explicitly requested completing the USB Undo test and confirmed
stopped playback/recording, connected USB and a safe/disposable project.
At 20:36 Taipei time, a fresh read-only connection verified the original
flashed `77226ffc…` base, normal/known state and all sixteen saved modules.

The exact playback-test private base `8ffc8ffefe3ecd00ca434fe67ee6e902ea0b359d0f6343a404a5bd3ec4e9c69a`
was RAM-booted again. A new single-use review bound its empty active baseline
to the identical Beat Slicer 0.1.66 package
`5e5e1e41257b0f290110e47ee6881a485661fc1daafa0986a7dd7ae6e6ca1e03`
(5,776 bytes; provisional event 35). No interrupted session was resumed.
Actual singleton trial and physical self-test passed: one live/intact module,
zero failures and no DSP modules. The authorized USB Undo then succeeded.

At 20:37:54 Taipei time, a separate fresh read-only connection independently
confirmed the same private base, normal phase, known active digest exactly
`8ffc8ffefe3ecd00ca434fe67ee6e902ea0b359d0f6343a404a5bd3ec4e9c69a`
and the original empty inventory. This is an observed same-build hardware
USB trial/self-test/Undo result. No Keep, flash, sample/project save or new
audio test occurred. Receipts remain private under
`usb-undo-20261027/hardware1/`; no firmware or raw diagnostics are committed.

The verified Undo restores the empty private RAM baseline. Returning to the
flashed base and saved sixteen-module set after this new run needs a user
power cycle; no post-test power-cycle result is claimed here. The earlier
power-off/interrupted-run outcomes and later event-36 build qualification
remain separate.

## Confirmed grid actions and SNAP alignment

The beta base exposes an optional, size-checked ABI-1 API tail for SNAP
alignment. Existing ABI-1 clients retain the original prefix and `replace`
behavior. SNAP copies a normal grid proposal and uses the native
CREATE/REPLACE confirmation; PCM analysis starts only after YES. The base reads
bounded native sample-frame pairs on engine work, using the opening's
LEFT/RIGHT/BOTH selection, and publishes the complete table only after the
source and owner still match. Cancelled, stale, failed or over-limit work leaves
the old marker table intact. No module PCM pointer or callback crosses the API.

## Peak reads

`read` is the optional member after `replace_options`. `bytes` covers it only
when this base provides it. An options-sized client still sees `replace_options`,
and an ABI-1 client still sees only the prefix. The UI call arms one request of
at most 32 peaks and returns BUSY. Each peak is the loudest of `span` frames (1
to 4096; 1 reads single frames), and every window starts inside the captured
trim; the last one stops at the trim end. The engine task, on the same queue as
SNAP, reads it at most 32 pairs a job and posts the next job itself until the
request is done, so a whole loop is a few hundred requests, not thousands of UI
round trips. If the source is not ready, that job stops and the next UI call
posts it again, as a SNAP analysis does. The same request later copies the peaks
into the module. Channel 0 is the louder of the pair, 1 is left and 2 is right.
A stale source publishes nothing; a failed read keeps only the windows it
finished. On a MKII, one pair read per UI round trip scanned a drum loop at
about 1% every 3 s (6 December 2026), which is why reads take windows.

## Actions that ignore the tempo

The base ends an action when its source changes, and the project tempo counts
as part of the source, because a beat grid is placed from it. An LFO on the
tempo (Tempo LFO's TMPO) or an external clock rewrites the project tempo every
frame, so a scan by such an action never finished: on a MKII, Threshold Slices'
page closed within a second while TMPO moved the tempo, and scanned in about
7 s with the LFO's depth at 0 (7 December 2026). An action whose proposal comes
from the audio, not a grid, sets `MODWERK_SAMPLE_ACTION_TEMPO_FREE` in its
record's `flags`. The base then leaves the project tempo out of every check for
that opening, at reads and again before YES publishes; any other change still
ends it, and the view keeps the tempo seen at opening. A grid action leaves
`flags` 0. A base without this flag refuses a record that sets it, so such an
action needs this base.

From stock SLICE GRID, FUNC+AED selects the first registered action. Further
FUNC+AED presses advance through actions in registration order; from the last
action the chord returns to stock SLICE GRID. With no registered action, the
chord remains stock. The base handles the chord only for that grid/action cycle
and leaves unrelated dialogs alone. An action joining the cycle must retire its
sample-editor token on FUNC/AED before passing the key through to stock, so the
base can safely advance or return to the grid. The base does not guess an
action's private modal state or dismiss it on the action's behalf.

Hardware evidence must name the exact complete base build. The 2 November MKII
SNAP result in the Beat Slicer draft covers one mono16 Static fixture on a
separately instrumented measurement base; it does not qualify this beta base.
See the draft's dated hardware record for exact boundaries, timing scope and
remaining cases.

## Exact beta-base whole-set trial — 3 November 2026

On the owner's Octatrack running OS 1.40C, the exact beta base RAM-booted from
this PR had identity `efab14e51c4c4a3816cc81f76a15b538940066ae1c4a35e763273abd8fe066d5`.
The frontend reviewed and trialled the observed 17-module set plus published
Beat Slicer 0.1.66 (`6650ef77a837a61a570a300c3bd0b2d4dfd4c9bed6e52bb355034d39bf5ff90d`,
5,780 bytes). The base self-test passed: 18/18 intact, seven DSP modules and
7/7 exercised, zero failures; peak CPU was 53.4%, track groups peaked at 67.0%
and 71.1%, and the longest frame gap was 417 microseconds.

The first whole-set rollback returned `needs-recovery`. Bounded retries kept the
same transaction in recovery; retry 17 returned `ok`. The base then confirmed
normal phase and the original `efab14e5…` active digest. A fresh frontend status
read independently confirmed the exact base active, an empty inventory and the
passing 18-module self-test record. The reason for the initial recovery refusal
is unknown.

No Keep, flash, project/sample save or power cycle occurred. The hardware panel
was not operated during this trial. 0.1.66 has no SNAP control, so this run
supplies no SNAP OFF/ON result. The separate panel trials below cover both
review questions.

## Exact beta-base panel trials — 4 November 2026

The same beta base `efab14e51c4c4a3816cc81f76a15b538940066ae1c4a35e763273abd8fe066d5`
was RAM-booted on the owner's OS 1.40C Octatrack. Before the boot, the flashed
base reported 17 live and saved modules. The owner confirmed stopped transport
and recording and a disposable project. Each trial contained Beat Slicer only.

- Published 0.1.66, package SHA-256 `6650ef77a837a61a570a300c3bd0b2d4dfd4c9bed6e52bb355034d39bf5ff90d`:
  the owner reported that FUNC+AED while CREATE BEAT GRID was open brought up
  stock CREATE SLICE GRID. Undo returned the beta base to its empty baseline.
- Private 0.1.68 candidate, package SHA-256 `195d2b46e2620bd15118478aa02d626d6d803692e02c40db4f45a67f6927b643`:
  the owner reported creating a grid with SNAP OFF and another with SNAP ON,
  both completing normally. Undo and a fresh status read returned the beta base
  to its empty baseline.

These are owner-reported panel outcomes, not measured boundary or audio results.
No Keep, flash, project/sample save or power cycle occurred in these trials;
the temporary beta base was still running after Undo.
