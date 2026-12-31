/* SPDX-License-Identifier: MIT */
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
        part[PART_F_COPY(t)] = copy[PART_F_COPY(t)] = 0;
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
        /* T6's send across a power-up: the copy follows the knob, stock's check opens F, the first tick puts it back */
        unsigned f = PART_AMP(t) + 5;
        CHECK(!bus_keep_f(part, copy, t, 0) && part[PART_F_COPY(t)] == sends[5] && !memcmp(part, copy, N));
        part[f] = copy[f] = 127;
        CHECK(bus_keep_f(part, copy, t, 1) == (sends[5] != 127) && part[f] == sends[5] && !memcmp(part, copy, N));
        part[f] = copy[f] = 127; /* turned up by hand, later: it stays */
        CHECK(!bus_keep_f(part, copy, t, 0) && part[f] == 127 && part[PART_F_COPY(t)] == 127);
        CHECK(!bus_keep_f(part, copy, t, 1) && part[f] == 127); /* and 127 comes back as 127 */
        for (unsigned o = 0; o < 8; ++o) if (o != t) CHECK(!bus_owns(part, o) || before[PART_SIG(o)] == 'B');
        CHECK(bus_give_back(part, copy, t, flex) && !memcmp(part, before, N) && !memcmp(copy, before, N));
    }
    /* every state of one source track against stock's two branches, then T7's own */
    for (unsigned track = 0; track < BUS_SENDS; ++track) for (unsigned c = 0; c < 32; ++c) {
        unsigned solo = c & 1, mute = c >> 1 & 1, cue = c >> 2 & 1, studio = c >> 3 & 1, cue_mutes = c >> 4;
        uint32_t state = (uint32_t)(solo | mute << 8 | cue << 16) << track;
        unsigned want = !solo && (mute || (cue && cue_mutes && !studio));
        CHECK(bus_closed(state | (solo ? 0x40u : 0), studio, cue_mutes) == want << track); /* T7 soloed along: it is heard */
        if (solo) CHECK(bus_closed(state, studio, cue_mutes) == 0x3f); /* T7 soloed out */
        unsigned heard = (solo || !mute) || (cue && !studio);
        CHECK(bus_closed((uint32_t)(solo | mute << 8 | cue << 16) << BUS_TRACK, studio, cue_mutes) == (heard ? 0 : 0x3f));
        CHECK(bus_closed((uint32_t)(1 | (mute << 8 | cue << 16) << BUS_TRACK), studio, cue_mutes) == (cue && !studio ? 0 : 0x3f)); /* soloed out */
    }
    CHECK(bus_closed(0x40, 0, 0) == 0); /* T7 soloed: every send stays */
    CHECK(bus_closed(0x3f00, 0, 0) == 0x3f);
    puts("[PASS] mute: every solo, mute and cue state of a source as stock's; T7 silenced closes all six, unless it is cued");
    puts("[PASS] Part: 2000 rounds, all AMP values restored, both copies equal, no other byte moved, T6's send survives stock's check");
    return 0;
}
