/* Compile the same grid, seed and pixel routines as the ColdFire. */
#define JJ_HOST
#include <stdint.h>
#include <assert.h>

static uint8_t host_pattern[36568], host_lanes[8*72];
static unsigned host_track, host_ctr, host_tick, host_now;
static unsigned read8(unsigned at) {
    if(at==0x80006500u+host_track) return 1;
    if(at==0x800064d0u+host_track) return host_ctr;
    if(at==0x800064f0u+host_track) return host_tick;
    assert(at>=0x80000810u && at-0x80000810u<sizeof host_lanes);
    return host_lanes[at-0x80000810u];
}
#define READ32(x) ((x)==0x46104cf0 ? host_now : 1u)
#define READ8(x) read8(x)
#include "clock.c"
#include <stdio.h>
#include <string.h>
static u8 pat[36568];

static u32 model(u32 v) {
    int32_t h=(((int64_t)((int32_t)(v<<8)>>8)*0x6b2a4d)>>23)^v;
    h=(int32_t)((u32)h<<8)>>8;
    return (((int64_t)h*0x3f1c7b>>23)^((h&0xffffff)>>9))&0xffffff;
}
static unsigned lit(u8 *f,int x,int y) { return f[8*x+7-(y>>3)]>>(y&7)&1; }
/* Drive both real stream callbacks in alternating order. Reusing the
 * first clock or reading the other slot's STPS must fail this check. */
