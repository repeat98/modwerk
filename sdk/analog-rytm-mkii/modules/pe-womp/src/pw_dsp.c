/* SPDX-License-Identifier: GPL-3.0-or-later */
/* PE WOMP's voice (pw_dsp.h). Everything is 32-bit fixed point: the core has no FPU and the module links no libgcc,
 * so no 64-bit products, no float and no pow at run time; the curves are tables (tools/gen_tables.py).
 *
 * Once a hit: each mode's pitch (the note and TUN, in octaves), its fall (DEC for the body, the tick's own) and its
 * start (its table level and velocity; the tick's with ATK).
 * Once a block: the body waits out DLY after the attack, then is struck; while its bump falls or its pitch bends,
 * its rotations again at the new pitch; the tick's while it falls to its pitch.
 * Per sample: up to ten rotations, x' = rc x - rs y, y' = rs x + rc y, and the strike noise for its first 30 ms. */
#include "pw_dsp.h"
#include "pw_tables.h"
#include "modwerk/dsp.h"

_Static_assert(PW_BODY == PW_BODY_MODES, "pw_dsp.h against pw_tables.h");

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define Q30(x) ((int32_t)((x) * 1073741824.0))
#define Q24(x) ((int32_t)((x) * 16777216.0))

#define TICK PW_BODY_MODES          /* the tick's mode */
#define MODE_MAX Q31(0.3)           /* a mode's state is held under this, however fast the hits come */
#define MODE_END (1 << 14)          /* -102 dB of full scale */
#define ATT_END (1 << 8)            /* a bump under 1/65536 octave */
#define KNEE Q31(0.2)               /* the soft knee, at a quarter scale: 0.8 of full scale */
#define KNEE_K Q31(0.05)
#define WAIT_MARK (1 << 14)         /* the base's quiet line (voice.c QUIET): a sample this loud keeps a hit on */

static inline int32_t knob_q31(int k)
{
    return k >= 127 ? MW_QMAX : k * 16909320;      /* 0..127 to 0..1 */
}

int32_t pw_exp2_neg(int32_t oct)
{
    if (oct <= 0)
        return MW_QMAX;
    int n = oct >> 24;
    if (n >= 31)
        return 0;
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);    /* the fraction, Q31 */
    int32_t p = PW_EXP2_C4 + qmul(f, PW_EXP2_C5);
    p = PW_EXP2_C3 + qmul(f, p);
    p = PW_EXP2_C2 + qmul(f, p);
    p = PW_EXP2_C1 + qmul(f, p);
    uint32_t y = (uint32_t)((1 << 30) + qmul(f, p)) << 1;    /* 2^-f in [1/2, 1], Q31 */
    y >>= n;
    return y > (uint32_t)MW_QMAX ? MW_QMAX : (int32_t)y;
}

int32_t pw_pow2mul(int32_t v, int32_t oct)
{
    int n = (oct >> 24) + 1;                        /* 2^oct = 2^n x 2^-(n - oct), n - oct in (0, 1] */
    int32_t m = pw_exp2_neg((int32_t)((uint32_t)n << 24) - oct);
    int32_t p = qmul(v, m);
    if (n <= 0)
        return n <= -31 ? 0 : p >> -n;
    if (n >= 31 || p > (PW_INC_MAX >> n))
        return -1;
    return p << n;
}

int32_t pw_sin(uint32_t ph)
{
    uint32_t q = ph & 0x3fffffffu;
    if (ph & 0x40000000u)
        q = 0x40000000u - q;                        /* the second and fourth quarters mirror the first */
    const int32_t *e = &pw_qsin[q >> 22];
    int32_t v = e[0] + qmul(e[1] - e[0], (int32_t)((q & 0x3fffffu) << 9));
    return ph & 0x80000000u ? -v : v;
}

/* A rotation by a phase step, with the fall r: one Newton step brings the table's cos and sin to unit length. */
static void rotation(int32_t inc, int32_t r, int32_t *rc, int32_t *rs)
{
    int32_t c = pw_sin((uint32_t)inc + 0x40000000u), s = pw_sin((uint32_t)inc);
    int32_t m = qsum2(c >> 1, c >> 1, s >> 1, s >> 1);         /* (c^2 + s^2) / 4 */
    int32_t k = Q30(1.5) - m;                                   /* (3 - c^2 - s^2) / 2, Q30 */
    int32_t kr = qmul(k, r);
    *rc = qmul(c, kr) * 2;
    *rs = qmul(s, kr) * 2;
}

/* num / den in Q31 for 0 <= num <= den, by long division. */
static int32_t frac_q31(uint32_t num, uint32_t den)
{
    uint32_t d = 0;
    for (int i = 0; i < 31; i++) {
        num <<= 1;
        d <<= 1;
        if (num >= den) {
            num -= den;
            d |= 1;
        }
    }
    return (int32_t)d;
}

