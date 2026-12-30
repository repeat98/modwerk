// SPDX-License-Identifier: GPL-3.0-or-later
// Drive the existing fake audio queue through idle, sparse and busy kits,
// deliberate echo loss, guard trips, setup edits and changing send slots.
#define main fixture_main
#include "dt2_insert_fx_host.c"
#undef main
static uint32_t v = 1;
static unsigned sample_next(void) {
    v = v * 1664525u + 1013904223u;
    return v >> 12;
}
int main(void) {
    for (unsigned f = 0; f < 65536; ++f) {
        unsigned mask = (f % 239 < 64) ? 0u : (f % 239 < 128) ? 1u << (f / 239u % 16) : (f % 239 < 192) ? 0xff00u : sample_next();
        for (unsigned t = 0; t < 16; ++t) {
            core_fx_insert[t] = mask >> t & 1u ? 1u + t % 14u : 0;
            set_main(t, (uint16_t)sample_next());
            if ((f % 113u) == t) {
                unsigned slot = sample_next() % 6u;
                core_fx_setup[t][slot] = sample_next() & 127u;
            }
        }
        core_fx_braked = f % 43u ? 0 : sample_next();
        if (f % 31u == 0) {
            unsigned send = sample_next() % 3u;
            core_fx_send[send] = sample_next() & 7;
        }
        if (f % 5u == 0) {
            unsigned send = sample_next() % 3u;
            unsigned slot = sample_next() % 12u;
            core_fx_send_values[send][slot] = sample_next() & 127u;
        }
        if (f % 101u < 48u) echo(word(2),word(3),seq_sent());
        else no_echo();
        frame();
        if (!check_ok()) return 1;
        for (unsigned k = 0; k < 16; ++k) {
            uint32_t w = word(k);
            for (int j = 24; j >= 0; j -= 8) putchar((w >> j) & 255);
        }
    }
}