static void paired_slots(void) {
    u8 part[6322]={0};
    host_pattern[0x8e53]=16;
    host_pattern[0x8e54]=2;
    for(unsigned t=0;t<8;t++) {
        host_track=t;
        unsigned a=insert(t,3), b=insert(t,4);
        assert(a==t && b==t+8);
        assert(main_values(part,a)==part+0x126+24*t);
        assert(main_values(part,b)==part+0x12c+24*t);
        assert(setup_values(part,a)==part+0x2feu+30*t);
        assert(setup_values(part,b)==part+0x304+30*t);
        host_lanes[72*t+55]=t;
        host_lanes[72*t+61]=63-t;
        u16 first[3], second[3];
        for(unsigned n=0;n<130;n++) {
            host_ctr=(n+1)%16;
            for(unsigned k=0;k<2;k++) {
                host_tick=1-k;
                host_now+=46080;
                if(n&1) jj_fill(b,2*n+k,second);
                jj_fill(a,2*n+k,first);
                if(!(n&1)) jj_fill(b,2*n+k,second);
                assert(first[0]==n%(t+1) && second[0]==n%(64-t));
                assert(slots[a].shown==first[0] && slots[b].shown==second[0]);
            }
        }
    }
    puts("Paired FX1 and FX2 streams and Part offsets passed on all eight tracks");
}
int main(int argc,char **argv) {
    /* Compare the actual LCD decision with the DSP's gate in verify.py. */
    if(argc==2 && !strcmp(argv[1],"--hits")) {
        unsigned mode,len,i,seed,d;
        while(scanf("%u%u%u%u%u",&mode,&len,&i,&seed,&d)==5)
            putchar(hit(seed,d,mode,i,len));
        return 0;
    }
    paired_slots();
    for(unsigned s=0;s<128;s++)
        for(unsigned i=0;i<256;i++)
            assert(hash24(s<<16|i<<8)==model(s<<16|i<<8));
    u8 f[1024]={0};
    plot(f,16,80,32,1);
    for(unsigned i=0;i<16;i++) {
        assert(lit(f,col(i),30)==(i==0||i==1||i==10));
        assert(lit(f,col(i),32));
    }
    for(unsigned len=1;len<=64;len++)for(unsigned rate_i=0;rate_i<7;rate_i++){
        Grid g={0};
        unsigned local=len&1;
        pat[0x8e55]=local;
        pat[local?0x50:0x8e53]=len;
        pat[local?0x51:0x8e54]=rate_i;
        unsigned r=rate(rate_i);
        u16 out[3]={0};
        u32 now=0xfffe0000;
        for(unsigned i=0;i<2*len+2;i++) {
            for(unsigned tick=1;tick<=r;tick++) {
                grid(&g,now,i*r+tick,1,(i+1+(tick==r))%len,tick%r,
                    pat,0,len,out);
                assert(out[0]==i%len && g.len==len && g.scale==r);
                assert(out[1]<=32767 && out[2]<=32768);
                assert(out[2]==(((i%len+1)<<15)+len-1)/len);
                now+=2646000;
            }
        }
        grid(&g,now,65535,0,0,0,pat,0,16,out);
        assert(out[0]==64);
        memset(f,0,sizeof f);
        plot(f,len,80,32,1);
        for(unsigned i=0;i<64;i++){
            unsigned y=row(i,len);
            if(y>=49)continue;
            assert(lit(f,col(i),y)==(i<len));
            assert(lit(f,col(i),y-1)==(i<len && hit(80,32,1,i,len)));
        }
        for(unsigned i=0;i<len;i++){
            u8 active[1024];
            memcpy(active,f,sizeof f);
            cursor(active,i,len);
            assert(lit(active,col(i),row(i,len)-radius(len)-2));
            for(unsigned k=0;k<len;k++){
                assert(lit(active,col(k),row(k,len))==1);
                assert(lit(active,col(k),row(k,len)-1)==hit(80,32,1,k,len));
            }
        }
    }
    memset(pat,0,sizeof pat);
    pat[0x8e53]=12;pat[0x8e54]=2;pat[0x47]=2;pat[0x52]=20;
    Grid g={0};
    u16 out[3]={0};
    grid(&g,0,0,1,1,1,pat,0,16,out);
    assert(out[0]==0&&out[1]==0&&out[2]==2048);
    grid(&g,0,1,1,2,0,pat,0,16,out);
    grid(&g,0,2,1,2,1,pat,0,16,out);
    assert(out[0]==0);
    for(unsigned i=1;i<=7;i++){
        grid(&g,i*960000,2+i,1,2,1,pat,0,16,out);
        assert(out[0]==(i>=7));
    }
    pat[0x52]=0;
    for(unsigned cycle=1;cycle<=64;cycle++)for(unsigned track=1;track<=64;track++){
        pat[0x8e53]=track;
        Grid a={0};
        unsigned frame=0;
        u32 now=0;
        grid(&a,now,++frame,1,0,0,pat,0,cycle,out);
        assert(out[0]==64);
        for(unsigned n=0;n<150;n++){
            grid(&a,now+=46080,++frame,1,(n+1)%track,1,pat,0,cycle,out);
            assert(out[0]==n%cycle && a.step==n%track);
            grid(&a,now+=46080,++frame,1,(n+2)%track,0,pat,0,cycle,out);
            assert(out[0]==n%cycle);
        }
        grid(&a,now,++frame,0,0,0,pat,0,cycle,out);
        grid(&a,now,++frame,1,1,1,pat,0,cycle,out);
        assert(out[0]==0);
    }
    /* A speed change midway through a short step must not reopen its gate. */
    Grid live={0};
    pat[0x8e54]=0;
    grid(&live,0,1,1,1,1,pat,0,15,out);
    pat[0x8e54]=2;
    for(unsigned n=1;n<220;n++){
        unsigned old=out[1];
        grid(&live,n*46080,n,1,1,2,pat,0,15,out);
        assert(out[1]>=old && live.scale==3);
    }
    grid(&live,220*46080,220,1,2,1,pat,0,15,out);
    assert(out[0]==1 && live.scale==6);
    /* A delayed edge carries the previous gate. Its phase must not rewind
       if the upcoming step has acquired swing or a different speed. */
    for(unsigned from=0;from<7;from++)for(unsigned to=0;to<7;to++){
        Grid edit={0};
        pat[0x8e54]=from;
        pat[0x52]=0;
        unsigned now=0;
        grid(&edit,now,1,1,1,1,pat,0,16,out);
        while(now+46080<edit.period){
            now+=46080;
            grid(&edit,now,2,1,1,2,pat,0,16,out);
        }
        pat[0x8e54]=to;
        pat[0x52]=30;
        unsigned last=out[1];
        assert(last>24576);
        do {
            now+=46080;
            grid(&edit,now,3,1,2,1,pat,0,16,out);
            if(out[0]==1)break;
            assert(out[0]==0 && out[1]>=last);
            last=out[1];
        } while(edit.pos<edit.period);
        assert(out[0]==1);
    }
    puts("4096 independent cycle and track length pairs passed");
    puts("Grid, hash, 1..64 steps, seven scales, swing, wrap and event pixels passed");
}
