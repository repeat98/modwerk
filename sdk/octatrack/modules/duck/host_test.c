#define DUCK_HOST
#include "clock.c"
#include <assert.h>

static uint8_t pattern[36568];

int main(void) {
    assert(blocked_keys(0xff0000) == 0);
    for (unsigned bit=1; bit<=128; bit<<=1) {
        assert(blocked_keys(bit<<8) == bit);
        assert(blocked_keys(bit) == (255 ^ bit) * 257);
        assert(blocked_keys(bit | (bit<<8)) == ((255 ^ bit)<<8 | 255));
    }
    unsigned ticks[] = {3, 4, 6, 8, 12, 24, 48};
    for (unsigned scale = 0; scale < 7; ++scale) {
        pattern[0x8e54] = scale;
        pattern[0x8e53] = 7;
        unsigned span = ticks[scale] * 2646000;
        for (unsigned bpm = 60; bpm <= 240; bpm += 30) {
            Grid g = {0};
            unsigned now = UINT32_MAX - 64000, frame = 0;
            unsigned step = 0, age = 0;
            while (step < 17) {
                unsigned tick = 1 + age / 2646000;
                unsigned p = position(&g, frame, now, 1, (step + 1) % 7, tick, pattern, 0);
                assert((p >> 12) == (step & 7));
                assert(position(&g, frame, now, 1, 0, 0, pattern, 0) == p);
                unsigned dt = 16 * 24 * (step < 5 ? bpm : 120);
                age += dt;
                now += dt;
                ++frame;
                if (age >= span) {
                    age -= span;
                    ++step;
                }
            }
            assert(position(&g, frame++, now, 0, 0, 0, pattern, 0) == UINT16_MAX);
            assert(position(&g, frame++, now, 1, 1, 1, pattern, 0) == 0);
        }
    }
    pattern[0x8e55] = 1;
    pattern[0x51] = 2;
    pattern[0x50] = 16;
    Grid join = {0};
    assert(position(&join, 0, 0, 1, 5, 3, pattern, 0) == UINT16_MAX);
    assert(position(&join, 1, 24000, 1, 6, 1, pattern, 0) == (5 << 12));
    pattern[0x8e51] = 8;
    pattern[0x8e52] = 2;
    pattern[0x47] = 128;
    pattern[0x52] = 25;
    assert(edge(&join, pattern, 0, 0) == 7 && join.delay == 7938000);
    pattern[0x8e51] = 0;
    pattern[0x47] = 2;
    pattern[0x52] = 25;
    Grid g = {0};
    unsigned frame = 0;
    for (unsigned now = 0; now <= 24000000; now += 24000) {
        unsigned p = position(&g, frame++, now, 1, 1 + now / 15876000,
                              1 + (now / 2646000) % 6, pattern, 0);
        assert((p >> 12) == (now >= 23814000));
    }
}
