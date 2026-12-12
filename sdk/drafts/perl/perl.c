/* SPDX-License-Identifier: MIT */
#include "perl.h"
static const uint32_t exponential[257] = {
#include "exp.inc"
};
static uint32_t mul24(uint32_t a, uint32_t b) {
    /* Split at 12 bits. For normalized operands and the smoothstep product
       below each partial sum fits uint32_t, including its rounding carry. */
    const uint32_t ah = a >> 12, al = a & 4095, bh = b >> 12, bl = b & 4095;
    const uint32_t middle = ah * bl + al * bh;
    const uint32_t low = al * bl + ((middle & 4095) << 12) + PERL_ONE / 2;
    return ah * bh + (middle >> 12) + (low >> 24);
}
uint32_t perl_shape(uint32_t p, unsigned curve) {
    if (p == PERL_ONE || curve == LINEAR)
        return p;
    if (curve == SMOOTH) {
        /* Cubic Bezier via monotone interpolation; 16-bit phase gives
           a single rounded result in a 50-bit integer product. */
        const uint32_t x = p >> 8;
        return mul24(x * x, 196608 - 2 * x);
    }
    const unsigned i = p >> 16;
    return exponential[i] + mul24(exponential[i + 1] - exponential[i], (p & 65535) << 8);
}
void perl_init(struct perl_bank *bank) {
    for (unsigned i = 0; i < 8; i++) {
        struct perl_track *t = &bank->track[i];
        *t = (struct perl_track){.level = PERL_ONE, .settings = {10, 10, VOL, 0, 0, LINEAR, 63}};
        t->active = t->settings;
    }
}
bool perl_configure(struct perl_bank *b, unsigned i, struct perl_settings s) {
    if (i >= 8 || !s.in_seconds || s.in_seconds > 120 || !s.out_seconds || s.out_seconds > 120 ||
        s.mode > VOL_HP || s.highpass > 1 || s.resonance > 5 || s.cutoff > 127 || s.curve > SMOOTH)
        return false;
    b->track[i].settings = s;
    return true;
}
bool perl_command(struct perl_bank *b, unsigned i, int seconds) {
    if (i >= 8 || seconds < -120 || seconds > 120)
        return false;
    if (!seconds)
        return true;
    struct perl_track *t = &b->track[i];
    if (t->level == PERL_ONE)
        t->active = t->settings;
    t->active.curve = t->settings.curve;
    t->start = t->level;
    t->length = (uint32_t)(seconds < 0 ? -seconds : seconds) * PERL_RATE;
    t->remaining = t->length;
    t->phase = t->error = 0;
    t->step = PERL_ONE / t->length;
    t->residue = PERL_ONE % t->length;
    t->state = seconds > 0 ? FADING_IN : FADING_OUT;
    return true;
}
static uint32_t render_level(struct perl_track *t) {
    const uint32_t weight = perl_shape(t->phase, t->active.curve);
    if (t->state == FADING_IN)
        return t->level = t->start + mul24(PERL_ONE - t->start, weight);
    return t->level = t->start - mul24(t->start, weight);
}
uint32_t perl_tick(struct perl_track *t) {
    if (!t->remaining)
        return t->level;
    const bool opening = t->state == FADING_IN;
    if (!--t->remaining) {
        t->state = opening ? OPEN : CLOSED;
        return t->level = opening ? PERL_ONE : 0;
    }
    t->phase += t->step;
    t->error += t->residue;
    if (t->error >= t->length) {
        t->error -= t->length;
        ++t->phase;
    }
    return render_level(t);
}
/* Catch up to the native sample counter in bounded time on a panel callback. */
uint32_t perl_advance(struct perl_track *t, uint32_t frames) {
    if (!frames || !t->remaining)
        return t->level;
    if (frames >= t->remaining) {
        t->remaining = 1;
        return perl_tick(t);
    }
    t->remaining -= frames;
    uint32_t remainder = t->length - t->remaining;
    uint32_t phase = 0;
    for (unsigned bit = 0; bit < 24; ++bit) {
        remainder *= 2;
        phase *= 2;
        if (remainder >= t->length) {
            remainder -= t->length;
            phase++;
        }
    }
    t->phase = phase;
    t->error = remainder;
    return render_level(t);
}
void perl_turn(struct perl_track *t, int delta) {
    if (!delta)
        return;
    if (t->pressed)
        t->turned = true;
    /* Recall a SETUP duration only on a deliberate push-turn from zero. */
    if (t->pressed && !t->armed) {
        t->armed = delta > 0 ? t->settings.in_seconds : -(int)t->settings.out_seconds;
        return;
    }
    const int v = t->armed + (delta > 240 ? 240 : delta < -240 ? -240 : delta);
    if ((t->armed > 0 && v < 0) || (t->armed < 0 && v > 0))
        t->armed = 0;
    else
        t->armed = v > 120 ? 120 : v < -120 ? -120 : v;
}
void perl_cancel_gesture(struct perl_track *t) { t->pressed = t->turned = false; }
bool perl_button(struct perl_bank *b, unsigned i, bool down, bool eligible) {
    if (i >= 8)
        return false;
    struct perl_track *t = &b->track[i];
    if (!eligible) {
        perl_cancel_gesture(t);
        return false;
    }
    if (down) {
        if (!t->pressed) t->press_seconds = t->armed;
        t->pressed = true;
        return false;
    }
    bool fire = t->pressed && !t->turned && t->press_seconds;
    perl_cancel_gesture(t);
    return fire && perl_command(b, i, t->press_seconds);
}
