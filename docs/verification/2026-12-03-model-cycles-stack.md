# Model:Cycles: base 6ecdd4b9 released with Attack — 3 December 2026

The owner released the Model:Cycles to everyone with base `6ecdd4b9` and its first module, Attack 0.1.0-experimental
(#2568), and took one unit's run as enough for this release: a stack piece is otherwise done only after its exact
build passed on a second unit ([ADD_A_MACHINE.md](../ADD_A_MACHINE.md#aim-for-the-octatracks-interface)). Every run
below is durchgemacht's, on his Model:Cycles with OS 1.13, as reported in the pull requests named.

| Piece | State | What ran on the unit |
| --- | --- | --- |
| Base | done | `6ecdd4b9` with Attack linked in (AT13) and beside MAXSAW (MX01), #2568; rebuilt here byte for byte from the stock 1.13 file (`44fe5862…`) on this branch |
| USB link | done | `ident`, `mods`, `load`, `log` on release bases `4d4d91d2` and `646706ff` (#2077, #2126); Attack loaded over USB and kept on `6ecdd4b9` (MX01) |
| Setup and updates over USB | done | the page built `89edf78e` (base `646706ff`) byte for byte the image that ran, and its send dialog installed it; NO kept the running OS (#2125) |
| Loading without a reflash | done | trial, Keep and Undo through the link, refused while a pattern plays, on `646706ff` (#2126). A kept module lasts until the next power cycle; one that stays is built into the image |
| Status page | started | `#model-cycles/unit` (#2131) has not run on a Model:Cycles; the same page ran on a Rytm |
| Diagnostics | started | load and log read on the unit (#2126); sharing the log from the Status page with consent has not run on a Model:Cycles; no self-test results |
| Device tools | done | `device_status`, `device_load`, `device_log`, review, trial, Keep and Undo on `646706ff` (#2126) |

Not run on a unit for `6ecdd4b9`: recovery through MIDI IN (stock's startup menu, independent of the base), a module
kept over USB through a power cycle, two machine modules at once. The site's own build of `6ecdd4b9` with Attack was
not compared byte for byte with AT13, which was linked with the kit-pinned Elekloader patcher.
