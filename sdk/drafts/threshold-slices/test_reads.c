/* SPDX-License-Identifier: MIT
 * The module's reads against a model of the base: one block armed at a time,
 * finished by an engine that needs a few ticks. Counts the calls to read(),
 * each of which costs the UI task a full check of the source. */
#include "device_module.c"
#include <stdio.h>
#include <string.h>
#define N 441000u /* ten seconds */
static int32_t audio[N];
static uint32_t armed_at,armed,left,engine_ticks,calls,blocks,stale_after,cancels,put_off;
static unsigned fake_copy(uint32_t t,struct modwerk_sample_view *v)
{(void)t;memset(v,0,sizeof *v);v->frames=v->trim_end=N;v->frame_rate=44100u;return MODWERK_SAMPLE_OK;}
static unsigned fake_grid(uint32_t t,const struct modwerk_sample_grid *g){(void)t;(void)g;return MODWERK_SAMPLE_OK;}
static void fake_cancel(uint32_t t){(void)t;++cancels;}
static unsigned fake_read(uint32_t t,uint32_t frame,uint32_t count,uint32_t span,uint32_t ch,
    int32_t *peaks,uint32_t cap,uint32_t *got)
{
    uint32_t i,f;
    (void)t;(void)ch;(void)cap;++calls;
    if(stale_after && calls>=stale_after)return MODWERK_SAMPLE_STALE;
    if(!armed || armed_at!=frame){armed=1;armed_at=frame;left=engine_ticks;return MODWERK_SAMPLE_BUSY;}
    if(put_off){put_off=0;left=engine_ticks;return MODWERK_SAMPLE_BUSY;} /* the poll restarts put-off work */
    if(left)return MODWERK_SAMPLE_BUSY;
    for(i=0;i<count;++i) {
        peaks[i]=0;
        for(f=frame+i*span;f<frame+(i+1u)*span && f<N;++f)if(audio[f]>peaks[i])peaks[i]=audio[f];
    }
    armed=0;*got=count;++blocks;return MODWERK_SAMPLE_OK;
}
static struct modwerk_sample_editor_read_api api;
static uint32_t run(uint32_t most)
{
    struct modwerk_runtime_api tick;uint32_t n=0;
    memset(&tick,0,sizeof tick);
    while(active && scan.phase<2u && n<most){module_tick(&tick);if(left && !put_off)--left;++n;}
    return n;
}
#define CHECK(x) do { if(!(x)){ printf("FAIL %u\n",(unsigned)__LINE__); return 1; } } while(0)
int main(void)
{
    uint32_t i,h,ticks,need=(N+44u*32u-1u)/(44u*32u),first;
    for(h=0;h<20u;++h)for(i=0;i<3000u;++i)audio[h*22050u+500u+i]=(int32_t)((3000u-i)*(h%2u?3u:9u));
    api.options.base.abi=MODWERK_SAMPLE_EDITOR_ABI;api.options.base.bytes=sizeof api;
    api.options.base.copy=fake_copy;api.options.base.confirm=fake_grid;api.options.base.replace=fake_grid;
    api.options.base.cancel=fake_cancel;api.read=fake_read;
    for(engine_ticks=1;engine_ticks<=9u;++engine_ticks) {
        calls=blocks=armed=left=0;level=1;gap=2;channel=0;
        ts_device_open(1,&api.options.base);ticks=run(100000);
        CHECK(active && scan.status==TS_OK && scan.count==20u && blocks==need);
        /* At most two calls a block while the engine keeps up, and no more
         * than one extra for every second tick it is late. */
        CHECK(calls<=blocks*(2u+(engine_ticks>5u?(engine_ticks-4u)/2u:0u))+1u);
        CHECK(ticks<=need*(engine_ticks>5u?engine_ticks+1u:5u)+2u);
        if(engine_ticks==3u)printf("%u blocks, %u ticks, %u calls\n",(unsigned)blocks,(unsigned)ticks,(unsigned)calls);
    }
    /* A finished scan answers THR and GAP without another read. */
    engine_ticks=3;calls=0;first=scan.count;
    CHECK(adjust(0,3) && scan.phase==2u && scan.count<first && !calls);
    CHECK(adjust(0,-3) && scan.phase==2u && scan.count==first && !calls);
    CHECK(adjust(1,3) && scan.phase==2u && !calls);
    /* Another channel reads again. */
    CHECK(adjust(2,1) && scan.phase==0u && run(100000) && calls && scan.phase==2u);
    /* Turned in mid-scan, the scan goes on from where it is. */
    adjust(2,-1);run(200);first=scan.cursor;CHECK(first && scan.phase==0u);
    CHECK(adjust(0,1) && scan.cursor==first && !scan.phase);
    /* Work the base put off starts again at the next poll. */
    put_off=1;run(100000);CHECK(active && scan.phase==2u && scan.status==TS_OK);
    /* A source change ends the page and reads no more. */
    ts_device_open(1,&api.options.base);calls=0;stale_after=20;run(100000);
    CHECK(!active && calls==20u);
    puts("PASS: spaced reads");return 0;
}
