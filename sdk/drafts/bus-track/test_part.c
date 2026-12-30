/* Licence: not chosen yet for this module (NOTES.md). */
/* bus_part.h on the host: every AMP value comes back, both copies agree, nothing else in the Part moves. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "bus_part.h"
#define CHECK(x) do { if (!(x)) { printf("[FAIL] line %d: %s\n", __LINE__, #x); return 1; } } while (0)
enum { N = 0x18b2 };
static uint8_t part[N], copy[N], before[N];
static const uint8_t flex[12] = { 64, 0, 0, 127, 0, 79, 0, 0, 0, 0, 1, 64 };
int main(void)
{
    const unsigned t = BUS_TRACK;
    for (unsigned round = 0; round < 2000; ++round) {
        for (unsigned i = 0; i < N; ++i) part[i] = copy[i] = (uint8_t)(rand() & 0x7f);
        part[PART_TYPE(t)] = copy[PART_TYPE(t)] = 1;
        part[PART_SIG(t)] = copy[PART_SIG(t)] = part[PART_SIG(t) + 1] = copy[PART_SIG(t) + 1] = part[PART_SIG(t) + 2] = copy[PART_SIG(t) + 2] = 0;
        for (unsigned s = 0; s < 12; ++s) part[PART_SRC(t, s)] = copy[PART_SRC(t, s)] = flex[s];
        if (round < 128) for (unsigned i = 0; i < 6; ++i) part[PART_AMP(t) + i] = copy[PART_AMP(t) + i] = (uint8_t)round;
        memcpy(before, part, N);
        CHECK(!bus_owns(part, t));
        CHECK(!bus_give_back(part, copy, t, flex) && !memcmp(part, before, N)); /* not BUS: nothing happens */
        bus_take(part, copy, t, flex);
        CHECK(bus_owns(part, t) && !memcmp(part, copy, N));
        for (unsigned i = 0; i < 6; ++i) CHECK(part[PART_AMP(t) + i] == 0);
        CHECK(part[PART_SRC(t, 0)] == flex[0]); /* PTCH, the one that does not take every value */
        for (unsigned i = 0; i < 6; ++i) part[PART_AMP(t) + i] = copy[PART_AMP(t) + i] = (uint8_t)(rand() & 0x7f); /* sends turned */
        uint8_t sends[6]; memcpy(sends, part + PART_AMP(t), 6);
        bus_take(part, copy, t, flex); /* picked again: the sends and the kept values stay */
        CHECK(!memcmp(sends, part + PART_AMP(t), 6));
        for (unsigned o = 0; o < 8; ++o) if (o != t) CHECK(!bus_owns(part, o) || before[PART_SIG(o)] == 'B');
        CHECK(bus_give_back(part, copy, t, flex) && !memcmp(part, before, N) && !memcmp(copy, before, N));
    }
    puts("[PASS] Part: 2000 rounds, all AMP values restored, both copies equal, no other byte moved");
    return 0;
}
