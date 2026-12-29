// SPDX-License-Identifier: MIT
#include <stdint.h>

typedef uint8_t u8;
typedef uint32_t u32;
typedef struct { int16_t low, high; } Peak;
// ColdFire stores the signed high half of each 32-bit sample first.
typedef struct { int16_t left, left_tail, right, right_tail; } Stereo;
_Static_assert(sizeof(Stereo) == 8, "Unexpected stereo sample stride");
typedef struct {
    u32 clock, age, delay, span, scale, previous, pattern;
    unsigned step, count, column;
    u8 tick, running, locked, track, revision;
} Grid;

static struct {
    volatile u8 open, rate, revision, main_mix;
    u8 down_held, tempo, no;
    int8_t gain;
    int offset, gain_motion, rate_motion;
} ui = {.rate=3};
static Grid grid = {.column=128};
static volatile Peak trace[128] = {0};
// Capture can start anywhere in the sweep or skip pixels at fast tempos.
static volatile u32 columns[4] = {0};

static void clear_trace(void) {
    grid.column = 128;
    for (unsigned i=0; i<4; i++) columns[i]=0;
}

static int captured(unsigned x) {
    return (columns[x >> 5] >> (x & 31)) & 1u;
}

enum { DOWN=0x20, TEMPO=0x18, NO=0x32 };

int beat_key(int code, int down) {
    if (code == DOWN) ui.down_held = down;
    if (code == TEMPO && down && (ui.down_held || ui.open)) {
        ui.tempo = 1;
        ui.revision++;
        ui.gain_motion = ui.rate_motion = 0;
        ui.open ^= 1;
        return 1;
    }
    if (code == NO && down && ui.open) {
        ui.no = 1;
        ui.open = 0;
        return 1;
    }
    if (!down && code == TEMPO && ui.tempo) { ui.tempo = 0; return 1; }
    if (!down && code == NO && ui.no) { ui.no = 0; return 1; }
    return 0;
}

static int clamp(int x, int lo, int hi) {
    return x < lo ? lo : x > hi ? hi : x;
}

// Gain and time are coarse choices. Discard acceleration and partial turns
// in the opposite direction so a quick correction never skips a setting.
static int stepped(int *motion, int delta) {
    if ((*motion < 0 && delta > 0) || (*motion > 0 && delta < 0)) *motion = 0;
    *motion += delta;
    if (*motion > -3 && *motion < 3) return 0;
    int direction = *motion > 0 ? 1 : -1;
    *motion = 0;
    return direction;
}

int beat_enc(int encoder, int delta) {
    if (!ui.open || (unsigned)encoder >= 6) return 0;
    if (encoder == 0) ui.gain = clamp(ui.gain + stepped(&ui.gain_motion,delta), -36, 36);
    if (encoder == 1) ui.offset = clamp(ui.offset + delta, -64, 63);
    if (encoder == 2) {
        int rate = clamp(ui.rate + stepped(&ui.rate_motion,delta), 0, 7);
        if (rate != ui.rate) {
            ui.rate = rate;
            ui.revision++;
        }
    }
    if (encoder == 3 && delta && ui.main_mix != (delta > 0)) {
        ui.main_mix = delta > 0;
        ui.revision++;
    }
    return 1;
}

// Octatrack track timing records as documented by Euclid and Duck.
static u32 swing(const volatile u8 *track, unsigned step, unsigned ticks) {
    unsigned byte = (step < 32 ? 0x47 : 0x43) - ((step & 31) >> 3);
    if (!(track[byte] & (1u << (step & 7)))) return 0;
    return 52920u * ticks * clamp(track[0x52], 0, 30);
}

static unsigned ticks_per_step(unsigned speed) {
    static const u8 speeds[] = {3,4,6,8,12,24,48};
    return speed < 7 ? speeds[speed] : 6;
}

