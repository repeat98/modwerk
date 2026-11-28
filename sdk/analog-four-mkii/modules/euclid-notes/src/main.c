/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
#include "stock_a4.h"
#include "stock_ui.h"
#include "apply_a4.h"
#include "ui.h"
#ifdef EN_A4_PROJECT
#include "project_a4.h"
#endif
static en_pattern patterns[4];
static int initialized;
static void *current_pattern;
static en_a4_undo undo;
static const char rerolled[] = "REROLLED";
#ifdef EN_A4_PROJECT
static int restore_pending = 1;

void en_project_changed(int how, unsigned dropped)
{
    (void)how;
    (void)dropped;
    undo.steps = 0;
    restore_pending = 1;
}
#endif

static int sync_track(const en_a4_selection *selection)
{
#ifdef EN_A4_PROJECT
    if (restore_pending) {
        restore_pending = 0;
        current_pattern = 0;
        for (unsigned track = 0; track < 4; ++track) {
            patterns[track].settings.steps = EN_STEPS;
            en_reset_settings(&patterns[track]);
            en_project_read(track, &patterns[track]);
        }
    }
#endif
    if (selection->pattern != current_pattern) {
        current_pattern = selection->pattern;
        undo.steps = 0;
        en_status(0, 0);
    }
    if (undo.steps && !en_a4_undo_intact(&undo)) {
        undo.steps = 0;
        const char *result = en_status_text(&patterns[undo.target.index]);
        if (result == en_generated || result == rerolled) en_status(0, 0);
    }
    int length = en_a4_track_length(selection);
    return length >= 2 && length <= EN_STEPS ? length : 0;
}

static const char *transport_block(void)
{
    if (en_a4_playing()) return "STOP FIRST";
    if (en_a4_recording()) return "EXIT REC";
    return 0;
}

static const char *generation_block(const en_a4_selection *selection, const en_pattern *pattern)
{
    const char *blocked = transport_block();
    if (blocked) return blocked;
    if (!pattern->settings.pulses) return "NO HITS";
    switch (en_a4_track_content(selection)) {
    case EN_A4_NOTES: return "CLEAR NOTES";
    case EN_A4_LOCKS: return "CLEAR LOCKS";
    case EN_A4_UNKNOWN: return "TRY AGAIN";
    case EN_A4_EMPTY: break;
    }
    return 0;
}

const char *en_a4_feedback(const en_a4_selection *selection)
{
    if (!sync_track(selection)) return "TRY AGAIN";
    const char *blocked = transport_block();
    if (blocked) return blocked;
    en_pattern *pattern = &patterns[selection->index];
    const char *result = en_status_text(pattern);
    if ((!result || result == en_generated || result == rerolled) &&
        undo.steps && undo.target.index == selection->index) {
        if (pattern->pitch_fixed) return result ? "GENERATED  J- UNDO" : "HAS NOTES  J- UNDO";
        if (result == en_generated) return "GENERATED +ROLL -UNDO";
        return result == rerolled ? "REROLLED +ROLL -UNDO" : "J+ PITCH ROLL  J- UNDO";
    }
    if (result == en_generated && en_a4_track_content(selection) != EN_A4_NOTES) {
        en_status(0, 0);
        result = 0;
    }
    blocked = generation_block(selection, pattern);
    return result ? result : blocked ? blocked : "READY";
}

static void generate(unsigned track)
{
    en_a4_selection s;
    if (!en_a4_selected(&s) || s.index != track) return;
    en_pattern *pattern = &patterns[track];
    int length = sync_track(&s);
    if (!length) { en_status(pattern, "TRY AGAIN"); return; }
    if (undo.steps && undo.target.index == track) {
        if (transport_block()) return;
        if (pattern->pitch_fixed) { en_status(pattern, "SWITCH TO SCALE"); return; }
        uint8_t pitches[EN_STEPS];
        unsigned count = en_a4_undo_pitches(&undo, pitches);
        en_reroll_melody(pattern, pitches, count);
        en_status(pattern, en_a4_replace_generated_pitches(&undo, pitches, count) ? rerolled : "TRY AGAIN");
        return;
    }
    if (generation_block(&s, pattern)) { en_status(0, 0); return; }
    en_settings rhythm = pattern->settings;
    en_fit_rhythm(&rhythm, (unsigned)length);
    rhythm.enabled = 1;
    en_reroll_for(pattern, &rhythm, 1, 1);
    undo.steps = 0;
    if (!en_a4_apply(&s, pattern, &rhythm)) { en_status(pattern, "TRY AGAIN"); return; }
    en_a4_capture_undo(&undo, &s, rhythm.steps);
    en_status(pattern, en_generated);
}

int en_a4_turn(const en_a4_selection *selection, unsigned page, unsigned knob, int detents)
{
    en_pattern *destination = &patterns[selection->index];
    if (!sync_track(selection)) { en_status(destination, "TRY AGAIN"); return 1; }
    if (!en_turn(destination, page, knob, detents)) return 0;
    if (page == 1 && knob == 9 && detents < 0) {
        const char *blocked = transport_block();
        if (blocked) return 1;
        if (!undo.steps || undo.target.index != selection->index) en_status(destination, "NO UNDO");
        else {
            int removed = en_a4_remove_generated(&undo);
            undo.steps = 0;
            en_status(destination, removed ? "UNDONE" : "TRY AGAIN");
        }
        return 1;
    }
    if (page == 1 && knob == 3) {
        if (sync_track(selection)) {
            en_reset_settings(destination);
            en_status(destination, "RESET");
        } else en_status(destination, "TRY AGAIN");
    } else if (page == 1 && knob == 1) {
        unsigned source = en_copy_source();
        if (source == selection->index) en_status(destination, "SAME TRACK");
        else if (!sync_track(selection)) en_status(destination, "TRY AGAIN");
        else {
            en_copy_settings(destination, &patterns[source]);
            en_status(destination, "COPIED");
        }
    }
#ifdef EN_A4_PROJECT
    if (page != 1 || (knob != 0 && knob != 9))
        en_project_write(selection->index, destination);
#endif
    return 1;
}
void en_tick(void *ctrl)
{
    (void)ctrl;
    if(!initialized) {
        /* Saved HITS and ROT can span any pattern. Fit only the preview and write. */
        for (unsigned i = 0; i < 4; ++i) {
            en_init(&patterns[i], 1234 + i);
            patterns[i].settings.steps = EN_STEPS;
        }
        en_a4_ui_bind(patterns,generate);initialized=1;
    }
    en_a4_selection s;
    if (en_a4_selected(&s)) sync_track(&s);
    else if (undo.steps && !en_a4_undo_intact(&undo)) undo.steps = 0;
}
void *memcpy(void *dst,const void *src,unsigned n)
{
    unsigned char *d=dst;const unsigned char *s=src;
    while(n--)*d++=*s++;
    return dst;
}
