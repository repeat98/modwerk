/* SPDX-License-Identifier: MIT */
#ifndef PERL_PANEL_H
#define PERL_PANEL_H
#include "perl.h"
enum perl_page { PAGE_OTHER, AMP_MAIN, AMP_SETUP };
enum perl_edit { TURN, PUSH, RELEASE, EXIT_SETUP };
struct perl_view {
    enum perl_page page;
    unsigned track;
    bool audio_track, master_track, stock_modifier, func;
};
struct perl_panel {
    enum perl_page page;
    unsigned track;
    bool setup, eligible, visible, held, rotated;
};
/* Call on focus, track, modifier and key changes, even when there is no turn. */
void perl_focus(struct perl_panel *, struct perl_bank *, struct perl_view);
int perl_settle(struct perl_bank *, unsigned track, uint32_t elapsed, bool ready);
bool perl_edit(struct perl_panel *, struct perl_bank *, enum perl_edit, unsigned knob, int delta);
const char *perl_label(const struct perl_panel *, const struct perl_bank *, unsigned knob);
void perl_draw(const struct perl_panel *, const struct perl_bank *, unsigned char *pixels);
#endif
