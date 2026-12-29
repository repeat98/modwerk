/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey-Sidorkin
 *
 * BUS COMP's gain-reduction meter bar. The engine sends its own gain reduction
 * (gr32 >> 7, one halfword) every frame through the base's stream (ot_dsp_effects, stream_out;
 * bases with the stream channel, as the beta base). bc_take keeps the latest for each slot, so
 * the bar shows exactly what the engine applies, in FX1 or FX2, whatever MKUP, SAT, MIX or an
 * effect after it do. A slot without a lane (STREAM FULL) sends nothing: its outline is dotted.
 *
 * Shown only while BUS COMP's page 1 is on screen.
 */
#include <stdint.h>

#define M8(a)   (*(volatile uint8_t *)(uintptr_t)(a))
#define M32(a)  (*(volatile uint32_t *)(uintptr_t)(a))
#define ACTIVE      M8(0x80000000u)         /* the current audio track, 0-7 */
#define MIDI_MODE   M32(0x80000012u)
#define PAGE        M8(0x460d1687u)         /* 3 FX1, 4 FX2 */
#define WINDOW      M32(0x460d175cu)        /* a window open: non-zero (SETUP is page 2) */
#define SCRDIRTY    M32(0x46c7c72cu)        /* the screen refresh request */
#define fw_page_desc ((uint32_t (*)(int32_t, int32_t))0x40031da4u)

static volatile uint16_t peak_raw[16] = { 0 };  /* each slot's most gain reduction since the tick read it */
static volatile uint8_t fresh[16] = { 0 };      /* frames taken since */

/* take(): the out-block the slot's DSP wrote, from the frame transfer's interrupt */
void bc_take(unsigned slot, uint32_t frame, const volatile uint16_t *out)
{
    (void)frame;
    if (slot > 15u) return;
    uint16_t v = out[0];
    if (v > peak_raw[slot]) peak_raw[slot] = v;
    if (fresh[slot] < 255u) ++fresh[slot];
}

/* struct modwerk_dsp_effect (modwerk_events.h): no program areas, no in-block, one halfword out */
struct modwerk_dsp_effect {
    uint32_t abi, program_words;
    void *program, *code;
    uint16_t stream_in, stream_out;
    void *fill;
    void (*take)(unsigned, uint32_t, const volatile uint16_t *);
    uint32_t reserved;
};
const struct modwerk_dsp_effect bc_dsp_effect = { 1u, 0u, 0, 0, 0u, 1u, 0, bc_take, 0u };

static uint8_t armed = 0, arm_slot = 0, arm_track = 0;
static int16_t disp = 0;                /* what the bar shows, tenths of a dB */
static uint8_t valid = 0, quiet = 0, ticks = 0;

static int named(uint32_t p, int s, const char *n)  /* the descriptor's 6-byte name for slot s */
{
    for (int i = 0; i < 4; ++i)
        if (M8(p + 0x16u + 6u * (uint32_t)s + (uint32_t)i) != (uint8_t)n[i]) return 0;
    return 1;
}

void bc_tick(void *api)
{
    (void)api;
    int t = ACTIVE, page = PAGE, on = 0;
    if (!MIDI_MODE && t < 8 && (page == 3 || page == 4) && !WINDOW) {
        uint32_t p = fw_page_desc(t, page);
        on = p && named(p, 0, "THRS") && named(p, 1, "MKUP");
    }
    if (!on) {
        if (armed) { armed = 0; SCRDIRTY = 1; }                         /* wipe what the last frame drew */
        return;
    }
    unsigned s = (unsigned)(page - 3) * 8u + (unsigned)t;
    if (!armed || t != arm_track || page - 3 != arm_slot) {
        arm_track = (uint8_t)t; arm_slot = (uint8_t)(page - 3);
        peak_raw[s] = 0; fresh[s] = 0; disp = 0; valid = 0; quiet = 0;
        armed = 1;
        return;
    }
    unsigned raw = peak_raw[s], n = fresh[s];
    peak_raw[s] = 0; fresh[s] = 0;
    if (n) { valid = 1; quiet = 0; }
    else if (quiet < 6) ++quiet;                                        /* 0.1 s with nothing: no reading */
    else valid = 0;
    int g = valid ? (int)((raw * 1927u + 32768u) >> 16) : 0;            /* gr32 / 2^16 x 192.66 dB, tenths */
    disp = (int16_t)(g > disp ? g : (disp - g > 6 ? disp - 6 : g));     /* falls at most 0.6 dB a tick */
    if (++ticks >= 3) { ticks = 0; SCRDIRTY = 1; }                      /* 20 redraws a second */
}

