// SPDX-License-Identifier: MIT
// build.py supplies the offline texture bank, envelope coefficients and controls.
#include <stdint.h>

typedef struct {
    unsigned phase, seed, remaining, gap, snap, tail, ticks, blocks;
    uint8_t pending, active;
} Voice;

static Voice voices[8] = {{.seed=1}};
static volatile uint8_t setup[8][6];
static uint8_t ready[8], owned[8];

static void prepare(unsigned t)
{
    if (ready[t]) return;
    for (unsigned i=0; i<6; ++i) setup[t][i] = hc_default[6+i];
    ready[t] = 1;
}

static int trigger(unsigned t, unsigned sample, unsigned flags)
{
    (void)sample; (void)flags;
    if (t < 8) voices[t].pending = 1;
    return 0;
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
        for (unsigned i=0; i<frames*2; ++i) out[i] = 0;
        return;
    }
    const unsigned index = (src[0]>>5) | ((src[4]>>6)<<2) | ((s[1]>>6)<<3) | ((s[3]>>6)<<4);
    const int8_t *pcm = bank[index];
    unsigned phase = v->phase, rate = 128 + s[0]*2;
    // At most three spans: one envelope boundary and one new strike.
    while (frames) {
        if (!v->gap) {
            v->seed = 1664525u*v->seed + 1013904223u;
            phase = v->seed >> 14;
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
        for (unsigned i=0; i<n; ++i) {
            int sample = pcm[(phase>>8)&1023] * (int)amp;
            uint32_t word = (uint32_t)(sample/128) << 16;
            *out++ = word;
            *out++ = word;
            phase += rate;
        }
        v->gap -= n;
        frames -= n;
        v->ticks += n;
        if (v->ticks >= 16) {
            v->ticks -= 16;
            // Move the read head before a short loop can turn the tail into a pitched buzz.
            if (++v->blocks == 24) {
                v->blocks = 0;
                v->seed = 1664525u*v->seed + 1013904223u;
                phase = v->seed >> 14;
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
    owned[t] = ready[t] = voices[t].active = voices[t].pending = 0;
}

int hc_increment(uint32_t *increment, unsigned t)
{
    if (t >= 8 || !owned[t]) return 0;
    *increment = 0x04000000u;
    return 1;
}

#ifndef HC_HOST
#define REG(a) (*(volatile uint32_t *)(uintptr_t)(a))
static int render(unsigned t, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    if (t>=8 || end>16 || start>end) return 0;
    owned[t] = 1;
    unsigned n = end-start;
    volatile uint32_t *packet = (volatile uint32_t *)(uintptr_t)REG(0x80001c80u);
    packet[0]=n; packet[1]=start; packet[2]=0x04000000u; packet[3]=start<<26;
    if (n) {
        prepare(t);
        const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)REG(0x800062a8u);
        uint8_t src[6];
        for (unsigned i=0; i<6; ++i) src[i]=(fp[i]>>8)&127;
        play(&voices[t], src, setup[t], packet+4, n);
    }
    REG(0x80001c80u)=(uint32_t)(uintptr_t)(packet+4+2*n);
    return 0;
}
#endif

static void strikes(char *out, int value)
{
    out[0] = (char)('1'+(value&3)); out[1]=0;
}

#ifndef HC_HOST
static unsigned selected(void)
{
    return *(volatile uint8_t *)(uintptr_t)0x100b14ccu & 7u;
}
#endif

// Keep experimental SETUP controls outside FLEX's playback flags.
static unsigned edit(unsigned index, int delta)
{
    if (index>=6) return 0;
    unsigned t=selected();
    prepare(t);
    int v=setup[t][index]+delta;
    if (v<0) v=0;
    if (v>=hc_count[6+index]) v=hc_count[6+index]-1;
    setup[t][index]=(uint8_t)v;
    return 1;
}

#ifndef HC_HOST
typedef void (*Widget)(uintptr_t,int,int,int,unsigned,const void *,void *);
static void setup_widget(uintptr_t x,int y,int slot,int value,unsigned flags,const void *fmt,void *surface)
{
    (void)value;
    if ((unsigned)slot>=6) return;
    unsigned t=selected();
    prepare(t);
    uintptr_t draw = slot==5 ? MODWERK_PAGE_SWITCH : 0x400479b4u;
    ((Widget)draw)(x,y,slot,setup[t][slot],flags,fmt,surface);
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
    },
    .page=setup_page, .knob=edit,
};
const struct modwerk_machine_start hc_start_record = {
    .abi=MODWERK_MACHINE_START_ABI, .bytes=sizeof(struct modwerk_machine_start),
    .machine=&hc_machine.machine, .start=trigger,
};
#endif
