/* SPDX-License-Identifier: MIT
 * CREATE THRESHOLD SLICES. Instrument access is the shared sample-editor API.
 * Includes are relative to sdk/octatrack/modules/threshold-slices/.
 */
#include "../../../runtime/loader/modwerk_module.h"
#include "../../../machines/octatrack/include/modwerk_sample_editor.h"
#include "threshold.h"
#include "device_font.h"

#define YES 0x31
#define NO 0x32
#define UP 0x33
#define DOWN 0x20
/* The base reads a block on its engine task, and every call to read() checks
 * the whole source again. So ask for one block, leave it alone while the
 * engine works, and collect it READ_EVERY ticks later. */
#define READ_EVERY 3u
static const uint32_t levels[10]={10,20,30,40,50,60,70,80,90,100};
static const uint32_t gaps[6]={10,20,50,100,200,400};
static const struct modwerk_sample_editor_api *editor;
static const struct modwerk_sample_editor_read_api *reader;
/* The slices the sample has already are never read, only counted, so the
 * proposal for replace() is built in their place. */
static union {
    struct modwerk_sample_view view;
    struct { uint32_t head[10]; struct modwerk_sample_grid proposal; } edit;
} source;
#define view source.view
#define proposal source.edit.proposal
typedef char ts_proposal_leaves_the_view[
    __builtin_offsetof(struct modwerk_sample_view,records)==sizeof source.edit.head &&
    sizeof source==sizeof(struct modwerk_sample_view)?1:-1];
static struct ts_scan scan;
static int32_t block[MODWERK_SAMPLE_READ_FRAMES];
static uint32_t got_frames;
static uint32_t token,active,level=3,gap=2,channel,reply,unsupported,pending_confirm;
static int encoder_counts[3];
static uint32_t consumed[2];
#define COUNTS_PER_STEP 4

static uint32_t asked,rest; /* the block asked for; ticks until read() is called again */
static union ts_device_popup popup;
static uint32_t popup_shown; /* shown() of what popup holds; 0: nothing drawn yet */
/* The trim's waveform: the loudest peak under each column of the popup's lower
 * box, kept from the blocks the scan reads anyway. */
#define WAVE_X 7u
#define WAVE_COLUMNS 114u
#define WAVE_TOP 35u /* a slice's line runs from here to the box's last row */
#define WAVE_LAST 52u
#define WAVE_MIDDLE 44u
#define WAVE_HALF 8u
#define WAVE_NEAR 5u /* lines closer than this keep the waveform before the later one */
static uint16_t wave[WAVE_COLUMNS]; /* peak >> wave_shift, which grows with the peak */
static uint32_t wave_shift,wave_filled; /* columns read so far */
static uint32_t wave_whole,wave_part; /* frames a column: whole, and 114ths left over */
static void wave_reset(void)
{
    uint32_t i,length=view.trim_end-view.trim_start;
    for(i=0;i<WAVE_COLUMNS;++i)wave[i]=0;
    wave_filled=wave_shift=0;
    wave_whole=length/WAVE_COLUMNS;wave_part=length%WAVE_COLUMNS;
    popup_shown=0; /* another sound can end in the same numbers */
}
/* The frame, from the trim start, where a column begins. No 64-bit helper. */
static uint32_t wave_edge(uint32_t column)
{
    return column*wave_whole+column*wave_part/WAVE_COLUMNS;
}
/* The column a frame falls in, looking from one at or before it. */
static uint32_t wave_column(uint32_t column,uint32_t into)
{
    while(column+1u<WAVE_COLUMNS && wave_edge(column+1u)<=into)++column;
    return column;
}
/* Peaks as ts_scan_feed takes them, before it moves the cursor. */
static void wave_add(uint32_t at,const int32_t *peaks,uint32_t count,uint32_t span)
{
    uint32_t i,column,into=at-view.trim_start,length=view.trim_end-view.trim_start;
    if(scan.phase || at!=scan.cursor)return; /* a second pass reads the same sound */
    column=wave_filled?wave_filled-1u:0u;
    for(i=0;i<count && into<length;++i) {
        uint32_t peak=peaks[i]>0?(uint32_t)peaks[i]:0u;
        uint32_t end=length-into>span?into+span:length;
        while(peak>>wave_shift>0xffffu) {
            uint32_t c;
            for(c=0;c<WAVE_COLUMNS;++c)wave[c]>>=1;
            ++wave_shift;
        }
        peak>>=wave_shift;
        column=wave_column(column,into);
        for(;;) { /* a short trim has windows wider than a column */
            if(peak>wave[column])wave[column]=(uint16_t)peak;
            if(column+1u>=WAVE_COLUMNS || wave_edge(column+1u)>=end)break;
            ++column;
        }
        wave_filled=column+1u;
        into=end;
    }
}
static void close_editor(void)
{
    if(active && editor)editor->cancel(token);
    active=0;token=0;editor=0;reader=0;pending_confirm=0;unsupported=0;
    encoder_counts[0]=encoder_counts[1]=encoder_counts[2]=0;
}
static int readable(void)
{
    return active && reader && !unsupported && view.frames && view.trim_start<view.trim_end;
}
/* The hits depend on the channel only. Threshold and gap reuse them. */
static void restart(int same_audio)
{
    pending_confirm=0;reply=MODWERK_SAMPLE_OK;
    if(!readable())return;
    if(!same_audio || !ts_scan_choose(&scan,levels[level],gaps[gap])) {
        ts_scan_begin(&scan,view.trim_start,view.trim_end,view.frame_rate,levels[level],gaps[gap]);
        wave_reset();
    }
    asked=0xffffffffu;rest=0;
}
/* One peak per millisecond: a start lands within 1 ms of its rise, and a
 * request of 32 windows covers 32 ms of the sample. */
