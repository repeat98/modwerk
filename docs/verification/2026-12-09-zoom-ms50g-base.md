# MS-50G base: MIDISTOMP's MIDI patches on Zoom's 3.10, flashed from the pedal page, 9 December 2026

The first base for the MS-50G (`base/zoom-ms-50g-next`), run on the submitter's MS-50G (nilsjesper). The pedal ran the same OS bytes
on 8 December from the fork's own updater; this run is the first through Modwerk's page.

## The build

- **Import:** `scripts/midistomp-import.ts --build ms50g-3.10` from github.com/nilsjesper/zoom-ms-midistomp at
  `7ebf94c30b6acc284c5e2287d76b1719f5b05861` (branch `ms50g-3.10`) into `vendor/midistomp-ms50g/`: 9 patches, 89 files.
  Re-running the MS-70CDR import at fccbe40 changed nothing but the record's date.
- **Release:** MIDISTOMP V2.0.4.2 MS-50G = `version-2.0`, `midi-cc`, `midi-clock`, `midi-settings`, `tempo-hold`,
  `identity-tag` (`G204`).
- **Byte for byte:** from Zoom's stock MS-50G 3.10 Mac updater the browser's builder makes Main.bin `c13f5bde…`, the same
  bytes as the fork's builder at 7ebf94c and as the build flashed on 8 December; Preset.bin is unchanged, so it is not
  written. `ZOOM_MS50G_APP=… ZOOM_MS50G_ZIP=… npx vitest run src/engine/zoom/zoom-base.test.ts` (the zip read too).
- **Site:** commit `3752315a7` plus the restart text, on `npm run dev` (127.0.0.1).

