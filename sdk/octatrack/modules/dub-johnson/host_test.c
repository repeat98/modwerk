/* Compile the same grid, seed and pixel routines as the ColdFire. */
#define DJ_HOST
#include "clock.c"
#include <assert.h>
#include <stdio.h>
#include <string.h>
static u8 pat[36568];

static u32 model(u32 v) {
    int32_t h=(((int64_t)((int32_t)(v<<8)>>8)*0x6b2a4d)>>23)^v;
    h=(int32_t)((u32)h<<8)>>8;
    return (((int64_t)h*0x3f1c7b>>23)^((h&0xffffff)>>9))&0xffffff;
}
static unsigned lit(u8 *f,int x,int y) { return f[8*x+7-(y>>3)]>>(y&7)&1; }
int main(int argc,char **argv) {
    /* Compare the actual LCD decision with the DSP's throw gain in verify.py. */
    if(argc==2 && !strcmp(argv[1],"--hits")) {
        unsigned mode,len,i,seed,d;
        while(scanf("%u%u%u%u%u",&mode,&len,&i,&seed,&d)==5)
            putchar(hit(seed,d,mode,i,len));
        return 0;
    }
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
        u16 out[8]={0};
        u32 now=0xfffe0000;
        for(unsigned i=0;i<2*len+2;i++) {
            for(unsigned tick=1;tick<=r;tick++) {
                grid(&g,now,i*r+tick,1,(i+1+(tick==r))%len,tick%r,
                    i<len ? 2880:2160,pat,0,len,out);
                assert(out[0]==i%len && g.len==len && g.scale==r);
                assert(out[1]<=32767 && out[7]<=32768);
                for(unsigned j=2;j<=6;j++)assert(out[j]>=128*4&&out[j]<=63040);
                now+=2646000;
            }
        }
        grid(&g,now,65535,0,0,0,2880,pat,0,16,out);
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
    u16 out[8]={0};
    grid(&g,0,0,1,1,1,2880,pat,0,16,out);
    assert(out[0]==0&&out[2]==11025&&out[5]==33075&&out[6]==44100);
    grid(&g,0,1,1,2,0,2880,pat,0,16,out);
    grid(&g,0,2,1,2,1,2880,pat,0,16,out);
    assert(out[0]==0);
    for(unsigned i=1;i<=7;i++){
        grid(&g,i*960000,2+i,1,2,1,2880,pat,0,16,out);
        assert(out[0]==(i>=7));
    }
    pat[0x52]=0;
    for(unsigned cycle=1;cycle<=64;cycle++)for(unsigned track=1;track<=64;track++){
        pat[0x8e53]=track;
        Grid a={0};
        unsigned frame=0;
        u32 now=0;
        grid(&a,now,++frame,1,0,0,2880,pat,0,cycle,out);
        assert(out[0]==64);
        for(unsigned n=0;n<150;n++){
            grid(&a,now+=46080,++frame,1,(n+1)%track,1,2880,pat,0,cycle,out);
            assert(out[0]==n%cycle && a.step==n%track);
            grid(&a,now+=46080,++frame,1,(n+2)%track,0,2880,pat,0,cycle,out);
            assert(out[0]==n%cycle);
        }
        grid(&a,now,++frame,0,0,0,2880,pat,0,cycle,out);
        grid(&a,now,++frame,1,1,1,2880,pat,0,cycle,out);
        assert(out[0]==0);
    }
    /* A speed change midway through a short step must not reopen its gate. */
    Grid live={0};
    pat[0x8e54]=0;
    grid(&live,0,1,1,1,1,2880,pat,0,15,out);
    pat[0x8e54]=2;
    for(unsigned n=1;n<220;n++){
        unsigned old=out[1];
        grid(&live,n*46080,n,1,1,2,2880,pat,0,15,out);
        assert(out[1]>=old && live.scale==3);
    }
    grid(&live,220*46080,220,1,2,1,2880,pat,0,15,out);
    assert(out[0]==1 && live.scale==6);
    puts("4096 independent cycle and track length pairs passed");
    puts("Grid, hash, 1..64 steps, seven scales, swing, tempo, wrap and event pixels passed");
}
