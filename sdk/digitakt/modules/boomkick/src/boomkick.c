/* SPDX-License-Identifier: MIT
 *
 * BoomKick engine: a fixed-point port of kettricken's measured kick model
 * (a float voice in his Warps builder). Per sample it only steps a
 * phase, reads a sine table and multiplies; every envelope moves once a
 * 32-sample block (one 64-bit multiply each) and is ramped linearly inside
 * it, so the ColdFire, which has no FPU, renders it cheaply.
 *
 * The model, at the defaults: a near-pure sine at the note (50 Hz for an
 * untransposed note) that starts 12 % sharp and falls back with tau 38 ms,
 * shaped to H2 -26 dB and H3 -35 dB; its amplitude falls with T60 =
 * 0.105 s * exp(5.3 d); a 0.4 ms pulse, low-passed, makes the click. A
 * retrigger keeps the previous tail and lets it fade in about 1 ms.
 */
#include "boomkick.h"
#include "boomkick_tables.h"

#define ONE_Q30 (1 << 30)
/* The note range of the model: 20 Hz .. 400 Hz, MIDI note in 1/128. */
#define BK_NOTE_MIN 1982   /* 15.49 */
#define BK_NOTE_MAX 8621   /* 67.35 */
/* Below this (-100 dB) the body stops, as in the model. */
#define BK_AMP_FLOOR 10737
/* Retrigger tail fade, a sample: 0.99, Q15. */
#define BK_TAIL_DECAY 32440
/* TGHT's Butterworth damping, sqrt(2) Q15, and its highest corner. */
#define BK_HP_DAMP 46341
#define BK_HP_MAX_NOTE (118 << 7)
/* The model's output stage, SoftClip(y) * 0.9 / SoftClip(1), as an odd
 * polynomial x (a + b x^2 + c x^4) fitted on |x| <= 1.3 (within -50 dB),
 * Q15: no divide a sample. */
#define BK_SC_A 37705
#define BK_SC_B (-9986)
#define BK_SC_C 1757
#define BK_SC_MAX 42598 /* 1.3 */
/* TGHT fades in and out over 256 samples (5.3 ms), Q12. */
#define BK_HP_FADE 16
/* The voice sleeps after 100 ms within one step of zero. */
#define BK_QUIET_SAMPLES 4800u

/* (a * b) >> 32 from four 16-bit products: the module links without
 * libgcc, so no 64-bit multiply (__muldi3). Exact. */
/* A personal build that shares these with its host defines BK_SHARED as extern. */
#ifndef BK_SHARED
#define BK_SHARED static
#endif

__attribute__((noinline)) BK_SHARED uint32_t bk_umulhi(uint32_t a, uint32_t b)
{
    uint32_t al = a & 0xffffu, ah = a >> 16, bl = b & 0xffffu, bh = b >> 16;
    uint32_t lo = al * bl, m1 = ah * bl, m2 = al * bh;
    uint32_t mid = (lo >> 16) + (m1 & 0xffffu) + (m2 & 0xffffu);
    return ah * bh + (m1 >> 16) + (m2 >> 16) + (mid >> 16);
}

/* x (0 .. 2^31) times a Q31 factor. */
static int32_t mul_q31(int32_t x, uint32_t coef)
{
    return (int32_t)bk_umulhi((uint32_t)x << 1, coef);
}

/* 2^f for f in [0, 1) as a Q32 fraction, Q30: a polynomial, no table. */
__attribute__((noinline)) BK_SHARED uint32_t bk_exp2(uint32_t f)
{
    uint32_t g = BK_EXP2_C5;
    g = BK_EXP2_C4 + bk_umulhi(g, f);
    g = BK_EXP2_C3 + bk_umulhi(g, f);
    g = BK_EXP2_C2 + bk_umulhi(g, f);
    g = BK_EXP2_C1 + bk_umulhi(g, f);
    return (1u << 30) + (bk_umulhi(g, f) >> 1);
}

/* 2^-y for y below 16 in Q28, Q31. */
__attribute__((noinline)) static uint32_t bk_exp2_neg(uint32_t y)
{
    uint32_t i = y >> 28, f = y << 4;
    if (!f) return i ? 0x80000000u >> i : 0x7fffffffu;
    return bk_exp2(0u - f) >> i;   /* 2^(1 - f) / 2, an octave lower each i */
}

