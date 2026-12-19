# A4 OS 1.56 integration record

Scale Loom 0.1.2-experimental was built as SL03 and the SL04 RAM trial. The developer's hardware reports apply to EU01, the earlier Euclid Notes build. The module binds native pages and generates through stock UI-task setters. Creating a stock trig initializes its note fields, so generate each hit by creating the trig before setting pitch, velocity and gate length. Leave rest steps out of the write loop. Since 0.2.0-experimental, generator preferences use three core project-scoped words per synth track. Stock continues to own track length and note data. See TESTING.md for exact-build results and the earlier draft research below.

## Native bridge progress

`src/stock_a4.c` now resolves the selected synth track through stock getters and
edits existing notes/velocities through notifying stock setters. It rejects
out-of-range values/steps, FX/CV selection and stale selection identities. It is
UI-task code: never call these routines from `ev_render_in/out`.

Repeatable local probes in `tests/probe_stock.py` verified NOTE-page encoders A,
B and C against stock setters on all four synth tracks. The Track object returned
by the UI is the pattern's `+0x70 + track*0x68` object. Its `+0x10` pointer is the
raw track. Note, velocity and encoded length occupy the raw track's `+0x80`,
`+0xc0` and `+0x100` step arrays respectively. Setters are `0x400b540e`,
`0x400b549e` and `0x400b552e`. The length array is an encoding, **not** the engine's
linear duration. The engine now maps its exact sixteenth-step lengths to codes 0–62, with code 6 representing the default half-step gate. The bridge writes finite length codes and rejects INF.

The native bridge reads the existing app pointer at `0x418717c8`, calls selected
track `0x400adbd2(app+0x30)`, current pattern `0x400a5f4a(app)`, pattern track
`0x400a1f3c(pattern,index)` and effective length `0x400b518e(track)`. It checks the
Track vtable identity `0x401a52c4` before writing. Heap addresses observed during
the investigation are deliberately not retained in the implementation.

An emulator-only probe redirects one stock NOTE editor call to compiled original
bridge code in private emulator RAM. All four synth tracks passed: the selected
object matched the stock UI's argument, the note write matched its input,
velocity became 91, and invalid/stale writes were refused. This is execution of
the bridge on the emulated ColdFire, not just a host mock. No hardware was flashed.
The probe is not part of the module build or a proposed permanent stock patch.

Additional local observations: playback reads the same raw note array at
`0x4007a3c0`; toggling a trig changes its flag through `0x400b73e4`. Neither
observation proves a once-per-loop event. Held-trig editing bypasses the ordinary
page delta entry, which must be accounted for in the final UI. No transport or
save/reload qualification is inferred from these probes.

## Inspected sources

- Modwerk baseline `dc9d8c30`, A4 core interface 0.2: tick, draw, key, encoder, settings, render-in/out and project events; page/parameter/view tables; mod-storage functions. No internal-note output or musical-step event is exported.
- Current upstream elekloader core-a4 is 0.4. It adds page functions and upgrade-finish work beyond the pinned interface, but still does not supply the needed musical-step/internal-note contract. Do not silently mix its headers with Modwerk's pinned core.
- Developer-provided stock OS 1.56 was recognized by elekloader's loader. SHA-256 `5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5`. Its main image is 2,500,408 bytes. Firmware and disassembly remain in ignored/local paths.
- Static inspection confirms the documented track serializer at `0x40009b9c` copies per-step arrays in a live track into its saved counterpart. This is **not** proof of safe live writes, current-track selection or a note scheduler. No address inferred from the Rytm or Digitakt has been used as an A4 callable.
- Upstream core-a4's tagged store is 4,352 bytes shared across scopes. A full 164-byte snapshot for all 128 patterns × four synth tracks needs 83,968 bytes, so snapshots cannot simply be allocated for every pattern in that store. Need a verified stock-pattern representation for generated notes plus compact owned settings, or an explicitly agreed different persistence model. Private UI-task probes now generate native trigs through stock setters. The full module is not yet wired.

