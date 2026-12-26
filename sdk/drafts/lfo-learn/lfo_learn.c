/* SPDX-License-Identifier: MIT
 * LFO LEARN: the first PMTR turn of an LFO at DEP 0 lands on the parameter last turned on the track's SRC, AMP, FX1
 * or FX2 page. Kept in RAM only; nothing is saved. Compiled to lfo_learn.s with the reviewed GCC (README, "Tests");
 * unit.s connects it to the base's ev_knob_turned and ev_lfo_setup_store. Stock addresses: OS 1.40C. */
#include <stdint.h>
#ifndef LL_HOST /* test_lfo_learn.c maps these onto a model of the unit's memory */
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#endif

#define UI_BANK 0x46c82456u   /* the bank RAM the UI edits */
#define UI_TRACK 0x100b14ccu  /* the track shown */
#define UI_PART 0x100b14cfu   /* the Part shown */
#define MIDI_MODE 0x80000012u /* nonzero on the MIDI tracks */
#define SETUP_LFO 0x460d1a32u /* LFO SETUP's list: LFO 1-3 (0-2), 3 the DESIGN page */
/* An audio track's LFO bytes in the UI's bank + Part * 0x18b2, as LFO SETUP finds them: PMTR at +lfo, DEP at +3 + lfo */
#define PMTR(t, p) (0x8f072u + (uint32_t)(t) * 30u + (uint32_t)(p) * 0x18b2u)
#define SPD_DEP(t, p) (0x8ee9au + (uint32_t)(t) * 24u + (uint32_t)(p) * 0x18b2u)

#define NONE 0xffu

static uint8_t learned[8] = {NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE}; /* each track's last-turned slot */
static uint8_t used[8];   /* per track, the LFOs (bit 0-2) that already took learned[] since it was turned */
uint8_t lfo_learn_pmtr;   /* what the claimed turn stores (unit.s) */

/* ev_knob_turned: track & 0xff the track, slot the flat slot (PLAYBACK 0-5, LFO 6-11, AMP 12-17, FX1 18-23, FX2 24-29,
 * which are the PMTR values). A turn on the LFO page is not learned: setting SPD or DEP must not replace it. */
void lfo_learn_knob_turned(unsigned track, unsigned slot, unsigned value)
{
    (void)value;
    track &= 0xffu;
    if (track > 7u || slot > 29u || (slot >= 6u && slot <= 11u)) return;
    learned[track] = (uint8_t)slot;
    used[track] = 0; /* a new turn arms every LFO of the track again */
}

/* ev_lfo_setup_store's claims: only PMTR (encoder 0) of an audio track's LFO 1-3 whose DEP is 0, on its first turn
 * since a parameter was learned. Every other turn returns 0, so the next subscriber (or stock) gets it. */
int lfo_learn_claims(unsigned encoder)
{
    uint32_t bank = U32(UI_BANK);
    unsigned t = U8(UI_TRACK), p = U8(UI_PART), lfo = U32(SETUP_LFO);
    if (encoder != 0u || U32(MIDI_MODE) != 0u || !bank || t > 7u || lfo > 2u) return 0;
    if (learned[t] == NONE || (used[t] >> lfo & 1u)) return 0;
    if (U8(bank + SPD_DEP(t, p) + 3u + lfo) != 0u) return 0;
    used[t] |= (uint8_t)(1u << lfo);
    lfo_learn_pmtr = learned[t];
    return 1;
}
