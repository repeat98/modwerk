/* Render with the same pixel writer and hash as the FX2 page. */
#define SJ_HOST
#include "panel.c"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static unsigned on(const u8 *f,unsigned x,unsigned y) {
    return (f[x*8+7-y/8]>>(y&7))&1;
}

int main(void) {
    for(int v=0;v<=127;v++)for(int d=-127;d<=127;d++)if(d) {
        int wanted=v+d;
        assert(v+bounded(v,d)==(wanted<1 ? 1 : wanted>64 ? 64 : wanted));
    }
    unsigned len,seed,d,mode,size,duration,vary,carry;
    while(scanf("%u%u%u%u%u%u%u%u",&len,&seed,&d,&mode,&size,&duration,&vary,&carry)==8) {
        u8 f[128*8]={0};
        plot(f,len,seed,d,mode,size,duration,vary,(carry+ticks(size)-1)/ticks(size));
        for(unsigned i=0;i<((len+15)&~15u);i++){
            unsigned x=col(i),y=row(i,len);
            assert(on(f,x,y)==(i<len) && on(f,x+1,y)==(i<len));
            if(i<len) putchar(on(f,x,y-1));
        }
        for(unsigned i=0;i<len;i++){
            u8 g[sizeof(f)];
            memcpy(g,f,sizeof(f));
            cursor(g,i,len);
            unsigned a=len>64?2:radius(len)+2;
            assert(on(g,col(i)-1,row(i,len)-a) && on(g,col(i)+2,row(i,len)+a));
            for(unsigned x=0;x<128;x++) {
                if(x<60 || x>118) assert(!memcmp(g+8*x,"\0\0\0\0\0\0\0",8));
                assert(!g[x*8]);
            }
        }
    }
    return ferror(stdin)||ferror(stdout);
}
