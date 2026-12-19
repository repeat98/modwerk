/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY KEYS voice: three band-limited oscillators into one analogue path, a
 * module-local three-note allocator, an internal triangle pitch LFO and a
 * sine sub. Q31 fixed point (modwerk/dsp.h). The same C builds on the host
 * with -DMW_DSP_HOST for tools/host_test.c. */
#ifndef SK_DSP_H
#define SK_DSP_H

#include <stdint.h>

#define SK_FRAMES 32
#define SK_RATE 48000
#define SK_OSC 3
#define SK_STOLEN 8
#define SK_MODES 6
#define SK_OCTS 6
#define SK_TYPES 2

enum {
    SK_POLY = 0,
    SK_UNI,
    SK_OCT,
    SK_FIFTH,
    SK_UNI_RING,            /* experimental digital ring of squares; not analogue */
    SK_POLY_RING
};

struct sk_knobs {
    uint8_t mode, oct, det, port, rate, pint, sub;
    uint8_t type;           /* 0 FREE, 1 SYNC; 2..7 read as 0 */
    uint8_t track;          /* 0..11 */
    int32_t ratio;          /* the note against 60, Q28 */
    int midi;               /* original MIDI note captured at the hit, 0..127 */
};

struct sk_osc {
    uint32_t phase, inc;
    int32_t pitch;          /* slewed log-frequency, octaves Q24 */
    int32_t gain;           /* fade, Q31 */
    int16_t midi;           /* original note id, -1 empty */
    uint8_t age;
};

struct sk_voice {
    struct sk_osc osc[SK_OSC];
    uint32_t lfo, sub_phase, sub_inc;
    int32_t depth, base_pitch, sub_pitch, sub_gain;
    int16_t stolen[SK_STOLEN];
    int16_t sub_midi;       /* last lowest / root the sub tracked, -1 none */
    uint8_t nstolen, next_age, ready, saw_held, frozen, square;
};

#ifdef MW_DSP_HOST
extern int32_t sk_held[12 * 128];
extern int sk_held_reads;
void sk_held_clear(void);
void sk_held_set(int track, int pitch, int32_t n);
#endif

void sk_init(struct sk_voice *s);
void sk_release(struct sk_voice *s);
/* An accepted note trigger: allocator (POLY / POLY RING) or MODE voicing.
 * midi is the integer 16.16 note at the hit block. Returns 1 if SYNC should reset. */
int sk_hit(struct sk_voice *s, const struct sk_knobs *k);
void sk_render(struct sk_voice *s, const struct sk_knobs *k, int32_t *out);

int32_t sk_exp2_q30(int32_t oct, int *shift);
uint32_t sk_osc_inc(int32_t ratio, int32_t oct);
uint32_t sk_lfo_inc(int knob);
int32_t sk_tri(uint32_t phase);
int32_t sk_depth(int knob);
int32_t sk_sub_amt(int knob);
int32_t sk_footage(int oct_zone);
int32_t sk_midi_oct(int midi);
int sk_zone(int knob, int n);
int sk_type_of(int type);
int sk_mode_poly(int mode);
int sk_mode_ring(int mode);

int sk_osc_midi(const struct sk_voice *s, int i);
uint32_t sk_osc_inc_now(const struct sk_voice *s, int i);
int32_t sk_osc_gain(const struct sk_voice *s, int i);
uint32_t sk_sub_inc_now(const struct sk_voice *s);
int32_t sk_sub_gain(const struct sk_voice *s);
int sk_sub_midi(const struct sk_voice *s);

#endif
