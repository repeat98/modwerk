/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY KEYS voice (sk_dsp.h). Everything is 32-bit fixed point: the core has no
 * FPU and the module links no libgcc, so no 64-bit products, no float and no
 * pow at run time.
 *
 * Waveform, 2^x, LFO rate/depth and BLEP are copied from SY MONO / SY RAVE
 * (not linked). Three independently tuned phases mix into one stream for the
 * track's analogue filter and AMP. A sine sub sits an octave below the lowest
 * POLY note or the MODE root. RING modes are an experimental bipolar qmul of
 * squares, not an analogue ring circuit.
 *
 * Per block: footage, DET, PINT and SUB are smoothed; one triangle pitch LFO
 * steps; POLY portamento slews each oscillator; MODE chords slew a shared base.
 * HELD(track, pitch), stock's held-note count at HELD_COUNT_AT (build.json, per
 * release), is read-only, at most three cells a
 * render, keyed by the original MIDI note captured at the hit. */
#include "sk_dsp.h"
#include "modwerk/dsp.h"

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define HALF (1 << 30)
#define SMOOTH 3
#define INC_C4 23409859
#define INC_MAX 0x40000000u
#define LFO_INC_MIN 286331
#define LFO_SPAN 1087047
#define OCT (1 << 24)
#define SEMI_Q24 1398101            /* 2^24 / 12 */
#define PW 0x80000000u              /* 50 % square */
#define SQ_LEVEL Q31(0.58)

static const int8_t footage_oct[SK_OCTS] = { -2, -1, 0, 1, 2, 3 };
static const int8_t mode_iv[SK_MODES][SK_OSC] = {
    { 0, -1, -1 },                  /* POLY with HELD zero: one note */
    { 0, 0, 0 },                    /* UNISON */
    { 0, 0, 12 },                   /* OCTAVE */
    { 0, 0, 7 },                    /* FIFTH */
    { 0, 0, 0 },                    /* UNI RING: three squares at the root */
    { 0, -1, -1 },                  /* POLY RING with HELD zero: one note */
};
static const int8_t det_sgn[SK_OSC] = { 0, -1, 1 };

/* 16-point full-period sine + wrap. mw_wave(..., 4, ph, 16) is ~Q31. */
static const int16_t sk_sin16[17] = {
    0, 12540, 23170, 30274, 32767, 30274, 23170, 12540,
    0, -12540, -23170, -30274, -32767, -30274, -23170, -12540,
    0
};

#ifdef MW_DSP_HOST
int32_t sk_held[12 * 128];
int sk_held_reads;

void sk_held_clear(void)
{
    int i;
    for (i = 0; i < 12 * 128; i++)
        sk_held[i] = 0;
    sk_held_reads = 0;
}

void sk_held_set(int track, int pitch, int32_t n)
{
    if (track < 0 || track > 11 || pitch < 0 || pitch > 127)
        return;
    sk_held[track * 128 + pitch] = n;
}
#endif

static int32_t held_of(int track, int pitch)
{
#ifdef MW_DSP_HOST
    sk_held_reads++;
    if (track < 0 || track > 11 || pitch < 0 || pitch > 127)
        return 0;
    return sk_held[track * 128 + pitch];
#else
#ifndef HELD_COUNT_AT
#error "HELD_COUNT_AT: stock's held-note table, set per OS release in build.json"
#endif
    if (track < 0 || track > 11 || pitch < 0 || pitch > 127)
        return 0;
    return *(volatile int32_t *)(HELD_COUNT_AT + 4u * (uint32_t)(track * 128 + pitch));
#endif
}

int sk_zone(int knob, int n)
{
    int z = (int)((unsigned)knob * (unsigned)n >> 7);
    return z >= n ? n - 1 : z;
}

int sk_type_of(int type)
{
    return (unsigned)type < SK_TYPES ? type : 0;
}

int sk_mode_poly(int mode)
{
    return mode == SK_POLY || mode == SK_POLY_RING;
}

int sk_mode_ring(int mode)
{
    return mode == SK_UNI_RING || mode == SK_POLY_RING;
}

int32_t sk_exp2_q30(int32_t oct, int *shift)
{
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);
    int32_t p = Q31(0.34651605910829597) + qmul(f, Q31(0.12068988499443187) + qmul(f, Q31(0.026016183422094347)
                + qmul(f, Q31(0.006777872475177804))));
    *shift = oct >> 24;
    return HALF + qmul(f, p);
}

