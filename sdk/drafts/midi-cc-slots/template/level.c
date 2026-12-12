/* SPDX-License-Identifier: MIT
 * Independent LEVEL CC. All storage stays in the stopped profile service;
 * these UI callbacks only edit cached state and send bounded MIDI messages.
 * The selector is a draw overlay, never a stock window retaining our pointers.
 */
#include "template.h"
static unsigned shown,claimed,finish_key,chosen_track,chosen_cc,chosen_epoch;
static int residual;
static char level_text[]="000";
static char title[]="LEVEL CC T1",display_value[]="CC000";

static void close_selector(void){shown=claimed=0;residual=0;mm_level_redraw();}
static int selection_context(void){
    unsigned track,channel,cc,value,epoch;
    return mm_level_context(&track,&channel)==2&&track==chosen_track&&
        mm_level_state(track,&cc,&value,&epoch)&&epoch==chosen_epoch;
}
static unsigned clamp(int v,unsigned max){return v<0?0:(unsigned)v>max?max:(unsigned)v;}
static int bounded_delta(int delta){return delta>512?512:delta< -512?-512:delta;}
static int steps(int delta){
    /* Only CC selection uses quarter-detent precision. Live levels use the
     * native panel delta directly, just like stock audio-track LEVEL. */
    residual+=bounded_delta(delta);int n=residual/4;residual-=n*4;return n;
}
void mm_level_tick(void){
    if(shown&&!selection_context())close_selector();
}
int mm_level_key(int code,int pressed){
    /* Key zero is TRIG1, not a pending YES/NO release. */
    if(finish_key&&finish_key==(unsigned)code){if(!pressed)finish_key=0;return 1;}
    if(shown){
        if(!selection_context()){close_selector();return 0;}
        if(code==0x31||code==0x32){
            if(pressed){if(code==0x31)(void)mm_level_assign(chosen_track,chosen_cc);finish_key=(unsigned)code;close_selector();}
            return 1;
        }
        if(code==0x33||code==0x20){if(pressed){chosen_cc=clamp((int)chosen_cc+(code==0x33?1:-1),128);mm_level_redraw();}return 1;}
        if(code==0x3e)return 1;
        close_selector();return 0;
    }
    if(code!=0x3e)return 0;
    unsigned track,channel,cc,value,epoch;
    if(mm_level_context(&track,&channel)!=2||mm_level_modified()||!mm_level_state(track,&cc,&value,&epoch)){claimed=0;return 0;}
    if(pressed){claimed=1;return 1;}
    if(!claimed)return 0;
    claimed=0;shown=1;chosen_track=track;chosen_cc=cc;chosen_epoch=epoch;residual=0;mm_level_redraw();return 1;
}
int mm_level_enc(int encoder,int delta){
    if(claimed&&delta)claimed=0; /* A press-and-turn never opens the selector. */
    if(shown){
        if(!selection_context()){close_selector();return 0;}
        if(encoder!=6){close_selector();return 0;}
        chosen_cc=clamp((int)chosen_cc+steps(delta),128);mm_level_redraw();return 1;
    }
    unsigned track,channel,cc,value,epoch;
    if(encoder!=6||mm_level_context(&track,&channel)!=1||mm_level_modified()||
       !mm_level_state(track,&cc,&value,&epoch)||!cc){residual=0;return 0;}
    if(channel<1||channel>16){residual=0;return 1;}
    unsigned next=clamp((int)value+bounded_delta(delta),127);
    if(next!=value&&mm_level_value(track,next)){mm_level_send(channel,cc-1,next);mm_level_redraw();}
    return 1;
}
static const char *assignment_label(unsigned cc){
    if(!cc)return "OFF";
    unsigned v=cc-1;
    display_value[2]=(char)('0'+v/100);display_value[3]=(char)('0'+v/10%10);display_value[4]=(char)('0'+v%10);
    return display_value;
}
static void pixel(unsigned char *frame,unsigned x,unsigned y,unsigned on){
    unsigned at=x*8u+7u-y/8u,bit=1u<<(y&7u);
    if(on)frame[at]|=(unsigned char)bit;else frame[at]&=(unsigned char)~bit;
}
void mm_level_draw(unsigned char *frame){
    if(!frame)return;
    if(!shown){
        unsigned track,channel,cc,value,epoch;
        int context=mm_level_context(&track,&channel);
        if(!context||!mm_level_state(track,&cc,&value,&epoch))return;
        if(context==2){
            /* The unused left pane names LEVEL's assignment and gesture. */
            mm_level_text(frame,18,23,"LEVEL CC");
            mm_level_text(frame,cc?24:28,34,assignment_label(cc));
            mm_level_text(frame,26,45,"PUSH");return;
        }
        if(context!=1||mm_level_modified()||!cc)return;
        /* Audio-track presentation: centered value above the two tick
         * rails and narrow filled level column. No native audio state edits. */
        for(unsigned x=44;x<59;x++)for(unsigned y=1;y<32;y++)pixel(frame,x,y,0);
        level_text[0]=(char)('0'+value/100);level_text[1]=(char)('0'+value/10%10);level_text[2]=(char)('0'+value%10);
        unsigned digits=value>=100?3:value>=10?2:1;
        mm_level_text(frame,51-(int)(digits*2),3,level_text+3-digits);
        for(unsigned y=11;y<=29;y+=3){
            pixel(frame,45,y,1);pixel(frame,46,y,1);
            pixel(frame,55,y,1);pixel(frame,56,y,1);
        }
        unsigned top=29u-value*18u/127u;
        for(unsigned x=49;x<=52;x++)for(unsigned y=top;y<=29;y++)pixel(frame,x,y,1);
        return;
    }
    if(!selection_context())return;
    for(unsigned x=14;x<114;x++)for(unsigned y=13;y<53;y++)pixel(frame,x,y,x==14||x==113||y==13||y==52);
    title[10]=(char)('1'+chosen_track);
    mm_level_text(frame,23,17,title);
    mm_level_text(frame,49,29,assignment_label(chosen_cc));
    mm_level_text(frame,20,42,"YES:SET NO:CANCEL");
}
