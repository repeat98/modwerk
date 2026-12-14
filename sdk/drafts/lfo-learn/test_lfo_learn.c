/* SPDX-License-Identifier: MIT
 * Host test of lfo_learn.c against a model of the unit's memory (no firmware).
 * cc -std=c99 -Wall -Wextra -o /tmp/test_lfo_learn test_lfo_learn.c && /tmp/test_lfo_learn */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint8_t bank[0x9b340], misc[0x400], sink[8];
#define BANK_AT 0x400e21e0u
static uint8_t *mem(uintptr_t a)
{
    if (a >= BANK_AT && a < BANK_AT + sizeof bank) return bank + (a - BANK_AT);
    if (a >= 0x46c82450u && a < 0x46c82460u) return misc + (a - 0x46c82450u);
    if (a >= 0x100b14c0u && a < 0x100b14d0u) return misc + 0x20 + (a - 0x100b14c0u);
    if (a >= 0x80000010u && a < 0x80000020u) return misc + 0x40 + (a - 0x80000010u);
    if (a >= 0x460d1a30u && a < 0x460d1a40u) return misc + 0x60 + (a - 0x460d1a30u);
    return sink;
}
static uint32_t be32(uintptr_t a) { uint8_t *p = mem(a); return (uint32_t)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }
static void set32(uintptr_t a, uint32_t v) { uint8_t *p = mem(a); p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = (uint8_t)v; }

#define LL_HOST
#define U8(a) (*mem((uintptr_t)(a)))
#define U32(a) be32((uintptr_t)(a))
#include "lfo_learn.c"

static uint8_t *dep(unsigned t, unsigned p, unsigned lfo) { return mem(BANK_AT + SPD_DEP(t, p) + 3u + lfo); }
static void ui(unsigned t, unsigned p, unsigned lfo) { *mem(UI_TRACK) = (uint8_t)t; *mem(UI_PART) = (uint8_t)p; set32(SETUP_LFO, lfo); }

int main(void)
{
    set32(UI_BANK, BANK_AT);
    ui(2, 1, 0);
    /* nothing learned yet: every turn is declined */
    assert(!lfo_learn_claims(0));
    /* FX1 cutoff (18) on track 3: PMTR of LFO 1 at DEP 0 takes it once */
    lfo_learn_knob_turned(0x1102u, 18, 64);
    assert(lfo_learn_claims(0) && lfo_learn_pmtr == 18);
    assert(!lfo_learn_claims(0)); /* the next turn browses as stock */
    /* the other encoders are never claimed */
    lfo_learn_knob_turned(2, 18, 0);
    for (unsigned e = 1; e < 6; e++) assert(!lfo_learn_claims(e));
    /* an LFO that modulates (DEP not 0) is declined; at DEP 0 again it takes the learned slot */
    *dep(2, 1, 1) = 40;
    ui(2, 1, 1);
    assert(!lfo_learn_claims(0));
    *dep(2, 1, 1) = 0;
    assert(lfo_learn_claims(0) && lfo_learn_pmtr == 18);
    /* setting SPD or DEP on the LFO page (slots 6-11) learns nothing and re-arms nothing */
    lfo_learn_knob_turned(2, 11, 0);
    assert(!lfo_learn_claims(0));
    /* a new turn re-arms every LFO of the track: LFO 1 takes AMP VOL (15) */
    lfo_learn_knob_turned(2, 15, 0);
    ui(2, 1, 0);
    assert(lfo_learn_claims(0) && lfo_learn_pmtr == 15);
    /* another track, another Part's DEP, the DESIGN page, MIDI tracks, no bank */
    ui(5, 1, 0);
    assert(!lfo_learn_claims(0));
    ui(2, 0, 2);
    *dep(2, 0, 2) = 0;
    *dep(2, 1, 2) = 9; /* the other Part's DEP does not count */
    assert(lfo_learn_claims(0) && lfo_learn_pmtr == 15);
    lfo_learn_knob_turned(2, 0, 0);
    ui(2, 0, 3);
    assert(!lfo_learn_claims(0));
    ui(2, 0, 0);
    set32(MIDI_MODE, 1);
    assert(!lfo_learn_claims(0));
    set32(MIDI_MODE, 0);
    set32(UI_BANK, 0);
    assert(!lfo_learn_claims(0));
    set32(UI_BANK, BANK_AT);
    assert(lfo_learn_claims(0) && lfo_learn_pmtr == 0);
    /* out-of-range tracks and slots learn nothing */
    lfo_learn_knob_turned(8, 3, 0);
    lfo_learn_knob_turned(2, 30, 0);
    assert(!lfo_learn_claims(0));
    /* the checked bytes are the Part's only: PMTR bytes are never written by the C core */
    static uint8_t copy[sizeof bank];
    memcpy(copy, bank, sizeof bank);
    lfo_learn_knob_turned(2, 20, 0);
    assert(lfo_learn_claims(0));
    assert(!memcmp(copy, bank, sizeof bank));
    puts("[ok] lfo_learn.c host test");
    return 0;
}