## Native pages, storage and rhythm writes

The two pages run through the pinned core view registry, with provisional ids 50/51. The runtime copies only their own view vtables and overrides drawing/encoder dispatch; no stock table is shipped. The encoder interface requires its own adjusted-this dispatch. Stock bitmap Y coordinates run upward, so the renderer converts them at the boundary and preserves rows 54–63 for the stock footer. Native screenshots and per-track encoder assertions passed; held-trig/modal coverage remains incomplete.

Lossless `settings_codec.c` uses 46 bits per track: root, scale, ordered octave bounds and enabled in 16 bits; loop modes, percentages and ordered velocity bounds in 30 bits. `store_a4.c` allocates core track and pattern fields, totaling 3,493 B of the shared 4,352-B store with existing core overhead. Direct core write/read passed on two tracks. This does not prove project save/reload or PRNG continuation.

Undo keeps a session-only copy of the generated track record and checks the active pattern identity, the track length, and stock per-step parameter-lock counts before removal. The OS 1.56 lock bank follows the six live track records. Adding a parameter lock to an existing note can leave its track record byte-identical, so the raw track comparison alone cannot protect the edit. Removal uses the stock trig setter and only visits generated steps.

The extended native probe verified trig setter `0x400b71aa(track,step,1,on)` and advanced-mode track length setter `0x400b56e8(track,length)` on all four synth tracks. Stock lengths are 2–64. NORMAL conversion is intentionally refused. Each probe generated 20/64 notes inside C major and −3/+2 octaves, velocities 80–120 and a half-step gate, while the other five tracks remained byte-for-byte unchanged. Existing chord notes, trig conditions and live-edit behavior still require qualification.

A separate local step-processing probe observed `0x4007a1d2(track,pattern,step,mode)` following independent track speed and wrapping 63→0. That is a candidate private site, not a qualified loop hook; initial step-zero prequeue, restart, swing and pattern changes remain unresolved. Never call allocating UI setters from that task or a render ISR.

## Required next evidence

1. Identify current synth track/pattern and stock playback position, including restart/continue, per-track speed, swing and loop boundaries. Verify in the A4 emulator under tempo/speed/pattern changes before choosing a hook.
2. Choose a stock-supported generation path: write ordinary trigs through verified setters, or submit notes to a verified internal scheduler. Check task context: notification/allocating setters must not be called from a render interrupt. If a shared sequencer hook is required, propose it upstream for core-a4 instead of privately duplicating a core site.
3. Verify the route's note-offs on STOP, bypass, track/pattern changes, project loads and removal, including polyphony. The portable engine deliberately delegates note lifetimes to stock.
4. Verify current page/modal context and custom parameter labels. Register two core-managed views and render only those pages. Claim the actual unused ids on the board once known. Map encoder deltas to whole detents with fractional accumulation; preserve the stock page and trig-held editing.
5. Prove native project persistence, pattern copy/paste, load failure handling and exact held-sequence recovery. The codec unit test alone is insufficient.
6. Link core plus module, report code/data/stack and combined 128-KiB budget, compare stock and module behavior in the emulator, then obtain the developer's hardware test results on that exact image. No flashing is authorized by a successful host test.

## Coordination

The module is claimed by dylthom as `analog-four-mkii/euclid-notes` on `module/a4-euclid-notes`. Board question `5c6bc022-b1c6-4f70-9025-9a70e34634e3` asks repeat98 for verified A4 sequencing and parameter-label research. That question was sent using the requested modwerk-new-module workflow. No answer was available when this record was first written.

The developer explicitly authorized sharing technical findings. Board finding `6872d44e-b7f9-4ac2-9fa6-8881f3df7889` records the earlier setter/UI/step-probe summary without firmware bytes, addresses or files. No owner reply is recorded yet.
