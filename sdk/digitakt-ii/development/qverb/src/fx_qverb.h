/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 repeat98 */
#ifndef FX_QVERB_H
#define FX_QVERB_H
#include <stdint.h>

enum { QV_PROGRAMS = 76, QV_RING = 65536, QV_FRAMES = 32 };
struct qv_rotor { int phase, down, half, side, rate, depth; };
struct qv_voice {
    unsigned route, tap[192];
    int pointer, a, residual, b, m;
    unsigned io;
    int32_t *ring;
    int index, clear, level, wait, fraction;
    int knobs[4], rate, depth, centre;
    struct qv_rotor rotor[2];
    unsigned code[96];
};
struct fx_qverb {
    int32_t ring[QV_RING];
    struct qv_voice voice;
};
void fx_qverb_init(struct fx_qverb *s, const int32_t *params);
void fx_qverb(float *bus, struct fx_qverb *s, const int32_t *params);
#endif
