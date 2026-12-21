/* Scat Johnson. Jannik Aßfalg, MIT. The event view follows the author's
 * Dub Johnson display. The audio path doesn't have to draw or predict. */
#include <stdint.h>
typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
/* Only used on the FX2 page. Same two fractional multiplies as the DSP.
 * Shift a signed 24-bit operand in two 12-bit limbs. */
static u32 mul23(u32 v,u32 c) {
    int32_t hi=((int32_t)(v<<8))>>20;
    u32 lo=v&4095;
    int32_t mid=hi*(int32_t)(c&4095)+lo*(c>>12)+((lo*(c&4095))>>12);
    return ((u32)hi*(c>>12)*2+(mid>>11))&0xffffff;
}
static u32 hash24(u32 v) {
    u32 h=mul23(v,0x6b2a4d)^v;
    return mul23(h,0x3f1c7b)^(h>>9);
}
static unsigned hit(unsigned seed,unsigned d,unsigned mode,unsigned i,unsigned length) {
    unsigned h=hash24(seed<<16|i<<8);
    if (!mode) {
        unsigned k=(d+4)>>3;
        return (((i+hash24(seed<<16|0xff00))*k)&15)<k;
    }
    if (mode==2) d=d*2*(i+1)/length;
    return (h&127)<(d>127 ? 127 : d);
}

/* Only the 59 columns between the stock parameter borders. */
static void dot(u8 *f,unsigned x,unsigned y) {
    f[x*8+7-(y>>3)] |= 1u<<(y&7);
}
/* 3 by 5 lettering. Each octal digit is one row. */
static void glyph(u8 *f,unsigned x,u16 bits) {
    for(unsigned j=0;j<15;j++)
        if(bits&(1u<<(14-j))) dot(f,x+j%3,12+j/3);
}
static void digits(u8 *f,unsigned x,unsigned n,unsigned wide) {
    static const u16 font[10]={075557,026227,071747,071717,055711,074717,074757,071222,075757,075717};
    if(wide) glyph(f,x-4,font[n/100]);
    glyph(f,x,font[n/10%10]); glyph(f,x+4,font[n%10]);
}
static unsigned col(unsigned i) { return 62+3*(i&15)+2*((i&15)>>2); }
static unsigned row(unsigned i,unsigned len) {
    unsigned pitch=len>64?4:7;
    return (len>64?33:32)-(((len-1)>>4)*pitch>>1)+(i>>4)*pitch;
}
static unsigned radius(unsigned len) { return len<=16?3:len<=32?2:1; }

/* A repeat takes at least two SIZE units. VARY can double the unit
 * count. Only mark an onset once the previous repeat has ended. */
static unsigned ticks(unsigned size) { return size<2?4:size==2?3:1; }
static unsigned span(unsigned seed,unsigned i,unsigned size,unsigned duration,unsigned vary){
    static const u8 steps[8]={1,2,3,4,6,8,12,16};
    unsigned d=ticks(size);
    unsigned m=size==0?1:size==1?2:size==2?2:1u<<(size-3);
    unsigned units=steps[duration]*d/m;
    if((hash24(hash24(seed<<16|i<<8)^0xff0000)&127)<vary) units*=2;
    return ((units<2?2:units)*m+d-1)/d;
}
static void plot(u8 *f,unsigned len,unsigned seed,unsigned d,unsigned mode,
                 unsigned size,unsigned duration,unsigned vary,unsigned first) {
    static const u16 names[3][4]={{074647,055552,074647,057755},
                                 {065655,025755,057755,065556},
                                 {074644,072227,044447,044447}};
    for(unsigned x=60;x<=118;x++) {
        for(unsigned b=1;b<8;b++) f[8*x+b]=0;
        if(x&1) { dot(f,x,9);dot(f,x,49); }
    }
    for(unsigned j=0;j<4;j++) glyph(f,62+4*j,names[mode][j]);
    glyph(f,len>=100?102:106,011244);
    digits(f,111,len,len>=100);
    for(unsigned i=0;i<len;i++){
        unsigned x=col(i),y=row(i,len),a=0;
        if(i>=first && hit(seed,d,mode,i,len)){
            first=i+span(seed,i,size,duration,vary);
            a=radius(len);
        }
        for(unsigned j=y-a;j<=y+a;j++){
            dot(f,x,j); dot(f,x+1,j);
        }
    }
}
static void cursor(u8 *f,unsigned pos,unsigned len) {
    unsigned dx=len>=100?93:97;
    if(pos>=len){
        for(unsigned x=dx;x<dx+7;x++) if(x!=dx+3)dot(f,x,14);
        return;
    }
    digits(f,dx,pos+1,len>=100);
    unsigned x=col(pos),y=row(pos,len),a=len>64?2:radius(len)+2;
    for(int j=-1;j<3;j++){ dot(f,x+j,y-a);dot(f,x+j,y+a); }
}

static int bounded(int value,int delta) {
    if(delta>64-value)return 64-value;
    if(delta<1-value)return 1-value;
    return delta;
}

