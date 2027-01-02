// SPDX-License-Identifier: MIT
// build.py supplies the offline texture bank, envelope coefficients and controls.
#include <stdint.h>
#include "part.h"

typedef struct {
    unsigned phase, seed, remaining, gap, snap, tail, ticks, blocks;
    uint8_t pending, active;
} Voice;

static Voice voices[8] = {{.seed=1}};
// Initialized data uses the cached module mapping.
static volatile uint8_t setup[8][6] = {{56}};
static uint8_t owned[8];

#ifndef HC_HOST
#define REG(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define BYTE(a) (*(volatile uint8_t *)(uintptr_t)(a))
static uintptr_t bank_base(void)
{
    uintptr_t b=REG(0x46c82456u);
    return b>=0x40000000u && b<0x47f00000u ? b : 0;
}
static volatile uint8_t *working(uintptr_t b,unsigned part)
{
    return b ? (volatile uint8_t *)(b+0x8ed80u+part*HC_PART_SIZE) : 0;
}
static unsigned ui_part(void) { return BYTE(0x100b14cfu)&3u; }
static unsigned selected(void) { return BYTE(0x100b14ccu)&7u; }
static const volatile uint8_t *playing_part(void)
{
    return working(bank_base(),BYTE(0x80000003u)&3u);
}
static void mark_dirty(uintptr_t b, unsigned p)
{
    BYTE(b+0x95048u)|=(uint8_t)(1u<<p);
    BYTE(0x100b145eu)|=(uint8_t)(1u<<p);
    REG(b+0x9b332u)=1;
    REG(0x100f8598u)=1;
}
static volatile uint8_t *shadow_part(unsigned p)
{
    return (volatile uint8_t *)(uintptr_t)(0x100a4eceu+p*HC_PART_SIZE);
}
#endif

static int trigger(unsigned t, unsigned sample, unsigned flags)
{
    (void)sample; (void)flags;
    if (t < 8) voices[t].pending = 1;
    return 0;
}

// Keep the hot loop independent of envelope state so its pointers, rate
// and phase stay in registers. Top ten bits index the texture, unsigned
// overflow wraps it. Negative products round toward zero as in /128.
static inline void copy_one(volatile uint32_t *out, const int8_t *pcm, unsigned phase, unsigned amp)
{
    int product=pcm[phase>>22]*(int)amp;
    // |product| <= 128*31000 < 2^25. Its top seven bits are therefore
    // exactly 127 for negative products and zero otherwise. Bias before
    // dropping seven fractional bits to preserve truncation toward zero.
    uint32_t x=(uint32_t)product;
    uint32_t word=((x+(x>>25))>>7)<<16;
    out[0]=word;
    out[1]=word;
}

// Keep the accumulated phase instead of reconstructing it with a multiply.
#ifdef __m68k__
__attribute__((noinline,optimize("O2","no-tree-scev-cprop")))
#endif
static unsigned copy_span(volatile uint32_t *out, const int8_t *pcm, unsigned phase,
                          unsigned rate, unsigned amp, unsigned n)
{
    volatile uint32_t *end=out+2*n;
    if (n&1) {
        copy_one(out,pcm,phase,amp);
        phase+=rate;
        out+=2;
    }
    while (out!=end) {
        copy_one(out,pcm,phase,amp);
        phase+=rate;
        copy_one(out+2,pcm,phase,amp);
        phase+=rate;
        out+=4;
    }
    return phase;
}

// The packet still needs both channels written when the voice is idle.
static inline void silence(volatile uint32_t *out, unsigned frames)
{
    while (frames>=4) {
        out[0]=0; out[1]=0; out[2]=0; out[3]=0;
        out[4]=0; out[5]=0; out[6]=0; out[7]=0;
        out+=8;
        frames-=4;
    }
    while (frames--) {
        out[0]=0;
        out[1]=0;
        out+=2;
    }
}

