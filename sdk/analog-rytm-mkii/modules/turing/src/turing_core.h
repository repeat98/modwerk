// SPDX-License-Identifier: GPL-3.0-or-later
// Turing's arithmetic, free of the instrument: the shift register, LOCK, the value it puts out and the pad scale.
// The firmware side (src/main.c) calls these once a track step; tests/host_test.c runs them on a computer.
//
// The register is 16 bits, as in Tom Whitwell's Turing Machine (Music Thing Modular), whose idea this follows.
// Each step every bit moves up one place, and the bit leaving the loop (bit LEN - 1) comes back in at bit 0:
// kept, replaced by a new random bit, or inverted, as LOCK decides. The value read is the low eight bits.
#ifndef TURING_CORE_H
#define TURING_CORE_H

#include <stdint.h>

#define TURING_LEN_MIN 2
#define TURING_LEN_MAX 16
#define TURING_LCK_FROZEN 64            // LCK 0..127: 0 random every step, 64 frozen, 127 inverted every pass
#define TURING_LCK_MAX 127

// A small generator of our own (xorshift32). Never 0 once seeded with a nonzero word.
static inline uint32_t turing_rand(uint32_t *state)
{
    uint32_t x = *state ? *state : 0x9e3779b9u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    return x;
}

static inline int turing_clamp_len(int len)
{
    return len < TURING_LEN_MIN ? TURING_LEN_MIN : len > TURING_LEN_MAX ? TURING_LEN_MAX : len;
}

// The chance, out of 65536, that the returning bit is replaced by a random one (LCK below 64) or inverted
// (LCK above 64). LCK 64 is 0: the loop repeats exactly.
static inline uint32_t turing_chance(int lck)
{
    if (lck < 0) lck = 0;
    if (lck > TURING_LCK_MAX) lck = TURING_LCK_MAX;
    if (lck <= TURING_LCK_FROZEN)
        return (uint32_t)(TURING_LCK_FROZEN - lck) * 65536u / TURING_LCK_FROZEN;
    return (uint32_t)(lck - TURING_LCK_FROZEN) * 65536u / (TURING_LCK_MAX - TURING_LCK_FROZEN);
}

// One step. Returns the new register.
static inline uint16_t turing_step(uint16_t reg, int len, int lck, uint32_t *rng)
{
    unsigned back;
    uint32_t chance = turing_chance(lck);
    len = turing_clamp_len(len);
    back = (reg >> (len - 1)) & 1u;
    if (chance && (turing_rand(rng) & 0xffffu) < chance) {
        if (lck < TURING_LCK_FROZEN)
            back = (turing_rand(rng) >> 16) & 1u;   // a new bit: half the time it is the same one
        else
            back ^= 1u;
    }
    return (uint16_t)((reg << 1) | back);
}

// The register's value, the low eight bits, as -128..127 around the knob.
static inline int turing_value(uint16_t reg)
{
    return (int)(reg & 0xffu) - 128;
}

// The offset in parameter steps for a depth of -64..63: full depth swings half the knob's 0..127 range each way.
static inline int turing_offset(uint16_t reg, int dep)
{
    int v = turing_value(reg) * dep;
    return v >= 0 ? v / 128 : -((-v) / 128);
}

// On TUN the depth counts octaves: full depth is +-24 semitones (two octaves), in whole semitones.
static inline int turing_semitones(uint16_t reg, int dep)
{
    int v = turing_value(reg) * dep * 24;
    return v >= 0 ? v / (128 * 64) : -((-v) / (128 * 64));
}

// Flip a bit from a trig key: key 0 is bit 0, the newest.
static inline uint16_t turing_flip(uint16_t reg, int key)
{
    return (key >= 0 && key < TURING_LEN_MAX) ? (uint16_t)(reg ^ (1u << key)) : reg;
}

// What bake writes: the register rolled with no chance taken (LCK as frozen, or inverted every pass at LCK 127),
// one value a step for steps steps. Bake writes exactly what a locked loop plays.
static inline void turing_preview(uint16_t reg, int len, int lck, int steps, uint16_t *out)
{
    int i, keep = lck >= TURING_LCK_MAX ? TURING_LCK_MAX : TURING_LCK_FROZEN;
    uint32_t unused = 1;
    for (i = 0; i < steps; i++) {
        out[i] = reg;
        reg = turing_step(reg, len, keep, &unused);
    }
}

