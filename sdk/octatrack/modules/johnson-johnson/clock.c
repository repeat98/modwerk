/* Johnson Johnson, adapted from Dub Johnson by Jannik Aßfalg, MIT. The only interrupt work is reading the grid
 * and handing it to the base stream. No audio or graphics in that path.
 * Units and masks from Euclid. Per-track counters as measured by Deja Vu.
 * See TESTING.md for what has and hasn't run on a unit. */
#include <stdint.h>
typedef uint8_t u8;
typedef uint32_t u32;
typedef uint16_t u16;
typedef struct {
    u32 last, pos, step, period, scale, len, pattern;
    u32 swing, reciprocal, tick, running, fill, prev, oldphase, cycle, steps, prevfill;
    volatile u16 shown;
    u16 lastphase;
} Grid;

static unsigned rate(unsigned k) {
    static const u8 ticks[7]={3,4,6,8,12,24,48};
    return ticks[k<7 ? k : 2];
}

static void format(Grid *g, const volatile u8 *pat, unsigned t) {
    const volatile u8 *tr=pat+2330u*t;
    unsigned local=pat[0x8e55];
    unsigned scale=rate(local ? tr[0x51] : pat[0x8e54]);
    unsigned len=local ? tr[0x50] : pat[0x8e53];
    if (!len || len>64) len=16;
    int master=(int16_t)((pat[0x8e50]<<8)|pat[0x8e51]);
    if (local && master>0) {
        unsigned n=(master*rate(pat[0x8e52])+scale-1)/scale;
        if (n<len) len=n;
    }
    g->len=len; g->scale=scale; g->period=2646000u*scale;
}

static unsigned swing(const volatile u8 *tr, unsigned step) {
    unsigned amt=tr[0x52];
    unsigned b=step&31;
    if (!(tr[(step<32?0x47:0x43)-(b>>3)] & (1u<<(b&7)))) return 0;
    return amt>30 ? 30 : amt;
}

/* The counter points one ahead and wraps to zero on the last step. Its
 * tick 1 is the audible edge. Interpolate between those edges in the OT's
 * own frame units. Keep the previous step through a delayed swing edge. */
static void grid(Grid *g, u32 now, u32 frame, unsigned run, unsigned ctr, unsigned tick,
                 const volatile u8 *pat, unsigned t, unsigned steps, volatile u16 *out) {
    u32 key=(u32)(uintptr_t)pat;
    int32_t delta=(int32_t)(now-g->last);
    unsigned start=run && (!g->running || delta>3000000 || delta< -3000000);
    unsigned edge=run && ((start && tick!=0) || (tick==1 && g->tick!=1));
    if (!steps || steps>64) steps=16;
    if (!run || start) g->steps=steps;
    /* A live speed edit takes effect with the new swing and reciprocal.
       Mixing two step durations here would wrap phase partway through a gate. */
    if (edge || !g->len || (!run && (key!=g->pattern || !(frame&63u)))) {
        format(g,pat,t);
        g->pattern=key;
    }
    if (start && !tick) g->cycle=64; /* first step is still pending */
    if (edge) {
        const volatile u8 *tr=pat+2330u*t;
        unsigned k=ctr && ctr<=g->len ? ctr-1 : g->len-1;
        g->prev=start?64:g->cycle;
        g->prevfill=g->fill;
        g->cycle=g->prev+1>=steps ? 0 : g->prev+1;
        g->steps=steps;
        g->oldphase=start?0:g->reciprocal;
        g->step=k;
        g->pos=start && tick>1 && tick<=g->scale ? (tick-1)*2646000u : 0;
        g->swing=52920u*g->scale*swing(tr,k);
        /* A live edit can lengthen the incoming swing delay after this
           hit has already sounded. Stretch only its remaining phase. */
        if (g->swing && !start) {
            u32 limit=((32767u-g->lastphase)<<17)/(g->swing>>10);
            if (g->oldphase>limit) g->oldphase=limit;
        }
        unsigned next=52920u*g->scale*swing(tr,k+1==g->len ? 0 : k+1);
        g->reciprocal=0xffffffffu/((g->period+next-g->swing)>>10);
        g->fill=(((g->cycle+1)<<15)+steps-1)/steps;
    } else if (run) {
        int32_t p=(int32_t)g->pos+delta;
        g->pos=p<0 ? 0 : (u32)p>g->period ? g->period : (u32)p;
    }
    g->last=now; g->running=run; g->tick=tick;
    unsigned step=64, phase=0, f=g->fill;
    if (run && g->cycle<64) {
        if (g->pos<g->swing) {
            step=g->prev;
            phase=32767-((((g->swing-g->pos)>>10)*g->oldphase)>>17);
            f=g->prevfill;
        } else {
            step=g->cycle;
            phase=((g->pos-g->swing)>>10)*g->reciprocal>>17;
        }
    }
    g->shown=step;
    g->lastphase=phase>32767 ? 32767 : phase;
    out[0]=step; out[1]=g->lastphase;
    out[2]=f;
}

