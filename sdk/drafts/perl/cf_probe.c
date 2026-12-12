/* SPDX-License-Identifier: MIT */
/* Emulator fixture only. Returned status has no effect on a project or track. */
#include "panel.h"
#include <stddef.h>
static unsigned char screenshot[1024];
unsigned char *capture_plane(void) { return screenshot; }
unsigned probe(void) {
    struct perl_bank bank;
    perl_init(&bank);
    for (unsigned i = 0; i < 8; i++) {
        struct perl_track *t = &bank.track[i];
        struct perl_settings s = t->settings;
        s.curve = i % 3;
        s.out_seconds = 120 - i;
        if (!perl_configure(&bank, i, s))
            return 1;
        perl_turn(t, -1);
        perl_button(&bank, i, true, true);
        if (!perl_button(&bank, i, false, true) || t->length != (120 - i) * PERL_RATE)
            return 2;
        for (unsigned n = 0; n < 8192; n++)
            perl_tick(t);
        const uint32_t level = t->level;
        if (!perl_command(&bank, i, 2) || level != t->level || perl_tick(t) < level)
            return 3;
    }
    struct perl_panel p = {0};
    struct perl_view v = {.page = AMP_SETUP, .track = 6, .audio_track = true};
    perl_focus(&p, &bank, v);
    if (perl_edit(&p, &bank, TURN, 4, 1))
        return 4;
    perl_edit(&p, &bank, PUSH, 5, 0);
    perl_edit(&p, &bank, RELEASE, 5, 0);
    if (!p.setup || perl_label(&p, &bank, 5)[0] != 'C')
        return 5;
    for (unsigned k = 0; k < 6; k++)
        perl_edit(&p, &bank, TURN, k, 99);
    struct perl_settings s = bank.track[6].settings;
    if (s.in_seconds != 109 || s.out_seconds != 120 || s.mode != VOL_HP || s.cutoff != 127 ||
        s.resonance != 5 || s.curve != SMOOTH)
        return 6;
    perl_draw(&p, &bank, screenshot);
    if (!perl_edit(&p, &bank, EXIT_SETUP, 0, 0) || p.setup)
        return 7;
    v.page = AMP_MAIN;
    perl_focus(&p, &bank, v);
    perl_edit(&p, &bank, PUSH, 5, 0);
    v.stock_modifier = true;
    perl_focus(&p, &bank, v);
    if (perl_label(&p, &bank, 5) || perl_edit(&p, &bank, TURN, 5, 10) || bank.track[6].pressed)
        return 8;
    v.stock_modifier = false;
    v.master_track = true;
    perl_focus(&p, &bank, v);
    if (perl_edit(&p, &bank, TURN, 5, 1))
        return 9;
    return 0x5045524c;
}