static __attribute__((noinline)) void edge(Grid *g, const volatile u8 *pattern, unsigned counter, unsigned tick) {
    const volatile u8 *track = pattern + 2330 * g->track;
    unsigned local = pattern[0x8e55];
    const volatile u8 *settings = local ? track + 0x50 : pattern + 0x8e53;
    unsigned length = clamp(settings[0], 1, 64);
    unsigned ticks = ticks_per_step(settings[1]);

    // A finite master length can restart a local track before its last step.
    int master = (int16_t)((pattern[0x8e50] << 8) | pattern[0x8e51]);
    if (local && master > 0) {
        unsigned duration = master * ticks_per_step(pattern[0x8e52]);
        unsigned steps = (duration + ticks - 1) / ticks;
        if (steps < length) length = steps;
    }
    unsigned step = counter && counter <= length ? counter-1 : length-1;
    unsigned next = step+1 == length ? 0 : step+1;
    g->step = g->locked ? g->step+1 : step;
    g->delay = swing(track, step, ticks);
    unsigned span = 2646000u*ticks + swing(track, next, ticks) - g->delay;
    g->previous = g->locked ? g->scale : 0;
    if (span != g->span) {
        g->span = span;
        g->scale = UINT32_MAX / (span >> 10);
    }
    g->age = tick <= ticks ? (tick-1)*2646000u : 0;
    g->locked = 1;
}

static void capture(unsigned x, const volatile Stereo *audio) {
    int lo=65534, hi=-65536;
    for (unsigned i=0; i<16; ++i) {
        int sum = audio[i].left + audio[i].right;
        if (sum < lo) lo = sum;
        if (sum > hi) hi = sum;
    }
    // Averaging preserves order, so only the two extrema need rounding.
    lo >>= 1;
    hi >>= 1;
    if (x == grid.column) {
        Peak p = trace[x];
        if (p.low <= lo && p.high >= hi) return;
        if (p.low < lo) lo = p.low;
        if (p.high > hi) hi = p.high;
        trace[x] = (Peak){lo,hi};
        return;
    }
    trace[x] = (Peak){lo,hi};
    grid.column = x;
    columns[x >> 5] |= 1u << (x & 31);
}

static void sample(unsigned t, u32 now, unsigned running, unsigned counter, unsigned tick,
                   const volatile u8 *pattern, const volatile Stereo *audio) {
    Grid *g = &grid;
    unsigned rate = ui.rate;
    if (g->revision != ui.revision || g->track != t || g->pattern != (u32)(uintptr_t)pattern) {
        g->revision = ui.revision;
        g->track = t;
        g->pattern = (u32)(uintptr_t)pattern;
        g->running = g->count = 0;
        clear_trace();
    }
    if (!rate) {
        capture((g->count++ >> 1) & 127, audio);
        return;
    }
    if (!running) { g->running = 0; return; }
    int32_t delta = (int32_t)(now - g->clock);
    if (!g->running || delta < -3000000 || delta > 3000000) {
        if (g->running || g->locked) clear_trace();
        g->locked = g->tick = 0;
        g->running = 1;
    }
    g->clock = now;
    if ((!g->locked && tick) || (tick == 1 && g->tick != 1)) edge(g, pattern, counter, tick);
    else if (g->locked && delta > 0) g->age += delta;
    g->tick = tick;
    if (!g->locked) return;
    unsigned width = 128u >> (rate-1);
    unsigned x = g->step * width;
    if (g->age < g->delay) {
        if (!g->previous) return;
        unsigned remaining = (((g->delay - g->age) >> 10) * g->previous) >> 25;
        x -= 1 + ((remaining * width) >> 7);
    } else {
        unsigned elapsed = g->age - g->delay;
        unsigned fraction = elapsed >= (g->span & ~1023u) ? 127 :
                            ((elapsed >> 10) * g->scale) >> 25;
        x += (fraction * width) >> 7;
    }
    capture(x & 127, audio);
}

// MAIN is the single DAC read-back block. Track stems use the previous bank.
static uintptr_t audio_block(unsigned track, unsigned bank) {
    if (ui.main_mix) return 0x80005e60u;
    return 0x80003190u + bank*1024u + track*128u;
}

#ifndef HOST
#define BYTE(a) (*(volatile u8 *)(a))
#define LONG(a) (*(volatile u32 *)(a))
void beat_frame(void) {
    if (!ui.open) return;
    unsigned t = BYTE(0x80000000u) & 7;
    unsigned bank = BYTE(0x800065bdu) & 15;
    unsigned pattern = BYTE(0x800065beu) & 15;
    unsigned buffer = LONG(0x800000e4u) & 1;
    sample(t, LONG(0x46104cf0u), LONG(0x800065b8u)==1 && BYTE(0x80006500u+t),
           BYTE(0x800064d0u+t), BYTE(0x800064f0u+t),
           (const volatile u8 *)(0x400e21e0u + bank*635712u + pattern*36568u),
           (const volatile Stereo *)audio_block(t, buffer));
}
#endif