/* Only used to draw the FX pages. Same two fractional multiplies as the DSP.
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

#ifndef JJ_HOST
#define READ32(x) (*(volatile u32 *)(x))
#define READ8(x) (*(volatile u8 *)(x))
#define IMAGE __attribute__((section(".data")))
#else
#define IMAGE
#endif

/* The stream identifies FX1 by 0..7 and FX2 by 8..15. Each insert has
 * its own cycle even when both read the same track transport. */
enum { FX1_PAGE=3, FX2_PAGE=4 };
static inline unsigned insert(unsigned t,unsigned page) {
    return t+8*(page-FX1_PAGE);
}
static inline unsigned steps_at(unsigned slot) {
    return 0x80000810u+72*(slot&7)+0x37+6*(slot>>3);
}
static inline const volatile u8 *main_values(const volatile u8 *part,unsigned slot) {
    return part+0x126+24*(slot&7)+6*(slot>>3);
}
static inline const volatile u8 *setup_values(const volatile u8 *part,unsigned slot) {
    return part+0x2feu+30*(slot&7)+6*(slot>>3);
}

static Grid slots[16] IMAGE = {{0}};
static const volatile u8 *pattern(void) {
#ifdef JJ_HOST
    return host_pattern;
#else
    return (const volatile u8 *)(0x400e21e0u+
        (READ8(0x800065bd)&15)*635712u + (READ8(0x800065be)&15)*36568u);
#endif
}
void jj_fill(unsigned slot, u32 frame, volatile u16 *out) {
    unsigned t=slot&7;
    grid(&slots[slot],READ32(0x46104cf0),frame,READ32(0x800065b8)==1 && READ8(0x80006500+t),
         READ8(0x800064d0+t),READ8(0x800064f0+t),pattern(),t,1u+READ8(steps_at(slot)),out);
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
static void digits(u8 *f,unsigned x,unsigned n) {
    static const u16 font[10]={075557,026227,071747,071717,055711,074717,074757,071222,075757,075717};
    glyph(f,x,font[n/10]);glyph(f,x+4,font[n%10]);
}
static unsigned col(unsigned i) { return 62+3*(i&15)+2*((i&15)>>2); }

/* One row per 16 steps. Each position keeps its column when the length
 * changes. Space the rows so the two cursor strokes cannot cover a hit. */
static unsigned row(unsigned i,unsigned len) {
    unsigned rows=(len+15)>>4;
    return 32 - ((rows-1)*7>>1) + (i>>4)*7;
}
static unsigned radius(unsigned len) { return len<=16?3:len<=32?2:1; }
static void plot(u8 *f,unsigned len,unsigned seed,unsigned d,unsigned mode) {
    static const u16 names[3][4]={{074647,055552,074647,057755},
                                 {065655,025755,057755,065556},
                                 {074644,072227,044447,044447}};
    for(unsigned x=60;x<=118;x++) {
        for(unsigned b=1;b<8;b++) f[8*x+b]=0;
        if(x&1) { dot(f,x,9);dot(f,x,49); }
    }
    for(unsigned j=0;j<4;j++) glyph(f,62+4*j,names[mode<=2?mode:2][j]);
    glyph(f,106,011244);
    digits(f,111,len);
    for(unsigned i=0;i<len;i++){
        unsigned x=col(i),y=row(i,len);
        unsigned a=hit(seed,d,mode,i,len)?radius(len):0;
        for(unsigned j=y-a;j<=y+a;j++){
            dot(f,x,j); dot(f,x+1,j);
        }
    }
}
static void cursor(u8 *f,unsigned pos,unsigned len) {
    if(pos>=len){
        for(unsigned x=97;x<104;x++) if(x!=100)dot(f,x,14);
        return;
    }
    digits(f,97,pos+1);
    unsigned x=col(pos),y=row(pos,len),a=radius(len)+2;
    for(int j=-1;j<3;j++){ dot(f,x+j,y-a);dot(f,x+j,y+a); }
}
#ifndef JJ_HOST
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
static u32 previous IMAGE;
void jj_draw(u8 *f) {
    unsigned page=READ8(0x46c7d8d8);
    if ((page!=FX1_PAGE && page!=FX2_PAGE) || READ32(0x80000012) || READ32(0x460d175c) ||
        READ32(0x460e5e30) || (READ8(0x46100b1b)&6) || *(volatile u16*)0x460d174a) return;
    unsigned t=READ8(0x80000000),p=READ8(0x80000003);
    u32 bank=READ32(0x46c82456);
    if(t>7 || p>3 || bank<0x40000000 || bank>=0x48000000) return;
    const u8 *desc=((const u8*(*)(int,int))0x40031da4u)(t,page);
    if(!desc || desc[4]!='J'||desc[5]!='J'||desc[6]!='F'||desc[7]!='X')return;
    if((f[8*79+7]&0xfc)!=0x54 || (f[8*99+7]&0xfc)!=0x54)return;
    const volatile u8 *part=(const volatile u8 *)(bank+0x8ed80+6322*p);
    unsigned slot=insert(t,page);
    const volatile u8 *a=main_values(part,slot), *b=setup_values(part,slot);
    unsigned seed=a[0]&127,d=a[1]&127,voice=a[2],mode=b[0]&3;
    if(voice>=7)voice=0;
    const volatile Grid *g=&slots[slot];
    unsigned pos=g->running?g->shown:64,len=1+(b[5]&63);
    if(!len || len>64)return;
    unsigned type=b[2];
    if(type>=5)type=0;
    u32 key=seed<<16|d<<8|mode|(type<<2)|(len<<24);
    if(previous!=key){
        previous=key;
        plot(f,len,seed,d,mode);
        /* Same tiny face as RAND, between the rhythm and step counter. */
        static const u16 types[5][4]={
            {055552,075557,055575,044447}, /* VOWL */
            {065556,074747,074447,072227}, /* DECI */
            {074717,055755,074644,072222}, /* SHFT */
            {074644,057555,000000,000000}, /* FM */
            {065556,072227,074447,074747}  /* DICE */
        };
        for(unsigned j=0;j<4;j++) glyph(f,80+4*j,types[type][j]);
        for(unsigned j=0;j<59;j++)for(unsigned i=1;i<8;i++)cached[8*j+i]=f[480+8*j+i];
    } else {
        for(unsigned j=0;j<59;j++)for(unsigned i=1;i<8;i++)f[480+8*j+i]=cached[8*j+i];
    }
    cursor(f,pos,len);
    static const char *const names[6]={"SEED","DENS","VOIC","MOVE","MTH","MIX"};
    static const char *const programs[5][7]={
        {"WAH","YAY","WOW","MEOW","GULP","BABY","GIBR"},
        {"6BIT","5BIT","4BIT","3BIT","2BIT","8BIT","12B"},
        {"-120","-36","-7","+7","+36","120","440"},
        {"49","73","98","147","196","294","392"},
        {"P1","P2","P3","P4","P5","P6","P7"}
    };
    static const char *const motion[5]={"MOVE","HOLD","AMT","DPTH","MOVE"};
    for(unsigned i=0;i<6;i++){
        const char *s=i==2?programs[type][voice]:i==3?motion[type]:
                      i==4 && type?"BEND":names[i];
        char txt[6];
        if(i!=2 && (int)READ32(0x46c7d248+20*i)>3){
            number(txt,(a[i]&127)-(i==3||i==4?64:0));s=txt;
        }
        label(f,i,s);
    }
}
#endif
