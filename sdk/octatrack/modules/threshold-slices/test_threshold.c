/* SPDX-License-Identifier: MIT */
#include "threshold.h"
#include <stdio.h>
static int fail;
#define CHECK(x) do { if(!(x)){ printf("FAIL %u\n",(unsigned)__LINE__); fail=1; return; } } while(0)
static void feed_all(struct ts_scan *s, const int32_t *peaks, uint32_t n)
{
    uint32_t guard=0;
    while(s->phase<2u && guard<n*4u) {
        uint32_t at=s->cursor, ask;
        ++guard;
        if(at>=n){ts_scan_feed(s,at,0,0,1);break;}
        ask=n-at>7u?7u:n-at;
        if(ts_scan_feed(s,at,peaks+at,ask,1))break;
    }
}
static void spikes(void)
{
    int32_t peaks[1000];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<1000;++i)peaks[i]=0;
    peaks[200]=peaks[500]=peaks[800]=1000;
    ts_scan_begin(&scan,0,1000,1000,50,0);
    feed_all(&scan,peaks,1000);
    CHECK(scan.phase==2 && scan.status==TS_OK && scan.count==4);
    CHECK(scan.starts[0]==0 && scan.starts[1]==198 && scan.starts[2]==498 && scan.starts[3]==798);
}
static void silence(void)
{
    int32_t peaks[200];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<200;++i)peaks[i]=0;
    ts_scan_begin(&scan,0,200,44100,40,50);
    feed_all(&scan,peaks,200);
    CHECK(scan.status==TS_EMPTY && scan.count==0);
}
static void too_many(void)
{
    enum { N=7000 };
    static int32_t peaks[N];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<N;++i)peaks[i]=0;
    for(i=0;i<64;++i)peaks[100u+i*100u]=1000;
    ts_scan_begin(&scan,0,N,1000,40,0);
    feed_all(&scan,peaks,N);
    CHECK(scan.status==TS_TOO_MANY);
}
static void within_limit(void)
{
    enum { N=7000 };
    static int32_t peaks[N];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<N;++i)peaks[i]=0;
    for(i=0;i<63;++i)peaks[100u+i*100u]=1000;
    ts_scan_begin(&scan,0,N,1000,40,0);
    feed_all(&scan,peaks,N);
    CHECK(scan.status==TS_OK && scan.count==64);
}
static void held(void)
{
    int32_t peaks[400];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<400;++i)peaks[i]=0;
    for(i=150;i<180;++i)peaks[i]=1000;
    peaks[300]=1000;
    ts_scan_begin(&scan,0,400,1000,50,0);
    feed_all(&scan,peaks,400);
    CHECK(scan.status==TS_OK && scan.count==3);
    CHECK(scan.starts[1]==148 && scan.starts[2]==298);
}
static void short_trim(void)
{
    struct ts_scan scan;
    ts_scan_begin(&scan,0,40,44100,40,50);
    CHECK(scan.status==TS_SHORT && ts_scan_feed(&scan,0,0,0,1)==1);
}
/* A rectified tone: each half-cycle falls to zero. One burst is one slice. */
static void tone_burst(void)
{
    enum { N=12000 };
    static int32_t peaks[N];
    struct ts_scan scan;
    uint32_t i;
    for(i=0;i<N;++i)peaks[i]=0;
    for(i=3000;i<9000;++i) {
        uint32_t pos=(i-3000u)%200u;
        if(pos>=100u)pos-=100u;
        peaks[i]=(int32_t)(pos*(100u-pos)*4u);
    }
    ts_scan_begin(&scan,0,N,44100,40,10);
    feed_all(&scan,peaks,N);
    CHECK(scan.status==TS_OK && scan.count==2);
    CHECK(scan.starts[1]>3000u-200u && scan.starts[1]<3200u);
}
/* The base's windows: each value the loudest of span frames, the last one cut
 * at n, fed up to 32 at a time as the module asks for them. */
static void feed_windows(struct ts_scan *s, const int32_t *frames, uint32_t n, uint32_t span)
{
    int32_t block[32];
    uint32_t guard=0;
    while(s->phase<2u && guard++<n) {
        uint32_t at=s->cursor, remain, ask, i, f;
        if(at>=n){ts_scan_feed(s,at,0,0,span);break;}
        remain=n-at;ask=remain/span+(remain%span?1u:0u);
        if(ask>32u)ask=32u;
        for(i=0;i<ask;++i) {
            int32_t loud=0;
            for(f=at+i*span;f<at+(i+1u)*span && f<n;++f)if(frames[f]>loud)loud=frames[f];
            block[i]=loud;
        }
        if(ts_scan_feed(s,at,block,ask,span))break;
    }
}
/* Two seconds of drum hits, each a sharp attack and a 60 ms tail, read
 * frame by frame and in 1 ms windows (44 frames): the same hits, each start
 * within one window of the frame-by-frame one. */