// Only accepted STARTs reach here. One voice per track, never a free-running clock.
static void play(Voice *v, const uint8_t *src, const volatile uint8_t *s,
                 volatile uint32_t *out, unsigned frames)
{
    if (v->pending) {
        v->pending = 0;
        v->active = 1;
        v->remaining = src[1] & 3;
        v->gap = v->snap = v->tail = v->ticks = v->blocks = 0;
        if (s[5]) v->seed = 0;
    }
    if (!v->active) {
        silence(out,frames);
        return;
    }
    const unsigned index = (src[0]>>5) | ((src[4]>>6)<<2) | ((s[1]>>6)<<3) | ((s[3]>>6)<<4);
    const int8_t *pcm = bank[index];
    unsigned phase = v->phase, rate = (128u + s[0]*2u)<<14;
    // At most three spans: one envelope boundary and one new strike.
    while (frames) {
        if (!v->gap) {
            v->seed = 1664525u*v->seed + 1013904223u;
            phase = v->seed & 0xffffc000u;
            v->snap = 5200 + 180*src[3];
            if (v->remaining) {
                --v->remaining;
                int jitter = (int)(v->seed>>24) - 128;
                unsigned base = 176 + 9*src[2];
                v->gap = base + ((int)base*jitter*s[2])/49152;
            } else {
                v->gap = 0xffffffffu;
                v->tail = 110*s[4];
            }
        }
        unsigned n = frames < v->gap ? frames : v->gap;
        if (n > 16-v->ticks) n = 16-v->ticks;
        unsigned amp = v->snap + v->tail;
        if (amp > 31000) amp = 31000;
        // Copy one mono texture to the stereo Q16 packet with a block gain.
        phase=copy_span(out,pcm,phase,rate,amp,n);
        out+=2*n;
        v->gap -= n;
        frames -= n;
        v->ticks += n;
        if (v->ticks >= 16) {
            v->ticks -= 16;
            // Move the read head before a short loop can turn the tail into a pitched buzz.
            if (++v->blocks == 24) {
                v->blocks = 0;
                v->seed = 1664525u*v->seed + 1013904223u;
                phase = v->seed & 0xffffc000u;
            }
            v->snap -= (v->snap*25 + 255)>>8;
            v->tail -= (v->tail*loss[src[5]] + 65535)>>16;
            if (!v->remaining && v->gap > 2000 && !(v->snap | v->tail)) v->active = 0;
        }
    }
    v->phase = phase;
}

static void leave(unsigned t)
{
    if (t >= 8) return;
    owned[t] = voices[t].active = voices[t].pending = 0;
}

int hc_increment(uint32_t *increment, unsigned t)
{
    if (t >= 8 || !owned[t]) return 0;
    *increment = 0x04000000u;
    return 1;
}

// The selected Part can differ from the playing Part. Refresh the voice
// only at an accepted trig, not on every frame or during a screen redraw.
static void render_samples(unsigned t, const volatile uint16_t *fp,
                           volatile uint32_t *out, unsigned n)
{
    Voice *v=voices+t;
    if (v->pending) read_setup(playing_part(),t,setup[t]);
    if (!v->pending && !v->active) {
        silence(out,n);
        return;
    }
    uint8_t src[6]={0};
    src[0]=(fp[0]>>8)&127;
    src[4]=(fp[4]>>8)&127;
    src[5]=(fp[5]>>8)&127;
    // Only sample the attack controls if a strike can start here.
    if (v->pending || v->gap<n) {
        src[1]=(fp[1]>>8)&3;
        src[2]=(fp[2]>>8)&127;
        src[3]=(fp[3]>>8)&127;
    }
    play(v,src,setup[t],out,n);
}

#ifndef HC_HOST
static int render(unsigned t, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    if (t>=8 || end>16 || start>end) return 0;
    owned[t] = 1;
    unsigned n = end-start;
    volatile uint32_t *packet = (volatile uint32_t *)(uintptr_t)REG(0x80001c80u);
    packet[0]=n; packet[1]=start; packet[2]=0x04000000u; packet[3]=start<<26;
    if (n) {
        render_samples(t,(const volatile uint16_t *)(uintptr_t)REG(0x800062a8u),packet+4,n);
    }
    REG(0x80001c80u)=(uint32_t)(uintptr_t)(packet+4+2*n);
    return 0;
}
#endif