static inline int32_t hold(int32_t v)
{
    return v > MODE_MAX ? MODE_MAX : v < -MODE_MAX ? -MODE_MAX : v;
}

/* e^-t for a small t >= 0 (nepers a sample), Q31. */
static inline int32_t fall(int32_t t)
{
    int32_t t2 = qmul(t, t);
    return MW_QMAX - t + (t2 >> 1) - qmul(t2, t) / 6;
}

/* The body is struck: its modes take their start, its bump and bend begin. */
static void strike_body(struct pw_voice *s)
{
    for (int i = 0; i < PW_BODY; i++) {
        if (!s->inc[i])
            continue;
        s->x[i] = hold(sadd(s->x[i], s->pend[i]));
        s->pend[i] = 0;
    }
    s->batt = s->att0;
    s->bend = 0;
    s->bup = s->dep ? s->brise : 0;
    s->bdown = s->dep ? (uint16_t)(4 * s->brise) : 0;
    s->restart = 1;                                             /* the next block turns the body's rotations */
}

void pw_hit(struct pw_voice *s, const struct pw_knobs *k)
{
    int32_t vel = knob_q31(k->velocity);
    int32_t tun = (int32_t)((uint32_t)(k->tun - 64) << 18);    /* (TUN - 64) / 64 octave */
    int32_t base = qmul(PW_INC0, k->ratio);                     /* ratio is Q28: INC0 x ratio / 8 */
    int32_t atk = qmul(pw_atk_g[k->atk], vel);

    /* The hit stretches the skin: the body's pitch starts sharp and settles when DLY has passed; DEP scales its bend
     * from there, up then down, over GLT's time. */
    s->att0 = qmul(qmul(vel, vel), PW_ATT_K);
    s->dep = knob_q31(k->dep);
    s->bstep = qmul(pw_bend_step[k->glt], s->dep);
    s->bdstep = qmul(pw_bend_dstep[k->glt], s->dep);
    s->brise = (uint16_t)pw_bend_blocks[k->glt];
    s->bwait = (uint16_t)pw_delay_blocks[k->dly];

    for (int i = 0; i < PW_BODY; i++) {
        int32_t a = qmul(pw_mode_a[i], vel);
        int32_t inc = pw_pow2mul(base, tun + pw_mode_oct[i] + Q24(3.0));
        if (inc < 0 || pw_pow2mul(inc, Q24(1.1)) < 0) {        /* above 0.45 fs, even at the bend's top */
            s->inc[i] = 0;
            s->x[i] = s->y[i] = s->rc[i] = s->rs[i] = s->pend[i] = 0;
            continue;
        }
        s->inc[i] = inc;
        s->r[i] = fall(pw_mode_damp[i] + (qmul(pw_inv_t60[k->dec], pw_mode_fac[i]) << 4));
        s->pend[i] = a;                                         /* struck when DLY has passed */
        s->x[i] = hold(s->x[i]);
        s->y[i] = hold(s->y[i]);
        rotation(pw_pow2mul(inc, s->batt + s->bend), s->r[i], &s->rc[i], &s->rs[i]);
    }
    if (!s->bwait)
        strike_body(s);

    /* The tick: an octave above its pitch, falling to it; struck at once with ATK. */
    if (atk) {
        int32_t inc = pw_pow2mul(base, tun + pw_tick_oct[k->snp] + Q24(3.0));
        if (inc >= 0 && pw_pow2mul(inc, PW_TICK_DROP) >= 0) {
            s->inc[TICK] = inc;
            s->r[TICK] = PW_TICK_R;
            s->tdrop = PW_TICK_DROP;
            s->x[TICK] = hold(sadd(s->x[TICK], qmul(PW_TICK_G, atk)));
            s->y[TICK] = hold(s->y[TICK]);
            rotation(pw_pow2mul(inc, s->tdrop), s->r[TICK], &s->rc[TICK], &s->rs[TICK]);
        }
    }

    /* The strike noise: its lows always, a thud; a band above 300 Hz with ATK, its top set by SNP. */
    s->nthg = qmul(PW_THUD_G, vel);
    s->nng = qmul(PW_NOISE_G, atk);
    s->nsa = pw_snap_a[k->snp];
    s->nenv = MW_QMAX;
    s->nthud = s->nsnap = s->nhp = 0;
    s->seed = 1;
    s->nleft = PW_NOISE_LEN;
    s->live = 1;
}

