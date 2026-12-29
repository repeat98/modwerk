/* First halfword per frame: three step bits, twelve fractional bits, or
 * 0xffff while stopped. Timing records per Dub Johnson and Euclid (MIT).
 * The DSP selects the division so locks and scenes use the live RATE. */
#include <stdint.h>

typedef struct {
    uint32_t frame, clock, age, delay, span, reciprocal, previous_scale;
    uint16_t phase;
    uint8_t tick, step, running, valid;
} Grid;

static unsigned swing_delay(const volatile uint8_t *track, unsigned step, unsigned scale) {
    unsigned byte = (step < 32 ? 0x47 : 0x43) - ((step & 31) >> 3);
    if (!(track[byte] & (1u << (step & 7)))) return 0;
    unsigned swing = track[0x52];
    return 52920u * scale * (swing > 30 ? 30 : swing);
}

static unsigned edge(Grid *g, const volatile uint8_t *pattern, unsigned t, unsigned counter) {
    static const uint8_t ticks[] = {3, 4, 6, 8, 12, 24, 48};
    const volatile uint8_t *track = pattern + 2330 * t;
    unsigned local = pattern[0x8e55];
    unsigned code = local ? track[0x51] : pattern[0x8e54];
    unsigned scale = code < 7 ? ticks[code] : 6;
    unsigned length = local ? track[0x50] : pattern[0x8e53];
    if (!length || length > 64) length = 16;
    int master = (int16_t)((pattern[0x8e50] << 8) | pattern[0x8e51]);
    if (local && master > 0) {
        unsigned speed = pattern[0x8e52];
        unsigned count = (master * (speed < 7 ? ticks[speed] : 6) + scale - 1) / scale;
        if (count < length) length = count;
    }
    unsigned step = counter && counter <= length ? counter - 1 : length - 1;
    unsigned next = step + 1 == length ? 0 : step + 1;
    g->delay = swing_delay(track, step, scale);
    g->span = 2646000u * scale + swing_delay(track, next, scale) - g->delay;
    g->reciprocal = UINT32_MAX / (g->span >> 10);
    return step;
}

static uint16_t position(Grid *g, unsigned frame, uint32_t now, unsigned playing,
                         unsigned counter, unsigned tick, const volatile uint8_t *pattern, unsigned t) {
    if (g->valid && frame == g->frame) return g->phase;
    int32_t delta = (int32_t)(now - g->clock);
    int reset = !g->running || frame != g->frame + 1 || delta > 3000000 || delta < -3000000;
    int hit = tick == 1 && (reset || g->tick != 1);
    g->valid = 1;
    g->frame = frame;
    g->clock = now;
    g->tick = tick;
    g->running = playing;
    if (reset || !playing) {
        g->phase = UINT16_MAX;
        g->span = 0;
    }
    if (!playing) return g->phase;
    if (hit) {
        g->previous_scale = g->span ? g->reciprocal : 0;
        unsigned step = edge(g, pattern, t, counter);
        g->age = 0;
        g->step = (g->previous_scale ? g->step + 1u : step) & 7;
    } else if (g->span) {
        int32_t age = (int32_t)g->age + delta;
        g->age = age < 0 ? 0 : (uint32_t)age;
    }
    if (!g->span) return g->phase;
    if (g->age < g->delay) {
        if (!g->previous_scale) return UINT16_MAX;
        unsigned remaining = ((g->delay - g->age) >> 10) * g->previous_scale >> 20;
        g->phase = ((g->step << 12) - 1 - remaining) & 32767;
        return g->phase;
    }
    unsigned elapsed = g->age - g->delay;
    unsigned fraction = elapsed >= (g->span & ~1023u) ? 4095 :
                        ((elapsed >> 10) * g->reciprocal) >> 20;
    g->phase = (g->step << 12) | fraction;
    return g->phase;
}

/* Stock mixer status. A solo excludes the other tracks, cue is independent. */
static uint16_t blocked_keys(uint32_t mixer) {
    unsigned solo = mixer & 255;
    unsigned excluded = solo ? 255 ^ solo : 0;
    /* Low byte follows mute. High byte ignores mute but still follows solo. */
    return (excluded << 8) | excluded | ((mixer >> 8) & 255);
}

#ifndef DUCK_HOST
#define BYTE(a) (*(volatile uint8_t *)(a))
#define LONG(a) (*(volatile uint32_t *)(a))
static Grid tracks[8] __attribute__((section(".data"))) = {0};

void duck_fill(unsigned slot, uint32_t frame, volatile uint16_t *out) {
    unsigned t = slot & 7;
    uintptr_t pattern = 0x400e21e0u + (BYTE(0x800065bd) & 15) * 635712u
                       + (BYTE(0x800065be) & 15) * 36568u;
    out[1] = blocked_keys(LONG(0x80000008));
    out[0] = position(&tracks[t], frame, LONG(0x46104cf0),
                    LONG(0x800065b8) == 1 && BYTE(0x80006500u + t),
                    BYTE(0x800064d0u + t), BYTE(0x800064f0u + t),
                    (const volatile uint8_t *)pattern, t);
}
#endif
