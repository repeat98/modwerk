#include <stdint.h>

typedef uint8_t u8;
typedef uint32_t u32;
enum { HOLD = 1500 * 132000 };
static struct {
    u32 start, bank;
    u8 page, track, part, knob, dirty;
    u8 pixels[1024];
} panel = {0};

static void dot(unsigned x, unsigned y) {
    panel.pixels[8*x + 7 - (y>>3)] |= 1u << (y&7);
}

/* Each octal digit is one row, top first. */
static void glyph(unsigned x, unsigned rows) {
    for (unsigned y=8; y>=4; --y, rows>>=3)
        for (unsigned i=0; i<3; ++i)
            if (rows & (4u>>i)) dot(x+i,y);
}

static void label(unsigned index, unsigned n) {
    static const uint16_t names[][3] = {
        {025755,057755,072222}, {025755,072222,055655}, {065655,074647,044447}
    };
    static const uint16_t digits[] = {
        075557,026227,071747,071717,055711,074717,074757,071222,075757,075717
    };
    unsigned x = index*43;
    for (unsigned i=0; i<3; ++i) glyph(x+5+i*4,names[index][i]);
    if (n==100) glyph(x+21,digits[1]);
    if (n>=10) glyph(x+25,digits[n/10%10]);
    glyph(x+29,digits[n%10]);
    glyph(x+34,051245);
    if (index==panel.knob)
        for (unsigned i=x; i<x+42; ++i) {
            panel.pixels[i*8+7] ^= 0xfe;
            panel.pixels[i*8+6] ^= 0x0f;
        }
}

/* One cycle spans 600 units, so both percentages and columns land exactly. */
static unsigned recovery(unsigned t, unsigned length) {
    if (t>=length) return 0;
    unsigned u = (length-t)*1024/length;
    return (u*u*(3072-2*u) + (1u<<19)) >> 20;
}

static void plot(unsigned amount, unsigned attack, unsigned release) {
    for (unsigned i=0; i<1024; ++i) panel.pixels[i]=0;
    label(0,amount);
    label(1,attack);
    label(2,release);
    unsigned a=6*attack, r=6*release;
    unsigned start=recovery(600-a,r);
    unsigned last=start;
    for (unsigned x=0; x<=120; ++x) {
        unsigned t=x*5;
        unsigned level = t<a ? start+(1024-start)*t/a : recovery(t-a,r);
        /* Connect the exact trough even when both slopes fit in one column. */
        unsigned peak = (a+r && t>=a && t<a+5) ? 1024 : level;
        unsigned high = last>peak ? last : peak;
        unsigned low = last<level ? last : level;
        unsigned bottom=16+(high*amount*43+51200)/102400;
        for (unsigned y=15+(low*amount*43+51200)/102400; y<=bottom; ++y)
            dot(4+x,y);
        if (x%5==0) dot(4+x,61);
        if (x%30==0) dot(4+x,60);
        last=level;
    }
}

#ifndef DUCK_HOST
#define BYTE(a) (*(volatile u8 *)(a))
#define LONG(a) (*(volatile u32 *)(a))
#define NOW LONG(0xfc07c00c)
#define BANK LONG(0x46c82456)
#define PART BYTE(0x80000003)

/* Stock FX page guards and Part layout follow Dub Johnson (repeat98, MIT). */
static const volatile u8 *controls(unsigned t, unsigned page) {
    if (BYTE(0x46c7d8d8)!=page || BYTE(0x80000000)!=t || PART>3 ||
        BANK<0x40000000 || BANK>=0x48000000 || LONG(0x80000012) ||
        LONG(0x460d175c) || LONG(0x460e5e30) || (BYTE(0x46100b1b)&6) ||
        *(volatile uint16_t *)0x460d174a) return 0;
    const u8 *d=((const u8*(*)(int,int))0x40031da4u)(t,page);
    if (!d || d[4]!='D' || d[5]!='U' || d[6]!='C' || d[7]!='K') return 0;
    return (const volatile u8 *)(BANK+0x8ed80+6322*PART+0x126+24*t+6*(page-3));
}
#endif

void duck_turn(unsigned track, unsigned slot, unsigned value) {
    (void)value;
    panel.page=0;
    track &= 255;
    if (track>7 || slot<18 || slot>26 || slot%6>2) return;
    panel.track=track;
    panel.knob=slot%6;
    panel.bank=BANK;
    panel.part=PART;
    panel.start=NOW;
    panel.dirty=1;
    panel.page=slot/6;
}

void duck_draw(u8 *frame) {
    if (!panel.page) return;
    if (NOW-panel.start>=HOLD || BANK!=panel.bank || PART!=panel.part) {
        panel.page=0;
        return;
    }
    const volatile u8 *v=controls(panel.track,panel.page);
    if (!v || v[0]>100 || v[1]>100 || v[2]>100) {
        panel.page=0;
        return;
    }
    if (panel.dirty) {
        plot(v[0],v[1],v[2]);
        panel.dirty=0;
    }
    for (unsigned i=0; i<1024; ++i) frame[i]=panel.pixels[i];
}
