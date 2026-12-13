/* SPDX-License-Identifier: MIT
 * Verberation by Sam Banks, Digitakt II port by Jannik Aßfalg. */
#ifndef FX_VERBERATION_H
#define FX_VERBERATION_H
#include <stdint.h>

/* One private state per track or send. Each delay is a slice of a single
 * moving ring. A tap can only see samples written since the latest reset. */
#define VR_RING 15637
#define VR_PRE 3328
struct fx_verberation {
    int pos, pre_pos, age, hold;
    float phase1, phase2, envelope, gate;
    float low1, low2, high1, high2;
    float knob[12];
    float tank[VR_RING], predelay[VR_PRE];
};

void fx_verberation_init(struct fx_verberation *s, const int32_t *params);
void fx_verberation(float *bus, struct fx_verberation *s, const int32_t *params);
#endif