static uint32_t window(void)
{
    uint32_t span=view.frame_rate/1000u;
    if(!span)span=1u;
    return span>MODWERK_SAMPLE_READ_SPAN?MODWERK_SAMPLE_READ_SPAN:span;
}
static void pull(void)
{
    uint32_t step,span=window();
    if(!readable() || scan.phase>=2u)return;
    if(rest){--rest;return;}
    for(step=0;step<4u && scan.phase<2u;++step) { /* collect one block, ask for the next */
        uint32_t remain=scan.cursor<view.trim_end?view.trim_end-scan.cursor:0u,ask,why;
        if(!remain){ts_scan_feed(&scan,scan.cursor,0,0,span);break;}
        /* The base reads pairs. The last frame of the file has no partner, so
         * count it as silence and let the scan finish. */
        if(remain==1u && scan.cursor+1u>=view.frames) {
            int32_t quiet=0;
            wave_add(scan.cursor,&quiet,1u,1u);
            ts_scan_feed(&scan,scan.cursor,&quiet,1u,1u);
            continue;
        }
        ask=remain/span+(remain%span?1u:0u);
        if(ask>MODWERK_SAMPLE_READ_FRAMES)ask=MODWERK_SAMPLE_READ_FRAMES;
        why=reader->read(token,scan.cursor,ask,span,channel,block,MODWERK_SAMPLE_READ_FRAMES,&got_frames);
        if(why==MODWERK_SAMPLE_BUSY) {
            /* A late block is asked for again every second tick: that call
             * also restarts engine work the base had to put off. */
            rest=asked==scan.cursor?1u:READ_EVERY-1u;asked=scan.cursor;
            reply=MODWERK_SAMPLE_BUSY;return;
        }
        reply=MODWERK_SAMPLE_OK;
        if(why==MODWERK_SAMPLE_STALE){close_editor();return;}
        if(why!=MODWERK_SAMPLE_OK || !got_frames){scan.phase=2;scan.status=TS_FAILED;return;}
        wave_add(scan.cursor,block,got_frames,span);
        ts_scan_feed(&scan,scan.cursor,block,got_frames,span);
    }
}
static void confirm_when_ready(void)
{
    uint32_t i;
    if(!readable() || scan.phase<2u || scan.status!=TS_OK || scan.count<2u){pending_confirm=0;return;}
    proposal.count=scan.count;
    for(i=0;i<TS_MAX;++i)proposal.starts[i]=i<scan.count?scan.starts[i]:0;
    reply=editor->replace(token,&proposal);
    pending_confirm=reply==MODWERK_SAMPLE_BUSY;
    if(reply==MODWERK_SAMPLE_CONFIRMING){active=0;token=0;editor=0;reader=0;}
}
void ts_device_open(uint32_t opened,const struct modwerk_sample_editor_api *api)
{
    close_editor();
    if(!opened || !api || api->abi!=MODWERK_SAMPLE_EDITOR_ABI || api->bytes<sizeof *api ||
       !api->copy || !api->confirm || !api->cancel || !api->replace)return;
    editor=api;token=opened;active=1;reply=MODWERK_SAMPLE_OK;
    if(api->bytes<sizeof(struct modwerk_sample_editor_read_api)){unsupported=1;return;}
    reader=(const struct modwerk_sample_editor_read_api *)api;
    if(!reader->read){unsupported=1;reader=0;return;}
    if(editor->copy(token,&view)!=MODWERK_SAMPLE_OK){close_editor();return;}
    restart(0);
}
const struct modwerk_sample_action ts_sample_action={
    MODWERK_SAMPLE_EDITOR_ABI,MODWERK_SAMPLE_ACTION_BYTES,0x54534c31u,
    MODWERK_SAMPLE_ACTION_TEMPO_FREE, /* slices come from the audio: a moving tempo keeps the page open */
    ts_device_open,
    "CREATE THRESHOLD SLICES",{0,0,0}
};
void module_tick(struct modwerk_runtime_api *api)
{
    if(pending_confirm && readable() && scan.phase>=2u)confirm_when_ready();
    else pull();
    api->value=0x54530000u | (active?0x100u:0u) | (pending_confirm?0x200u:0u) | (reply<<10) | scan.status;
}
static int step_value(int current,int delta,int count)
{
    int next=current+delta;
    if(next<0)next=0;
    if(next>=count)next=count-1;
    return next;
}
static int adjust(int encoder,int delta)
{
    if(encoder==0)level=(uint32_t)step_value((int)level,delta,(int)(sizeof levels/sizeof levels[0]));
    else if(encoder==1)gap=(uint32_t)step_value((int)gap,delta,(int)(sizeof gaps/sizeof gaps[0]));
    else channel=(uint32_t)step_value((int)channel,delta,3);
    restart(encoder!=2);return 1;
}
int module_enc(int encoder,int delta)
{
    int *counts,steps;
    if(!active)return 0;
    if(encoder>=3 && encoder<6)return 1;
    if(encoder<0 || encoder>=6){close_editor();return 0;}
    if(unsupported)return 1;
    pending_confirm=0;
    counts=&encoder_counts[encoder];
    if((*counts>0 && delta<0) || (*counts<0 && delta>0))*counts=0;
    steps=delta/COUNTS_PER_STEP;
    *counts+=delta%COUNTS_PER_STEP;
    steps+=*counts/COUNTS_PER_STEP;
    *counts%=COUNTS_PER_STEP;
    return steps?adjust(encoder,steps):1;
}
int module_key(int code,int pressed)
{
    uint32_t mask,bank;
    if(code<0 || code>=64)return 0;
    mask=1u<<((unsigned)code%32u);bank=(unsigned)code/32u;
    if(!pressed) {
        if(!(consumed[bank]&mask))return 0;
        consumed[bank]&=~mask;return 1;
    }
    if(consumed[bank]&mask)return 1;
    if(!active)return 0;
    if(code!=YES && code!=NO && code!=UP && code!=DOWN){close_editor();return 0;}
    consumed[bank]|=mask;
    if(code==NO){close_editor();return 1;}
    if(code==UP || code==DOWN || unsupported)return 1;
    if(scan.phase<2u)return 1;
    pending_confirm=1;confirm_when_ready();return 1;
}
static void text(char *out,const char *in)
{while(*in)*out++=*in++;*out=0;}
static char *number(char *out,uint32_t value)
{
    if(value>=100)*out++=(char)('0'+value/100u);
    if(value>=10)*out++=(char)('0'+value/10u%10u);
    *out++=(char)('0'+value%10u);*out=0;return out;
}
static void center(unsigned char *frame,uint32_t x,uint32_t width,uint32_t y,const char *value)
{
    uint32_t n=0,pixels;while(value[n])++n;
    pixels=n?4u*n-1u:0;
    ts_device_small_text(frame,x+(pixels<width?(width-pixels)/2u:0u),y,value);
}
static void right(unsigned char *frame,uint32_t edge,uint32_t y,const char *value)
{
    uint32_t n=0,pixels;while(value[n])++n;
    pixels=n?4u*n-1u:0;
    ts_device_small_text(frame,pixels<=edge+1u?edge+1u-pixels:0u,y,value);
}
static uint32_t progress(void)
{
    uint32_t span=view.trim_end-view.trim_start,into;
    if(scan.phase>=2u)return 100u;
    if(!span || scan.cursor<view.trim_start)return 0;
    into=scan.cursor-view.trim_start;if(into>span)into=span;
    return into/(span/100u+1u);
}
/* Everything the popup shows, so an unchanged popup is copied, not drawn again. */
static uint32_t shown(void)
{
    uint32_t done=scan.phase>=2u,result=done?scan.count:progress();
    return level | gap<<4 | channel<<7 | (unsupported?1u:0u)<<9 | done<<10 |
        (done?scan.status&7u:0u)<<12 | (done?reply&15u:0u)<<15 | (view.count?1u:0u)<<19 | (result&127u)<<20 |
        (!view.frames || view.trim_end<=view.trim_start?1u:0u)<<27 | 1u<<31;
}
/* The waveform, scaled to its loudest point; a dotted line at the threshold,
 * which a hit must pass; and a full-height line where each proposed slice
 * starts, with a dark column either side to set it off where there is room. */
