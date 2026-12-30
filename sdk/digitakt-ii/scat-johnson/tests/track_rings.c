/* SPDX-License-Identifier: MIT */
/* Run the device's exact ring lookup against process-owned memory. */
#include <assert.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#define FX_SCAT_TRACKS 16
#define FX_SCAT_STRIDE 384
#define FX_SCAT_STATE states
#define FX_SCAT_DDR arena
static _Alignas(64) uint8_t states[19][FX_SCAT_STRIDE];
static _Alignas(64) uint8_t arena[64 + 16 * (192384 + 64)];
#include "../src/fx_scat_johnson.c"

int main(void)
{
    int32_t params[16] = {0, 127<<8, 64<<8, 0, 127<<8, 127<<8, 0, 32<<8, 64<<8, 0, 64<<8, 0, 14400 | (1<<16), 6000};
    float bus[64];
    memset(arena, 0xff, sizeof arena);
    for (unsigned i = 0; i < 16; ++i) {
        struct fx_scat_johnson *s = (void *)states[i];
        fx_scat_johnson_init(s, params);
        assert((uint8_t *)s->ring == arena + 64 + i * (192384 + 64));
        assert(FX_SCAT_RING(s) == s->ring);
    }
    assert(!FX_SCAT_BEGIN(states[0]+1));
    for (unsigned i = 16; i < 19; ++i) assert(!FX_SCAT_BEGIN(states[i]));
    unsigned repeats = 0;
    for (unsigned block = 0; block < 3200; ++block) {
        params[13] = (int32_t)(6000u | ((block / 188u) << 24));
        for (unsigned i = 0; i < 16; ++i) {
            for (unsigned k = 0; k < 64; ++k)
                bus[k] = (i & 1u) ? 0 : (float)((block * 32 + k) % 101) / 128;
            float before[64];
            memcpy(before, bus, sizeof before);
            fx_scat_johnson(bus, (void *)states[i], params);
            assert(FX_SCAT_RING(states[i]));
            for (unsigned k = 0; k < 64; ++k) {
                assert(bus[k] >= -1 && bus[k] <= 1);
                if (i & 1u) assert(bus[k] == 0);
                if (bus[k] != before[k]) ++repeats;
            }
        }
    }
    assert(repeats > 1000);
    arena[64 + 192384] ^= 1;
    assert(!FX_SCAT_RING(states[0]) && FX_SCAT_RING(states[1]));
    fx_scat_johnson(bus, (void *)states[0], params);
    assert(!((struct fx_scat_johnson *)(void *)states[0])->live);
    puts("ok");
}
