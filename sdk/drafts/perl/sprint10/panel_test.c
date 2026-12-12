/* SPDX-License-Identifier: MIT */
#include "panel.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static int first_turn(unsigned saved, int delta, bool pressed) {
    struct perl_bank bank;
    struct perl_panel p = {0};
    struct perl_view main = {.page=AMP_MAIN,.track=2,.audio_track=true};
    perl_init(&bank);
    bank.track[2].settings.in_seconds = bank.track[2].settings.out_seconds = saved;
    perl_focus(&p,&bank,main);
    if (pressed) assert(perl_edit(&p,&bank,PUSH,5,0));
    assert(perl_edit(&p,&bank,TURN,5,delta));
    if (pressed) assert(perl_edit(&p,&bank,RELEASE,5,0));
    assert(!p.setup);
    return bank.track[2].armed;
}
int main(void) {
    for (int sign=-1; sign<=1; sign+=2) {
        assert(first_turn(10,sign,false) == sign);
        assert(first_turn(10,6*sign,false) == 6*sign);
        assert(first_turn(10,sign,true) == 10*sign);
        assert(first_turn(10,6*sign,true) == 10*sign);
        assert(first_turn(6,sign,true) == 6*sign);
        assert(first_turn(6,6*sign,true) == 6*sign);
    }
    struct perl_bank bank;
    struct perl_panel p = {0};
    struct perl_view v = {.page=AMP_MAIN,.track=2,.audio_track=true};
    perl_init(&bank);
    perl_focus(&p,&bank,v);
    assert(perl_edit(&p,&bank,PUSH,5,0));
    assert(perl_edit(&p,&bank,TURN,5,-6) && bank.track[2].armed==-10);
    assert(perl_edit(&p,&bank,TURN,5,-6) && bank.track[2].armed==-16);
    assert(perl_edit(&p,&bank,RELEASE,5,0) && !p.setup);
    const char *names[] = {"FADE","LP","HP","PERL","PERL"};
    for (unsigned mode=VOL; mode<=VOL_HP; ++mode) {
        bank.track[2].settings.mode=mode;
        for (int sign=-1; sign<=1; ++sign) {
            bank.track[2].armed=sign;
            assert(strcmp(names[mode],perl_label(&p,&bank,5))==0);
        }
    }
    v.func=true;
    perl_focus(&p,&bank,v);
    assert(strcmp(perl_label(&p,&bank,5),"PERL")==0);
    for (unsigned k=0;k<6;k++)
        for (unsigned event=TURN;event<=RELEASE;event++)
            assert(!perl_edit(&p,&bank,event,k,1));
    v.stock_modifier=true;
    perl_focus(&p,&bank,v);
    assert(!p.visible && !perl_label(&p,&bank,5));
    v.stock_modifier=false;
    v.func=false;
    perl_focus(&p,&bank,v);
    assert(perl_edit(&p,&bank,PUSH,5,0) && perl_edit(&p,&bank,RELEASE,5,0) && p.setup);
    for (unsigned k=0;k<6;k++) assert(perl_edit(&p,&bank,TURN,k,200));
    struct perl_settings *s=&bank.track[2].settings;
    assert(s->in_seconds==120 && s->out_seconds==120 && s->mode==VOL_HP);
    assert(s->cutoff==127 && s->resonance==5 && s->curve==SMOOTH);
    assert(perl_edit(&p,&bank,TURN,0,-13) && s->in_seconds==107 && s->out_seconds==120);
    assert(perl_edit(&p,&bank,TURN,1,-17) && s->out_seconds==103 && s->in_seconds==107);
    assert(perl_edit(&p,&bank,TURN,2,-1) && s->mode==VOL_LP && s->out_seconds==103);
    assert(bank.track[3].settings.mode==VOL);
    puts("PASS signed first-turn matrix, labels, FUNC and modifier ownership, encoder mapping and bounds");
}
