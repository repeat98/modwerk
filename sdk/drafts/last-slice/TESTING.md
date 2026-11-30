# Last Slice testing

Record only what ran and what was observed. Firmware and stock files stay on the developer's computer.

## Software and package

2026-11-21, source tree based on `e16465d84751` with uncommitted LAST SLICE source and documentation:

- `npm run module:doctor -- --draft last-slice` — experimental draft checks passed, including compatibility beside the catalogued modules and the UI-key claims.
- `npm run module:dev -- last-slice --build-only` — initial package: 1,388 bytes of code/data, 12 bytes of BSS, 40 relocations and 2 hooks. After the first hardware report, the source began selecting stock SLICES mode internally to inherit its PAGE navigation and trig indicators. That test exposed the wrong page counter. The current source reads the SLICES page counter at `0x460d16f4` and maps its zero-based page to START; current rebuilt package: 1,392 bytes of code/data, 12 bytes of BSS, 40 relocations and 2 hooks. The developer tested this corrected mapping build on hardware.
- `node scripts/cycle-scan.mjs check` — passed; ten current records and none under-reported.
- `python3 sdk/drafts/last-slice/test_last_slice.py` — passed host checks and the guarded ColdFire compile after the stock SLICES backend change.
- `npm run test:procedure -- last-slice --no-unit` — earlier software checks, build and cycle-scan passed. Emulator and all unit steps were deliberately not run. Full procedure record: `/var/folders/y6/ffs__xv97qq25l464ds5gybr0000gn/T/modwerk-procedure/last-slice-2026-11-21-e16465d8/procedure.md`.

## On the unit

**Reported by the developer, 21 November 2026, Octatrack MKI OS 1.40C on the RAM-booted development base, track 7 with a 64-slice sample.** On the corrected page-counter candidate, the developer reports that trig presses change START to the corresponding slices (including step 1 → SL1 and step 17 → SL17) and do not trigger the sample. A normal sequencer trig then plays from the selected START. The developer also reports that GRID REC remains usable and that a START parameter lock takes effect. The selector's LAST SLICE row is readable. The active screen still shows DELAY CTRL in one view and SLICES after pressing PLAY; the developer considers the menu usable. The earlier candidate had a page offset, a distorted DELAY CTRL menu and an inaccessible LAST SLICE row.

**Five-minute kept trial, 21 November 2026.** The corrected 1,392-byte development package ran for 300 seconds while the developer left the controls untouched. The device log reported no crash, stall, freeze or skipped track; the package was accepted and retained in generation 1. The developer then power-cycled the Octatrack and confirmed LAST SLICE remained installed. No firmware was flashed. This hands-off trial and restart do not clear the separate freeze reported during rapid manual controls while a Terminal test was active.

**Stability incident during an earlier hardware session.** The developer reports rapidly using Octatrack functions while a Terminal test was running; around that time they opened the sample waveform/slice view and the display froze. The exact action that caused it was not isolated. The device log recorded a `freeze` incident during playback. A power cycle restored the ordinary nine-module inventory after that rolled-back trial. Treat this as an unresolved stability failure; the later kept build's hands-off trial and power-cycle persistence do not establish that this interaction is safe.

**Read-only page probe, same unit and dev base.** With stock SLICES selected and the selector closed, pressing PAGE changed `0x460d16f4` from 1 to 2. Hardware testing showed that this counter is zero-based: the first candidate ignored page 1, mapped page 2 to START 1–16, page 3 to 17–32 and page 4 to 33–48. The earlier `0x460d174c` value is not the SLICES page counter. Current code uses `page * 16 + trig`, with valid page values 0–3; the developer now reports matching slices on the corrected build.

In response, the current source switches its internal trig mode to stock SLICES while LAST SLICE is active, so stock PAGE navigation and slice indicators can be reused. The developer tested this corrected build on hardware. On the Octatrack, PAGE changes the active slice page; FUNC+PAGE opens SCALE SETUP (Elektron Octatrack User Manual 1.40A, section 12.7.4 / 12.15).

## Edge cases for the first hardware run

| Case | Why this change makes it a risk | How to run | Result |
| --- | --- | --- | --- |
| 64-slice mapping | Page and trig offsets must address each slice once | On a 64-slice Flex sample, try A1, A16, B1, B9 and D16; read START after each | Developer reports matching START slices, including 1 → SL1, 17 → SL17 and D16 → SL64; other endpoints are not all individually recorded |
| Silent selection | The trig key must not start a voice | Stop transport; press each test trig and confirm there is no sound or active voice before a normal sequencer trig | Developer reports the trig keys do not play the sample |
| Normal sequencer playback | The selected Part START should be used by a regular pattern trig | Select a slice silently, then let a normal sequencer trig play the sample | Developer reports normal sequencer trigs play from the selected START |
| START locks | A step lock should override the latched Part START for that step | Add a different START lock to one sequencer trig; compare that trig with the next unlocked trig | Developer reports the lock works |
| GRID REC | Stock grid editing must retain its key handling | Repeat selection with GRID REC off and on; check that on-state edits the grid and does not silently select a slice | Developer reports grid editing works with GRID REC on |
| Selector navigation | The custom row must open and exit without trapping the selector | Enter from DELAY CTRL; choose LAST SLICE; close and reopen; press UP; confirm stock DELAY CTRL returns | Developer reports the LAST SLICE row is readable; its active readout still shows DELAY CTRL/SLICES |
| Track and page changes | A–D page selection must stay aligned across tracks | Press PAGE to select slices on A–D; switch between Flex/Static audio tracks, then select again | User tested on track 7; second Flex/Static track not tested |
| Popup and status drawing | The smiley row and active mode must be visible without damaging the selector | Capture the selector with LAST SLICE selected and inspect the active mode display | Developer can read LAST SLICE; active display still shows DELAY CTRL in one view and SLICES after PLAY |
| Saved state | START writes must not damage Part/project save or reload | Save and reload a scratch Part/project, then check START; do not use the owner's only copy | Not run: local bridge did not detect the unit |

## Stock flows and performance

Not measured. GRID REC behavior was checked by the developer, but CPU price and hardware resource measurements are still outstanding.