static void windows_match_frames(void)
{
    enum { N=88200, HITS=6 };
    static int32_t frames[N];
    static const uint32_t at[HITS]={4410,13230,24255,35280,52920,71000};
    static const int32_t loud[HITS]={30000,12000,26000,9000,28000,15000};
    struct ts_scan one, wide;
    uint32_t i, h;
    for(i=0;i<N;++i)frames[i]=(int32_t)(i*2654435761u>>24)%40;
    for(h=0;h<HITS;++h)
        for(i=0;i<2646u;++i)frames[at[h]+i]=(int32_t)((int64_t)loud[h]*(2646-(int32_t)i)/2646);
    ts_scan_begin(&one,0,N,44100,20,50);
    feed_all(&one,frames,N);
    ts_scan_begin(&wide,0,N,44100,20,50);
    feed_windows(&wide,frames,N,44u);
    CHECK(one.status==TS_OK && wide.status==TS_OK && one.count==HITS+1u && wide.count==one.count);
    CHECK(wide.peak==one.peak);
    for(i=1;i<one.count;++i)
        CHECK(wide.starts[i]+44u>=one.starts[i] && wide.starts[i]<=one.starts[i]+44u);
    /* Over 64 hits still refuses through windows (11025 Hz: 11-frame
     * windows, a 220-frame release, hits 1200 frames apart). */
    for(i=0;i<N;++i)frames[i]=0;
    for(h=0;h<70u;++h)frames[600u+h*1200u]=20000;
    ts_scan_begin(&one,0,N,11025,40,10);
    feed_all(&one,frames,N);
    ts_scan_begin(&wide,0,N,11025,40,10);
    feed_windows(&wide,frames,N,11u);
    CHECK(one.status==TS_TOO_MANY && wide.status==TS_TOO_MANY);
}
/* Hits a scan keeps, a refusal counted as more than any keeps. */
static uint32_t found(const struct ts_scan *s)
{return s->status==TS_TOO_MANY?TS_MAX+1u:s->count;}
/* Two seconds of a busy loop at 44.1 kHz: hits 150 ms apart with 60 ms tails
 * over a bed that never falls under 12 % of the peak, some of them 27 %
 * ghost notes. The envelope never reaches 5 % of the peak, where the old
 * scan re-armed at THR 10. */
static void busy_loop(int32_t *frames, uint32_t n)
{
    uint32_t i, h;
    for(i=0;i<n;++i)frames[i]=3600+(int32_t)((i*2654435761u>>24)%400u);
    for(h=0;h*6615u+2646u<n;++h) {
        int32_t loud=h%3u==2u?8000:(h%2u?20000:30000);
        for(i=0;i<2646u;++i) {
            int32_t level=(int32_t)((int64_t)loud*(2646-(int32_t)i)/2646);
            if(level>frames[h*6615u+i])frames[h*6615u+i]=level;
        }
    }
}
/* The tester's THR 10 shape: a busy loop finds every hit at THR 10, and at
 * least as many as at THR 40, which skips only the ghost notes. */
static void busy_loop_low_threshold(void)
{
    enum { N=88200 };
    static int32_t frames[N];
    struct ts_scan low, high;
    busy_loop(frames,N);
    ts_scan_begin(&low,0,N,44100,10,10);
    feed_windows(&low,frames,N,44u);
    ts_scan_begin(&high,0,N,44100,40,10);
    feed_windows(&high,frames,N,44u);
    CHECK(low.status==TS_OK && high.status==TS_OK);
    CHECK(low.count==13u && high.count==9u);
    CHECK(low.starts[1]+132u>=6615u && low.starts[1]<=6615u);
}
/* Every threshold from 1 to 100 on the same loop: turning it down never finds
 * fewer slices, read frame by frame and in windows. */
