/* SPDX-License-Identifier: MIT */
/* The base's glue for an effect written as fx_NAME_init, fx_NAME_set and fx_NAME (sdk/effects/README.md, "api": "set").
 *
 * The Digitakt II's insert dispatcher calls an effect as C calls (src/engine/elektron/dt2-sharc.ts, Dt2InsertEffect):
 *   init(state, params)        when a track's (or a send's) effect changes, before its first block
 *   process(bus, state, params) once a 32-sample block: bus[0..31] left, bus[32..63] right, in place
 * params is the track's row of DT2_INSERT_PARAM_WORDS words: slot i (0-5 main, 6-11 setup) is the knob's value << 8,
 * with fraction bits while an LFO moves it. state is the track's own block, which nothing clears but this init.
 *
 * FX_INSERT(NAME) defines struct fx_NAME_insert (the effect's state and the twelve values it last applied) and the two
 * entries fx_NAME_insert_init and fx_NAME_insert, which hand each changed value, 0..127, to fx_NAME_set before
 * running fx_NAME. The value is the knob's whole number: an LFO's fraction is not passed on. */
#ifndef FX_INSERT_H
#define FX_INSERT_H

#include <stdint.h>

#define FX_INSERT_VALUES 12

/* A row's word as the 0..127 value fx_NAME_set takes. */
static inline int fx_insert_value(int32_t word)
{
    int32_t v = word >> 8;
    return v < 0 ? 0 : v > 127 ? 127 : (int)v;
}

#define FX_INSERT(NAME)                                                                                                \
    struct fx_##NAME##_insert {                                                                                        \
        struct fx_##NAME fx;                                                                                           \
        int32_t seen[FX_INSERT_VALUES];                                                                                \
    };                                                                                                                 \
    void fx_##NAME##_insert_init(struct fx_##NAME##_insert *s, const int32_t *params);                                 \
    void fx_##NAME##_insert(float *bus, struct fx_##NAME##_insert *s, const int32_t *params);                          \
    void fx_##NAME##_insert_init(struct fx_##NAME##_insert *s, const int32_t *params)                                  \
    {                                                                                                                  \
        char *p = (char *)s;                                                                                           \
        for (unsigned int i = 0; i < sizeof *s; ++i)                                                                   \
            p[i] = 0;                                                                                                  \
        fx_##NAME##_init(&s->fx);                                                                                      \
        for (int i = 0; i < FX_INSERT_VALUES; ++i) {                                                                   \
            s->seen[i] = fx_insert_value(params[i]);                                                                   \
            fx_##NAME##_set(&s->fx, i, (int)s->seen[i]);                                                               \
        }                                                                                                              \
    }                                                                                                                  \
    void fx_##NAME##_insert(float *bus, struct fx_##NAME##_insert *s, const int32_t *params)                           \
    {                                                                                                                  \
        for (int i = 0; i < FX_INSERT_VALUES; ++i) {                                                                   \
            const int v = fx_insert_value(params[i]);                                                                  \
            if (v != s->seen[i]) {                                                                                     \
                s->seen[i] = v;                                                                                        \
                fx_##NAME##_set(&s->fx, i, v);                                                                         \
            }                                                                                                          \
        }                                                                                                              \
        fx_##NAME(bus, &s->fx);                                                                                        \
    }

#endif
