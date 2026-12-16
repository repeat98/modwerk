# Octatrack boot animation · 16 December 2026

Private beta build from OS 1.40C, cumulative draft `980b06c48`, version string 0.8.6.
The browser and native builds produced the same image, SHA-256
`c8cc491d3020f214f4c34ec6cae12582adecc8d75806fe20d386029aff048b25`.
The base identity is `687adb3d5e80a9dbc134bb87755ad83fe13c64d9a6bcd58e979937336f5916c3`.
Flash layout checks passed with 1,692 bytes free in the packed slot.

- Original startup on MKI and MKII in the adapted ot_emu with the boot logo enabled. Both a fresh boot and a damaged marker showed the OS animation and ended with stock lamp levels, rows and colours. The original loop and both artwork tables matched stock byte for byte.
- Docking on both models with an opted-in CS1. The existing startup verifier matched all 912 final pixels. It observed 44 lamps on MKI and 67 on MKII and a return to the normal screen and stock LED state.
- MKII with no modules. Open PROJ > MODWERK > SETTINGS > BOOT ANIMATION. ORIGINAL was selected. Moving to MODWERK left the tick on ORIGINAL until YES. The saved battery memory held `MWB1`. Rebooting with that memory showed MODWERK selected. Choosing ORIGINAL cleared the word and a third boot showed ORIGINAL selected.
- Host checks covered settings with empty and full module tables, stale selections, battery RAM, startup drawing and status keys. Compatibility passed for 77 modules, all 2,926 pairs and the whole set. The DSP scan found no under-reported costs in its 11 records.

## Rebuilding the draft

Keep the published assets at their released identity. In a private build tree, recapture Analog BD against the new lease addresses (only the image digest moved) and USB Audio Input against the draft's changed events header (same image). Run `octatrack:base -- --beta --write`, verify the rebuild without `--write` and relink with `octatrack:module-packages -- --base-only`. The base-bound and published package rebuild tests passed there. The cumulative checkout still has older controller policies and a missing Model:Cycles package and mismatched budget.

## On the instrument

Neither model has been tested on hardware for this change. Repeat both directions with power cycles and check the lights, project and saved modules. Exercise recovery and the [whole-set trial, load measurements and return to the starting base](../TEST_PROCEDURE.md#what-a-base-adds) before release.
