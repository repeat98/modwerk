/* SPDX-License-Identifier: MIT */
#include "panel.h"
void perl_focus(struct perl_panel *p, struct perl_bank *bank, struct perl_view v) {
    bool visible = v.audio_track && !v.master_track && !v.stock_modifier && v.track < 8 &&
                    (v.page == AMP_MAIN || v.page == AMP_SETUP);
    bool eligible = visible && !v.func;
    p->visible = visible && (eligible || v.page == AMP_MAIN);
    if (!eligible || !p->eligible || p->page != v.page || p->track != v.track) {
        if (p->track < 8)
            perl_cancel_gesture(&bank->track[p->track]);
        p->held = p->rotated = p->setup = false;
    }
    p->page = v.page;
    p->track = v.track;
    p->eligible = eligible;
}
static unsigned bounded(unsigned value, int delta, unsigned low, unsigned high) {
    int v = (int)value + (delta > 240 ? 240 : delta < -240 ? -240 : delta);
    if (v < (int)low)
        return low;
    return v > (int)high ? high : (unsigned)v;
}
bool perl_edit(struct perl_panel *p, struct perl_bank *bank, enum perl_edit event, unsigned knob,
               int delta) {
    if (!p->eligible)
        return false;
    if (event == EXIT_SETUP) {
        bool was = p->setup;
        p->held = p->rotated = p->setup = false;
        return was;
    }
    if (knob >= 6 || (knob != 5 && !p->setup))
        return false;
    struct perl_track *t = &bank->track[p->track];
    if (!p->setup) {
        if (event == PUSH) {
            if (!p->held) p->rotated = false;
            p->held = true;
        } else if (event == RELEASE) {
            if (p->held && !p->rotated) p->setup = true;
            p->held = p->rotated = false;
        } else if (event == TURN && delta) {
            if (p->page == AMP_SETUP) return true;
            int previous = t->armed;
            if (p->held && !p->rotated && !t->armed)
                t->armed = delta > 0 ? t->settings.in_seconds : -(int)t->settings.out_seconds;
            else
                perl_turn(t, delta);
            p->rotated |= p->held;
            if (t->pending || !previous || !t->armed)
                t->pending = t->armed;
            if (!t->armed && (t->state == FADING_OUT || t->state == CLOSED))
                t->pending = t->settings.in_seconds;
            t->settle_frames = 90 * PERL_RATE / 1000;
        }
        return true;
    }
    if (event != TURN)
        return true;
    struct perl_settings s = t->settings;
    switch (knob) {
    case 0:
        s.in_seconds = bounded(s.in_seconds, delta, 1, 120);
        break;
    case 1:
        s.out_seconds = bounded(s.out_seconds, delta, 1, 120);
        break;
    case 2:
        s.mode = bounded(s.mode, delta, VOL, VOL_HP);
        break;
    case 3:
        if (s.mode != VOL)
            s.cutoff = bounded(s.cutoff, delta, 0, 127);
        break;
    case 4:
        if (s.mode != VOL)
            s.resonance = bounded(s.resonance, delta, 0, 5);
        break;
    case 5:
        s.curve = bounded(s.curve, delta, LINEAR, SMOOTH);
        break;
    }
    return perl_configure(bank, p->track, s);
}
/* Coalesce one continuous turn; retain only the last requested duration if
 * the native mailbox is busy. Neutral releases an outgoing fade back to dry. */
int perl_settle(struct perl_bank *bank, unsigned track, uint32_t elapsed, bool ready) {
    struct perl_track *t = &bank->track[track];
    if (!t->pending) return 0;
    if (elapsed < t->settle_frames) {
        t->settle_frames -= elapsed;
        return 0;
    }
    t->settle_frames = 0;
    if (!ready) return 0;
    int seconds = t->pending;
    t->pending = 0;
    /* Neutral may already be carrying this track toward the same endpoint. */
    if (t->remaining && t->state == (seconds > 0 ? FADING_IN : FADING_OUT)) return 0;
    if (!t->remaining && t->level == (seconds > 0 ? PERL_ONE : 0)) return 0;
    return perl_command(bank, track, seconds) ? seconds : 0;
}
const char *perl_label(const struct perl_panel *p, const struct perl_bank *bank, unsigned knob) {
    static const char *const labels[] = {"IN", "OUT", "MODE", "CUT", "RES", "CURVE"};
    if (!p->visible || knob >= 6)
        return 0;
    if (p->setup)
        return labels[knob];
    if (knob != 5)
        return 0;
    if (p->page != AMP_MAIN) return "PERL";
    unsigned mode = bank->track[p->track].settings.mode;
    return mode == VOL ? "FADE" : mode == LP ? "LP" : mode == HP ? "HP" : "PERL";
}