static uint32_t shift_inc(uint32_t x, int e)
{
    if (e >= 0) {
        if (e > 30 || x > (INC_MAX >> e))
            return INC_MAX;
        return x << e;
    }
    return e < -31 ? 0 : x >> -e;
}

uint32_t sk_osc_inc(int32_t ratio, int32_t oct)
{
    int e;
    int32_t m = sk_exp2_q30(oct, &e);
    int32_t x = sshl(qmul(INC_C4, ratio), 3);
    x = sshl(qmul(x, m), 1);
    uint32_t inc = shift_inc((uint32_t)x, e);
    return inc ? inc : 1;
}

uint32_t sk_lfo_inc(int knob)
{
    int e;
    int32_t m = sk_exp2_q30(knob * LFO_SPAN, &e);
    return (uint32_t)sshl(qmul(LFO_INC_MIN, m), 1) << e;
}

int32_t sk_tri(uint32_t ph)
{
    uint32_t v = ph & 0x80000000u ? ~ph : ph;
    return (int32_t)((v << 1) ^ 0x80000000u);
}

int32_t sk_depth(int knob)
{
    return knob * knob * 3121;
}

int32_t sk_sub_amt(int knob)
{
    return knob >= 127 ? MW_QMAX : knob * 16909320;
}

int32_t sk_footage(int oct_zone)
{
    int z = oct_zone < SK_OCTS ? oct_zone : 2;
    return footage_oct[z] * OCT;
}

int32_t sk_midi_oct(int midi)
{
    return (midi - 60) * SEMI_Q24;
}

int sk_osc_midi(const struct sk_voice *s, int i)
{
    return i >= 0 && i < SK_OSC ? s->osc[i].midi : -1;
}

uint32_t sk_osc_inc_now(const struct sk_voice *s, int i)
{
    return i >= 0 && i < SK_OSC ? s->osc[i].inc : 0;
}

int32_t sk_osc_gain(const struct sk_voice *s, int i)
{
    return i >= 0 && i < SK_OSC ? s->osc[i].gain : 0;
}

uint32_t sk_sub_inc_now(const struct sk_voice *s)
{
    return s ? s->sub_inc : 0;
}

int32_t sk_sub_gain(const struct sk_voice *s)
{
    return s ? s->sub_gain : 0;
}

int sk_sub_midi(const struct sk_voice *s)
{
    return s ? s->sub_midi : -1;
}

static int32_t sk_sine(uint32_t ph)
{
    return mw_wave(sk_sin16, 4, ph, 16);
}

static void lfo_sync(struct sk_voice *s)
{
    s->lfo = 0x40000000u;
}

static int32_t det_of(int det, int i)
{
    return det_sgn[i] * det * 11008;    /* ±1 semitone at 127 */
}

static int32_t port_slew(int32_t cur, int32_t target, int port)
{
    int n;
    if (port <= 0)
        return target;
    n = 1 + (int)port * port / 11;      /* ~1 s at 127 */
    return cur + (target - cur) / n;
}

static inline int32_t blep(uint32_t t, uint32_t r)
{
    int32_t u = (int32_t)(~(t * r) >> 1);
    return qmul(u, u) >> 1;
}

static void steal_push(struct sk_voice *s, int midi)
{
    int i;
    if (midi < 0)
        return;
    for (i = 0; i < s->nstolen; i++)
        if (s->stolen[i] == midi)
            return;
    if (s->nstolen == SK_STOLEN) {
        for (i = 0; i < SK_STOLEN - 1; i++)
            s->stolen[i] = s->stolen[i + 1];
        s->nstolen = SK_STOLEN - 1;
    }
    s->stolen[s->nstolen++] = (int16_t)midi;
}

static void steal_drop_at(struct sk_voice *s, int i)
{
    int j;
    for (j = i; j < s->nstolen - 1; j++)
        s->stolen[j] = s->stolen[j + 1];
    if (s->nstolen)
        s->nstolen--;
}

static int find_midi(const struct sk_voice *s, int midi)
{
    int i;
    for (i = 0; i < SK_OSC; i++)
        if (s->osc[i].midi == midi)
            return i;
    return -1;
}

