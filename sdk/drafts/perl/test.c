#include "panel.h"
#include <string.h>
/* SPDX-License-Identifier: MIT */
#include "audio.h"
#include <assert.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static void timing(void) {
    const unsigned durations[] = {1, 2, 30, 60, 120};
    for (unsigned c = LINEAR; c <= SMOOTH; c++)
        for (unsigned d = 0; d < 5; d++) {
            struct perl_bank b;
            perl_init(&b);
            struct perl_track *t = &b.track[0];
            t->settings.curve = c;
            for (int dir = -1; dir <= 1; dir += 2) {
                assert(perl_command(&b, 0, dir * (int)durations[d]));
                const unsigned n = durations[d] * PERL_RATE;
                for (unsigned k = 1; k <= n; k++) {
                    unsigned prev = t->level, v = perl_tick(t);
                    assert(v <= PERL_ONE && (dir > 0 ? v >= prev : v <= prev));
                    double p = (double)k / n;
                    if (k == n / 2 || k == n / 3 || k == n) {
                        double w = c == LINEAR ? p
                                   : c == EXP  ? expm1(4 * p) / expm1(4)
                                               : p * p * (3 - 2 * p);
                        assert(fabs((double)v / PERL_ONE - (dir > 0 ? w : 1 - w)) < 0.00006);
                    }
                    assert(t->remaining == n - k);
                }
                assert(t->level == (dir > 0 ? PERL_ONE : 0));
            }
        }
}
static void controls(void) {
    struct perl_bank b;
    perl_init(&b);
    for (unsigned i = 0; i < 8; i++) {
        assert(perl_command(&b, i, -(int)(i + 1)));
        for (unsigned k = 0; k < 12345; k++)
            perl_tick(&b.track[i]);
    }
    for (unsigned i = 0; i < 8; i++) {
        struct perl_track *t = &b.track[i];
        if (i)
            assert(t->level > b.track[i - 1].level);
        uint32_t level = t->level;
        assert(perl_command(&b, i, 7) && t->level == level);
        assert(perl_tick(t) >= level && t->level - level <= 55);
        assert(perl_command(&b, i, 7));
        uint32_t left = t->remaining;
        assert(perl_command(&b, i, 0) && t->remaining == left);
    }
    struct perl_track *t = &b.track[0];
    struct perl_settings bad = t->settings;
    bad.resonance = 128;
    assert(!perl_configure(&b, 0, bad));
    assert(!perl_command(&b, 8, 1) && !perl_command(&b, 0, INT_MIN) && !perl_command(&b, 0, 121));
    assert(!perl_button(&b, 0, true, true));
    assert(!perl_button(&b, 0, false, true)); /* neutral */
    assert(!perl_button(&b, 0, false, true)); /* orphan release */
    perl_turn(t, -1);
    assert(t->armed == -1);
    perl_turn(t, -1);
    assert(t->armed == -2);
    assert(!perl_button(&b, 0, true, true));
    perl_turn(t, 1);
    assert(!perl_button(&b, 0, false, true));
    perl_button(&b, 0, true, true);
    assert(!perl_button(&b, 0, false, false));
    perl_button(&b, 0, true, true);
    assert(perl_button(&b, 0, false, true));
    assert(!perl_button(&b, 0, false, true)); /* no double trigger */
    uint32_t previous = t->level;
    perl_button(&b,0,true,true);
    assert(perl_button(&b,0,false,true) && t->start == previous);
    perl_turn(t, INT_MAX);
    assert(!t->armed);
    perl_turn(t, 1);
    assert(t->armed == 1);
    perl_turn(t, INT_MAX);
    assert(t->armed == 120);
    perl_turn(t, INT_MIN);
    assert(!t->armed);
}
static double tone(unsigned mode, int hz, int res) {
    struct perl_bank b;
    perl_init(&b);
    struct perl_filter f = {0};
    struct perl_track *t = &b.track[0];
    t->settings.mode = mode;
    t->settings.resonance = res;
    perl_command(&b, 0, -1);
    double sum = 0;
    for (unsigned i = 0; i < 2 * PERL_RATE; i++) {
        int32_t x = (int32_t)(1000000 * sin(6.283185307179586 * hz * i / PERL_RATE));
        int32_t lr[2] = {x, x};
        perl_audio(t, &f, lr);
        assert(lr[0] == lr[1]);
        if (i > PERL_RATE + 4096)
            sum += (double)lr[0] * lr[0];
    }
    return sqrt(2 * sum / (PERL_RATE - 4097)) / 1000000;
}
static void signals(void) {
    struct perl_bank b;
    perl_init(&b);
    struct perl_track *t = &b.track[0];
    struct perl_filter f = {0};
    int32_t full[2] = {8388607, -8388608};
    perl_audio(t, &f, full);
    assert(full[0] == 8388607 && full[1] == -8388608);
    for (int mode = VOL; mode <= VOL_HP; mode++) {
            perl_init(&b);
            f = (struct perl_filter){0};
            t->settings.mode = mode;
            t->settings.resonance = 5;
            perl_command(&b, 0, -1);
            uint32_t seed = 1;
            for (int i = 0; i < 3 * PERL_RATE; i++) {
                seed = 1664525u * seed + 1013904223u;
                int x = i < PERL_RATE ? (int)(seed >> 11) - 1048576 : i == PERL_RATE ? 1048576 : 0;
                int32_t lr[2] = {x, 0};
                perl_audio(t, &f, lr);
                assert(abs(lr[0]) < 2097152 && lr[1] == 0);
                if (i > 2 * PERL_RATE)
                    assert(lr[0] == 0);
            }
            /* DC input exposes instantaneous level jumps during reversal. */
            const int amp = 500000;
            perl_command(&b, 0, 1);
            int prev = 0;
            for (int i = 0; i < PERL_RATE; i++) {
                int32_t lr[2] = {amp, amp};
                perl_audio(t, &f, lr);
                if (i == 18000) {
                    struct perl_settings next = t->settings;
                    next.mode = VOL;
                    assert(perl_configure(&b, 0, next));
                    assert(perl_command(&b, 0, -1));
                }
                if (i > 17500 && i < 18500)
                    assert(abs(lr[0] - prev) < 300);
                prev = lr[0];
            }
        }
    for (int res = 0; res <= 5; res += 5) {
        double ll = tone(LP, 10, res), lh = tone(LP, 5000, res);
        double hl = tone(HP, 100, res), hh = tone(HP, 20000, res);
        printf("RES %d LP 10/5000 Hz %.7f %.7f; HP 100/20000 Hz %.7f %.7f\n", res, ll, lh, hl, hh);
        assert(ll > 0.32 && lh < 0.02 && hl < 0.04 && hh > 0.32);
    }
}
static void clock_catchup(void) {
    for (unsigned curve = LINEAR; curve <= SMOOTH; ++curve) {
        struct perl_bank bank;
        perl_init(&bank);
        bank.track[0].settings.curve = curve;
        perl_command(&bank, 0, -120);
        struct perl_track slow = bank.track[0];
        struct perl_track *fast = &bank.track[0];
        for (unsigned batch = 1; slow.remaining; batch = batch * 193u % 40031u + 1u) {
            unsigned frames = batch < slow.remaining ? batch : slow.remaining;
            for (unsigned i = 0; i < frames; ++i)
                perl_tick(&slow);
            assert(perl_advance(fast, frames) == slow.level);
            if (slow.remaining)
                assert(fast->phase == slow.phase && fast->error == slow.error);
        }
        assert(perl_advance(fast, UINT32_MAX) == 0);
    }
}
static void panel_gestures(void) {
    struct perl_bank bank;
    struct perl_panel panel = {0};
    struct perl_view main = {.page=AMP_MAIN,.track=2,.audio_track=true};
    perl_init(&bank);
    perl_focus(&panel,&bank,main);
    struct perl_track *t=&bank.track[2];
    assert(!perl_edit(&panel,&bank,TURN,4,1));
    perl_edit(&panel,&bank,TURN,5,-1);
    assert(!perl_settle(&bank,2,1000,true));
    perl_edit(&panel,&bank,TURN,5,-2);
    assert(!perl_settle(&bank,2,PERL_RATE,false)); /* mailbox back pressure */
    assert(perl_settle(&bank,2,0,true)==-3);
    perl_advance(t,PERL_RATE/2);
    uint32_t partial=t->level, left=t->remaining;
    perl_edit(&panel,&bank,TURN,5,-1);
    assert(!perl_settle(&bank,2,PERL_RATE,true) && t->remaining==left);
    t->settings.in_seconds=7;
    perl_edit(&panel,&bank,TURN,5,4);
    assert(!t->armed && perl_settle(&bank,2,PERL_RATE,true)==7);
    assert(t->start==partial && t->level==partial); /* neutral, click-free */
    perl_advance(t,7*PERL_RATE);
    assert(t->level==PERL_ONE);
    perl_edit(&panel,&bank,PUSH,5,0);
    perl_edit(&panel,&bank,RELEASE,5,0);
    assert(panel.setup && !t->pending);
    perl_edit(&panel,&bank,TURN,1,-7);
    assert(t->settings.out_seconds==3 && t->settings.in_seconds==7);
    perl_edit(&panel,&bank,EXIT_SETUP,0,0);
    perl_edit(&panel,&bank,PUSH,5,0);
    perl_edit(&panel,&bank,TURN,5,-1);
    perl_edit(&panel,&bank,RELEASE,5,0);
    assert(!panel.setup && t->armed==-3 && perl_settle(&bank,2,PERL_RATE,true)==-3);
    perl_advance(t,3*PERL_RATE);
    assert(!t->level);
    perl_edit(&panel,&bank,TURN,5,9);
    assert(!t->armed); /* stop at zero even on accelerated crossover */
    perl_edit(&panel,&bank,TURN,5,2);
    assert(perl_settle(&bank,2,PERL_RATE,true)==2 && !t->start);
    perl_advance(t,2*PERL_RATE);
    perl_edit(&panel,&bank,TURN,5,-2);
    assert(!perl_settle(&bank,2,PERL_RATE,true)); /* already dry */
    perl_edit(&panel,&bank,TURN,5,-1);
    perl_edit(&panel,&bank,TURN,5,1);
    assert(!perl_settle(&bank,2,PERL_RATE,true)); /* cancel before onset */
    perl_edit(&panel,&bank,TURN,5,-1);
    main.stock_modifier=true;
    perl_focus(&panel,&bank,main);
    assert(!perl_edit(&panel,&bank,TURN,5,1));
    assert(perl_settle(&bank,2,PERL_RATE,true)==-1); /* belongs to original track */
    perl_advance(t,PERL_RATE);
    main.stock_modifier=false;
    perl_focus(&panel,&bank,main);
    perl_edit(&panel,&bank,TURN,5,1);
    assert(perl_settle(&bank,2,PERL_RATE,true)==7 && !t->start); /* neutral from closed */
    perl_advance(t,500);
    left=t->remaining;
    partial=t->level;
    perl_edit(&panel,&bank,TURN,5,1);
    assert(!perl_settle(&bank,2,PERL_RATE,true)); /* neutral already started IN */
    assert(t->remaining==left && t->level==partial);
    main.stock_modifier=false;
    main.master_track=true;
    perl_focus(&panel,&bank,main);
    assert(!perl_edit(&panel,&bank,PUSH,5,0));
    assert(bank.track[4].state==IDLE);

}
int main(int argc, char **argv) {
    panel_gestures();
    if (argc==2 && !strcmp(argv[1],"--gestures")) { controls(); return 0; }
    clock_catchup();
    timing();
    controls();
    signals();
    printf("PASS_HOST: timing, controls, stereo, response, modulation, reversal. Bank %zu bytes.\n",
           sizeof(struct perl_bank));
}
