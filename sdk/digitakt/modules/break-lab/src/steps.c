/* SPDX-License-Identifier: GPL-3.0-or-later */
/* BREAK_LAB: the FX steps and the random numbers (see steps.h). The same rules as MIDI FX's FX steps,
 * kept in this module so it works on its own. */
#include "steps.h"

blab_u32 blab_rand(blab_u32 *state)
{
    blab_u32 x = *state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    return *state = x;
}

void blab_seed(blab_u32 *state, blab_u32 seed)
{
    *state = seed ? seed : 0x9e3779b9u;
}

const char *const blab_row_name[BLAB_ROW_MODES] = { "MAN", "PRB", "EUC", "RND", "LINK" };

void blab_row_init(blab_row *r)
{
    r->mode = BLAB_ROW_MAN;
    r->prb = 50;
    r->euc = 3;
    r->rot = 0;
    r->rnd = 3;
    r->filt = BLAB_FILT_ALL;
}

unsigned int blab_row_allowed(const blab_row *r, unsigned int on, unsigned int trigs, int n)
{
    unsigned int all = n >= 32 ? 0xffffffffu : (1u << n) - 1;
    on &= all;
    switch (r->filt) {
    case BLAB_FILT_TRIG: return on & trigs;
    case BLAB_FILT_ODD: return on & 0x55555555u;     /* steps 1, 3, 5 ... */
    case BLAB_FILT_EVEN: return on & 0xaaaaaaaau;
    }
    return on;
}

static int bits_in(unsigned int v)
{
    int n = 0;
    for (; v; v &= v - 1)
        n++;
    return n;
}

unsigned int blab_row_gate(const blab_row *r, unsigned int on, unsigned int trigs, int n, blab_u32 *rng)
{
    unsigned int ok = blab_row_allowed(r, on, trigs, n), out = 0;
    int i, k;
    switch (r->mode) {
    case BLAB_ROW_PRB:
        for (i = 0; i < n; i++)
            if (((ok >> i) & 1) && (int)(blab_rand(rng) % 100) < r->prb)
                out |= 1u << i;
        return out;
    case BLAB_ROW_EUC:
        k = r->euc > n ? n : r->euc;
        for (i = 0; i < n; i++) {           /* Bresenham: hit where the running count steps up */
            int j = ((i - r->rot) % n + n) % n;
            if ((j * k) % n < k)
                out |= 1u << i;
        }
        return out & ok;
    case BLAB_ROW_RND:
        k = r->rnd;
        for (i = bits_in(ok); k > 0 && i > 0; i--, k--) {   /* k of the allowed steps, each once */
            int pick = (int)(blab_rand(rng) % (blab_u32)i), b;
            for (b = 0; b < n; b++)
                if (((ok & ~out) >> b) & 1 && pick-- == 0) {
                    out |= 1u << b;
                    break;
                }
        }
        return out;
    }
    return ok;
}

unsigned int blab_block_gate(const blab_row *rows, unsigned int on, unsigned int trigs, blab_u32 *rng)
{
    if (rows[1].mode == BLAB_ROW_LINK)
        return blab_row_gate(&rows[0], on, trigs, 16, rng) & 0xffff;
    return (blab_row_gate(&rows[0], on & 0xff, trigs & 0xff, 8, rng)
            | blab_row_gate(&rows[1], (on >> 8) & 0xff, (trigs >> 8) & 0xff, 8, rng) << 8) & 0xffff;
}

unsigned int blab_block_allowed(const blab_row *rows, unsigned int on, unsigned int trigs)
{
    if (rows[1].mode == BLAB_ROW_LINK)
        return blab_row_allowed(&rows[0], on, trigs, 16) & 0xffff;
    return (blab_row_allowed(&rows[0], on & 0xff, trigs & 0xff, 8)
            | blab_row_allowed(&rows[1], (on >> 8) & 0xff, (trigs >> 8) & 0xff, 8) << 8) & 0xffff;
}