static int find_free(const struct sk_voice *s)
{
    int i, oldest = -1;
    for (i = 0; i < SK_OSC; i++) {
        if (s->osc[i].midi < 0)
            return i;
        if (s->osc[i].gain == 0 && (oldest < 0 || s->osc[i].age < s->osc[oldest].age))
            oldest = i;
    }
    if (oldest >= 0)
        return oldest;
    oldest = 0;
    for (i = 1; i < SK_OSC; i++)
        if (s->osc[i].age < s->osc[oldest].age)
            oldest = i;
    return oldest;
}

static void assign_osc(struct sk_voice *s, int i, int midi)
{
    s->osc[i].midi = (int16_t)midi;
    s->osc[i].age = s->next_age++;
}

static void clear_alloc(struct sk_voice *s)
{
    int i;
    s->nstolen = 0;
    s->saw_held = 0;
    s->frozen = 0;
    for (i = 0; i < SK_OSC; i++)
        s->osc[i].midi = -1;
}

void sk_init(struct sk_voice *s)
{
    int i;
    for (i = 0; i < SK_OSC; i++) {
        s->osc[i].phase = (uint32_t)i * 0x9e3779b9u;
        s->osc[i].inc = INC_C4;
        s->osc[i].pitch = 0;
        s->osc[i].gain = 0;
        s->osc[i].midi = -1;
        s->osc[i].age = 0;
    }
    s->lfo = 0x40000000u;
    s->sub_phase = 0;
    s->sub_inc = INC_C4 >> 1;
    s->depth = s->base_pitch = s->sub_pitch = s->sub_gain = 0;
    s->sub_midi = -1;
    s->nstolen = 0;
    s->next_age = 1;
    s->saw_held = 0;
    s->frozen = 0;
    s->square = 0;
    s->ready = 1;
}

void sk_release(struct sk_voice *s)
{
    clear_alloc(s);
    s->sub_gain = 0;
    s->sub_midi = -1;
}

int sk_hit(struct sk_voice *s, const struct sk_knobs *k)
{
    int mode = sk_zone(k->mode, SK_MODES);
    int type = sk_type_of(k->type);
    int midi = k->midi, i, slot, stolen = 0;

    if (!s->ready)
        sk_init(s);
    s->frozen = 0;
    s->saw_held = 0;
    if (midi < 0)
        midi = 0;
    if (midi > 127)
        midi = 127;

    if (!sk_mode_poly(mode)) {
        clear_alloc(s);
        if (type)
            lfo_sync(s);
        return 1;
    }

    i = find_midi(s, midi);
    if (i >= 0) {
        assign_osc(s, i, midi);
        if (type)
            lfo_sync(s);
        return 1;
    }
    slot = find_free(s);
    if (s->osc[slot].midi >= 0 && s->osc[slot].gain)
        stolen = s->osc[slot].midi;
    if (stolen)
        steal_push(s, stolen);
    assign_osc(s, slot, midi);
    if (type)
        lfo_sync(s);
    return 1;
}

/* One oscillator's block, added to dst. Away from its edges a saw is a line and a square a
 * level, so a sample costs one add and one test; only the samples within an increment of an
 * edge take the BLEP correction (two or so a cycle). The gain is worked in only while it
 * moves: a block that starts and ends fully open skips it. Returns the phase. */
static uint32_t osc_block(int32_t *dst, uint32_t p, uint32_t inc, uint32_t r, int square, int down, int32_t g, int32_t dg)
{
    uint32_t two = inc << 1;            /* INC_MAX is 2^30: no wrap */
    int32_t level = qmul(HALF, SQ_LEVEL);
    int open = g == MW_QMAX && !dg, j;

    if (open && !square && down == 2) {     /* a held saw, what most blocks are */
        int32_t *end = dst + SK_FRAMES;
        p += inc;
        while (dst < end) {
            if (p + inc < two) {
                int32_t x = ((int32_t)(p ^ 0x80000000u) >> 1) + (p < inc ? blep(p, r) : -blep(0u - p, r));
                *dst++ += x >> 2;
                p += inc;
            } else {
                do {
                    *dst++ += (int32_t)(p ^ 0x80000000u) >> 3;
                    p += inc;
                } while (dst < end && p + inc >= two);
            }
        }
        return p - inc;
    }

    for (j = 0; j < SK_FRAMES; j++) {
        int32_t x;
        p += inc;
        if (square) {
            x = p < PW ? -level : level;
            if (p + inc < two) {        /* the rise at 0 */
                int32_t b = p < inc ? blep(p, r) : -blep(0u - p, r);
                x += qmul(b, SQ_LEVEL);
            } else if (p - PW + inc < two) {    /* the fall at half a cycle */
                uint32_t q = p - PW;
                int32_t b = q < inc ? -blep(q, r) : blep(0u - q, r);
                x += qmul(b, SQ_LEVEL);
            }
        } else {
            x = (int32_t)(p ^ 0x80000000u) >> 1;
            if (p + inc < two)
                x += p < inc ? blep(p, r) : -blep(0u - p, r);
        }
        if (!open) {
            g += dg;
            x = qmul(x, g);
        }
        dst[j] += x >> down;
    }
    return p;
}

