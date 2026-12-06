/* SPDX-License-Identifier: MIT */
#ifndef PERL_H
#define PERL_H
#include <stdint.h>
#include <stdbool.h>
#define PERL_RATE 44100
#define PERL_ONE (1u << 24)
enum perl_curve { LINEAR, EXP, SMOOTH };
enum perl_mode { VOL, LP, HP, VOL_LP, VOL_HP, PERL = VOL_LP };
enum perl_state { IDLE, FADING_IN, OPEN, FADING_OUT, CLOSED };
struct perl_settings {
    uint8_t in_seconds, out_seconds, mode, highpass, resonance, curve, cutoff;
};
struct perl_track {
    uint32_t level, start, phase, length, remaining, step, residue, error;
    enum perl_state state;
    struct perl_settings settings, active;
    uint32_t settle_frames;
    int16_t armed, press_seconds, pending;
    bool pressed, turned;
};
struct perl_bank {
    struct perl_track track[8];
};
void perl_init(struct perl_bank *);
bool perl_configure(struct perl_bank *, unsigned track, struct perl_settings);
bool perl_command(struct perl_bank *, unsigned track, int seconds);
uint32_t perl_shape(uint32_t phase, unsigned curve);
uint32_t perl_tick(struct perl_track *);
uint32_t perl_advance(struct perl_track *, uint32_t frames);
void perl_turn(struct perl_track *, int delta);
bool perl_button(struct perl_bank *, unsigned track, bool down, bool eligible);
void perl_cancel_gesture(struct perl_track *);
#endif
