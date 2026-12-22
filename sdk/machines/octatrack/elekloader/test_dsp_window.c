/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of dsp_window.h over a model of the published window: every word read is one window's, whatever the phase,
 * with ticks lost, and the plain 24-bit read it replaces is not. */
#include <stdint.h>
#include <stdio.h>
#include "dsp_window.h"
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
#define FRAMES(t) ((uint32_t)((uint64_t)(t) * 1024u / 2230u)) /* the ColdFire's count */
static uint32_t seed = 7u;
static uint32_t rnd(uint32_t n) { seed = seed * 1103515245u + 12345u; return (seed >> 16) % n; }
/* The window that stands at `t` (hundredths of a tick; 2,230 a window): serial, least, sum. Idle passes jitter about 2,048,
 * where one wrong bit is the most. */
static uint32_t word(uint32_t t, unsigned w)
{
    uint32_t n = t / 2230u, h = (n * 2654435761u) >> 16;
    return w == 0u ? n : w == 1u ? 2040u + h % 17u : (2100u + h % 33u) * 1024u + h % 1024u;
}
int main(void)
{
    uint32_t t = 0; unsigned torn = 0, longest = 0;
    for (unsigned run = 0; run < 4000u; ++run) {
        struct dsp_window w = {0, 0, 0, 0};
        t += rnd(5000u);
        for (int sum = 0; sum < 2; ++sum) {
            uint32_t began = t; unsigned asked = 0;
            for (;;) {
                unsigned q = dsp_window_ask(&w, sum);
                uint32_t at = t;                                         /* the DSP answers with what stands now */
                unsigned bit = word(at, q >> 8) >> (q & 255u) & 1u;
                t += 100u + (rnd(200u) ? 0u : 100u * rnd(70u));          /* a tick; one in 200 comes late, by up to three windows */
                int done = dsp_window_take(&w, sum, bit, FRAMES(at), FRAMES(t));
                if (++asked > 400u) { CHECK(!"no whole window"); break; }
                if (!done) continue;
                uint32_t want = word(at, sum ? 3u : 1u);
                CHECK(w.value == (sum ? want & ~63u : want));
                break;
            }
            if ((t - began) / 100u > longest) longest = (t - began) / 100u;
        }
        uint32_t v = 0, start = t;                                       /* the plain read: 24 bits, one a tick */
        for (unsigned b = 0; b < 24u; ++b, t += 100u) v |= word(t, 1u) & 1u << b;
        torn += v != word(start, 1u) && v != word(t - 100u, 1u);
    }
    CHECK(torn > 100u);
    if (failures) return 1;
    printf("dsp window: ok (longest wait %u ticks; the plain read tore %u of 4000)\n", longest, torn);
    return 0;
}