void sk_render(struct sk_voice *s, const struct sk_knobs *k, int32_t *out)
{
    int mode = sk_zone(k->mode, SK_MODES);
    int oct = sk_zone(k->oct, SK_OCTS);
    int poly = sk_mode_poly(mode);
    int square = sk_mode_ring(mode);
    int32_t footage = sk_footage(oct);
    int32_t lfo = 0;
    int32_t td = sk_depth(k->pint), ts = sk_sub_amt(k->sub);
    int reads = 0, any_held = 0, i, j;
    int32_t h[SK_OSC];
    int32_t to_gain[SK_OSC], g0[SK_OSC], dg[SK_OSC];
    uint32_t inc[SK_OSC], r[SK_OSC];
    int32_t target[SK_OSC];
    uint8_t on[SK_OSC];
    int use_alloc, lowest;
    int32_t sub_to, sub_g0, sub_dg;
    uint32_t sub_ph, sub_inc;
    int sub_on, sub_rise, n;

    (void)k->ratio;
    s->square = (uint8_t)square;
    s->depth += (td - s->depth) >> SMOOTH;
    s->lfo += sk_lfo_inc(k->rate);
    if (k->pint)
        lfo = qmul(sk_tri(s->lfo), s->depth);

    for (i = 0; i < SK_OSC; i++)
        h[i] = -2;
    if (poly && !s->frozen) {
        for (i = 0; i < SK_OSC && reads < 3; i++) {
            if (s->osc[i].midi < 0)
                continue;
            h[i] = held_of(k->track, s->osc[i].midi);
            reads++;
            if (h[i] > 0)
                any_held = 1;
        }
        if (any_held)
            s->saw_held = 1;
    }

    use_alloc = poly && s->saw_held && any_held && !s->frozen;
    if (poly && s->saw_held && !any_held && !s->frozen) {
        s->frozen = 1;
        s->nstolen = 0;
    }

    if (use_alloc) {
        for (i = 0; i < SK_OSC; i++) {
            if (s->osc[i].midi < 0) {
                to_gain[i] = 0;
                continue;
            }
            if (h[i] == 0)
                to_gain[i] = 0;
            else
                to_gain[i] = MW_QMAX;
        }
        for (j = 0; j < s->nstolen && reads < 3; ) {
            int32_t hv = held_of(k->track, s->stolen[j]);
            int slot;
            reads++;
            if (hv <= 0) {
                steal_drop_at(s, j);
                continue;
            }
            slot = -1;
            for (i = 0; i < SK_OSC; i++)
                if (s->osc[i].midi < 0 || (to_gain[i] == 0 && s->osc[i].gain == 0)) {
                    slot = i;
                    break;
                }
            if (slot < 0) {
                j++;
                continue;
            }
            assign_osc(s, slot, s->stolen[j]);
            to_gain[slot] = MW_QMAX;
            steal_drop_at(s, j);
        }
        for (i = 0; i < SK_OSC; i++) {
            if (s->osc[i].midi < 0) {
                target[i] = s->osc[i].pitch;
                continue;
            }
            target[i] = sk_midi_oct(s->osc[i].midi) + footage;
            s->osc[i].pitch = port_slew(s->osc[i].pitch, target[i], k->port);
        }
    } else if (s->frozen && poly) {
        for (i = 0; i < SK_OSC; i++)
            to_gain[i] = s->osc[i].gain ? MW_QMAX : 0;
    } else {
        int32_t note = sk_midi_oct(k->midi) + footage;
        s->base_pitch = port_slew(s->base_pitch, note, k->port);
        for (i = 0; i < SK_OSC; i++) {
            int iv = mode_iv[mode][i];
            if (iv < 0) {
                to_gain[i] = 0;
                target[i] = s->base_pitch;
            } else {
                to_gain[i] = MW_QMAX;
                target[i] = s->base_pitch + iv * SEMI_Q24;
            }
            s->osc[i].pitch = target[i];
        }
    }

    lowest = -1;
    for (i = 0; i < SK_OSC; i++) {
        int32_t octp = s->osc[i].pitch + det_of(k->det, i) + lfo;
        int32_t ratio = 1 << 28;
        g0[i] = s->osc[i].gain;
        dg[i] = (to_gain[i] >> 5) - (g0[i] >> 5);
        on[i] = (uint8_t)(g0[i] || to_gain[i]);
        s->osc[i].gain = to_gain[i];
        inc[i] = sk_osc_inc(ratio, octp);
        r[i] = on[i] ? 0xffffffffu / inc[i] : 0;
        s->osc[i].inc = inc[i];
        if (!use_alloc && !s->frozen && to_gain[i] == 0 && g0[i] == 0)
            s->osc[i].midi = -1;
        if (use_alloc && to_gain[i] == 0 && g0[i] == 0)
            s->osc[i].midi = -1;
        if (use_alloc && to_gain[i] && s->osc[i].midi >= 0 && (lowest < 0 || s->osc[i].midi < s->osc[lowest].midi))
            lowest = i;
    }

    /* The sub doubles one note and glides with it, always an octave below: the lowest held
     * note's oscillator, or the note itself when nothing is held (the sequencer, and the
     * chord modes). Frozen, or between notes, it keeps the pitch it had, as the saws do. */
    if (lowest >= 0) {
        s->sub_midi = s->osc[lowest].midi;
        s->sub_pitch = s->osc[lowest].pitch - OCT;
    } else if (!use_alloc && !(s->frozen && poly)) {
        s->sub_midi = (int16_t)k->midi;
        s->sub_pitch = s->base_pitch - OCT;
    }

    sub_to = k->sub && s->sub_midi >= 0 ? ts : 0;
    sub_rise = (s->sub_gain == 0 && sub_to);
    if (sub_rise)
        s->sub_phase = 0;
    sub_g0 = s->sub_gain;
    sub_dg = (sub_to >> 5) - (sub_g0 >> 5);
    s->sub_gain = sub_to;
    if (sub_to) {
        sub_inc = sk_osc_inc(1 << 28, s->sub_pitch + lfo);
        s->sub_inc = sub_inc;
    } else {
        sub_inc = s->sub_inc ? s->sub_inc : 1;
    }
    sub_ph = s->sub_phase;
    sub_on = (int)(sub_g0 || sub_to);

    for (i = 0, n = 0; i < SK_OSC; i++)
        n += on[i];
    for (j = 0; j < SK_FRAMES; j++)
        out[j] = 0;
    if (square && n >= 2) {
        static int32_t ring[2][SK_FRAMES];      /* one voice renders at a time; not on the stack */
        for (j = 0; j < SK_FRAMES; j++)
            ring[0][j] = ring[1][j] = 0;
        for (i = 0, n = 0; i < SK_OSC; i++)
            if (on[i]) {
                s->osc[i].phase = osc_block(n < 2 ? ring[n] : out, s->osc[i].phase, inc[i], r[i], 1, n < 2 ? 0 : 2, g0[i], dg[i]);
                n++;
            }
        for (j = 0; j < SK_FRAMES; j++)
            out[j] += qmul(ring[0][j], ring[1][j]);
    } else {
        for (i = 0; i < SK_OSC; i++)
            if (on[i])
                s->osc[i].phase = osc_block(out, s->osc[i].phase, inc[i], r[i], square, 2, g0[i], dg[i]);
    }
    if (sub_on)
        for (j = 0; j < SK_FRAMES; j++) {
            sub_g0 += sub_dg;
            sub_ph += sub_inc;
            out[j] += qmul(sk_sine(sub_ph), sub_g0) >> 3;
        }
    s->sub_phase = sub_ph;
}
