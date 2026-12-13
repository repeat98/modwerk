/* SPDX-License-Identifier: MIT
 * Room, plate, hall and gated transient tests on stereo 32-frame blocks. */
#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "../src/fx_verberation.h"

static struct fx_verberation first, second;
static int32_t p[16], q[16];
static const int plate[12] = {82,100,0,20,90,35,32,127,0,64,64,51};
static void reset(int mode, int gate, int mix, int pre, int time)
{
    for (int i = 0; i < 12; ++i) p[i] = plate[i] << 8;
    p[6] = mode << 13;
    p[2] = gate << 8;
    p[5] = mix << 8;
    p[8] = pre << 8;
    p[0] = time << 8;
    memset(&first, 0xff, sizeof first);
    fx_verberation_init(&first, p);
}

static double render(int n, int *onset)
{
    double energy = 0;
    for (int b = 0; b < n; ++b) {
        float bus[64] = {0};
        if (!b) bus[0] = bus[32] = 0.25f;
        fx_verberation(bus, &first, p);
        for (int i = 0; i < 64; ++i) {
            assert(isfinite(bus[i]) && fabsf(bus[i]) <= 1.f);
            if (onset && *onset == -1 && bus[i]) *onset = 32*b + i%32;
            if (b >= n - 750) energy += bus[i] * bus[i];
        }
    }
    return energy;
}

int main(void)
{
    reset(1, 0, 0, 0, 82);
    float dry[64], x[64], y[64];
    for (int i = 0; i < 64; ++i) dry[i] = (float)(i - 26) / 32.f;
    memcpy(x, dry, sizeof x);
    fx_verberation(x, &first, p);
    assert(!memcmp(x, dry, sizeof x));

    double power[4];
    for (int m = 0; m < 4; ++m) {
        reset(m, m == 3 ? 26 : 0, 127, 0, 82);
        int start = -1;
        power[m] = render(750, &start);
        assert(start == 0 && power[m] > 0.);
        reset(m, 0, 127, 127, 82);
        start = -1;
        render(750, &start);
        assert(start == 3318);
    }
    assert(power[0] != power[1] && power[1] != power[2]);
    reset(1, 0, 127, 0, 35);
    double short_tail = render(2250, NULL);
    reset(1, 0, 127, 0, 115);
    assert(render(2250, NULL) > 10 * short_tail);
    reset(1, 0, 127, 0, 127);
    double late = render(15000, NULL);
    assert(late < power[1] * 0.01);
    printf("TIME 127, energy in final half second of 10 s: %.9g\n", late);

    for (int mode = 1; mode <= 3; mode += 2) {
        reset(mode, 26, 127, 0, 118);
        for (int i = 0; i < 1100; ++i) {
            for (int j = 0; j < 64; ++j) x[j] = 0.125f;
            fx_verberation(x, &first, p);
        }
        if (mode == 3) {
            assert(first.gate == 0.f && !first.hold);
            x[0] = x[32] = 0.75f;
            fx_verberation(x, &first, p);
            assert(first.hold && first.gate > 0.f);
        } else assert(first.gate > .99f);
    }

    /* Simultaneous wet return and insert. Repeated resets of a dirty state
     * and changing fractional, full-range parameters must not cross over. */
    reset(2, 0, 127, 0, 127);
    memcpy(q, p, sizeof p);
    memset(&second, 0x7f, sizeof second);
    fx_verberation_init(&second, q);
    for (int b = 0; b < 2400; ++b) {
        for (int k = 0; k < 12; ++k) p[k] = (b * 1743 + k * 12019) & 32767;
        if (!(b % 500)) fx_verberation_init(&first, p);
        memcpy(x, dry, sizeof x);
        memset(y, 0, sizeof y);
        fx_verberation(x, &first, p);
        fx_verberation(y, &second, q);
        for (int j = 0; j < 64; ++j) assert(isfinite(x[j]) && fabsf(x[j]) <= 1.f && y[j] == 0.f);
    }
    puts("ok");
}
