/* SPDX-License-Identifier: MIT */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define MIDI_LOCKS 48u
#define MOTIF_NO_LOCK 255u
#include "view.h"

static int pixel(const uint8_t *frame, unsigned x, unsigned y)
{
    return (frame[8 * x + 7 - y / 8] >> (y % 8)) & 1;
}

int main(void)
{
    uint8_t frame[1024], panel[1024], track[0x8b0], defaults[] = {48,100,6};
    memset(track, 255, sizeof track);
    for (unsigned i = 0; i < sizeof panel; ++i) panel[i] = (uint8_t)(i * 37 + i / 17);
    for (unsigned x = 79; x <= 99; x += 20) memset(panel + 8*x + 1, 0x55, 7);
    for (unsigned len = 1; len <= 64; ++len) {
        for (unsigned k = 0; k < len; ++k) {
            memcpy(frame, panel, sizeof panel);
            motif_roll(frame, track, defaults, len, k, 0);
            for (unsigned x = 0; x < 128; ++x) {
                assert(frame[x*8] == panel[x*8] && frame[x*8+7] == panel[x*8+7]);
                if (x < 60 || x >= 119) assert(!memcmp(frame + x*8, panel + x*8, 8));
                else if (x != 79 && x != 99)
                    for (unsigned y = 0; y < 5; ++y) {
                        assert(pixel(frame,x,9+y) == pixel(panel,x,16+y));
                        assert(pixel(frame,x,44+y) == pixel(panel,x,31+y));
                        assert(pixel(frame,x,50+y) == pixel(panel,x,44+y));
                    }
            }
            for (unsigned i = 0; i < 16; ++i) {
                unsigned x = motif_column(i);
                assert(pixel(frame,x,41) == (i == k % 16));
                assert(pixel(frame,x,25) == (i + (k & ~15u) < len));
                assert(pixel(frame,x,35) == (i + (k & ~15u) < len));
            }
        }
    }
    memset(track, 0, 8);
    track[5] = 3; /* trigs 17 and 18 */
    track[48+16*32] = 127;
    track[48+17*32+1] = 0;
    memcpy(frame, panel, sizeof panel);
    motif_roll(frame, track, defaults, 19, 64, 16);
    assert(pixel(frame,61,17) && pixel(frame,61,36) && !pixel(frame,61,41));
    assert(!pixel(frame,64,25) && !pixel(frame,64,39));
    assert(!pixel(frame,67,25) && pixel(frame,67,35));
    for (unsigned i = 0; i < 3; ++i) {
        memcpy(frame, panel, sizeof panel);
        if (i == 2) frame[8*99+4] ^= 1;
        uint8_t before[1024]; memcpy(before, frame, sizeof before);
        motif_roll(frame, track, defaults, i == 2 ? 16 : i ? 65 : 0, 0, 0);
        assert(!memcmp(frame, before, sizeof before));
    }
    puts("MIDI roll: active step, locks, short pages, text and borders passed");
    return 0;
}
