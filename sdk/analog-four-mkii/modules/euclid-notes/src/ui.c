/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "ui.h"
static const char *const labels[EN_PAGES][EN_KNOBS] = {
    {"ACC", "STR", "HITS", "ROT", "HOLD", "ROOT", "SCALE", "O-LO", "O-HI", "VEL"},
    {"FROM", "COPY", "V-RND", "RESET", "PITCH", "V-LO", "V-HI", "LEN", "NOTE", "GENERATE"}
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
static void gate_text(char out[EN_TEXT], unsigned length) {
    static const char *const denominators[] = {"/16", "/8", "/4", "/2", ""};
    unsigned reduced = 0;
    while (reduced < 4 && !(length & 1)) {
        length >>= 1;
        ++reduced;
    }
    number(out, (int)length, 0, denominators[reduced]);
}
void en_rhythm_text(unsigned chosen, unsigned effective, char out[EN_TEXT]) {
    number(out, (int)chosen, 0, chosen == effective ? "" : ">");
    if (chosen != effective) number(out + (chosen >= 10 ? 3 : 2), (int)effective, 0, "");
}
static const char *status;
static const en_pattern *status_target;
static unsigned copy_source;
unsigned en_copy_source(void) { return copy_source; }
const char en_generated[] = "GENERATED";
void en_status(const en_pattern *pattern, const char *message) {
    status_target = pattern;
    status = message;
}
const char *en_status_text(const en_pattern *pattern) {return status_target == pattern ? status : 0;}
const char *en_page_title(unsigned page) {return page==0 ? EN_RHYTHM_PAGE_TITLE : page==1 ? "VARY" : "";}
const char *en_knob_label(const en_pattern *p,unsigned page,unsigned knob) {
    if (page == 1 && knob == 8 && !p->pitch_fixed) return "JUMP";
    return page<EN_PAGES && knob<EN_KNOBS ? labels[page][knob] : "";
}
int en_knob_active(const en_pattern *p,unsigned page,unsigned knob) {
    if(page>=EN_PAGES || knob>=EN_KNOBS) return 0;
    if (page == 0)
        return (knob != 4 || !p->pitch_fixed) && (knob != 9 || !p->settings.velocity_random);
    return knob <= 4 || knob >= 7 ||
           ((knob == 5 || knob == 6) && p->settings.velocity_random);
}
void en_knob_text(const en_pattern *p,unsigned page,unsigned knob,char out[EN_TEXT]) {
    const en_settings *s=&p->settings;
    if(!en_knob_label(p, page, knob)[0]) {out[0]=0;return;}
    if(!en_knob_active(p,page,knob)) {text(out,"--");return;}
    if(page==0) switch(knob) {
        case 0:if (p->accent_every) number(out,p->accent_every,0,""); else text(out,"OFF");return;
        case 1:number(out,p->accent_strength,0,"");return;
        case 2:number(out,s->pulses,0,"");return;
        case 3:number(out,s->rotation,0,"");return;
        case 4:number(out,p->pitch_hold,0,"");return;
        case 5:text(out,roots[s->root]);return;
        case 6:text(out,en_scale_name(s->scale));return;
        case 7:number(out,s->octave_low,1,"");return;
        case 8:number(out,s->octave_high,1,"");return;
        default:number(out,s->velocity,0,"");return;
    }
    switch(knob) {
        case 0:out[0]='T';out[1]=(char)('1'+copy_source);out[2]=0;return;
        case 1:case 3:text(out,"TURN+");return;
        case 2:text(out,s->velocity_random?"ON":"OFF");return;
        case 4:text(out,p->pitch_fixed ? "FIXED" : "SCALE");return;
        case 5:number(out,s->velocity_min,0,"");return;
        case 6:number(out,s->velocity_max,0,"");return;
        case 7:gate_text(out,s->length);return;
        case 8:
            if (p->pitch_fixed) number(out,p->fixed_note,0,"");
            else if (p->pitch_jump) number(out,p->pitch_jump,0,"");
            else text(out,"OFF");
            return;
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
    if (page == 1 && knob == 9) return 1;
    if (page == 1 && (knob == 1 || knob == 3)) return d > 0;
    if (page == 0 && knob >= 1 && knob <= 3 && (d < -1 || d > 1)) {
        /* The panel can deliver several detents together. Saturate before doubling. */
        if (d < -64) d = -64;
        if (d > 64) d = 64;
        d *= 2;
    }
    if (status_target == p) en_status(0, 0);
    if (page == 0 && knob == 1) {
        p->accent_strength = (uint8_t)edit(p->accent_strength,d,0,127);
        return 1;
    }
    if (page == 0 && knob == 0) {
        int index = p->accent_every ? p->accent_every - 1 : 0;
        index = edit(index,d,0,3);
        p->accent_every = (uint8_t)(index ? index + 1 : 0);
        return 1;
    }
    if (page == 0 && knob == 4) { p->pitch_hold = (uint8_t)edit(p->pitch_hold,d,1,EN_MAX_PITCH_HOLD); return 1; }
    if (page == 1 && knob == 0) { copy_source = (unsigned)edit((int)copy_source,d,0,3); return 1; }
    if (page == 1 && knob == 4) { p->pitch_fixed = (uint8_t)edit(p->pitch_fixed,d,0,1); return 1; }
    if (page == 1 && knob == 8) {
        if (p->pitch_fixed) p->fixed_note = (uint8_t)edit(p->fixed_note,d,0,127);
        else p->pitch_jump = (uint8_t)edit(p->pitch_jump,d,0,EN_MAX_PITCH_JUMP);
        return 1;
    }
    en_settings s=p->settings;
    if (page == 0) {
        if (knob == 2) s.pulses = (uint8_t)edit(s.pulses,d,0,s.steps);
        else if (knob == 3) s.rotation = (uint8_t)edit(s.rotation,d,0,s.steps-1);
        else if (knob == 5) s.root = (uint8_t)edit(s.root,d,0,11);
        else if (knob == 6) s.scale = (uint8_t)edit(s.scale,d,0,EN_SCALES-1);
        else if (knob == 7) s.octave_low = (int8_t)edit(s.octave_low,d,-5,s.octave_high);
        else if (knob == 8) s.octave_high = (int8_t)edit(s.octave_high,d,s.octave_low,5);
        else s.velocity = (uint8_t)edit(s.velocity,d,1,127);
    } else {
        if (knob == 2) s.velocity_random = (uint8_t)edit(s.velocity_random,d,0,1);
        else if (knob == 5) s.velocity_min = (uint8_t)edit(s.velocity_min,d,1,s.velocity_max);
        else if (knob == 6) s.velocity_max = (uint8_t)edit(s.velocity_max,d,s.velocity_min,127);
        else s.length = (uint8_t)en_length_value((unsigned)edit((int)en_length_index(s.length),d,0,62));
    }
    en_configure(p,s);return 1;
}