/* 2^(n / d) - 1 for 0 <= n < 4 d, Q15. */
static int32_t bk_exp2_ratio(uint32_t n, uint32_t d)
{
    uint32_t f = (uint32_t)((((n % d) << 16) / d) << 16);
    return (int32_t)((bk_exp2(f) >> 15) << (n / d)) - 32768;
}

#ifdef BK_HOST_SINE
/* A host that already holds a whole cycle, 512 steps plus the wrap
 * point, Q15, as bk_sine_q's values, lends it: one table less. */
extern const int16_t *const BK_HOST_SINE;
static int32_t bk_sin(uint32_t phase)
{
    uint32_t idx = phase >> 23;
    int32_t s0 = BK_HOST_SINE[idx], s1 = BK_HOST_SINE[idx + 1u];
    return s0 + (int32_t)(((s1 - s0) * (int32_t)((phase >> 7) & 0xffffu)) >> 16);
}
#else
/* The sine of a 32-bit phase, Q15, from the quarter-cycle table. */
static int32_t bk_sin(uint32_t phase)
{
    uint32_t idx = phase >> 23, j = idx & 127u;
    int32_t s0, s1;
    if (idx & 128u) { s0 = bk_sine_q[128u - j]; s1 = bk_sine_q[127u - j]; }
    else { s0 = bk_sine_q[j]; s1 = bk_sine_q[j + 1u]; }
    if (idx & 256u) { s0 = -s0; s1 = -s1; }
    return s0 + (int32_t)(((s1 - s0) * (int32_t)((phase >> 7) & 0xffffu)) >> 16);
}
#endif

/* A MIDI note in 1/128 semitone as a 32-bit phase step at 48 kHz. */
__attribute__((noinline)) static int32_t bk_note_inc(int32_t note_q7)
{
    int32_t x = note_q7 - (69 << 7), oct = 0;
    uint32_t r;
    while (x < 0) { x += 1536; --oct; }
    while (x >= 1536) { x -= 1536; ++oct; }
    /* x / 1536 as a Q32 fraction; bk_umulhi(4 a, b Q30) = a b. */
    r = bk_umulhi(BK_INC_A4 << 2, bk_exp2((uint32_t)x * 2796203u));
    return (int32_t)(oct < 0 ? r >> -oct : r << oct);
}

static uint8_t u7(uint8_t x) { return x > 127u ? 127u : x; }

void bk_init(struct bk_voice *v)
{
    uint8_t *p = (uint8_t *)v;
    uint32_t i;
    for (i = 0; i < sizeof *v; ++i) p[i] = 0;
    /* No control has been read: bk_set works every one out. */
    v->k_note = -1;
    v->k_punch = v->k_tone = v->k_decay = v->k_sweep = v->k_swtm = v->k_tight = 0xff;
    v->asleep = 1;
}

/* bk_set runs every block of a sounding voice; only a control that moved
 * is worked out again. */
