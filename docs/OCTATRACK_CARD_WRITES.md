# Octatrack card writes

What fails when the unit writes its card, and every path that writes it. Moved from [OCTATRACK_HARDWARE_TRAPS.md](OCTATRACK_HARDWARE_TRAPS.md#cold-starts-and-card-writes), which links here.

**A cold start can stall at the logo where a quick restart does not.** An
early-startup change passed emulator boots and quick power cycles on a
tester's MKII, then stalled at the logo after several minutes powered off
(reported 18 October 2026). Moving the small activation helper into the
resident OS image fixed repeated cold starts on that unit; the module itself
still runs from RAM. Keep startup gates and activation
helpers resident where you can, publish a callback only once its runtime is
ready, and qualify a startup change after a sustained power-off as well as
a quick restart. The emulator models neither cache, reset settling nor RAM
retention.

**A card-write completion interrupt can run before the bookkeeping it
reads.** Stock's first-sector PIO write lowers the interrupt mask before it
sends the 256 data words and advances the buffer pointer and sector count.
Preempted after the last word, the completion interrupt sees the old count
and spins for ever. Seen only as emulator hangs (15 October, 1-4 November
2026); real card timing is not measured. When a hang follows card writes,
ask what an interrupt handler reads while the producer is mid-update.

## Card writers

One row per path that writes the card. A new writer adds its row; "not known" stays until someone checks it. Filled from the code and the module READMEs on 28 November 2026.

| Writer | Length computed how | Bounded? | Power-cut tested? |
|---|---|---|---|
| Stock SAVE PROJECT and bank writes | stock's own record sizes | not known | not known |
| MODWERK set Keep and shelf (`modset.c`) | the set's sectors, then the shelf's, in one file; a header not whole is never trusted | yes: the shelf takes its room from the set's | yes: `test_modset_card.c` cuts before every stock file call of a save, `sdk/tests/runtime_card_shelf.c` before every sector (simulated card) |
| `project.work` `#` lines (Play Modes) | one comment line per setting | not known | not known |
| Kits: `kits.work`, `kits.strd` | not known | not known | not known; a damaged `kits.work` is never overwritten |
| Songbook: `arrNN.work` | stock's arrangement file, written by stock's own code | as stock | not known |
| MIDI Scenes: `scenes.work`, `scenes.strd` | not known | 24 locked Parts load; more are saved to the card but not loaded | not known; a damaged `scenes.work` is never overwritten |
| Multi (draft): `multi.work`, `multi.strd` | a count in the header, then 640 bytes per borrowed track | yes: 64 records, 40,976 bytes | not on a unit; a damaged `multi.work` is never overwritten |
| Recording (stock recorders; STEM REC takes) | STEM REC sets each file's length only at the end | not known | STEM REC: a cut before DONE leaves 0-byte files (README) |
| USB DISK MODE | the host computer's file system | not known | not known |

## A Keep waits for STOP

A sync (`install`, `install-set` or `uninstall` from the terminal) is live at once, but `modset.c` writes the set only through
its card gate (`sdk/runtime/logging/stock_140c.c` `octamod_log_can_flush`) and only while no host journal holds it: no
track or recorder running, the transport rewound by a panel STOP (a pause or a MIDI STOP is not enough), the card and USB
idle. Kept while the unit plays, the set stays unsaved, and a power cycle brings back the set before it (11 December 2026,
MKII, official 0.8.6: a 27-module set lost that way). Up to base 0.8.10 a set offer meanwhile is refused as busy (loader
refusal 5, the pending save; 0 after a failed write); the base after it takes the offer, and one save writes both
(`test_sets.c`; no unit run). A sync's start presses STOP once (`boot.c`), so this happens when play restarts during sync or
a track keeps running; stop the unit before syncing, and a second STOP also stops tracks a first one leaves running.

From the base after 0.8.10 the unit says so itself: `STOP TO SAVE MODULES` once per PLAY or pause, `STOP ALL TRACKS TO SAVE`
after three seconds in which only a track or a recorder holds the save, `MODULES NOT SAVED` for each set the card refuses
twice, half a second apart. With such a card, or none, it asks for no STOP, which would save nothing. A save that a PLAY
interrupts runs again half a second after the gate opens, not ten (`test_modset_card.c`; no unit run).

The device tool then watches for up to 20 s and prints `saved to the card` or `not on the card yet`. Read that, not
`do saved`: its card set stays 7 from an earlier save of the same start while a newer save waits (`modset.c` sets
`pending` and leaves its result); only the MWVS status (request 36, byte 7 bit 4) says a save is pending. The site and the
device tool both check those flags alongside the card result (`card-write.ts`). Status checks again while a write
waits or retries. Leave the unit on until the card confirms the save.
