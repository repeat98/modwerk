/* SPDX-License-Identifier: MIT */
/* What BUS keeps in a Part: its signature, and T7's stock AMP values while the AMP page holds the sends.
 *
 * The six AMP bytes go into six of the track's own FLEX bytes, SRC B-F and SRC SETUP F. Stock allows 0-127 in each of
 * those, so its Part check accepts them whatever they hold, also while the module is not installed. SRC A (PTCH) does
 * not take every value and keeps its default. Pure functions on a Part and its battery-backed copy: test_part.c. */
#ifndef BUS_PART_H
#define BUS_PART_H
#include <stdint.h>

#define BUS_TRACK 6u                       /* T7, and only T7 */
#define BUS_SENDS 6u                       /* T1-T6 */
#define PART_TYPE(t) (0x22u + (t))         /* the machine type; FLEX is 1 */
#define PART_SRC(t, slot) (((slot) < 6u ? 0x2au : 0x1dau) + 30u * (t) + 6u + (slot) % 6u) /* FLEX slots 0-11 */
#define PART_SIG(t) (60u + 30u * (t))      /* the base's signature bytes */
#define PART_F_COPY(t) (PART_SIG(t) + 3u)  /* T6's send again: stock's Part check opens AMP F, and leaves this alone */
#define PART_AMP(t) (0x11au + 24u * (t) + 6u) /* AMP A-F */

typedef volatile uint8_t BusPart;

static inline unsigned bus_keep_slot(unsigned i) { return i < 5u ? i + 1u : 11u; }

static inline unsigned bus_owns(const BusPart *part, unsigned t)
{
    const BusPart *s = part + PART_SIG(t);
    return t < 8u && part[PART_TYPE(t)] == 1u && s[0] == 'B' && s[1] == 'T' && s[2] == 1u;
}

/* T7 becomes BUS: keep its AMP values, start every send at 0, sign. Nothing to do when it is BUS already. */
static inline void bus_take(BusPart *part, BusPart *copy, unsigned t, const volatile uint8_t *flex)
{
    if (bus_owns(part, t)) return;
    uint8_t amp[BUS_SENDS];
    for (unsigned i = 0; i < BUS_SENDS; ++i) amp[i] = part[PART_AMP(t) + i] & 0x7fu;
    for (unsigned s = 0; s < 12u; ++s) part[PART_SRC(t, s)] = copy[PART_SRC(t, s)] = flex[s];
    for (unsigned i = 0; i < BUS_SENDS; ++i) {
        unsigned at = PART_SRC(t, bus_keep_slot(i));
        part[at] = copy[at] = amp[i];
        part[PART_AMP(t) + i] = copy[PART_AMP(t) + i] = 0;
    }
    static const uint8_t sig[3] = { 'B', 'T', 1 };
    for (unsigned i = 0; i < 3u; ++i) part[PART_SIG(t) + i] = copy[PART_SIG(t) + i] = sig[i];
    part[PART_F_COPY(t)] = copy[PART_F_COPY(t)] = 0;
}

/* The track leaves BUS: its AMP values back, FLEX's defaults back, the signature gone. 0 when it was not BUS. */
static inline unsigned bus_give_back(BusPart *part, BusPart *copy, unsigned t, const volatile uint8_t *flex)
{
    const BusPart *s = part + PART_SIG(t);
    if (t >= 8u || s[0] != 'B' || s[1] != 'T' || s[2] != 1u) return 0;
    for (unsigned i = 0; i < BUS_SENDS; ++i)
        part[PART_AMP(t) + i] = copy[PART_AMP(t) + i] = part[PART_SRC(t, bus_keep_slot(i))];
    for (unsigned k = 0; k < 12u; ++k) part[PART_SRC(t, k)] = copy[PART_SRC(t, k)] = flex[k];
    for (unsigned i = 0; i < 4u; ++i) part[PART_SIG(t) + i] = copy[PART_SIG(t) + i] = 0; /* the copy of F too */
    return 1;
}

/* T6's send and its second copy. Stock's check, run at power-up before this module is back, leaves F at 127: the first
 * time this module sees a Part (`first`), a 127 there gives way to the copy. After that the copy follows F.
 * 1 when F changed and the live value needs loading. */
static inline unsigned bus_keep_f(BusPart *part, BusPart *copy, unsigned t, unsigned first)
{
    unsigned f = PART_AMP(t) + BUS_SENDS - 1u, at = PART_F_COPY(t);
    if (!bus_owns(part, t) || part[f] == part[at]) return 0;
    if (first && part[f] == 127u) {
        part[f] = copy[f] = part[at] & 0x7fu;
        return 1;
    }
    part[at] = copy[at] = part[f];
    return 0;
}

/* The sends to close, bit t for track t+1. By stock's rule for the main outs (0x40004db8) a track is off them when it
 * is muted, or cued with CUE MUTES TRACK and CUE CFG NORMAL (`studio` 0), and not soloed itself. A track that is silent
 * only because another is soloed keeps its send, so soloing T7 plays the bus.
 * T7 itself, muted or soloed out, closes all six: Mute Modes silences a track through its AMP, which BUS bypasses. It
 * still plays when it is cued, which stock hears whatever the mute. */
static inline unsigned bus_closed(uint32_t state, unsigned studio, uint32_t cue_mutes)
{
    uint32_t solo = state & 0xffu, mute = state >> 8 & 0xffu, cue = studio ? 0 : state >> 16 & 0xffu;
    uint32_t t7 = (solo ? ~solo : mute) & ~cue;
    if (t7 >> BUS_TRACK & 1u) return 0x3fu;
    return (mute | (cue_mutes ? cue : 0)) & ~solo & 0x3fu;
}
#endif