// The PAD SCALE menu's scales after CHROMATIC, in the menu's order, as semitones above the key (bit n: n
// semitones). Music theory, written out from each scale's intervals.
#define TURING_SCALES 35
static const uint16_t turing_scale_masks[TURING_SCALES] = {
#define S(a, b, c, d, e, f, g, h, i) ((1u << a) | (1u << b) | (1u << c) | (1u << d) | (1u << e) | (1u << f) | (1u << g) | (1u << h) | (1u << i))
    S(0, 2, 4, 5, 7, 9, 11, 0, 0),      // Ionian
    S(0, 2, 3, 5, 7, 9, 10, 0, 0),      // Dorian
    S(0, 1, 3, 5, 7, 8, 10, 0, 0),      // Phrygian
    S(0, 2, 4, 6, 7, 9, 11, 0, 0),      // Lydian
    S(0, 2, 4, 5, 7, 9, 10, 0, 0),      // Mixolydian
    S(0, 2, 3, 5, 7, 8, 10, 0, 0),      // Aeolian
    S(0, 1, 3, 5, 6, 8, 10, 0, 0),      // Locrian
    S(0, 3, 5, 7, 10, 0, 0, 0, 0),      // minor pentatonic
    S(0, 2, 4, 7, 9, 0, 0, 0, 0),       // major pentatonic
    S(0, 2, 3, 5, 7, 9, 11, 0, 0),      // melodic minor
    S(0, 2, 3, 5, 7, 8, 11, 0, 0),      // harmonic minor
    S(0, 2, 4, 6, 8, 10, 0, 0, 0),      // whole tone
    S(0, 3, 5, 6, 7, 10, 0, 0, 0),      // blues
    S(0, 2, 3, 5, 7, 8, 9, 10, 11),     // combo minor
    S(0, 1, 4, 5, 6, 8, 11, 0, 0),      // Persian
    S(0, 1, 5, 6, 10, 0, 0, 0, 0),      // Iwato
    S(0, 1, 5, 7, 10, 0, 0, 0, 0),      // In-Sen
    S(0, 2, 3, 7, 8, 0, 0, 0, 0),       // Hirajoshi
    S(0, 1, 3, 7, 8, 0, 0, 0, 0),       // Pelog
    S(0, 1, 4, 5, 7, 8, 10, 0, 0),      // Phrygian dominant
    S(0, 2, 3, 5, 6, 8, 9, 11, 0),      // whole-half
    S(0, 1, 3, 4, 6, 7, 9, 10, 0),      // half-whole
    S(0, 1, 3, 4, 5, 6, 8, 10, 0),      // Spanish
    S(0, 2, 4, 5, 6, 8, 10, 0, 0),      // major Locrian
    S(0, 1, 3, 4, 6, 8, 10, 0, 0),      // super Locrian
    S(0, 1, 3, 5, 7, 9, 10, 0, 0),      // Dorian b2
    S(0, 2, 4, 6, 8, 9, 11, 0, 0),      // Lydian augmented
    S(0, 2, 4, 6, 7, 9, 10, 0, 0),      // Lydian dominant
    S(0, 1, 4, 5, 7, 8, 11, 0, 0),      // double harmonic
    S(0, 3, 4, 6, 7, 10, 11, 0, 0),     // Lydian #2 #6
    S(0, 1, 3, 4, 7, 8, 9, 0, 0),       // ultraphrygian
    S(0, 2, 3, 6, 7, 8, 11, 0, 0),      // Hungarian minor
    S(0, 1, 4, 5, 6, 9, 10, 0, 0),      // oriental
    S(0, 3, 4, 5, 8, 9, 11, 0, 0),      // Ionian #2 #5
    S(0, 1, 2, 5, 6, 8, 9, 0, 0),       // Locrian bb3 bb7
#undef S
};

// A semitone offset from the knob's own note to the nearest note of the pad scale, upward first. scale is the
// pattern's PAD SCALE byte (0xff CHROMATIC, then 0.. in the menu's order), key 0 (C) to 11 (B), base the note the
// knob itself plays, counted in semitones from a C (any whole number). CHROMATIC or an unknown scale keeps every
// semitone.
static inline int turing_snap(int semis, int base, int scale, int key)
{
    int d;
    uint16_t mask;
    if (scale < 0 || scale >= TURING_SCALES || key < 0 || key > 11)
        return semis;
    mask = turing_scale_masks[scale];
    for (d = 0; d < 12; d++) {
        int up = base + semis + d, down = base + semis - d;
        if ((mask >> (((up - key) % 12 + 12) % 12)) & 1u)
            return semis + d;
        if ((mask >> (((down - key) % 12 + 12) % 12)) & 1u)
            return semis - d;
    }
    return semis;
}

#endif
