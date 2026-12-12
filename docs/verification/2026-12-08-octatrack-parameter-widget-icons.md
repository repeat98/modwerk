# Octatrack parameter widget icons

Current committed beta package: identity `bbda971016f1aa289bc84588db0738daebfe29ea11a819f2bc7de0a7959006f4`, package SHA-256 `c64001035443baa89b139d537937bddd1ae1621c68c7d2529834e584ac7f3a7d`. Built from OS 1.40C, base version 0.8.6. Size: 851,644 of 851,712 container bytes, 68 free. `fxpage.c` at `-Os` saves 516 `.text` bytes against `-O2` with the same compiler flags.

## Unit evidence

The earlier candidate identity `bbda9710…` booted on the attached Octatrack. MCP status, removal trial, and Undo completed. Custom-icon evidence for the corrected development build is recorded below; the final release image still needs its own qualification. The previous hardware run used package `b0f73402f990c4d1…`, identity `0a6bd066…`; it does not qualify this build.

That earlier run showed a temporary Shatter widget on FX1 and FX2, stock dials without a widget, and page changes during playback. Its screenshots remain in `sdk/machines/octatrack/evidence/widget-icons/`. No Keep or power cycle.

## Required edge cases on the current build

| Case | Result |
|---|---|
| Remove module while its custom icon is showing | See the 12 December rerun below |
| Undo a trial while its custom icon is showing | See the 12 December rerun below |
| USB sync replaces module while its page is open | See the 12 December rerun below |
| Project names removed module; show MISSING page | See the 12 December rerun below |

Earlier full `test:procedure` on dirty package `17e9064cc0fa` remains under `/private/tmp/octatrack-widget-procedure-controller/`; it predates the committed build and does not qualify it.

## 12 December hardware rerun after loader fixes

The attached Octatrack, OS 1.40C, RAM-booted development base
`7a5bc9445c0b501ffdb8a0c03f566e6cee9b7be52dc82cc4ba4105cbafc44c0c`.
Its `fxpage.c` SHA-256 is `89beeea91eca0dfbb21b0c8e605e4ffbf7c6f7d03b21b492b617bd3fc0982e83`.
Temporary Shatter package SHA-256:
`c7bba229192fd7715eb79ab75bc7ddc53884980a8ec33ed613af6151876ed0a8`.
This is development-twin evidence, not a run of the final release image.

Observed custom FOLD and FDBK icons on FX1 and FX2. Changed pages with transport running, then stopped it.
An eight-second replacement trial with the FX page open rolled back normally, generation 4, with the same package and inventory restored.
The trial reported no crash, stall, freeze or skipped track. Three previously accumulated refusals stayed at three throughout.
Replacing the package over USB with the page open also completed normally, generation 2.
Removing Shatter with its page open was refused with `RUNTIME_IN_USE`; Shatter remained installed and the page remained available.
The direct removal was refused while the Part named Shatter; the completed MISSING transition is recorded below.
No audible-output or reboot-persistence claim is made.

The run exposed two defects: zero widget pointers were treated as callback addresses, and added widget relocations were not sorted before ABI 7 packaging.
The zero-pointer correction passed the existing FX page host test. Sorting the package relocations changed hardware admission from `RUNTIME_MALFORMED` to a running trial.

A second RAM boot of the same twin restored Shatter at handle 10. The missing-module request returned `nothing missing`; this does not prove the MISSING page.

### Completed MISSING and removal transition

Used the development restore guard to omit the kept module on the next RAM boot.
The saved Part still named Shatter at handle 10. INVENTORY returned `[]` and MISSING returned Shatter.
A two-second Shatter trial then ran with zero refusals and rolled back to the empty inventory.
After leaving upload mode, FX2 displayed `FX2:MISSING` with empty parameter cells.
This covers Undo removing the module while its saved effect reference survives. No dangling widget crash was observed.
Screenshots from this run are in `sdk/machines/octatrack/evidence/widget-icons/2026-12-12-*.png`.
The earlier statement that the MISSING case was outstanding is superseded by this completed run.

## Final compiled-code comparison

Final beta package SHA-256 `4b0df87243bb994fc22bed160b11aa8245f204f2ce58dfabfbeca3375f3d9ce4`, identity `ebec2f632b24ce39e6ab079de6f6978ddfdf5ea350f468ecdee0ebd06518cfdd`, fits in 851,660 bytes (52 free).
The complete `fxpage.c.o` is byte-for-byte identical to development twin `2b44574873a787d3e34fa51750a9f26b2be6a7f76ce2fe0ea336ff6f14c94b20`: SHA-256 `5344fe7d0c44b4dca59622fd9655830a6e5a0af0970c24ef7072eccceca6da63`.
Both record source hash `efe81680ed54831537d4e9406c4675e0379fb43d8c77a0ec9c83ef2c7ed40644`.
The final source additionally uses `-Oz` on recipe validation to fit flash; the existing FX page host test passed.
On that twin, a six-second Shatter trial completed and rolled back; FX1/FX2 captures are `2026-12-12-final-fx1.png` and `2026-12-12-final-fx2.png`.

The exact final release base `ebec2f63…` then RAM-booted on the attached unit.
A six-second trial of package `c7bba229…` ran and rolled back normally, generation 2, active base restored to `ebec2f63…`; the monitor logged no crash, stall, freeze or skipped track.
Its DIAG USB request-refusal counter rose from 1 to 3. This is ep0.c's USB counter, not a DSP counter; release bases reject development requests issued by the connected development server.

A second exact-release trial ran for twelve seconds and rolled back normally, generation 4, with no crash, stall, freeze or skipped track logged. The USB request-refusal counter rose from 16 to 19 while development requests were still being polled; it also increased between trials. `ep0.c` documents and increments this counter for refused vendor requests, independently of DSP admission.
