/* SPDX-License-Identifier: MIT */
/* Static emulator integration with core-ot's shared panel bus. */
#include "panel.h"
#define WORD(address) (*(volatile const uint32_t *)(uintptr_t)(address))
#define BYTE(address) (*(volatile const uint8_t *)(uintptr_t)(address))
static struct perl_bank bank;
static struct perl_panel panel;
/* Single panel-task producer. Publish into the alternate slot first, then
 * commit with one aligned longword. A frame-interrupt reader cannot be
 * interrupted by this producer. Sequence zero denotes the initial state. */
#include "release_record.h"
volatile struct perl_release_mailbox perl_releases[8] __attribute__((aligned(4)));
static bool initialized;
static uint32_t previous_sample;
static bool exit_release;
static bool held(unsigned key) { return BYTE(0x46c7d8f1u + 24 * key) != 0; }
static bool other_modifier(void) {
    if (held(0x19) || held(0x1a) || held(0x2a))
        return true;
    for (unsigned key = 0; key < 16; key++)
        if (held(key))
            return true;
    return false;
}
static void flush_turn(unsigned track, uint32_t elapsed);
static void focus(void) {
    const uint32_t sample = WORD(0x46104cf8);
    if (!initialized) {
        previous_sample = sample;
        perl_init(&bank);
        initialized = true;
    }
    const uint32_t elapsed = sample - previous_sample;
    if (elapsed) {
        previous_sample = sample;
        for (unsigned i = 0; i < 8; ++i) {
            perl_advance(&bank.track[i], elapsed);
            if (bank.track[i].pending) flush_turn(i, elapsed);
        }
    }
    unsigned track = BYTE(0x100b14cc);
    struct perl_view v = {.track = track,
                          .audio_track = track < 8 && !WORD(0x80000012),
                          .master_track = track == 7 && BYTE(0x80000034)};
    if (v.audio_track && !v.master_track && WORD(0x460d1684) == 2) {
        uint32_t win = WORD(0x460d175c);
        if (!win || (win >= 0x46c7d34c && win <= 0x46c7d42c && !(WORD(win + 32) & 32)))
            v.page = AMP_MAIN;
        else if (win == 0x46c7d34c && WORD(win + 8) == 7 && WORD(win + 12) == 0 &&
                 WORD(win + 24) == 244 && WORD(win + 40) == 64 && (WORD(win + 32) & 32))
            v.page = AMP_SETUP;
        v.stock_modifier = other_modifier();
        v.func = held(0x2d);
    }
    perl_focus(&panel, &bank, v);
}
#ifdef PERL_FIXED_BINDING
extern int perl_transfer_tick(void);
extern int perl_release_space(unsigned);
#endif
int perl_key(int code, int pressed) {
    focus();
    if (code == 0x32 && !pressed && exit_release) {
        exit_release = false;
        return 1;
    }
    if (code == 0x32 && pressed && panel.setup) {
        exit_release = true;
        perl_edit(&panel, &bank, EXIT_SETUP, 0, 0);
        return pressed;
    }
    if (code != 0x3d)
        return 0;
    return perl_edit(&panel, &bank, pressed ? PUSH : RELEASE, 5, 0);
}
static void flush_turn(unsigned track, uint32_t elapsed) {
    bool ready = true;
#ifdef PERL_FIXED_BINDING
    ready = perl_release_space(track);
#endif
#ifdef PERL_VOL_BINDING
    const struct perl_settings *settings = &bank.track[track].settings;
#ifdef PERL_SPECTRAL_BINDING
    if (settings->mode > VOL_HP || settings->curve > SMOOTH) return;
#else
    if (settings->mode != VOL || settings->curve != LINEAR) return;
#endif
#endif
    int seconds = perl_settle(&bank, track, elapsed, ready);
    if (seconds) {
        const struct perl_track *t = &bank.track[track];
        volatile struct perl_release_mailbox *box = &perl_releases[track];
        uint32_t seq = perl_next_sequence(box->sequence);
        box->payload[seq & 1] = (struct perl_release_record){
            previous_sample, t->length, (uint8_t)track, seconds > 0,
            t->active.mode, t->active.curve, t->active.cutoff, t->active.resonance};
        __asm__ volatile("" ::: "memory");
        box->sequence = seq;
#ifdef PERL_FIXED_BINDING
        perl_transfer_tick();
#endif
    }
}
int perl_encoder(int knob, int delta) {
    focus();
    int handled = perl_edit(&panel, &bank, TURN, (unsigned)knob, delta);
    if (handled && delta && knob == 5 && !panel.setup && panel.page == AMP_MAIN) {
        /* Same 20-tick UI countdown used by the stock parameter writer. */
        *(volatile uint32_t *)(0x46c7d248u + 5 * 20) = 20;
    }
    return handled;
}
void perl_screen(unsigned char *frame) {
    focus();
    perl_draw(&panel, &bank, frame);
}
