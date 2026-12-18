/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 repeat98
 * DT2 port of the Modwerk Quadraverb integer model (OT draft #2203).
 * One full-rate operation frame per stereo sample. No controller audio loop.
 * Programs and edit mappings are separate private build inputs. */
#include "fx_qverb.h"

struct group { int centre, lo, hi, start, count; };
struct program {
    unsigned code[96];
    struct group groups[4];
    int edits[10], decay, motion[20];
};
#include "qverb_bank.h"

_Static_assert(sizeof(bank) / sizeof(*bank) == QV_PROGRAMS, "selector mismatch");

static inline int knob(int x) { return x < 0 ? 0 : x > 32512 ? 127 : x >> 8; }
static inline int pick(int x) { return (knob(x) * QV_PROGRAMS) >> 7; }

static inline int scale(int x, int v, int lo, int hi)
{
    int slope = x < 64 ? 2 * (v - lo) : ((hi - v) * 128 + 62) / 63;
    return v + (((x - 64) * slope) >> 7);
}

/* No libsel division calls in an insert. Quotients here are bounded by
 * 1500 ms (or 98 modulation steps). */
static inline int divide(unsigned n, unsigned d)
{
    unsigned v = 0;
    for (int i = 10; i >= 0; --i) {
        if (n >= (d << i)) {
            n -= d << i;
            v |= 1u << i;
        }
    }
    return (int)v;
}

static void controls(struct qv_voice *s, const int32_t *params)
{
    const struct program *p = bank + s->index;
    const int *m = p->motion;
    int changed = 0;
    for (int i = 0; i < 4; ++i) {
        int k = knob(params[i+1]);
        if (s->knobs[i] != k) changed |= 1 << i;
        s->knobs[i] = k;
    }
    if (changed & 3) {
        int left = 0;
        for (int i = 0; i < 4; ++i) {
            const struct group *g = p->groups + i;
            if (!g->count || !(changed & (1 << (i >> 1)))) continue;
            int v = scale(s->knobs[i >> 1], g->centre, g->lo, g->hi);
            if (i < 2) v = p->decay ? qv_decay[v] : 16*v;
            if (i == 2) left = v;
            if (i == 3) {
                int f = p->groups[2].centre;
                v = divide(left * g->centre + f/2, f);
                v = v < g->lo ? g->lo : v > g->hi ? g->hi : v;
            }
            for (int j = 0; j < g->count; ++j) {
                int k = p->edits[g->start + j];
                if (i < 2) s->code[k] = (s->code[k] & 0xf800ffffu) | ((unsigned)v << 16);
                else s->code[k] = (s->code[k] & 0xffff0000u) |
                                  ((p->code[k] + 42*(v - g->centre)) & 65535u);
            }
        }
    }
    if ((changed & 12) && m[0] == 1) {
        int sp = scale(s->knobs[2], m[6], 0, 98);
        int dp = scale(s->knobs[3], m[7], 0, 98);
        s->rate = qv_rate[sp];
        s->depth = qv_height[divide(dp, m[8])] * qv_scale[sp] >> 8;
        s->centre = m[9] < 0 ? m[10] : m[9] + s->depth;
    }
}

static inline void change(unsigned *code, int i, int address, int coef)
{
    code[i] = (code[i] & 0xf8070000u) | ((unsigned)coef << 19) | (address & 65535);
}

static inline int sweep(int phase, int depth, int curve)
{
    unsigned v = (unsigned)phase;
    if (curve) v = v*v >> 16;
    return ((65535u - v) * depth >> 8) & 65535;
}

static inline void taps(unsigned *code, int n, int f, int centre, int sign, int d)
{
    int a = centre + sign*(d >> 8);
    change(code, n, a, 255 - (d & 255));
    change(code, f, a + sign, d & 255);
}

static void tick(struct qv_voice *s)
{
    const int *m = bank[s->index].motion;
    struct qv_rotor *r = s->rotor;
    unsigned *c = s->code;
    s->fraction += m[2];
    s->wait = m[1] + (s->fraction >> 23);
    s->fraction &= 0x7fffff;
    if (m[0] == 1) {
        int phase = r->phase + (r->down ? -s->rate : s->rate);
        if (phase > 65535) {
            phase = phase == 65536 ? 65535 : 131072 - phase;
            r->down = 1;
            r->half ^= 1;
        } else if (phase < 0) {
            phase = -phase;
            r->down = 0;
        }
        r->phase = phase;
        int d = sweep(phase, s->depth, m[11]);
        for (int j = 12; j < 20; j += 4) {
            if (!m[j+3]) break;
            int sign = r->half ? -m[j+3] : m[j+3];
            int rev = sign == -2;
            taps(c, m[j+rev], m[j+1-rev], s->centre + m[j+2], sign < 0 ? -1 : 1, d);
        }
    } else if (m[0] == 2) {
        r->phase = (r->phase + m[4]) & 65535;
        int h = r->phase >> 8, l = r->phase & 255, h2 = h ^ 128;
        int k = ((h < 128 ? 255-h : h) << 1) & 255;
        change(c, 27, c[27] & 65535, qv_fade[k]);
        change(c, 28, c[28] & 65535, qv_fade[255-k]);
        c[20] = (c[20] & 0xffffff00u) | h;
        c[24] = (c[24] & 0xffffff00u) | h2;
        int h1p = ((h2+1) & 255) ^ 128;
        c[21] = (c[21] & 0xffff0000u) | (h1p == 255 ? 0x1900 : 0x1800) | h1p;
        c[25] = (c[25] & 0xffff0000u) | (0x1800 + h2 + 1);
        change(c, 22, c[22] & 65535, l);
        change(c, 26, c[26] & 65535, l);
    } else {
        for (int j = 0; j < 2; ++j, ++r) {
            int v = r->phase + (r->down ? -r->rate : r->rate);
            if (v > 65535) {
                r->down = 1;
                r->half ^= 1;
                v = 131071 - v;
            } else if (v < 0) {
                r->down = 0;
                r->side ^= 1;
                v = -1-v;
            }
            r->phase = v;
            int n = 11 + 8*j, g = 15 + 8*j;
            taps(c, n, n+1, 0x1900 + 512*j, r->half ? -1 : 1, sweep(v, r->depth, 1));
            int top = v >> 8, a = ((127-m[3]) & 255) + (r->half ? 0 : (255-top)/2);
            int b = (top * m[3] >> 8) * (r->side ? -1 : 1);
            change(c, g, c[g] & 65535, (a+b) & 255);
            change(c, g+2, c[g+2] & 65535, (a-b) & 255);
        }
    }
}

#ifdef __SELACHE__
/* Keep the model's accumulator across all 96 steps. MRF's high word is A,
 * its low word the fractional carry. The signed Q11 coefficient shifted
 * by 20 is a Q31 multiplier. Sign extension above MR1F is immaterial.
 * R8/R9 are B/M, R10 the ring index, R11 the input, R12 the saturation
 * bound. Save and restore DAG state used inside this statement. */
static inline void sample(struct qv_voice *s, int input)
{
    s->input = input;
    s->first = s->code[95];
    asm volatile(
        "R13 = I0; R14 = I1; "
        "I0 = %0; NOP; NOP; R0 = DM(199,I0); I1 = R0;"
        "R12 = 0x7fffff; R3 = NOT R12;"
        "R10 = DM(193,I0); R0 = DM(194,I0); R1 = DM(195,I0);"
        "R8 = DM(196,I0); R9 = DM(197,I0); R11 = DM(198,I0);"
        "R5 = M4; DM(198,I0) = R5; R1 = LSHIFT R1 BY 21; MR1F = R0; MR0F = R1;"
        "LCNTR = 96, DO qvend UNTIL LCE;"
        "R4 = DM(97,I0); R0 = DM(I0,M6);"
        "R5 = MR1F;"
        "R1 = R0 + R10; R1 = FEXT R1 BY 0:16; M4 = R1;"
        "R6 = FEXT R0 BY 16:11; R6 = LSHIFT R6 BY 20;"
        "BTST R0 BY 31; IF NOT SZ R6 = -R6;"
        "BTST R4 BY 3; IF SZ R0 = DM(M4,I1);"
        "R1 = MAX(R5,R3); R1 = MIN(R1,R12);"
        "IF NOT SZ R0 = PASS R1;"
        "IF SZ R1 = PASS R0; BTST R4 BY 6; IF NOT SZ R1 = PASS R11;"
        "BTST R4 BY 3; IF NOT SZ DM(M4,I1) = R1;"
        "BTST R4 BY 0; IF SZ MRF = 0;"
        "BTST R4 BY 1; IF NOT SZ MR1F = R8;"
        "BTST R4 BY 2; IF NOT SZ MR1F = R9;"
        "MRF = MRF + R0 * R6 (SSF);"
        "BTST R4 BY 4; IF NOT SZ R8 = PASS R1;"
        "BTST R4 BY 5; qvend: IF NOT SZ R9 = PASS R1;"
        "R0 = MR1F; R1 = MR0F; R1 = LSHIFT R1 BY -21;"
        "DM(98,I0) = R0; DM(99,I0) = R1;"
        "DM(100,I0) = R8; DM(101,I0) = R9;"
        "R0 = DM(102,I0); I0 = R13; I1 = R14; M4 = R0;"
        : : "r"(&s->first) : "r0","r1","r3","r4","r5","r6","r7","r8","r9","r10","r11",
                             "r12","r13","r14","memory");
    s->pointer = (s->pointer - 1) & 65535;
}
#else
/* Split the 56-bit model accumulator at the word boundary. Products have only
 * eleven fractional bits below it. A signed 13-bit high part and an unsigned
 * 11-bit low part avoid 64-bit helper calls and preserve the carry exactly. */
static inline void sample(struct qv_voice *s, int input)
{
    int a = s->a, frac = s->residual, b = s->b, m = s->m;
    for (int j = -1; j < 95; ++j) {
        unsigned cmd = s->code[j < 0 ? 95 : j];
        int op = cmd >> 27, addr = (cmd + s->pointer) & 65535;
        int k = (cmd >> 16) & 2047;
        if (op & 16) k = -k;
        int x, word, select = op & 3;
        if (op & 8) {
            x = a < -8388608 ? -8388608 : a > 8388607 ? 8388607 : a;
            word = j == 94 ? input : x;
            s->ring[addr] = word;
            if ((op & 4) && select == 1) select = 0;
        } else {
            x = word = s->ring[addr];
            if ((op & 4) && select) select = 1;
        }
        if (select != 1) {
            a = select == 2 ? b : select == 3 ? m : 0;
            frac = 0;
        }
        frac += (x & 2047) * k;
        a = (int)((unsigned)a + (unsigned)((x >> 11)*k + (frac >> 11)));
        frac &= 2047;
        if (op & 4) {
            if (op & 1) m = word;
            else b = word;
        }
    }
    s->a = a;
    s->residual = frac;
    s->b = b;
    s->m = m;
    s->pointer = (s->pointer - 1) & 65535;
}

#endif

static void start(struct qv_voice *s, int index)
{
    const struct program *p = bank + index;
    const int *m = p->motion;
    s->index = index;
    s->level = s->fraction = s->pointer = s->a = s->b = s->m = s->residual = 0;
    s->wait = m[1];
    for (int i = 0; i < 96; ++i) {
        s->code[i] = p->code[i];
        unsigned op = p->code[i] >> 27;
        int sel = op & 3;
        if ((op & 12) == 12 && sel == 1) sel = 0;
        if ((op & 12) == 4 && sel) sel = 1;
        s->flags[i == 95 ? 0 : i+1] = (sel ? 1u << (sel-1) : 0u) | (op & 8) |
            ((op & 4) ? (op & 1 ? 32 : 16) : 0) | (i == 94 ? 64 : 0);
    }
    for (int i = 0; i < 4; ++i) s->knobs[i] = -1;
    if (m[0] == 3) {
        for (int j = 0; j < 2; ++j) {
            const int *v = m + 4 + 6*j;
            struct qv_rotor *r = s->rotor + j;
            r->phase = v[0]; r->down = v[1]; r->half = v[2];
            r->side = v[3]; r->rate = v[4]; r->depth = v[5];
        }
    } else {
        s->rotor[0].phase = m[3];
        s->rotor[0].down = m[4];
        s->rotor[0].half = m[5];
    }
}

void fx_qverb_init(struct fx_qverb *state, const int32_t *params)
{
    struct qv_voice *s = &state->voice;
    s->ring = state->ring;
    (void)params;
    s->clear = QV_RING;
    s->level = 0;
}

static inline int quantize(float v)
{
    if (!(v == v)) return 0;
    if (v >= 1.0f) return 8388607;
    if (v <= -1.0f) return -8388608;
    return (int)(v * 8388608.0f);
}

static void process(float *bus, struct qv_voice *s, const int32_t *params)
{
    int target = pick(params[0]);
    int mix = params[5] < 0 ? 0 : params[5] > 32512 ? 32512 : params[5];
    float wet = (float)mix * (1.0f / 32512.0f);
    if (s->clear) {
        int end = s->clear;
        s->clear -= 4096;
        for (int k = s->clear; k < end; ++k) s->ring[k] = 0;
        if (!s->clear) {
            start(s, target);
            controls(s, params);
        }
        if (mix) for (int i = 0; i < 64; ++i) bus[i] *= 1.0f - wet;
        return;
    }
    int up = target == s->index;
    if (up) controls(s, params);
    for (int i = 0; i < 32; ++i) {
        if (bank[s->index].motion[0] && s->wait-- == 0) {
            tick(s);
            --s->wait;
        }
        int l = s->ring[(s->pointer + s->code[0]) & 65535];
        int r = s->ring[(s->pointer + s->code[95]) & 65535];
        sample(s, (quantize(bus[i]) + quantize(bus[32+i])) >> 1);
        s->level += up ? (s->level < 256) : -(s->level > 0);
        if (mix) {
            float gain = wet * ((float)s->level * (1.0f / 2147483648.0f));
            bus[i] = bus[i] * (1.0f-wet) + (float)l * gain;
            bus[32+i] = bus[32+i] * (1.0f-wet) + (float)r * gain;
        }
    }
    if (!up && !s->level) s->clear = QV_RING;
}

#ifdef __SELACHE__
_Static_assert(__builtin_offsetof(struct qv_voice, pointer) == 193*4, "pointer offset");
_Static_assert(__builtin_offsetof(struct qv_voice, ring) == 199*4, "ring offset");
static inline void voice_copy(struct qv_voice *out, const struct qv_voice *in)
{
    _Static_assert(sizeof(struct qv_voice) == 224*4, "adjust the voice copy");
    asm volatile("R0 = I0; R1 = I1; I0 = %0; I1 = %1; NOP; NOP;"
                 "LCNTR = 224, DO copy_end UNTIL LCE; R3 = DM(I1,M6);"
                 "copy_end: DM(I0,M6) = R3; I0 = R0; I1 = R1;"
                 : : "r"(out), "r"(in) : "r0","r1","r3","memory");
}
#endif

void fx_qverb(float *bus, struct fx_qverb *state, const int32_t *params)
{
#ifdef __SELACHE__
    struct qv_voice tmp;
    voice_copy(&tmp, &state->voice);
    process(bus, &tmp, params);
    voice_copy(&state->voice, &tmp);
#else
    process(bus, &state->voice, params);
#endif
}
