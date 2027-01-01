/* SPDX-License-Identifier: MIT */
#include "threshold.h"
void ts_scan_begin(struct ts_scan *s, uint32_t trim_start, uint32_t trim_end,
    uint32_t rate, uint32_t percent, uint32_t gap_ms)
{
    uint32_t i;
    s->trim_start=trim_start;s->trim_end=trim_end;s->rate=rate?rate:44100u;
    s->percent=percent;s->gap_ms=gap_ms;s->pad=s->rate*2u/1000u;
    s->minimum=s->level=s->peak=0;s->phase=0;s->cursor=trim_start;s->count=0;
    s->status=TS_OK;s->armed=1;s->envelope=s->top=s->floor=s->onset=s->jump=0;
    s->measured=0;s->floor_percent=TS_FLOOR;s->hits=0;
    for(i=0;i<TS_MAX;++i)s->starts[i]=0;
    if(trim_start>=trim_end || trim_end-trim_start<64u){s->phase=2;s->status=TS_SHORT;}
}
static void finish_empty(struct ts_scan *s)
{s->phase=2;s->status=TS_EMPTY;s->count=0;}
/* peak * percent / 100 without a 64-bit helper: the ColdFire package links no libgcc. */
static uint32_t share(uint32_t peak, uint32_t percent)
{return (peak/100u)*percent + (peak%100u)*percent/100u;}
static void add_hit(struct ts_scan *s, uint32_t frame)
{
    uint32_t start=frame>s->pad?frame-s->pad:0u, previous=s->starts[s->count-1u];
    if(start<s->trim_start)start=s->trim_start;
    if(start<previous+s->minimum) {
        if(frame<previous+s->minimum)return;
        start=frame;
    }
    if(start>=s->trim_end || s->trim_end-start<64u)return;
    if(s->count>=TS_MAX){s->phase=2;s->status=TS_TOO_MANY;return;}
    s->starts[s->count++]=start;
}
/* The peak only grows, so a hit at or under its share now never passes later. */
static void drop_quiet(struct ts_scan *s)
{
    uint32_t i, kept=0, least=share(s->peak,s->floor_percent);
    for(i=0;i<s->hits;++i)if(s->hit_top[i]>least) {
        s->hit_frame[kept]=s->hit_frame[i];s->hit_top[kept]=s->hit_top[i];++kept;
    }
    s->hits=kept;
}
static void remember(struct ts_scan *s)
{
    while(s->hits>=TS_HITS) {
        drop_quiet(s);
        /* At 100 percent none pass, so this ends. */
        if(s->hits>=TS_HITS)s->floor_percent+=10u;
    }
    if(s->top<=share(s->peak,s->floor_percent))return;
    s->hit_frame[s->hits]=s->onset;s->hit_top[s->hits++]=s->top;
}
/* A rise counts when its top is half again the dip before it, which no
 * threshold changes, and passes the threshold. */
static void settle(struct ts_scan *s)
{
    if(s->top-s->floor<s->floor/2u)return;
    if(!s->phase)remember(s);
    else if(s->top>s->level)add_hit(s,s->onset);
}
static void finish(struct ts_scan *s)
{
    if(s->phase==1u)s->phase=2;
    if(s->status==TS_OK && s->count<2u)finish_empty(s);
}
/* The peak is known: apply the threshold and the gap. */
static void place(struct ts_scan *s)
{
    uint32_t i, gap=s->gap_ms*(s->rate/1000u)+(s->gap_ms*(s->rate%1000u))/1000u;
    s->minimum=gap>64u?gap:64u;s->level=share(s->peak,s->percent);
    s->status=TS_OK;s->count=0;
    if(!s->peak || !s->level){finish_empty(s);return;}
    s->count=1;s->starts[0]=s->trim_start;s->phase=1;
    for(i=0;i<s->hits && s->phase==1u;++i)
        if(s->hit_top[i]>s->level)add_hit(s,s->hit_frame[i]);
    /* Quieter hits are missing. They only add slices (hits lie further apart
     * than the pad), so over 64 already is the answer: no second pass. */
    if(s->phase==1u && s->percent<s->floor_percent) {
        s->count=1;
        s->cursor=s->trim_start;s->armed=1;s->envelope=s->top=s->floor=s->onset=s->jump=0;
        return;
    }
    finish(s);
}
static void end_pass(struct ts_scan *s)
{
    if(!s->armed)settle(s);
    if(s->phase){finish(s);return;}
    s->measured=1;place(s);
}
unsigned ts_scan_choose(struct ts_scan *s, uint32_t percent, uint32_t gap_ms)
{
    if(s->phase && !s->measured)return 0;
    s->percent=percent;s->gap_ms=gap_ms;
    if(s->measured)place(s);
    return 1;
}
/* The release over span frames: envelope*span/release without a 64-bit
 * helper. A window as long as the release empties it. */
static uint32_t decay(uint32_t envelope, uint32_t release, uint32_t span)
{
    uint32_t drop;
    if(span>=release)return 0u;
    drop=(envelope/release)*span+(envelope%release)*span/release;
    if(!drop)drop=1u;
    return envelope>drop?envelope-drop:0u;
}
unsigned ts_scan_feed(struct ts_scan *s, uint32_t at, const int32_t *peaks, uint32_t count, uint32_t span)
{
    uint32_t i;
    if(!span)span=1u;
    if(s->phase>=2u)return 1;
    if(at!=s->cursor || (count && !peaks)){s->phase=2;s->status=TS_FAILED;return 1;}
    if(s->cursor>=s->trim_end) {
        end_pass(s);
        return s->phase>=2u;
    }
    for(i=0;i<count && s->phase<2u;++i) {
        int32_t sample=peaks[i]<0?0:peaks[i];
        uint32_t frame=s->cursor;
        uint32_t mag=(uint32_t)sample,release=s->rate/50u,before=s->envelope;
        if(!s->phase && mag>s->peak)s->peak=mag;
        /* Instant attack, release of about 20 ms. A held tone stays up
         * between its zero crossings, so it becomes one slice. */
        if(!release)release=1u;
        if(mag>=s->envelope)s->envelope=mag;
        else s->envelope=decay(s->envelope,release,span);
        /* Re-arm on a fall to half the hit's own top, never on the
         * threshold, so busy loops at a low THR still re-arm. */
        if(s->envelope>before && (s->armed || s->envelope-before>s->jump))
            {s->onset=frame;s->jump=s->envelope-before;}
        if(s->armed) {
            if(s->envelope>before){s->armed=0;s->top=s->envelope;}
            else if(s->envelope<s->floor)s->floor=s->envelope;
        }
        else if(s->envelope>s->top)s->top=s->envelope;
        else if(s->envelope<=s->top/2u){s->armed=1;settle(s);s->floor=s->envelope;}
        s->cursor=s->trim_end-frame>span?frame+span:s->trim_end;
        if(s->cursor>=s->trim_end) {
            end_pass(s);
            return s->phase>=2u;
        }
    }
    return s->phase>=2u;
}