static void sweep(const int32_t *frames, uint32_t n, uint32_t rate, uint32_t gap, uint32_t span)
{
    struct ts_scan s;
    uint32_t percent, last=0;
    for(percent=100;percent>=1u;--percent) {
        ts_scan_begin(&s,0,n,rate,percent,gap);
        if(span>1u)feed_windows(&s,frames,n,span);else feed_all(&s,frames,n);
        CHECK(s.phase==2u && found(&s)>=last);
        last=found(&s);
    }
}
static void lower_threshold_never_fewer(void)
{
    enum { N=88200 };
    static int32_t frames[N];
    uint32_t i, seed=1u, loop;
    busy_loop(frames,N);
    sweep(frames,N,44100,10,1);sweep(frames,N,44100,10,44);sweep(frames,N,44100,0,44);
    /* Random loops: hits of random loudness, spacing and tail over a
     * random bed. */
    for(loop=0;loop<8u;++loop) {
        uint32_t bed, at=0;
        seed=seed*1664525u+1013904223u;bed=seed>>20;
        for(i=0;i<N;++i)frames[i]=(int32_t)(bed+((i*2654435761u>>24)%64u));
        while(at<N) {
            uint32_t loud, tail;
            seed=seed*1664525u+1013904223u;loud=1000u+(seed>>17);
            seed=seed*1664525u+1013904223u;tail=200u+(seed>>21);
            for(i=0;i<tail && at+i<N;++i) {
                int32_t level=(int32_t)(loud-(uint32_t)((uint64_t)loud*i/tail));
                if(level>frames[at+i])frames[at+i]=level;
            }
            seed=seed*1664525u+1013904223u;at+=300u+(seed>>20);
        }
        sweep(frames,N,44100,loop%3u*20u,loop%2u?44u:1u);
    }
}
/* What a scan answers, compared field by field. */
static int same_answer(const struct ts_scan *a, const struct ts_scan *b)
{
    uint32_t i;
    if(a->phase!=2u || b->phase!=2u || a->status!=b->status || a->peak!=b->peak)return 0;
    if(a->status==TS_TOO_MANY)return 1;
    if(a->count!=b->count)return 0;
    for(i=0;i<a->count;++i)if(a->starts[i]!=b->starts[i])return 0;
    return 1;
}
/* The remembered hits answer like a second pass over the audio, for every
 * threshold and gap, also when more hits pass than are remembered, and also
 * when the knobs move while the first pass runs. */
static void choose_matches_second_pass(void)
{
    enum { N=600000 };
    static int32_t frames[N];
    static struct ts_scan one, two, moved;
    static const uint32_t gaps[4]={0,10,100,400};
    uint32_t loop, i, seed=7u, percent, g, raised=0, placed=0, refused=0;
    for(loop=0;loop<12u;++loop) {
        uint32_t at=0, step=loop<6u?900u:6000u;
        for(i=0;i<N;++i)frames[i]=(int32_t)((i*2654435761u>>24)%20u);
        while(at<N) {
            uint32_t loud;
            seed=seed*1664525u+1013904223u;loud=500u+(seed>>18);
            /* Half the loops grow, so early hits fall under the peak's share. */
            if(loop&1u)loud=loud/8u+(uint32_t)((uint64_t)loud*at/N);
            for(i=0;i<300u && at+i<N;++i)frames[at+i]=(int32_t)(loud-loud*i/300u);
            seed=seed*1664525u+1013904223u;at+=step+seed%step;
        }
        ts_scan_begin(&one,0,N,44100,40,50);
        feed_windows(&one,frames,N,44u);
        CHECK(one.phase==2u && one.measured && one.hits<=TS_HITS);
        if(one.floor_percent>TS_FLOOR)++raised;
        for(percent=1;percent<=100u;percent+=percent<10u?3u:10u)for(g=0;g<4u;++g) {
            two=one;two.floor_percent=101u;two.hits=0; /* nothing remembered counts: read again */
            CHECK(ts_scan_choose(&two,percent,gaps[g]) && two.phase==1u);
            feed_windows(&two,frames,N,44u);
            CHECK(ts_scan_choose(&one,percent,gaps[g]));
            if(one.phase==2u){++placed;if(percent<one.floor_percent){CHECK(one.status==TS_TOO_MANY);++refused;}}
            else feed_windows(&one,frames,N,44u);
            CHECK(same_answer(&one,&two));
            ts_scan_begin(&moved,0,N,44100,90,0);
            ts_scan_feed(&moved,0,frames,1u,1u);
            CHECK(ts_scan_choose(&moved,percent,gaps[g]) && !moved.phase && moved.cursor==1u);
        }
    }
    CHECK(raised && placed && refused);
    printf("%u refused without a second pass\n",(unsigned)refused);
}
static void nothing_to_choose_from(void)
{
    struct ts_scan s;
    int32_t quiet=0;
    ts_scan_begin(&s,0,40,44100,40,50);
    CHECK(s.status==TS_SHORT && !ts_scan_choose(&s,50,50));
    ts_scan_begin(&s,0,4000,44100,40,50);
    ts_scan_feed(&s,9,&quiet,1u,1u);
    CHECK(s.status==TS_FAILED && !ts_scan_choose(&s,50,50));
}
int main(void)
{
    spikes();silence();too_many();within_limit();held();short_trim();tone_burst();windows_match_frames();
    busy_loop_low_threshold();lower_threshold_never_fewer();
    choose_matches_second_pass();nothing_to_choose_from();
    if(fail)return 1;
    puts("PASS: threshold scan");
    return 0;
}
