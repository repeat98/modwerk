| SPDX-License-Identifier: MIT
| LFO LEARN: the base's events reach lfo_learn.s (compiled from lfo_learn.c) through runtime.json: ev_knob_turned
| calls lfo_learn_knob_turned, and ev_lfo_setup_store asks lfo_learn_claims, then runs the entry below for a claimed
| turn. Stock addresses: OS 1.40C.

        .text
        .align  2

| ev_lfo_setup_store (jsr entry), LFO SETUP about to store a claimed PMTR turn: every register and the stack as at
| the site; d3 the new value, a5 + a4 the battery-backed copy, fp the Part byte. The learned value goes into d3,
| then into both, as the site stores it; rts returns past the site.
        .globl  lfo_learn_entry
lfo_learn_entry:
        mvz.b   lfo_learn_pmtr,%d3
        move.b  %d3,(%a5,%a4.l)
        move.b  %d3,(%fp)
        rts

| The take record (struct modwerk_take {claims, entry}): PMTR turns of an LFO at DEP 0, once after each learned turn;
| every other turn is declined and goes on to the next subscriber.
        .globl  lfo_learn_take
lfo_learn_take:
        .long   lfo_learn_claims, lfo_learn_entry
