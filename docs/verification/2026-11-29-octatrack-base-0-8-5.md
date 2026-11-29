# Octatrack base 0.8.5: three changes on top of 0.8.4, 29 November 2026

Source: `base/octatrack-next` after base 0.8.4, from the stability review of the field diagnostics (0.8.x, November 2026):

- Right after a pattern switch, a pick is judged by the new pattern's frames only (`status.c` `frame_since_switch`): the reading across the switch and the four seconds before it are the old pattern's. Until the new pattern has a reading of its own, the reserve decides. The kept figure taken after four seconds leaves the reading across the switch out too.
- The pattern's measured stock nets only the module machines that rendered (`note_stock`, `modwerk_machine_frame_booked_but`): a hushed track played silence, so its cost is not taken off the frames. While the brake holds every module machine, nothing is kept from the frames.
- Diagnostics: a DETAIL record after a CPU record carries what the last refusal judged (measured load, reserve, add, line, flags, its second); a hush's BRAKE record carries the tracks silenced and whether the ladder, a USB stream or bypassed effects made it; the start's own brake no longer makes a BRAKE record (`diag.h`).

## Builds

Regenerated with `npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin --beta --write`; the identities follow in the regeneration commit.

## Tests

Host tests: `test_status.c` (pick after a heavy-to-light switch, measured stock with a hushed and a braked track), `test_diag.c` (DETAIL figures, hush flags, no record for the start's brake), `device-log.test.ts` (decoding, 0.8.4 records still read).

Not tested on a unit. Needed on this exact build, about two minutes each: (1) play a heavy pattern, switch to a light one and pick a heavy machine within a second, ten times: admitted on the light one with no dropped renders, refused on a pattern that really is full; (2) a pattern that hushes FM Synth: one hush per pattern start, no flapping, sheds flat; (3) a diagnostics pull after a refusal shows the figures.
