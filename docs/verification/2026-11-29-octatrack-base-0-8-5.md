# Octatrack base 0.8.5: four changes on top of 0.8.4, 29 November 2026

Source: `base/octatrack-next` after base 0.8.4, from the stability review of the field diagnostics (0.8.x, November 2026):

- Right after a pattern switch, a pick is judged by the new pattern's frames only (`status.c` `frame_since_switch`): the reading across the switch and the four seconds before it are the old pattern's. Until the new pattern has a reading of its own, the reserve decides. The kept figure taken after four seconds leaves the reading across the switch out too.
- The pattern's measured stock nets only the module machines that rendered (`note_stock`, `modwerk_machine_frame_booked_but`): a hushed track played silence, so its cost is not taken off the frames. While the brake holds every module machine, nothing is kept from the frames.
- Diagnostics: a DETAIL record after a CPU record carries what the last refusal judged (measured load, reserve, add, line, flags, its second); a hush's BRAKE record carries the tracks silenced and whether the ladder, a USB stream or bypassed effects made it; the start's own brake no longer makes a BRAKE record (`diag.h`).

- A playing Part or bank change hands every slot the active Part's effect id the tick it is seen (`build_core.py` `PART_FOLLOW_EDITS` into `manager.c`'s `reinit()`, counter `dl_part_follow`): stock does it only at each track's next trig, while the new Part's knobs, scenes and crossfader reach the old effect at once (Discord report, 29 November 2026: DARK REV settings heard as bitcrush). An id whose code is not bound is parked by `reinit()` as before, so its init runs first. A change made while stopped is judged when playback starts, because a stopped bank change leaves trigless tracks on the old bank's effects too. Machines keep stock's rule. A build edit, so `sdk/octabam/platform` and the module packages' source fingerprint stay as they were.

## Builds

Regenerated with `npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin --beta --write`, 29 November 2026:

- base 0.8.5 `5cc37ea5b5060f846f8f62c5cbdd30a867a39fe79808486ad6ef173011ef38a7`; package `8115db99…`, fills `bf58779b…` (`73282df1` before the Part-switch fix).
- browser `.bin` = `build_core.py` `.bin`: `4a56fa020c6e2e6118d034917e64e664a03babc45a3d25162742a5bb83c7f615` (849,744 bytes).
- 849,728 of 851,712 container bytes, 1,984 free (+1,276 since 0.8.4); MAIN 1,364,315 of 1,572,864. Recorder Loop fix relinked (`8c048f93…`). The container is now the limit to watch: the next base change needs room made first.
- Relinked to it (same bytes, new `requiredBase`): Sidechain 0.2.2, Output Matrix 0.1.1, CC Map 0.1.2, Recorder Loop fix, Analog BD; USB Audio 0.4.2 unchanged (`c2597a32…`).

## Tests

Host tests: `test_status.c` (pick after a heavy-to-light switch, measured stock with a hushed and a braked track), `test_diag.c` (DETAIL figures, hush flags, no record for the start's brake), `device-log.test.ts` (decoding, 0.8.4 records still read).

Part-switch effects, on the owner's MKII, dev twin `92bc45bc` (0.8.4 source plus the same `follow` written into `manager.c` by hand): T1, T2 and T8 trigless, A01 on Part 1 (DELAY, DARK REV), A02 on Part 2 (LO-FI, SPRING REV), four switches while playing: the live ids (`0x80000ec4`) matched the new Part each time, `dl_part_follow` 3 per switch, no stall or loader error. On twin `a7612caa` (0.8.4 without it) they never followed, with or without Kits 0.1.1. Then on dev twin `7571a905` of this branch's source (the `PART_FOLLOW_EDITS` as committed): stopped A01 to C01 left T2 on A's DARK REV (stock), PLAY gave it C's DELAY; stopped back to A01 left DELAY, PLAY gave DARK REV; then playing A02 and A01 followed (LO-FI, SPRING REV; DELAY, DARK REV), `dl_part_follow` 8, no stall or loader error. Not heard.

The stability changes are not tested on a unit yet. Needed on this exact build, about two minutes each: (1) play a heavy pattern, switch to a light one and pick a heavy machine within a second, ten times: admitted on the light one with no dropped renders, refused on a pattern that really is full; (2) a pattern that hushes FM Synth: one hush per pattern start, no flapping, sheds flat; (3) a diagnostics pull after a refusal shows the figures.