void bk_set(struct bk_voice *v, const struct bk_params *p)
{
    int32_t note = p->pitch_q7, s;
    uint8_t k, tone = u7(p->tone);
    uint32_t y;
    if (note < BK_NOTE_MIN) note = BK_NOTE_MIN;
    if (note > BK_NOTE_MAX) note = BK_NOTE_MAX;
    if (note != v->k_note) {
        v->inc_base = bk_note_inc(note);
        v->k_tight = 0xff;   /* TGHT follows the note */
    }

    /* SWEP: the drum starts this many semitones sharp (2: the measured
     * 12 %); SWTM sets how fast it falls back (38 ms measured). */
    k = p->sweep > 24u ? 24u : p->sweep;
    if (k != v->k_sweep) {
        v->k_sweep = k;
        v->depth_slow = bk_exp2_ratio(k, 12u);
    }
    k = u7(p->sweep_ms);
    if (k != v->k_swtm) {
        v->k_swtm = k;
        v->slow_coef = k ? bk_exp2_neg(BK_TAU_Y / k) : 0u;
    }
    /* PNCH: a second, fast drop on top, from none to three octaves above
     * the note, falling in 8 ms .. 30 ms as it deepens. */
    k = u7(p->punch);
    if (k != v->k_punch) {
        v->k_punch = k;
        v->depth_fast = bk_exp2_ratio(3u * k, 127u);
        v->fast_coef = bk_exp2_neg((BK_PUNCH_Y / (1016u + 22u * k)) << 4);
    }
    /* DCAY: T60 = 0.105 s * exp(5.3 k / 127), steeper from 100 to a
     * minute at 126; 127 holds. */
    k = u7(p->decay);
    if (k != v->k_decay) {
        v->k_decay = k;
        y = (uint32_t)k * BK_AMP_SLOPE + (k > 100u ? (uint32_t)(k - 100u) * BK_AMP_SLOPE2 : 0u);
        v->amp_coef = k == 127u ? 0x7fffffffu
            : bk_exp2_neg(bk_umulhi(BK_AMP_Y0, bk_exp2_neg(y) << 1));
    }
    /* TONE: the body's harmonic colour, from a pure sine (0) through the
     * measured drum (64) to four times its colour (127), and, as in the
     * original model, how loud and bright the click is: its low-pass
     * runs from 250 Hz to 8 kHz. */
    v->colour = (int32_t)tone * tone >> 6;
    if (tone != v->k_tone) {
        v->k_tone = tone;
        y = 5u * tone;
        y = bk_umulhi(BK_CLICK_W << 2, bk_exp2((y % 127u) * 33818641u)) << (y / 127u);
        v->click_cut = (int32_t)((0x80000000u - bk_exp2_neg(y) + 32768u) >> 16);
    }
    /* CLIK 64 and TONE 64: 0.4; TONE scales it from a quarter to 1.75. */
    v->click_amt = ((int32_t)u7(p->click) * 13107 / 64)
        * (16 + (int32_t)tone * 96 / 127) >> 6;

    /* TGHT: a 12 dB/oct high-pass following the note, from an octave
     * under it (1) to an octave and a half over it (127); its
     * coefficient is 2 sin(pi f), f at most an eighth of the rate. */
    k = u7(p->tight);
    if (k != v->k_tight || note != v->k_note) {
        v->k_tight = k;
        if (k) {
            s = note - (12 << 7) + (int32_t)k * (30 << 7) / 127;
            if (s < 0) s = 0;
            if (s > BK_HP_MAX_NOTE) s = BK_HP_MAX_NOTE;
            y = (uint32_t)bk_note_inc(s);
            if (y > 1u << 29) y = 1u << 29;
            v->hp_f = 2 * bk_sin(y >> 1);
        }
        /* At 0 the filter keeps its last corner while it fades out:
         * switching it off at once jumped the output (BK07, by ear). */
    }
    v->k_note = note;
}

/* The phase step now: the note's, raised by both pitch envelopes. The
 * ratio is Q28 (at most 1 + 3 + 7 = 11), the envelopes taken at Q13. */
static int32_t bk_inc_now(const struct bk_voice *v)
{
    uint32_t ratio = (1u << 28)
        + (uint32_t)v->depth_slow * ((uint32_t)v->env_slow >> 17)
        + (uint32_t)v->depth_fast * ((uint32_t)v->env_fast >> 17);
    return (int32_t)bk_umulhi((uint32_t)v->inc_base << 4, ratio);
}

void bk_trigger(struct bk_voice *v, uint8_t velocity)
{
    int32_t vel = (int32_t)u7(velocity) + 1;           /* 1..128 */
    v->tail += v->last_y;                              /* no click on retrigger */
    if (v->tail > 65534) v->tail = 65534;
    if (v->tail < -65534) v->tail = -65534;
    v->phase = 0;
    v->amp = (int32_t)((uint32_t)ONE_Q30 / 128u * (uint32_t)vel);
    v->env_slow = ONE_Q30;
    v->env_fast = ONE_Q30;
    v->inc = bk_inc_now(v);
    v->click_env = 32767 * vel >> 7;
    /* From silence TGHT is heard at once; only turning it fades. */
    if (v->asleep && v->k_tight) v->hp_mix = 4096;
    v->quiet = 0;
    v->asleep = 0;
}

