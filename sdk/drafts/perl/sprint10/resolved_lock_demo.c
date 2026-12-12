/* SPDX-License-Identifier: MIT
 * Host consumer for the proposed callback. The fixture supplies the native
 * dispatch instant. There is deliberately no step timer, grid or file format.
 */
#include "perl.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

enum source { HELD_TRIG_EDIT, ELIGIBLE_STEP, LIVE };
struct command {
    enum source source;
    unsigned track;             /* audio lane 0..7, master excluded by base */
    bool present;
    int seconds;
};

static bool consume(struct perl_bank *bank, struct command c) {
    if (c.source == HELD_TRIG_EDIT || !c.present || !c.seconds ||
        c.seconds < -120 || c.seconds > 120 || c.track >= 8)
        return false;
    struct perl_track *t = &bank->track[c.track];
    const bool opening = c.seconds > 0;
    if ((t->remaining && t->state == (opening ? FADING_IN : FADING_OUT)) ||
        (!t->remaining && t->level == (opening ? PERL_ONE : 0)))
        return false;
    return perl_command(bank, c.track, c.seconds);
}

int main(void) {
    struct perl_bank bank;
    perl_init(&bank);
    struct perl_track *t3 = &bank.track[2];
    const struct perl_track untouched = bank.track[4];
    struct command out = {ELIGIBLE_STEP, 2, true, -2};
    assert(!consume(&bank, (struct command){HELD_TRIG_EDIT, 2, true, -2}));
    /* Inject a resolved trigless lock at sample 7 of a 16-sample frame. */
    perl_advance(t3, 7);
    assert(!t3->remaining && t3->level == PERL_ONE);
    assert(consume(&bank, out));
    assert(t3->remaining == 2 * PERL_RATE && t3->level == PERL_ONE);
    perl_advance(t3, 9);
    assert(t3->remaining == 2 * PERL_RATE - 9 && t3->level < PERL_ONE);

    const uint32_t previous_remaining = t3->remaining;
    assert(!consume(&bank, (struct command){ELIGIBLE_STEP, 2, false, 4}));
    assert(!consume(&bank, (struct command){ELIGIBLE_STEP, 2, true, 0}));
    assert(!consume(&bank, out)); /* same command next loop */
    assert(t3->remaining == previous_remaining);
    uint32_t before = t3->level;
    assert(consume(&bank, (struct command){LIVE, 2, true, 1}));
    assert(t3->start == before && t3->remaining == PERL_RATE);
    perl_advance(t3, 2);
    before = t3->level;
    assert(consume(&bank, out)); /* next eligible lock takes over */
    assert(t3->start == before && t3->remaining == 2 * PERL_RATE);
    /* A pattern switch alone provides no event. The envelope keeps running. */
    perl_advance(t3, 2 * PERL_RATE);
    assert(t3->state == CLOSED && !t3->remaining);
    assert(!consume(&bank, out));
    assert(!consume(&bank, (struct command){ELIGIBLE_STEP, 8, true, 1}));
    assert(!consume(&bank, (struct command){ELIGIBLE_STEP, 2, true, -121}));
    assert(memcmp(&untouched, &bank.track[4], sizeof untouched) == 0);
    puts("PASS host consumer: offset 7/16, edit, absent, zero, loop, live reversal, next lock, endpoint, bounds, T5 isolation");
}
