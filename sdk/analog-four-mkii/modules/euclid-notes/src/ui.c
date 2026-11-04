/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "ui.h"
static const char *const labels[2][10] = {
    {"", "STEPS", "HITS", "ROT", "", "ROOT", "SCALE", "O-LO", "O-HI", "VEL"},
    {"", "", "V-RND", "", "", "V-LO", "V-HI", "", "", "GENERATE"}
};
static const char *const roots[12] = {"C","C#","D","D#","E","F","F#","G","G#","A","A#","B"};
static void text(char *out, const char *in) {
    unsigned n=0; while (in[n] && n<EN_TEXT-1) {out[n]=in[n];++n;} out[n]=0;
}
static void number(char *out, int value, int sign, const char *suffix) {
    char rev[10]; unsigned n=0,i=0;
    if (value<0) {out[i++]='-';value=-value;} else if (sign && value) out[i++]='+';
    do {rev[n++]=(char)('0'+value%10);value/=10;} while(value);
    while(n && i<EN_TEXT-1) out[i++]=rev[--n];
    while(*suffix && i<EN_TEXT-1) out[i++]=*suffix++;
    out[i]=0;
}
static const char *status;
void en_status(const char *message) {status=message;}
const char *en_page_title(unsigned page) {return status ? status : page==0 ? "EUCLID" : page==1 ? "GENERATE" : "";}
const char *en_knob_label(unsigned page,unsigned knob) {
    return page<2 && knob<10 ? labels[page][knob] : "";
}
int en_knob_active(const en_pattern *p,unsigned page,unsigned knob) {
    if(page>=2 || knob>=10) return 0;
    if(page==0 && (knob==0 || knob==4))return 0;
    if(page==1 && knob!=2 && knob!=5 && knob!=6 && knob!=9)return 0;
    if((page==0 && knob==1) || (page==1 && (knob==0 || knob==3)))return 0;
    if(page==0 && knob==9) return !p->settings.velocity_random;
    if(page==1 && (knob==3 || knob==4 || knob==5 || knob==6 || knob==8))
        return p->settings.velocity_random;
    return 1;
}
void en_knob_text(const en_pattern *p,unsigned page,unsigned knob,char out[EN_TEXT]) {
    const en_settings *s=&p->settings;
    if(page>=2 || knob>=10) {out[0]=0;return;}
    if(page==0 && (knob==0 || knob==4)) {out[0]=0;return;}
    if(page==1 && knob!=2 && knob!=5 && knob!=6 && knob!=9) {out[0]=0;return;}
    if(page==0 && knob==1) {number(out,s->steps,0,"");return;}
    if(page==1 && (knob==0 || knob==3)) {out[0]=0;return;}
    if(!en_knob_active(p,page,knob)) {text(out,"--");return;}
    if(page==0) switch(knob) {
        case 0:text(out,s->enabled?"ON":"OFF");return;
        case 1:number(out,s->steps,0,"");return;
        case 2:number(out,s->pulses,0,"");return;
        case 3:number(out,s->rotation,0,"");return;
        case 4:number(out,s->length,0,"/16");return;
        case 5:text(out,roots[s->root]);return;
        case 6:text(out,en_scale_name(s->scale));return;
        case 7:number(out,s->octave_low,1,"");return;
        case 8:number(out,s->octave_high,1,"");return;
        default:number(out,s->velocity,0,"");return;
    }
    switch(knob) {
        case 0:text(out,s->pitch_auto?"AUTO":"HOLD");return;
        case 1:number(out,s->pitch_amount,0,"%");return;
        case 2:text(out,s->velocity_random?"ON":"OFF");return;
        case 3:text(out,s->velocity_auto?"AUTO":"HOLD");return;
        case 4:number(out,s->velocity_amount,0,"%");return;
        case 5:number(out,s->velocity_min,0,"");return;
        case 6:number(out,s->velocity_max,0,"");return;
        default:text(out,"TURN+");return;
    }
}
static int edit(int value,int delta,int lo,int hi) {
    /* Saturate delta before addition, including malicious INT_MIN/MAX. */
    if(delta>hi-lo) return hi;
    if(delta<lo-hi) return lo;
    int n=value+delta; return n<lo?lo:n>hi?hi:n;
}
int en_turn(en_pattern *p,unsigned page,unsigned knob,int d) {
    if(!d || !en_knob_active(p,page,knob)) return 0;
    en_status(0);
    en_settings s=p->settings;
    if(page==1 && knob>=7) {
        if(d<0) return 0;
        en_reroll(p,knob!=8,knob!=7); return 1;
    }
    if(page==0) switch(knob) {
        case 0:s.enabled=(uint8_t)edit(s.enabled,d,0,1);break;
        case 1:s.steps=(uint8_t)edit(s.steps,d,2,64);break;
        case 2:s.pulses=(uint8_t)edit(s.pulses,d,0,s.steps);break;
        case 3:s.rotation=(uint8_t)edit(s.rotation,d,0,s.steps-1);break;
        case 4:s.length=(uint8_t)en_length_value((unsigned)edit((int)en_length_index(s.length),d,0,62));break;
        case 5:s.root=(uint8_t)edit(s.root,d,0,11);break;
        case 6:s.scale=(uint8_t)edit(s.scale,d,0,EN_SCALES-1);break;
        case 7:s.octave_low=(int8_t)edit(s.octave_low,d,-5,s.octave_high);break;
        case 8:s.octave_high=(int8_t)edit(s.octave_high,d,s.octave_low,5);break;
        case 9:s.velocity=(uint8_t)edit(s.velocity,d,1,127);break;
    } else switch(knob) {
        case 0:s.pitch_auto=(uint8_t)edit(s.pitch_auto,d,0,1);break;
        case 1:s.pitch_amount=(uint8_t)edit(s.pitch_amount,d,0,100);break;
        case 2:s.velocity_random=(uint8_t)edit(s.velocity_random,d,0,1);break;
        case 3:s.velocity_auto=(uint8_t)edit(s.velocity_auto,d,0,1);break;
        case 4:s.velocity_amount=(uint8_t)edit(s.velocity_amount,d,0,100);break;
        case 5:s.velocity_min=(uint8_t)edit(s.velocity_min,d,1,s.velocity_max);break;
        case 6:s.velocity_max=(uint8_t)edit(s.velocity_max,d,s.velocity_min,127);break;
    }
    en_configure(p,s);return 1;
}