/* ---- the bar: column C/F of page 1, which BUS COMP leaves empty ---- */
static void put(uint8_t *f, int x, int y, int on)
{
    if (x < 0 || x > 127 || y < 0 || y > 63) return;
    uint8_t *b = &f[x * 8 + 7 - (y >> 3)], m = (uint8_t)(1 << (y & 7));
    if (on) *b |= m; else *b &= (uint8_t)~m;
}

static int px(const uint8_t *f, int x, int y)
{
    return f[x * 8 + 7 - (y >> 3)] & (1 << (y & 7));
}

static int on_param_page(const uint8_t *f)     /* stock's dotted dividers at x 79 and 99, y 28 */
{
    for (int y = 2; y <= 8; y += 2)
        if (!px(f, 79, y) || !px(f, 99, y) || px(f, 79, y + 1) || px(f, 99, y + 1)) return 0;
    for (int x = 63; x <= 75; x += 2)
        if (!px(f, x, 28) || px(f, x + 1, 28)) return 0;
    return 1;
}

static const uint8_t glyph[13][5] = {   /* 3 x 5, bit 2 = left: 0-9, '.', F, X */
    {7,5,5,5,7},{2,6,2,2,7},{7,1,7,4,7},{7,1,3,1,7},{5,5,7,1,1},{7,4,7,1,7},{7,4,7,5,7},
    {7,1,1,2,2},{7,5,7,5,7},{7,5,7,1,7},{0,0,0,0,2},{7,4,6,4,4},{5,5,2,5,5} };

static int text(uint8_t *f, int x, int y, const uint8_t *g, int n)
{
    for (int i = 0; i < n; ++i) {
        int w = g[i] == 10 ? 1 : 3;
        for (int r = 0; r < 5; ++r)
            for (int c = 0; c < 3; ++c)
                if (glyph[g[i]][r] >> (2 - c) & 1) put(f, x + c - (w == 1), y + r, 1);
        x += w + 1;
    }
    return x;
}

#define BAR_X0 105
#define BAR_X1 113
#define BAR_Y0 9                        /* 0 dB */
#define BAR_DB 2                        /* pixels a dB: 0..22 dB down to y 53 */
#define BAR_Y1 (BAR_Y0 + 22 * BAR_DB)

void bc_draw(uint8_t *frame)
{
    /* the screen can be composed before the next tick: look again at everything the tick armed on */
    if (!armed || PAGE != arm_slot + 3 || ACTIVE != arm_track || MIDI_MODE || WINDOW || !on_param_page(frame)) return;
    for (int y = BAR_Y0; y <= BAR_Y1; ++y)            /* clear the whole column between stock's dotted */
        for (int x = 100; x <= 118; ++x)               /* divider at x 99 and its border at x 119: its */
            put(frame, x, y, 0);                       /* row divider at y 28 ran through here */
    for (int y = BAR_Y0; y <= BAR_Y1; ++y) {           /* the outline, dotted when there is no reading */
        int on = valid || !(y & 1);
        put(frame, BAR_X0, y, on); put(frame, BAR_X1, y, on);
    }
    for (int x = BAR_X0; x <= BAR_X1; ++x) {
        int on = valid || !(x & 1);
        put(frame, x, BAR_Y0, on); put(frame, x, BAR_Y1, on);
    }
    for (int db = 6; db < 22; db += 6) {               /* ticks at 6, 12 and 18 dB */
        put(frame, BAR_X1 + 2, BAR_Y0 + db * BAR_DB, 1);
        put(frame, BAR_X1 + 3, BAR_Y0 + db * BAR_DB, 1);
    }
    if (!valid) return;
    int v = disp, h = (v * BAR_DB + 5) / 10;
    if (h > 22 * BAR_DB) h = 22 * BAR_DB;
    for (int y = BAR_Y0 + 1; y < BAR_Y0 + h; ++y)      /* gain reduction grows down from 0 dB */
        for (int x = BAR_X0 + 2; x <= BAR_X1 - 2; ++x)
            put(frame, x, y, 1);
    uint8_t g[3];
    int n = 0;                                         /* the reading: 0.0 .. 9.9, then whole dB */
    if (v < 100) { g[n++] = (uint8_t)(v / 10); g[n++] = 10; g[n++] = (uint8_t)(v % 10); }
    else { if (v > 999) v = 999; g[n++] = (uint8_t)(v / 100); g[n++] = (uint8_t)(v / 10 % 10); }
    text(frame, n == 3 ? 104 : 105, 2, g, n);
}
