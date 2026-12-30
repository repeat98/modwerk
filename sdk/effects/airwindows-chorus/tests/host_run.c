/* Host driver for the tests (ctypes): runs fx_airwindows_chorus over whole signals, block by block, with a row of
 * twelve knob values a block (fx_airwindows_chorus_set for each before the block, as the base hands the row over). */
#include <string.h>
#include "fx_airwindows_chorus.h"

#define FR FX_AIRWINDOWS_CHORUS_FRAMES

static struct fx_airwindows_chorus st;

int ac_size(void) { return (int)sizeof(struct fx_airwindows_chorus); }

void ac_reset(void) { fx_airwindows_chorus_init(&st); }

/* One block from the current state: knobs is 12 values (-1 leaves a value as it is). */
void ac_step(float *bus, const int *knobs)
{
    for (int i = 0; i < 12; ++i)
        if (knobs[i] >= 0)
            fx_airwindows_chorus_set(&st, i, knobs[i]);
    fx_airwindows_chorus(bus, &st);
}

/* Whole signals: init, then nblocks blocks, the knob row b (12 ints, -1 unchanged) before block b. */
void ac_run(const float *inl, const float *inr, int nblocks, const int *knobs, float *outl, float *outr)
{
    float bus[2 * FR];
    fx_airwindows_chorus_init(&st);
    for (int b = 0; b < nblocks; ++b) {
        memcpy(bus, inl + b * FR, sizeof(float) * FR);
        memcpy(bus + FR, inr + b * FR, sizeof(float) * FR);
        ac_step(bus, knobs + 12 * b);
        memcpy(outl + b * FR, bus, sizeof(float) * FR);
        memcpy(outr + b * FR, bus + FR, sizeof(float) * FR);
    }
}

/* The state small values, for the tests: spd_t rng_t dep_t e_spd e_rng1 e_rng2 e_dep1 e_dep2 prev0 prev1 even0 even1 odd0
 * odd1, then phase and wp as floats. */
void ac_state(float *out)
{
    const float v[] = { st.spd_t, st.rng_t, st.dep_t, st.e_spd, st.e_rng1, st.e_rng2, st.e_dep1, st.e_dep2, st.air[0][0],
                        st.air[1][0], st.air[0][1], st.air[1][1], st.air[0][2], st.air[1][2], (float)st.phase, (float)st.wp };
    memcpy(out, v, sizeof v);
}

/* 1 if every float of the state (rings included) is finite and not subnormal, else 0. */
int ac_state_clean(void)
{
    const unsigned char *p = (const unsigned char *)&st;
    for (unsigned int o = 0; o + 4 <= sizeof st; o += 4) {
        if (o == (unsigned int)((const char *)&st.phase - (const char *)&st) ||
            o == (unsigned int)((const char *)&st.wp - (const char *)&st) ||
            o == (unsigned int)((const char *)&st.seeded - (const char *)&st) ||
            o == (unsigned int)((const char *)&st.cold - (const char *)&st))
            continue;
        unsigned int u;
        memcpy(&u, p + o, 4);
        unsigned int e = (u >> 23) & 255u;
        if (e == 255u) return 0;
        if (e == 0u && (u & 0x7fffffu)) return 0;
    }
    return 1;
}

/* 1 if both rings and the air states are exactly zero. */
int ac_state_silent(void)
{
    for (int c = 0; c < 2; ++c) {
        if (st.air[c][0] != 0.0f || st.air[c][1] != 0.0f || st.air[c][2] != 0.0f) return 0;
        for (int i = 0; i < FX_AIRWINDOWS_CHORUS_LINE; ++i)
            if (st.line[c][i] != 0.0f) return 0;
    }
    return 1;
}