void pw_render(struct pw_voice *s, int32_t *__restrict out)
{
    if (!s->live) {
        for (int n = 0; n < PW_FRAMES; n++)
            out[n] = 0;
        return;
    }
    /* The tick falls to its pitch a block at a time. */
    if (s->tdrop) {
        s->tdrop = qmul(s->tdrop, PW_TICK_DEC32);
        if (s->tdrop < ATT_END)
            s->tdrop = 0;
        if (s->inc[TICK])
            rotation(pw_pow2mul(s->inc[TICK], s->tdrop), s->r[TICK], &s->rc[TICK], &s->rs[TICK]);
    }
    /* Once the body is struck its bump falls and its bend steps a block at a time; its rotations follow both, every
     * other block (2 ms, under a step anyone hears), and at the strike and the bend's end so they land exact. */
    if (!s->bwait && (s->restart || s->batt || s->bup || s->bdown)) {
        int first = s->restart;
        s->restart = 0;
        if (s->batt) {
            s->batt = qmul(s->batt, PW_ATT_DEC32);
            if (s->batt < ATT_END)
                s->batt = 0;
        }
        if (s->bup) {
            s->bend += s->bstep;
            s->bup--;
        } else if (s->bdown) {
            s->bend -= s->bdstep;
            s->bdown--;
        }
        int last = !s->batt && !s->bup && !s->bdown;
        if (first)
            s->bodd = 0;
        if (first || last || (s->bodd ^= 1)) {
            int32_t now = s->batt + s->bend;
            for (int i = 0; i < PW_BODY; i++)
                if (s->inc[i])
                    rotation(pw_pow2mul(s->inc[i], now), s->r[i], &s->rc[i], &s->rs[i]);
        }
    }

    for (int n = 0; n < PW_FRAMES; n++)
        out[n] = 0;

    /* The strike noise, at half scale through its lowpasses; everything here at a quarter scale, as the modes. */
    if (s->nleft) {
        uint32_t seed = s->seed;
        int32_t env = s->nenv, th = s->nthud, sn = s->nsnap, hp = s->nhp, a = s->nsa;
        for (int n = 0; n < PW_FRAMES && s->nleft; n++, s->nleft--) {
            seed = seed * 1664525u + 1013904223u;
            int32_t nz = qmul((int32_t)seed, env) >> 1;
            env = qmul(env, PW_NOISE_DEC);
            th += qmul(PW_THUD_A, nz - th);
            sn += qmul(a, nz - sn);
            hp += qmul(PW_HP_A, nz - hp);
            out[n] = qsum2(th, s->nthg, sn - hp, s->nng);
        }
        s->seed = seed;
        s->nenv = env;
        s->nthud = th;
        s->nsnap = sn;
        s->nhp = hp;
    }

    /* The modes, summed at a quarter scale. A body mode waiting for its strike is kept, however quiet, but while
     * nothing of the last hit rings in it (under -102 dB) it is not turned: it starts from its strike. */
    for (int i = 0; i < PW_MODES; i++) {
        if (!s->inc[i])
            continue;
        if (i < PW_BODY && s->pend[i] && (uint32_t)(s->x[i] + MODE_END) <= 2u * MODE_END
            && (uint32_t)(s->y[i] + MODE_END) <= 2u * MODE_END) {
            s->x[i] = s->y[i] = 0;
            continue;
        }
        int32_t x = s->x[i], y = s->y[i], rc = s->rc[i], rs = s->rs[i], nrs = -rs;
        for (int n = 0; n < PW_FRAMES; n++) {
            int32_t nx = qsum2(rc, x, nrs, y);
            y = qsum2(rs, x, rc, y);
            x = nx;
            out[n] += y >> 2;
        }
        s->x[i] = x;
        s->y[i] = y;
        if ((uint32_t)(x + MODE_END) <= 2u * MODE_END && (uint32_t)(y + MODE_END) <= 2u * MODE_END
            && !(i < PW_BODY && s->pend[i]))
            s->inc[i] = 0;                          /* below -102 dB: the mode has died, skip it from now */
    }
    /* Above 0.8 of full scale a soft knee bends the peaks under full scale; the rest passes untouched. */
    for (int n = 0; n < PW_FRAMES; n++) {
        int32_t v = out[n], a = v < 0 ? -v : v;
        if (a > KNEE) {
            int32_t d = a - KNEE;
            a = KNEE + qmul(KNEE_K, frac_q31((uint32_t)d, (uint32_t)(KNEE_K + d)));
            v = v < 0 ? -a : a;
        }
        out[n] = sshl(v, 2);
    }
    /* While the body waits, one sample a block at -102 dB keeps the hit alive: the base ends a hit after 43 ms
     * under that (modwerk/voice.h), and a short attack and a long DLY leave more silence than that before it. */
    if (s->bwait) {
        if ((uint32_t)(out[0] + (WAIT_MARK - 1)) <= 2u * (WAIT_MARK - 1))
            out[0] = (s->bwait & 1) ? WAIT_MARK : -WAIT_MARK;
        if (!--s->bwait)
            strike_body(s);                         /* DLY has passed: the body sounds from the next block */
    }
}