#ifndef SJ_HOST
#define READ32(x) (*(volatile u32 *)(x))
#define READ8(x) (*(volatile u8 *)(x))
#define IMAGE __attribute__((section(".data")))
static volatile u16 positions[8] IMAGE = {0};
void sj_take(unsigned slot, u32 frame, const volatile u16 *out) {
    (void)frame;
    positions[slot&7]=*out;
}
/* Use the small text face on the live surface as documented by Grain. */
static void label(u8 *f,unsigned k,const char *s) {
    u32 surf[7];
    for(unsigned i=0;i<7;i++) surf[i]=READ32(0x400bf10au+4*i);
    surf[3]=(u32)f;
    unsigned w=((int (*)(u32,int,const char *))0x40012f30u)(0x400ba876,-1,s);
    if (w>19) return;
    ((void(*)(u32,void*,int,int,int,const char*))0x40012bd8u)
        (0x400ba876,surf,60+20*(k%3)+(19-w)/2,k<3?56:8,-1,s);
}
static void number(char *s, int v) {
    if(v<0) { *s++='-';v=-v; }
    if(v>=100)*s++='1';
    if(v>=10)*s++='0'+v/10%10;
    *s++='0'+v%10; *s=0;
}

static u8 cached[59*8] IMAGE;
static u32 previous IMAGE, detail IMAGE;
static const volatile u8 *settings(unsigned t,unsigned p) {
    u32 bank=READ32(0x46c82456);
    if(t>7 || p>3 || bank<0x40000000 || bank>=0x48000000) return 0;
    const u8 *desc=((const u8*(*)(int,int))0x40031da4u)(t,4);
    if(!desc || desc[4]!='S'||desc[5]!='C'||desc[6]!='A'||desc[7]!='T')return 0;
    return (const volatile u8 *)(bank+0x8ed80+6322*p);
}
/* ENCFN is the stock handler the core calls after module_enc (see
 * elekloader/core/mod.json and bus.s). Send only the bounded delta,
 * once, so the dial, Part and DSP all receive the same edit. */
static void turn(int enc,int delta) {
    if(delta)((void(*)(int,int))0x40031944u)(enc,delta);
}
int sj_enc(int enc,int delta) {
    if((enc!=5 && enc!=0) || !delta)return 0;
    if(READ32(0x80000012) || READ8(0x460d1687)!=4 || READ32(0x460d175c)!=0x46c7d34c ||
       READ32(0x460e5e30) || (READ8(0x46100b1b)&6) || *(volatile u16*)0x460d174a) return 0;
    unsigned t=READ8(0x80000000);
    const volatile u8 *part=settings(t,READ8(0x80000003));
    if(!part)return 0;
    const volatile u8 *b=part+0x304+30*t;
    int mode=b[0],value=b[5];
    if(mode>5 || value>127)return 0;
    if(enc==5) {
        if(mode<3)return 0; /* SWAP keeps 0..127. */
        int allowed=bounded(value,delta);
        if(allowed==delta)return 0;
        turn(5,allowed);
        return 1;
    }
    /* A deliberate change from SWAP can bring a value outside the
     * new range. Loading an existing Part is never an encoder turn. */
    if(mode>=3 || delta<0 || (value>=1 && value<=64))return 0;
    turn(0,delta);
    if(b[0]>=3 && b[0]<=5 && b[5]==value)turn(5,(value?64:16)-value);
    return 1;
}
void sj_draw(u8 *f) {
    if (READ8(0x46c7d8d8)!=4 || READ32(0x80000012) || READ32(0x460d175c) ||
        READ32(0x460e5e30) || (READ8(0x46100b1b)&6) || *(volatile u16*)0x460d174a) return;
    if((f[8*79+7]&0xfc)!=0x54 || (f[8*99+7]&0xfc)!=0x54)return;
    unsigned t=READ8(0x80000000);
    const volatile u8 *part=settings(t,READ8(0x80000003));
    if(!part)return;
    const volatile u8 *a=part+0x12c+24*t, *b=part+0x304+30*t;
    unsigned seed=a[0]&127,d=a[1]&127,size=a[2],duration=a[3],mode=b[0],vary=b[1]&127;
    if(mode>5 || duration>7 || size>5)return;
    unsigned len=mode>=3 && b[5] ? b[5]&127 : 16;
    if(!len)return;
    if(mode>=3)mode-=3;
    unsigned word=READ32(0x800065b8)?positions[t]:0;
    unsigned pos=(word&255)-1, first=((word>>8)+ticks(size)-1)/ticks(size);
    u32 key=seed<<16|d<<8|mode|(len<<24), options=first<<24|vary<<16|size<<8|duration;
    if(previous!=key || detail!=options){
        previous=key;detail=options;
        plot(f,len,seed,d,mode,size,duration,vary,first);
        for(unsigned j=0;j<59;j++)for(unsigned i=1;i<8;i++)cached[8*j+i]=f[480+8*j+i];
    } else {
        for(unsigned j=0;j<59;j++)for(unsigned i=1;i<8;i++)f[480+8*j+i]=cached[8*j+i];
    }
    cursor(f,pos,len);
    static const char *const names[6]={"SEED","DENS","SIZE","LEN","GATE","MIX"};
    static const char *const sizes[6]={"1/64","1/32","1/24","1/16","1/8","1/4"};
    static const char *const lengths[8]={"1","2","3","4","6","8","12","16"};
    for(unsigned i=0;i<6;i++){
        const char *s=names[i];char txt[6];
        if((int)READ32(0x46c7d248+20*i)>3){
            number(txt,a[i]&127);
            s=i==2?sizes[size]:i==3?lengths[duration]:txt;
        }
        label(f,i,s);
    }
}
#endif
