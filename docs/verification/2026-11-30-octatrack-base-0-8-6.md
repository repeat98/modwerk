# Octatrack base 0.8.6: a played pattern keeps its measured stock, 30 November 2026

Source: `base/octatrack-next` after base 0.8.5 (fix 6 of the 29 November stability review).

- A pick on the pattern that plays, before its own four seconds (stopped, right after a switch, back from another pattern), was judged by the ladder: the reserve for its busiest step's tracks, as if every trigging track played a sample. Only the last pattern played kept a measured figure. Field, 0.8.4, 30 November 2026 (Discord and the Ungemach forum thread): UNGEMACH refused on a pattern stopped with everything muted, admitted on it playing with LFOs and Midiverb. Mutes don't change trigs, so they never moved the ladder.
- `status.c` now keeps the measured stock of the last eight patterns played (`played[]`, written by `note_stock`), keyed by pattern, Part (`modwerk_machine_part_index`, `machine_registry.c`) and the trigs' shape, for ten minutes since it was last refreshed (1,200 readings). `stock_reserve` uses it for the pattern that plays when the single kept figure does not apply, with the same margin and floor. A project load (`modwerk_project_loaded`) or a set change (the loader's owner epoch) clears it. A queued pattern and the predicted brake (`hush_pick`) keep the ladder, as the review asked.
- Known limit, in the code: a stock edit that keeps the trigs (a sample, a machine, an effect) keeps the figure until it ages out. Key a Part fingerprint too if the field shows drops after one.

## Builds

Regenerated with `npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin --beta --write`, 30 November 2026:

- base 0.8.6 `95a5895eaa02d294457dc7143714ac30b9c8c35690e89502202d9fd8a7a9b588`; package `8728474f…`, fills `7f6ed5bd…`.
- browser `.bin` = `build_core.py` `.bin`: `6420d00a719eea5322a1d25f79a4b8947c0d93083d11a67867a929e9688e90df` (850,528 bytes). Packed 850,512 of 851,712, 1,200 free (588 fewer than 0.8.5); MAIN 1,365,034.
- The write-lease entries did not move, so Analog BD's reviewed recipe stands. `octatrack:module-packages -- --base-only` relinked the six base-bound rows: only `requiredBase` changed, no package bytes.

## Tests

Host: `test_status.c` in all three builds (plain, `MODWERK_RESIDENT_ON_DEMAND`, `MODWERK_FX_IDS=128u`): a pattern played, then another, then the first again stopped is judged by its own figure (64 %, UNGEMACH admitted at 64 + 27.1 − 2.5), and by the ladder (93 %, refused at 93 + 27.1 − 7) with other trigs, another Part, past ten minutes, after a project load and after a set change. With the lookup disabled the test fails at the first two checks. `BasePage.test.ts` for the 0.8.6 entry.

Not tested on a unit. Needed on this exact build, about two minutes: on a pattern that measures under 75 % with a ladder of 85 % or more (not C04, where both refuse), play it four seconds, play another, stop, go back and pick a heavy machine: the same answer as right after playing it, ten times; then edit a sample on it and pick again (the known limit); 15 s curves after an admitted pick: longest frame under 110 %, 0 dropped renders.
