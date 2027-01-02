/* SPDX-License-Identifier: MIT
 * Host bridge to stigmagit's SYNTIZ 0.1.1. Only the reference branch calls
 * wave_play. Packet mode derives controls without producing any audio. */
#include "engine.c"

void copy_tables(int16_t *out)
{
    for (unsigned i = 0; i < WAVE_TABLES; ++i)
        for (unsigned j = 0; j < WAVE_TABLE_LEN; ++j)
            *out++ = wave_tables[i][j];
}

static void pair(uint16_t *p, uint32_t v)
{
    p[0] = v >> 16;
    p[1] = v;
}

static void packet(Wave *w, const WaveControls *c, unsigned trigger, uint16_t *p)
{
    /* 0 and 2 reserved for dispatch. Each p starts as 32 zero halfwords. */
    p[3] = trigger && c->rtrg >= 64;
    if (!audible(w->inc)) return;
    p[1] = c->model + 1;
    p[4] = w->g4;
    p[6] = w->sg1;
    p[7] = w->sg2;
    pair(p + 8, w->inc);
    p[18] = w->ga;
    p[19] = w->gb;
    switch (c->model) {
    case WAVE_SAW:
    case WAVE_PULSE:
        for (unsigned i = 0; i < 4; ++i) pair(p + 10 + 2*i, w->i[i]);
        if (c->model == WAVE_PULSE) {
            pair(p + 20, width(w, c, 16));
            p[19] = 0;
        }
        break;
    case WAVE_ENS:
    case WAVE_CHOIR:
        p[5] = w->voices;
        for (unsigned i = 0; i < w->voices; ++i) pair(p + 8 + 2*i, w->i[i]);
        pair(p + 20, w->off);
        p[22] = w->gd;
        p[23] = w->gt;
        for (unsigned j = 0; j < 2; ++j) {
            int32_t s = sine(w->lfo + j * 0x40000000u);
            unsigned tap = 485 * 256 + ((43520 * s) >> 14);
            p[24 + 2*j] = tap >> 8;
            p[25 + 2*j] = tap & 255;
        }
        w->lfo += 19478u * 16;
        p[28] = (c->table >> 2) * 256;
        break;
    case WAVE_TABLE:
        pair(p + 10, w->i[0]);
        if (c->msweep) {
            int32_t x = (int32_t)w->sweep >> 15;
            unsigned u = x < 0 ? -x : x;
            p[18] = u > 32767 ? 32767 : u;
            w->sweep += c->msweep * 3896u * 16;
        }
        p[19] = c->sync;
        p[20] = (c->table >> 2) * 256;
        p[21] = (p[20] + 256) & 8191;
        break;
    case WAVE_MORPH: {
        pair(p + 10, w->i[0]);
        p[19] = c->wid;
        unsigned a = c->table >> 2, b = c->wav2 >> 2;
        if (!w->armed) w->ta = a, w->tb = b, w->armed = 1, w->fade = 0;
        if (a != w->ta || b != w->tb) {
            if (c->fade) w->fa = w->ta, w->fb = w->tb, w->fade = 1u << 24;
            w->ta = a;
            w->tb = b;
        }
        p[20] = a * 256;
        p[21] = b * 256;
        p[22] = w->fa * 256;
        p[23] = w->fb * 256;
        p[24] = (4095u << w->sh1) & 4095u;
        p[25] = w->gd >> w->sh1;
        p[26] = (4095u << w->sh2) & 4095u;
        p[27] = w->gt >> w->sh2;
        pair(p + 28, w->fade);
        pair(p + 30, w->off);
        unsigned span = w->off * 16;
        w->fade = w->fade > span ? w->fade - span : 0;
        break;
    }
    }
}

#ifndef SYNTIZ_CF_PROBE
/* Each stream starts on a freshly assigned track. The host chooses the
 * destination so a comparison can never feed the reference PCM to the DSP. */
void stream(const WaveControls *controls, const uint32_t *inc, const uint8_t *trig,
            unsigned blocks, uint16_t *packets, int16_t *reference)
{
    Wave w = {0};
    wave_reset(&w);
    for (unsigned b = 0; b < blocks; ++b) {
        const WaveControls *c = controls + b;
        wave_prepare(&w, c, inc[b]);
        if (trig[b]) wave_note(&w, c);
        if (packets) packet(&w, c, trig[b], packets + 32*b);
        else {
            uint32_t lr[32];
            wave_play(&w, c, lr, 16);
            for (unsigned k = 0; k < 16; ++k)
                reference[16*b + k] = (int16_t)(lr[2*k] >> 16);
        }
    }
}
#endif
