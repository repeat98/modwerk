/* SPDX-License-Identifier: MIT */
/* The base's glue for an effect written as fx_NAME_init, fx_NAME_set and fx_NAME (sdk/effects/README.md, "api": "set").
 *
 * The Digitakt II's insert dispatcher calls an effect as C calls (src/engine/elektron/dt2-sharc.ts, Dt2InsertEffect):
 *   init(state, params)        when a track's (or a send's) effect changes, before its first block
 *   process(bus, state, params) once a 32-sample block: bus[0..31] left, bus[32..63] right, in place
 * params is the track's row of DT2_INSERT_PARAM_WORDS words: slot i (0-5 main, 6-11 setup) is the knob's value << 8,
 * with fraction bits while an LFO moves it, and slots 12 and 13 the timing record (fx_time.h). state is the track's own
 * block, which nothing clears but this init.
 *
 * FX_INSERT(NAME) defines struct fx_NAME_insert (the effect's state and the twelve values it last applied) and the two
 * entries fx_NAME_insert_init and fx_NAME_insert, which hand each changed value, 0..127, to fx_NAME_set before
 * running fx_NAME. The value is the knob's whole number: an LFO's fraction is not passed on.
 *
 * FX_INSERT_TEMPO(NAME) ("sound": { "tempo": true } in effect.json) does the same and also hands the effect the tempo
 * its track's steps run at, fx_NAME_tempo(&fx, bpm): the project's tempo times the track's speed (a send's: the
 * project's), from the timing record, at init and whenever the record's tempo or step changes. With no timing record
 * (an older base) the effect gets FX_TIME_FALLBACK_BPM, 120, so a tempo-synced sweep still moves. The state grows by
 * eight bytes more (what the glue last saw of the record). */
#ifndef FX_INSERT_H
#define FX_INSERT_H

#include <stdint.h>
#include "fx_time.h"

#define FX_INSERT_VALUES 12

/* A row's word as the 0..127 value fx_NAME_set takes. */
static inline int fx_insert_value(int32_t word)
{
    int32_t v = word >> 8;
    return v < 0 ? 0 : v > 127 ? 127 : (int)v;
}

/* The timing record's tempo and step as the glue last saw them: 1 when they changed since (and now kept). */
static inline int fx_insert_time_changed(uint32_t *seen, const int32_t *params)
{
    const uint32_t tempo = fx_tempo120(params), step = fx_step_samples(params);
    if (tempo == seen[0] && step == seen[1])
        return 0;
    seen[0] = tempo;
    seen[1] = step;
    return 1;
}

/* The BPM handed to fx_NAME_tempo: the track's steps' tempo, or the fallback with no timing record. */
static inline float fx_insert_bpm(const int32_t *params)
{
    const float bpm = fx_time_bpm(params);
    return bpm > 0.0f ? bpm : FX_TIME_FALLBACK_BPM;
}

#define FX_INSERT_GLUE(NAME, FIELDS, ON_INIT, ON_BLOCK)                                                                \
    struct fx_##NAME##_insert {                                                                                        \
        struct fx_##NAME fx;                                                                                           \
        int32_t seen[FX_INSERT_VALUES];                                                                                \
        FIELDS                                                                                                         \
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
        ON_INIT                                                                                                        \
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
        ON_BLOCK                                                                                                       \
        fx_##NAME(bus, &s->fx);                                                                                        \
    }

#define FX_INSERT(NAME) FX_INSERT_GLUE(NAME, , , )

#define FX_INSERT_TEMPO(NAME) FX_INSERT_TEMPO_(NAME) /* NAME may itself be a macro */
#define FX_INSERT_TEMPO_(NAME)                                                                                         \
    FX_INSERT_GLUE(NAME, uint32_t time_seen[2];,                                                                       \
                   fx_insert_time_changed(s->time_seen, params);                                                       \
                   fx_##NAME##_tempo(&s->fx, fx_insert_bpm(params));,                                                  \
                   if (fx_insert_time_changed(s->time_seen, params))                                                   \
                       fx_##NAME##_tempo(&s->fx, fx_insert_bpm(params));)

#endif