static void compose_wave(unsigned char *frame)
{
    uint32_t i,column=0,before=0,unit=(scan.peak>>wave_shift)/(WAVE_HALF+1u)+1u;
    if(unsupported || !view.frames || view.trim_end<=view.trim_start)return;
    for(i=0;i<wave_filled;++i) {
        uint32_t half=wave[i]/unit;
        if(half>WAVE_HALF)half=WAVE_HALF;
        ts_device_column(frame,WAVE_X+i,WAVE_MIDDLE-half,WAVE_MIDDLE+half);
    }
    if(scan.phase<2u)return;
    if(scan.level) { /* 0 until the peak is known */
        uint32_t half=(scan.level>>wave_shift)/unit;
        if(half>WAVE_HALF)half=WAVE_HALF;
        if(!half)half=1;
        for(i=1;i<WAVE_COLUMNS;i+=4u) {
            ts_device_dot(frame,WAVE_X+i,WAVE_MIDDLE-half);
            ts_device_dot(frame,WAVE_X+i,WAVE_MIDDLE+half);
        }
    }
    if(scan.status!=TS_OK || scan.count<2u)return;
    for(i=0;i<scan.count && i<TS_MAX;++i) {
        column=wave_column(column,scan.starts[i]-view.trim_start);
        /* The sound before a start is the tail of the last hit; the dark
         * column after a line is what sets it off from its own hit. */
        if(column && (!i || before+WAVE_NEAR<=column))ts_device_clear(frame,WAVE_X+column-1u,WAVE_TOP,1u,WAVE_LAST-WAVE_TOP+1u);
        if(column+1u<WAVE_COLUMNS)ts_device_clear(frame,WAVE_X+column+1u,WAVE_TOP,1u,WAVE_LAST-WAVE_TOP+1u);
        ts_device_column(frame,WAVE_X+column,WAVE_TOP,WAVE_LAST);
        before=column;
    }
}
static void compose(unsigned char *frame)
{
    char line[32],*at;
    ts_device_text_at(frame,4,4,"THRESHOLD SLICES");
    ts_device_invert(frame,4,3,120,9);
    ts_device_dashed_box(frame,6,15,81,19);
    ts_device_dashed_box(frame,33,15,1,19);
    ts_device_dashed_box(frame,60,15,1,19);
    ts_device_dashed_box(frame,6,34,116,20);
    compose_wave(frame);
    center(frame,7,26,18,"THR");
    center(frame,34,25,18,"GAP");
    center(frame,61,26,18,"CH");
    center(frame,6,81,56,"YES:OK NO:BACK");
    number(line,levels[level]);center(frame,7,26,26,line);
    number(line,gaps[gap]);center(frame,34,25,26,line);
    center(frame,61,26,26,channel==1?"L":channel==2?"R":"L+R");
    if(unsupported)text(line,"NO READ");
    else if(!view.frames || (view.trim_end<=view.trim_start))text(line,"EMPTY");
    else if(scan.phase<2u) {
        at=number(line,progress());text(at,"%");
    }     else if(scan.status==TS_TOO_MANY)text(line,"OVER64");
    else if(scan.status==TS_SHORT)text(line,"SHORT");
    else if(scan.status==TS_EMPTY)text(line,"EMPTY");
    else if(scan.status!=TS_OK)text(line,"CHECK");
    else if(reply==MODWERK_SAMPLE_BUSY)text(line,"WAIT");
    else if(reply!=MODWERK_SAMPLE_OK)text(line,"REFUSED");
    else if(scan.count<2u)text(line,"EMPTY");
    else text(line,view.count?"REPLACE":"CREATE");
    right(frame,120,18,line);
    /* The count shows only for a finished result. A refused or failed scan
     * stopped early, so a count there would read as "found nothing". */
    if(scan.phase>=2u && (scan.status==TS_OK || scan.status==TS_EMPTY)) {
        at=number(line,scan.status==TS_OK && scan.count>=2u?scan.count:0);text(at," SLICE");
        right(frame,120,26,line);
    }
    ts_device_box(frame,3,1,122,62);
}
/* The base calls this for every composed frame. Drawing the popup pixel by
 * pixel each time kept the UI task busy while a pattern played, so it is drawn
 * once per change and copied from here. */
void module_draw(unsigned char *frame)
{
    uint32_t now;
    if(!active || !frame)return;
    now=shown();
    if(now!=popup_shown) {
        ts_device_blank(&popup);
        compose(popup.bytes);
        popup_shown=now;
    }
    ts_device_copy(frame,&popup);
}
