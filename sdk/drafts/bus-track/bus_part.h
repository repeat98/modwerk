/* Licence: not chosen yet for this module (NOTES.md). */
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
}

/* The track leaves BUS: its AMP values back, FLEX's defaults back, the signature gone. 0 when it was not BUS. */
static inline unsigned bus_give_back(BusPart *part, BusPart *copy, unsigned t, const volatile uint8_t *flex)
{
    const BusPart *s = part + PART_SIG(t);
    if (t >= 8u || s[0] != 'B' || s[1] != 'T' || s[2] != 1u) return 0;
    for (unsigned i = 0; i < BUS_SENDS; ++i)
        part[PART_AMP(t) + i] = copy[PART_AMP(t) + i] = part[PART_SRC(t, bus_keep_slot(i))];
    for (unsigned k = 0; k < 12u; ++k) part[PART_SRC(t, k)] = copy[PART_SRC(t, k)] = flex[k];
    for (unsigned i = 0; i < 3u; ++i) part[PART_SIG(t) + i] = copy[PART_SIG(t) + i] = 0;
    return 1;
}
#endif