static void strikes(char *out, int value)
{
    out[0] = (char)('1'+(value&3)); out[1]=0;
}

static unsigned edit(unsigned index, int delta)
{
    if (index>=6) return 0;
    unsigned t=selected(), p=ui_part();
    uintptr_t b=bank_base();
    uint8_t scratch[6];
    volatile uint8_t *part=working(b,p);
    volatile uint8_t *live=part==playing_part() ? setup[t] : scratch;
    if (store_setup(part,shadow_part(p),t,index,delta,live))
        mark_dirty(b,p);
    return 1;
}

#ifndef HC_HOST
typedef void (*Widget)(uintptr_t,int,int,int,unsigned,const void *,void *);
static void setup_widget(uintptr_t x,int y,int slot,int value,unsigned flags,const void *fmt,void *surface)
{
    (void)value;
    if ((unsigned)slot>=6) return;
    unsigned t=selected();
    uint8_t values[6];
    read_setup(working(bank_base(),ui_part()),t,values);
    uintptr_t draw = slot==5 ? MODWERK_PAGE_SWITCH : 0x400479b4u;
    ((Widget)draw)(x,y,slot,values[slot],flags,fmt,surface);
}

static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint8_t built;
static uint8_t defaults[12];

static void init_page(void)
{
    if (built) return;
    const volatile uint8_t *flex=(const volatile uint8_t *)(uintptr_t)0x400d3176u;
    for (unsigned i=0;i<sizeof page;++i) page[i]=flex[i];
    for (unsigned i=0;i<5;++i) page[0x3c+i]="CLAP"[i];
    for (unsigned i=0;i<13;++i) page[0x41+i]="SRC HANDCLAP"[i];
    for (unsigned i=0;i<12;++i) {
        defaults[i]=i<6 ? hc_default[i] : flex[0x96+i];
        modwerk_page_control(page,i,hc_name[i],hc_default[i],hc_count[i],i==1 ? strikes : 0);
        if (i>=6) modwerk_page_put32(page,0x132+4*i,(uint32_t)(uintptr_t)setup_widget);
    }
    defaults[11]=0;
    // Keep the FLEX pitch byte valid even if HANDCLAP is absent at boot.
    modwerk_page_put32(page,0xa2,4);
    modwerk_page_put32(page,0x1c6,0x11111111u);
    modwerk_page_put32(page,0x1c2,0x1111u);
    built=1;
}
static unsigned admit(const volatile uint8_t *part,unsigned t)
{
    (void)part;
    if (t>=8) return 0;
    init_page();
    return 1;
}
static uint32_t track_page(const volatile uint8_t *slot)
{
    (void)slot;
    init_page();
    return (uint32_t)(uintptr_t)(page+0x38);
}
static uint32_t setup_page(uint32_t stock)
{
    (void)stock;
    return track_page(0);
}
const struct modwerk_machine_setup hc_machine = {
    .machine = {
        .abi=MODWERK_MACHINE_ABI, .sig={'H','C'}, .sig_lo=1, .sig_hi=1,
        .label="HANDCLAP", .flags=MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE |
            MODWERK_MACHINE_SETUP_ALL | MODWERK_MACHINE_START | MODWERK_MACHINE_PROTECT,
        .defaults=defaults, .admit_track=admit, .track_page=track_page, .leave=leave,
        .render=render,
        .reserved={6},
    },
    .page=setup_page, .knob=edit,
};
const struct modwerk_machine_start hc_start_record = {
    .abi=MODWERK_MACHINE_START_ABI, .bytes=sizeof(struct modwerk_machine_start),
    .machine=&hc_machine.machine, .start=trigger,
};
#endif