static void dot(u8 *frame, unsigned x, unsigned y) {
    frame[8*x + 7 - (y>>3)] |= 1u << (y&7);
}

static void text(u8 *frame, unsigned x, const char *s) {
    static const char keys[] = "0123456789TGBX+-/FREMAINCKd";
    static const uint16_t glyph[] = {
        075557,026227,071747,071717,055711,074717,074757,071222,075757,075717,
        072222,074557,065656,055255,002720,000700,011244,074644,065655,074647,057755,025755,072227,057775,034443,055655,011357
    };
    for (; *s; s++,x+=4) {
        unsigned n=0;
        while (keys[n] && keys[n]!=*s) ++n;
        if (!keys[n]) continue;
        unsigned bits = glyph[n];
        for (int y=6; y>=2; y--,bits>>=3)
            for (unsigned i=0; i<3; ++i)
                if (bits & (4u>>i)) dot(frame,x+i,y);
    }
}

static unsigned number(u8 *frame, unsigned x, unsigned v) {
    char digits[3] = {'0'+v/10, '0'+v%10, 0};
    text(frame,x,v<10 ? digits+1 : digits);
    return x + (v<10 ? 4 : 8);
}

static unsigned signed_field(u8 *frame, unsigned x, const char *label, int value) {
    text(frame,x,label);
    x += 8;
    if (value) {
        text(frame,x,value<0 ? "-" : "+");
        x += 4;
    }
    return number(frame,x,value<0 ? -value : value);
}

static int height(int value) {
    // 26 pixels at 0 dB. Q5 keeps the full-scale product inside int32_t.
    static const uint16_t scale[] = {
        13,15,17,19,21,23,26,30,33,37,
        42,47,52,59,66,74,83,93,105,118,
        132,148,166,186,209,234,263,295,331,372,
        417,468,525,589,661,742,832,934,1047,1175,
        1319,1480,1660,1863,2090,2345,2631,2952,3312,3716,
        4170,4679,5250,5890,6609,7415,8320,9335,10474,11752,
        13186,14795,16601,18626,20899,23449,26310,29520,33123,37164,
        41699,46787,52496
    };
    int scaled = value * scale[ui.gain+36];
    int pixels = (scaled + (1<<19) - (scaled<0)) >> 20;
    return clamp(36 - pixels, 10, 62);
}

// LCD bytes run from bottom to top. Preserve grid dots outside the span.
static void vertical(u8 *frame, unsigned x, unsigned top, unsigned bottom) {
    u8 *column = frame + 8*x;
    unsigned first = 7 - (top >> 3);
    unsigned last = 7 - (bottom >> 3);
    unsigned mask = 0xffu << (top & 7);
    while (first > last) {
        column[first--] |= mask;
        mask = 0xff;
    }
    column[last] |= mask & (0xffu >> (7 - (bottom & 7)));
}

void beat_draw(u8 *frame) {
    if (!ui.open) return;
    static const char *const labels[] = {"FREE","1/16","1/8","1/4","1/2","1B","2B","4B"};
    unsigned rate = ui.rate;
    for (unsigned i=0; i<1024; ++i) frame[i]=0;
    text(frame,1,"T");
    number(frame,5,grid.track+1);
    unsigned unit = signed_field(frame,17,"G",ui.gain);
    text(frame,unit,"dB");
    signed_field(frame,55,"B",ui.offset);
    text(frame,85,labels[rate]);
    if (ui.main_mix) text(frame,111,"MAIN");
    else text(frame,107,"TRACK");
    unsigned spacing = rate >= 6 ? 16 : 32;
    int previous = -1;
    for (unsigned x=0; x<128; ++x) {
        unsigned index = (x-ui.offset)&127;
        if (rate && !(index & (spacing-1)))
            for (unsigned y=11; y<63; y+=4) dot(frame,x,y);
        if (!(x&7)) dot(frame,x,36);
        if (!captured(index)) { previous=-1; continue; }
        Peak p = trace[index];
        int top = height(p.high), bottom = height(p.low);
        int last = bottom;
        if (previous>=0 && index && index != ((grid.column+1)&127)) {
            if (previous<top) top=previous;
            if (previous>bottom) bottom=previous;
        }
        vertical(frame,x,top,bottom);
        previous=last;
    }
}