void bk_render(struct bk_voice *v, int32_t *out, uint32_t n)
{
    if (v->asleep) {
        while (n--) *out++ = 0;
        return;
    }
    for (; n >= BK_BLOCK; n -= BK_BLOCK) {
        int32_t amp_end, inc_end, damp, dinc, a, inc;
        uint32_t i;
        /* Envelopes: their values at the block's end, ramped to linearly. */
        v->env_slow = mul_q31(v->env_slow, v->slow_coef);
        v->env_fast = mul_q31(v->env_fast, v->fast_coef);
        inc_end = bk_inc_now(v);
        amp_end = mul_q31(v->amp, v->amp_coef);
        if (amp_end < BK_AMP_FLOOR) amp_end = 0;
        dinc = (inc_end - v->inc) / (int32_t)BK_BLOCK;
        damp = (amp_end - v->amp) / (int32_t)BK_BLOCK;
        a = v->amp;
        inc = v->inc;
        for (i = 0; i < BK_BLOCK; ++i) {
            int32_t sine, a15, s, s2, s3, y;
            /* Sine at the falling pitch. */
            v->phase += (uint32_t)inc;
            inc += dinc;
            sine = bk_sin(v->phase);
            a15 = a >> 15;
            a += damp;
            s = sine * a15 >> 15;
            /* The measured colour, scaled by TONE (64: as measured):
             * y = s + 0.17 (s^2 - a^2 / 2) - 0.2 s^3, H2 -26 dB and H3
             * -35 dB at the body's level, no DC. */
            s2 = s * s >> 15;
            s3 = s2 * s >> 15;
            y = s + (((5571 * v->colour >> 6) * (s2 - ((a15 * a15 >> 15) >> 1))) >> 15)
                  - (((6554 * v->colour >> 6) * s3) >> 15);
            /* The click: a 0.4 ms pulse through TONE's low-pass. */
            if (v->click_env | v->click_lp) {
                v->click_lp += ((v->click_env - v->click_lp) * v->click_cut) >> 15;
                v->click_env = v->click_env * BK_CLICK_DECAY >> 15;
                y += v->click_lp * v->click_amt >> 15;
            }
            /* A retriggered hit's tail fades out under the new one. */
            v->last_y = y;
            if (v->tail) {
                int32_t t = v->tail * BK_TAIL_DECAY;
                y += v->tail;
                v->tail = (t + (t < 0 ? 32767 : 0)) >> 15;
            }
            {
                /* The output stage: gentle saturation, +1.3 dB at low level. */
                int32_t x = y > BK_SC_MAX ? BK_SC_MAX : y < -BK_SC_MAX ? -BK_SC_MAX : y;
                int32_t x2 = x * x >> 15, x4 = x2 * x2 >> 15;
                y = x * (BK_SC_A + (BK_SC_B * x2 >> 15) + (BK_SC_C * x4 >> 15)) >> 15;
            }
            if (v->hp_f) {
                int32_t hp = y - v->hp_lp -
                    ((v->hp_bp * (BK_HP_DAMP >> 1) + (1 << 13)) >> 14);
                v->hp_lp += (v->hp_f * v->hp_bp + (1 << 14)) >> 15;
                v->hp_bp += (v->hp_f * hp + (1 << 14)) >> 15;
                if (v->k_tight) {
                    if (v->hp_mix < 4096) v->hp_mix += BK_HP_FADE;
                } else if ((v->hp_mix -= BK_HP_FADE) <= 0) {
                    v->hp_f = v->hp_lp = v->hp_bp = v->hp_mix = 0;
                }
                y += (hp - y) * v->hp_mix >> 12;
            }
            if (y < -65534) y = -65534;
            if (y > 65534) y = 65534;
            *out++ = y;
            if (y > 1 || y < -1 || a) v->quiet = 0;
            else ++v->quiet;
        }
        v->amp = amp_end;
        v->inc = inc_end;
        if (v->quiet >= BK_QUIET_SAMPLES) {
            /* Silent: clear the state, so a sleeping voice costs nothing. */
            v->tail = v->last_y = 0;
            v->click_env = v->click_lp = 0;
            v->hp_lp = v->hp_bp = 0;
            v->asleep = 1;
            for (n -= BK_BLOCK; n; --n) *out++ = 0;
            return;
        }
    }
}