## Steps

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks: `tsc -b`, eslint on the changed files, `vitest run src/engine/zoom src/components/Zoom* src/components/InstrumentItem*`, `licenses:check`, `sdk:imports:check`, `machines:check` | pass |
| 2–5 | Module compatibility, packaging, cycle scan, emulator | not run: the Zoom pedals have none of these tools (`MACHINE_STEPS`) |
| 6 | Read the unit before: patches (50, none bad) and files (`npm run zoom -- backup`: 159 files, `43cd8d8f…`) | pass |
| 7 | Flash from the pedal page (developer's clicks): updater zip read and checked, update mode found by itself, flash, restart | pass: the dialog finished on "Your MS-50G runs MIDISTOMP V2.0.4.2 MS-50G" |
| 8 | Soak | not run: no tool for the Zoom pedals |
| 9 | Load | not run: the MS-50G base doesn't report its load |
| 10 | Read the unit after: files (`npm run zoom -- backup`) | pass: 159 files, `43cd8d8f…`, byte-identical to step 6 |
| 11 | The way back, 10 December: Zoom's MS-50G 3.10 updater over the base, then the base again from the page | pass: see below |

## The way back (10 December 2026)

The changelog and the dialog say Zoom's own 3.10 updater puts Zoom's firmware back. Run on the same MS-50G, the site
at `7316019b2` on `npm run dev` (127.0.0.1), in Chrome.

| # | Step | Result |
| --- | --- | --- |
| 1 | Read the unit on the base: identity, patches, files | `0x58`, MS-50G, `G204`; 50 patches, none bad; 159 files, `43cd8d8f…` (as on 9 December) |
| 2 | Zoom's `ZOOM MS-50G v3.10 Updater.app` (Mac, unmodified), pedal in update mode (Up + Down while plugging in USB), then a power cycle | pass: the updater took the pedal and finished |
| 3 | Read the unit on Zoom's firmware | `0x58`, MS-50G, `3.10`; the 50 patches byte-identical to step 1; 159 files, `43cd8d8f…`, byte-identical to step 1 |
| 4 | The base again from the pedal page (developer's clicks), from Zoom's firmware | pass: the dialog finished on "Your MS-50G runs MIDISTOMP V2.0.4.2 MS-50G" |
| 5 | Read the unit on the base again | `0x58`, MS-50G, `G204`; the 50 patches byte-identical to step 1; 159 files, `43cd8d8f…`, byte-identical to step 1 |

Patches were read with Program Change and SysEx `33`/`29`, each checked against the program the pedal reports. Program
Change numbering followed the firmware: from 0 on `3.10`, from 1 on `G204` (PROG CH START NO.). Zoom's updater leaves
the file system alone: the effects installed on the base stay, and Effect Manager is the way to remove them.

## On the unit, by hand

- **Identity:** `npm run zoom -- status`: `0x58`, MS-50G, `G204`. On the pedal, the menu (press the left knob) → V2.0
  reads System G204, Preset 1.00, Boot 1.10.
- **MIDI** (`pedal-tests/ms50g-os-check.py`, on patch 1): CC 14 turns slot 1 off and on again, CC 15 moves its first
  knob (CC 0 → 0, CC 127 → 24, its maximum), CC 81 then CC 80 step 1 → 2 → 1, CC 81 below 64 does nothing; four CC 82
  taps at 120 BPM moved the patch tempo from 100 to about 118, then MIDI clock at 100 BPM for 3 s set it to 100.
- **Program changes:** PC 1 opened patch 1, and PC 0 left it on patch 1, as MIDISTOMP's PROG CH START NO. (default 1)
  numbers them; `programChange` adds one for `G204`.
- **Effect files:** `npm run zoom -- install Scorch.ZDL --yes`, a power cycle, Scorch in the pedal's effect list; then
  `remove SCORCH.ZDL --yes`, a power cycle, gone. The files after match those before byte for byte (step 10), so
  `canWriteFiles` takes `G204`.

## The developer's test (as reported)

- The flash from the page, the menu's V2.0 screen, and Scorch appearing and going after each power cycle.
- Auto-save: Time on ReverseDL set to 2000 on the pedal kept its value through a power cycle.
- Editor: the patch read with its six effects; Time on ReverseDL (slot 3, a live slot) set to 915 on the page moved the
  pedal; Save into patch 1 stored it, and Refresh patch read it back.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| The MS-70CDR's base on an MS-50G in update mode | `canFlashBase` now takes a second pedal | `ZoomBaseDialog.test.ts`, `zoom-link.test.ts` | pass (software only) |
| The MS-50G's base on an MS-70CDR in update mode | the same | the same, plus `flashBase(…, 'zoom-ms-50g')` refused on an MS-70CDR | pass (software only); not run on a unit: no MS-70CDR here |
| An MS-50G running the MS-70CDR's OS (`M204` on 0x58) | `isMs50gOs` widened to the base's tag | `zoom-link.test.ts`: read-only, as before | pass (software only) |
| The MS-70CDR's import and pages | the importer and builder now take a build | re-import at fccbe40 (no change); `ZOOM_MS70CDR_APP` byte-for-byte test | pass |
| Effect writes on `G204` | a new firmware in `canWriteFiles` | install, power cycle, remove, power cycle, byte compare | pass |
| Patch commands on `G204` | the Editor now opens there | the developer's Editor test above | pass |
| Program change numbering on `G204` | `isMidistomp` widened to G | PC 1 and PC 0 on the unit | pass |
| The updater zip kept per pedal | the firmware store now keys the MS-50G | not run on the unit (the dialog was not reopened) | not run: covered by `ZoomBaseDialog.test.ts` only |
| A flash cut short | the same flash steps on a second pedal | not run: the bootloader is never written, but a cut flash on a contributor's pedal was not worth the risk | not run |

## Seen along the way, not changed here

These are on Zoom's 3.10 too:

- After each connection the page reads every added effect's version header (`listFiles({ versions: true })`, about
  0.75 s each on the MS-50G), and the pedal is slow to respond until it ends.
- The Editor shows a knob's stored value: ReverseDL's Time reads 10 below the pedal (915 on the page, 925 on the
  pedal); knobs that start at 0 (F.B, Bal) agree.
- While the link is busy, the rest of the page looks usable; Save into lists numbers only until Read all.
- On 10 December the pedal page in Firefox connected to the MS-50G and read it, though the page says Firefox can't
  talk to the pedal. Nothing was written from Firefox; the flash above was in Chrome.

Tested on a unit: MS-50G, base built from 7ebf94c by commit 3752315a7, 9 December 2026; the way back on 10 December 2026.
