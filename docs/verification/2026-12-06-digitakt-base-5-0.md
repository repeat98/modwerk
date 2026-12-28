# Digitakt mk1 base 5.0: links and a first emulator boot, 6 December 2026

The base of the cumulative draft (#2378), after main was merged in (BoomKick joined the library on 30 November 2026). Nothing here ran on a unit.

## The build

- **Base:** `npm run elemod:base -- digitakt` rebuilt both packages byte for byte (m68k-elf GCC 16.2.0, binutils 2.47): OS 1.53 `1dfc330b…`, OS 1.54 `0e922f15…`, and the code-free `machine-pages` 2.0 companions `d04e0f97…` (1.53) and `efe069de…` (1.54), as `base-binding.json` records.

## Every library module, linked with the stock OS

`npm run digi:link-all -- --machine digitakt --os <OS> --pairs --core <base> --package machine-pages-2.0-os<OS>.elemod --stock <the owner's stock .syx>`:

| OS | Modules | Alone | Pairs | Declared conflicts skipped |
| --- | --- | --- | --- | --- |
| 1.53 | 12 | 12 linked | 65 linked, 0 failed, 0 clashes | euclidean + seq-events |
| 1.54 | 19 | 19 linked | 169 linked, 0 failed, 0 clashes | euclidean + seq-events, live-looper + ram-machines |

BoomKick 0.1.0-experimental, which requires `machine-pages` and declares OS 1.53 and 1.54, links on both, alone and beside every other module.

## Emulator (digiemu `c1b57358`, not hardware evidence)

One image, the base for OS 1.54 with `machine-pages` 2.0 and STRING 0.9.0, built with `build()` from `src/engine/elektron/firmware-build.ts` on the owner's stock 1.54 (main OS `44247efe…`, version `MW50`), booted once through `scripts/capture-digi-module-ui.py` in a no-network sandbox, without audio:

- It booted to the user interface and settled (120 main-UI frames with no overlay), with no halt.
- FUNC + SRC opened the machine menu with the stock machines and their icons; four DOWNs reached STRING with its icon, and YES chose it.
- The SRC page then showed STRING's own page (TUNE, EXC, STIFF; POS, SOFT, TONE, DECAY), and LFO opened LFO (1/2).
- The menu and SRC captures are byte for byte STRING's own documentation captures (`chooser.png`, `src.png`), which were taken on the catalogue's core with Machine Pages.

Not shown by this run: sound and render timing, DTIM0's rate, kit save and load, a power cycle, RAM Machines, Live Looper, the SETTINGS rows, OS 1.53. The image and the run folder were deleted afterwards.
