/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 obbiie (Mikemo)
 *
 * LFO VIEW. On the Track Parameter pages (SRC, LFO, AMP, FX1, FX2; TRACKS trig
 * mode; audio tracks) a knob that one or more of the active track's LFOs
 * modulate shows
 *   - the LFOs' numbers ("1", "1.2", "1.2.3") under its name, at rest;
 *   - an LFO dial in place of stock's: an outer ring over the range the LFOs
 *     reach (the knob value - their depths .. + their depths, by each
 *     waveform's direction), the whole outline dotted when their depths are 0;
 *     a 3-pixel segment on the middle ring at the knob value; a pixel on the
 *     inner ring where the LFOs have the parameter now (what you hear, scenes
 *     and locks included), held and flashing at a limit the range goes past.
 * While the knob is turned the LFO dial takes stock's raised place, stock's
 * value below it; as stock's dial settles it comes down too.
 *
 * Hold [UP] or [DOWN] on a Track Parameter page and turn a knob A-F: SPD
 * ([UP]) or DEP ([DOWN]) of the LFOs on it. While held, trigs 11-13 switch
 * LFOs 1-3 on (red) or off (green); a tap latches until the next tap. In LFO
 * SETUP, [YES] on LFO 1-3 jumps to its parameter's page and flashes its name.
 *
 * Ported from the elekloader mod (obbiie-lfoview 0.8, OBBIIE-OS LV8). Changes:
 *   - core's ev_draw / ev_key / ev_enc / ev_tick became the base's
 *     module_draw / module_key / module_enc / module_tick, which the base
 *     raises from the same core events (package.c names them);
 *   - LFO VIEW: OFF / ON in PROJ > MODWERK > SETTINGS (ot_settings); OFF, the
 *     first choice, leaves every frame, key, turn and tick to stock;
 *   - PMTR's NONE value is not in this version, so no stock site is patched;
 *   - the trig LEDs are painted when what they show changes, not every tick;
 *   - the per-track LFO selection is kept in RAM, not in the project: it
 *     starts all on after a power cycle or a reinstall.
 *
 * Screen: 128 x 64, frame[x * 8 + 7 - y / 8], bit 1 << (y % 8) (the same as
 * the original's x * 8 + (63 - y) / 8, bit 0x80 >> ((63 - y) & 7)).
 * Cells (stock): three columns centred at x 69, 89, 109; rows 28 apart; name
 * rows 3-7; stock's dial (11 x 11) rows 13-23, raised by its record's rise
 * (0-3) while turned.
 *
 * Firmware addresses are OS 1.40C. LV_HOST builds the same file for the host
 * gate (verify.py), with memory mapped by lv_mem() and stock routines stubbed.
 */
#include <stdint.h>

#ifdef LV_HOST
volatile uint8_t *lv_mem(uint32_t addr, uint32_t len);
uint32_t lv_fw_page_desc(int32_t track, int32_t page);
void lv_fw_page1_write(int32_t track, int32_t flat, int32_t value);
void lv_fw_redraw(void);
void lv_fw_leds(int which);
void lv_fw_led_on(uint32_t led);
void lv_fw_led_off(uint32_t led);
void lv_fw_led_level(uint32_t led, int32_t level);
int lv_fw_key(int32_t code, int32_t pressed);
#define M8(a)   (*(volatile uint8_t *)lv_mem((a), 1))
#define M16S(a) (*(volatile int16_t *)lv_mem((a), 2))
#define M32(a)  (*(volatile uint32_t *)lv_mem((a), 4))
#define fw_page_desc        lv_fw_page_desc
#define fw_page1_write      lv_fw_page1_write
#define fw_leds             lv_fw_leds
#define fw_led_on           lv_fw_led_on
#define fw_led_off          lv_fw_led_off
#define fw_led_level        lv_fw_led_level
#define fw_key              lv_fw_key
static void screen_refresh(void) { lv_fw_redraw(); }
#else
#define M8(a)   (*(volatile uint8_t *)(uintptr_t)(a))
#define M16S(a) (*(volatile int16_t *)(uintptr_t)(a))
#define M32(a)  (*(volatile uint32_t *)(uintptr_t)(a))
#define FW(type, addr)      ((type)(uintptr_t)(addr))
#define fw_page_desc        FW(uint32_t (*)(int32_t, int32_t), 0x40031da4u)  /* P of (track, page) */
#define fw_page1_write      FW(void (*)(int32_t, int32_t, int32_t), 0x40054cd8u) /* (t, flat, v) */
#define fw_main_redraw      FW(void (*)(int32_t), 0x4004d948u)
#define fw_main_a           FW(void (*)(void), 0x4004d780u)
#define fw_main_b           FW(void (*)(void), 0x4004581cu)
#define fw_leds             FW(void (*)(int), 0x4007e998u)
#define fw_led_on           FW(void (*)(uint32_t), 0x400131a0u)
#define fw_led_off          FW(void (*)(uint32_t), 0x400131c8u)
#define fw_led_level        FW(void (*)(uint32_t, int32_t), 0x400135b0u)
#define fw_key              FW(int (*)(int32_t, int32_t), 0x40031734u)  /* stock's key handler */
static void screen_refresh(void)        /* as stock after a trig mode change */
{
    fw_main_a();
    fw_main_redraw(-1);
    fw_main_b();
}
#endif

/* ==== firmware state (OS 1.40C) ============================================ */
#define TRIG_MODE           M32(0x460d16f0u)    /* 0: TRACKS */
#define MIDI_MODE           M32(0x80000012u)
#define ACTIVE              M8(0x80000000u)
#define PART_IDX            M8(0x80000003u)
#define BANK_PTR            M32(0x46c82456u)    /* the current bank's blob */
#define PAGE                M8(0x460d1687u)     /* 0 SRC, 1 LFO, 2 AMP, 3 FX1, 4 FX2 */
#define RISE(s)             M32(0x46c7d244u + 20u * (uint32_t)(s) + 4u) /* > 3: raised (turned); 3-0 settling */
#define WINDOW              M32(0x460d175cu)    /* a window open: non-zero */
#define SETUP_WIN           0x46c7d34cu         /* WINDOW while a page's SETUP window is open */
#define SETUP_LFO           M8(0x460d1a35u)     /* LFO SETUP's list: 0-2 LFO 1-3, 3 DESIGN */
#define LED_L0_DRAW         M32(0x460e762cu)    /* stock's trig LED layer: its redraw ... */
#define LED_L0_TICK         M32(0x460e7630u)    /* ... and its blinks/playhead (both skip a null) */
#define PING                M32(0x800000e0u)    /* the LFO engine's buffer being built */
#define DTCN3               M32(0xfc07c00cu)    /* DMA timer 3: 132000 counts a millisecond */
#define DT_MS               132000u

#define KEY_UP              0x33
#define KEY_DOWN            0x20
#define KEY_FUNC            0x2d
#define KEY_YES             0x31
#define KEY_NO              0x32
#define SEL_TRIG            10                  /* trigs 11, 12, 13 (codes 10-12): LFOs 1, 2, 3 */
#define FLASH_STEP_MS       273                 /* an eighth at 110 BPM */
#define FLASH_MS            125                 /* the LFO pixel at a limit: on/off */
#define TAP_MS              300                 /* shorter, nothing used: a tap (latches) */
#define PMTR_COUNT          30                  /* stock's destinations 0-29; past them: another module's */

/* the Part's bytes (offsets into the bank blob + Part * 0x18b2) */
#define PART_SIZE           0x18b2u
#define P_SRC               0x8edaau            /* + t * 30 + machine * 6 + slot */
#define P_MACHINE           0x8eda2u            /* + t */
#define P_LFO               0x8ee9au            /* + t * 24 + slot: SPD1-3, DEP1-3 */
#define P_AMP               0x8eea0u
#define P_FX1               0x8eea6u
#define P_FX2               0x8eeacu
#define P_LFO_SETUP         0x8f072u            /* + t * 30: PMTR1-3, WAVE1-3 */

/* ==== the frame ============================================================= */
static int px(const uint8_t *f, int x, int y)
{
    if (x < 0 || x > 127 || y < 0 || y > 63) return 0;
    return f[x * 8 + 7 - (y >> 3)] & (1 << (y & 7));
}

static void put(uint8_t *f, int x, int y, int on)
{
    if (x < 0 || x > 127 || y < 0 || y > 63) return;
    uint8_t *b = &f[x * 8 + 7 - (y >> 3)], m = (uint8_t)(1 << (y & 7));
    if (on) *b |= m; else *b &= (uint8_t)~m;
}

static void clear(uint8_t *f, int x0, int y0, int x1, int y1)
{
    for (int x = x0; x <= x1; ++x)
        for (int y = y0; y <= y1; ++y)
            put(f, x, y, 0);
}

/* the Track Parameter page's dotted dividers at x 79 and 99 */
static int dividers(const uint8_t *f)
{
    for (int y = 2; y <= 8; y += 2)
        if (!px(f, 79, y) || !px(f, 99, y) || px(f, 79, y + 1) || px(f, 99, y + 1))
            return 0;
    return 1;
}

/* ... and along y 28 */
static int on_param_page(const uint8_t *f)
{
    if (!dividers(f)) return 0;
    for (int x = 63; x <= 75; x += 2)
        if (!px(f, x, 28) || px(f, x + 1, 28))
            return 0;
    return 1;
}

/* stock's dial in the cell, raised by r: its top arc and its sides */
static int stock_dial(const uint8_t *f, int cx, int top, int r)
{
    int y = top + 13 - r;
    if (!px(f, cx - 1, y) || !px(f, cx, y) || !px(f, cx + 1, y)) return 0;
    for (int k = 4; k <= 6; ++k)
        if (!px(f, cx - 5, y + k) || !px(f, cx + 5, y + k)) return 0;
    return 1;
}

/* ==== the elements (x from the centre, y from the dial's top row) ============ */
struct pt { int8_t x, y; };
static const struct pt ring_w[27] = {   /* the range: from the bottom-left end, over the top */
    {-1,10},{-2,9},{-3,9},{-4,8},{-4,7},{-5,6},{-5,5},{-5,4},{-4,3},{-4,2},{-3,1},{-2,1},{-1,0},
    {0,0},{1,0},{2,1},{3,1},{4,2},{4,3},{5,4},{5,5},{5,6},{4,7},{4,8},{3,9},{2,9},{1,10} };
static const struct pt ring_o[15] = {   /* the knob value */
    {-1,8},{-2,7},{-3,6},{-3,5},{-3,4},{-2,3},{-1,2},{0,2},{1,2},{2,3},{3,4},{3,5},{3,6},{2,7},{1,8} };
static const struct pt ring_g[11] = {   /* the LFO, live */
    {-1,7},{-2,6},{-2,5},{-2,4},{-1,3},{0,3},{1,3},{2,4},{2,5},{2,6},{1,7} };

static const uint8_t digit[3][5] = {    /* 3 x 5, bit 2 = left column */
    { 2, 6, 2, 2, 7 },                  /* 1 */
    { 7, 1, 7, 4, 7 },                  /* 2 */
    { 7, 1, 3, 1, 7 },                  /* 3 */
};

static void numbers(uint8_t *f, int cx, int y, unsigned mask, int col)
{
    int n = (int)((mask & 1) + (mask >> 1 & 1) + (mask >> 2 & 1));
    int w = 3 * n + 3 * (n - 1), x = cx - (w - 1) / 2;
    if (w == 15)                        /* clear of stock's link bracket between columns 2 and 3 */
        x += col == 1 ? -1 : col == 2 ? 1 : 0;
    for (int i = 0; i < 3; ++i) {
        if (!(mask & 1u << i)) continue;
        for (int r = 0; r < 5; ++r)
            for (int c = 0; c < 3; ++c)
                if (digit[i][r] >> (2 - c) & 1) put(f, x + c, y + r, 1);
        x += 3;
        if (mask >> (i + 1)) {          /* another number follows: a dot between */
            put(f, x + 1, y + 2, 1);
            x += 3;
        }
    }
}

/* index of value v on a ring of n pixels over lo..hi */
static int ring_at(int v, int lo, int hi, int n)
{
    if (v <= lo) return 0;
    if (v >= hi) return n - 1;
    return ((v - lo) * (n - 1) + (hi - lo) / 2) / (hi - lo);
}

/* rlo..rhi: the ring's range (depth 0: the outline dotted); clo..chi: all the
 * LFOs' range, for the LFO pixel (what you hear). live < 0: no LFO pixel */
static void dial(uint8_t *f, int cx, int top, int v, int lo, int hi, int rlo, int rhi,
                 int clo, int chi, int live)
{
    int a = ring_at(rlo, lo, hi, 27), b = ring_at(rhi, lo, hi, 27), still = rlo == rhi;
    for (int i = 0; i < 27; ++i)
        if (still ? !(i & 1) : (i >= a && i <= b))
            put(f, cx + ring_w[i].x, top + ring_w[i].y, 1);
    if (clo != chi && live >= 0) {      /* held at a limit the range goes past: it flashes */
        int at_end = (live <= lo && clo < lo) || (live >= hi && chi > hi);
        if (!at_end || (DTCN3 / (DT_MS * FLASH_MS)) & 1) {
            int g = ring_at(live, lo, hi, 11);
            put(f, cx + ring_g[g].x, top + ring_g[g].y, 1);
        }
    }
    int c = ring_at(v, lo, hi, 15);
    if (c < 1) c = 1;
    if (c > 13) c = 13;
    for (int i = c - 1; i <= c + 1; ++i)
        put(f, cx + ring_o[i].x, top + ring_o[i].y, 1);
}

/* ==== the Part ============================================================== */
static uint32_t part(void)
{
    return BANK_PTR + PART_IDX * PART_SIZE;
}

#define DB(off)             M8(db + (off))

static int page1_value(uint32_t db, int t, int page, int s)
{
    switch (page) {
    case 0: return DB(P_SRC + t * 30 + DB(P_MACHINE + t) * 6 + s);
    case 1: return DB(P_LFO + t * 24 + s);
    case 2: return DB(P_AMP + t * 24 + s);
    case 3: return DB(P_FX1 + t * 24 + s);
    default: return DB(P_FX2 + t * 24 + s);
    }
}

static int pmtr(uint32_t db, int t, int i) { return DB(P_LFO_SETUP + t * 30 + i); }

static uint32_t rd32(uint32_t a)        /* the descriptors' words are not all aligned */
{
    return (uint32_t)M8(a) << 24 | (uint32_t)M8(a + 1) << 16 | (uint32_t)M8(a + 2) << 8 | M8(a + 3);
}

/* the parameter as the LFOs left it, in knob steps, from the frame the engine
 * finished last (the page record for PMTR 0-11, the DSP voice record for
 * 12-29); -1 if it kept changing */
static int live_value(int t, int flat)
{
    for (int k = 0; k < 3; ++k) {
        uint32_t p = PING, b = (p & 1) ^ 1;
        uint32_t a = flat < 12 ? 0x80000510u + b * 0x180u + 48u * (uint32_t)t + 2u * (uint32_t)flat
                               : 0x80000110u + b * 0x200u + 64u * (uint32_t)t + 2u * (uint32_t)(flat - 12);
        int hw = M16S(a);
        if (PING == p)
            return hw < 0 ? 0 : (hw + 0x80) >> 8;
    }
    return -1;
}

static const uint8_t page_flat[5] = { 0, 6, 12, 18, 24 };   /* PMTR of slot 0 on each page */

/* ==== state ================================================================= */
static uint8_t enabled;                 /* 0 until the base applies ON */
static int param_screen;                /* the last frame was a Track Parameter page (any trig mode) */
static int flash_page = -1, flash_slot; /* the name to flash after a jump, and since when */
static uint32_t flash_t0;
static int mod_key;                     /* KEY_UP / KEY_DOWN held as LFO SPD / DEP, or 0 */
/* per track: [0] the selection (bit i = LFO i+1 on: its knobs follow [UP]/[DOWN]);
 * [1-3] each LFO's PMTR + 1 when it was made (0: never). An LFO given another
 * destination puts the track's selection back to all on: a parameter's LFOs
 * are never left off by an old choice. RAM only (.bss): all on after a reinstall. */
static uint8_t lvs[8][4];
#define SEL(t)              lvs[(t)][0]

/* ==== the draw ============================================================== */
void lv_draw(uint8_t *frame)
{
    if (!enabled) return;
    param_screen = dividers(frame);
    if (MIDI_MODE || TRIG_MODE != 0) return;
    int page = PAGE, t = ACTIVE;
    if (page > 4 || t > 7 || !on_param_page(frame)) return;
    if (flash_page >= 0) {              /* after a jump: the name off, on, off, on */
        uint32_t step = (DTCN3 - flash_t0) / (DT_MS * FLASH_STEP_MS);
        if (step >= 4)
            flash_page = -1;
        else if (page == flash_page && !(step & 1)) {
            int cx = 69 + 20 * (flash_slot % 3), top = 28 * (flash_slot / 3);
            clear(frame, cx - 9, top + 2, cx + 9, top + 8);
        }
    }
    uint32_t db = part();
    uint32_t P = fw_page_desc(t, page);
    if (!P) return;
    int pm[3], dep[3], wave[3];
    for (int i = 0; i < 3; ++i) {
        pm[i] = pmtr(db, t, i);
        wave[i] = DB(P_LFO_SETUP + t * 30 + 3 + i);
        dep[i] = DB(P_LFO + t * 24 + 3 + i);
        if (dep[i] >= 127) dep[i] = 128;            /* the engine's full depth */
    }
    for (int s = 0; s < 6; ++s) {
        unsigned mask = 0, ring = mod_key == KEY_DOWN ? SEL(t) : 7;  /* DEP: the selected LFOs */
        int up = 0, down = 0, rup = 0, rdown = 0;
        for (int i = 0; i < 3; ++i) {
            if (pm[i] >= PMTR_COUNT || pm[i] != page_flat[page] + s) continue;
            mask |= 1u << i;
            int w = wave[i];
            int u = w != 7 && w != 9 ? dep[i] : 0;  /* IEXP, IRMP only pull down */
            int d = w != 6 && w != 8 ? dep[i] : 0;  /* EXP, RMP only push up */
            up += u;
            down += d;
            if (ring >> i & 1) { rup += u; rdown += d; }
        }
        if (!mask) continue;
        int cx = 69 + 20 * (s % 3), top = 28 * (s / 3), rv = (int)RISE(s);
        int r = rv < 0 ? 0 : rv > 3 ? 3 : rv;       /* stock's dial offset */
        if (!stock_dial(frame, cx, top, r)) continue;
        int lo = (int)rd32(P + 0x6a + 4 * s), cnt = (int)rd32(P + 0x9a + 4 * s);
        if (cnt < 2 || cnt > 256) continue;
        int hi = lo + cnt - 1, v = page1_value(db, t, page, s);
        int live = live_value(t, page_flat[page] + s);
        if (rv > 3) {                               /* turned: stock's raised place, its value below */
            clear(frame, cx - 6, top + 8, cx + 6, top + 21);
            dial(frame, cx, top + 10, v, lo, hi, v - rdown, v + rup, v - down, v + up, live);
        } else if (r) {                             /* settling: down with stock's, numbers after */
            clear(frame, cx - 6, top + 8, cx + 6, top + 25);
            dial(frame, cx, top + 10 + (3 - r) * 5 / 3, v, lo, hi, v - rdown, v + rup, v - down, v + up, live);
        } else {
            clear(frame, cx - 6, top + 9, cx + 6, top + 26);
            numbers(frame, cx, top + 9, mask, s % 3);
            dial(frame, cx, top + 15, v, lo, hi, v - rdown, v + rup, v - down, v + up, live);
        }
    }
}

/* ==== [UP] / [DOWN] + a knob: the speed / depth of the LFOs on it ============
 * On a Track Parameter page (no window, no other key held first, audio
 * tracks), holding [UP] or [DOWN] takes the knobs: turning one changes SPD
 * ([UP]) or DEP ([DOWN]) of the LFOs that modulate it, all by the same step,
 * each within 0-127, through stock's page-1 writer (the Part, the engine, the
 * dirty flags). Trigs 11-13 switch LFOs 1-3 on (red) and off (green): the
 * knobs change the LFOs that are on, and with [DOWN] the outer ring shows
 * their range. A trig is red only for an LFO that is on and modulates a knob
 * of the page shown. In another trig mode the page shows TRACKS (the dials)
 * while the key is held. Released: stock's trig LEDs and trig mode come back.
 * A tap (no knob turned, no trig pressed, under 0.3 s) latches it until the
 * next tap; a window, MIDI or leaving the page lets go. */
static void sel_check(int t)            /* the assignment changed (or none was seen yet): all on */
{
    uint32_t db = part();
    int same = 1;
    for (int i = 0; i < 3; ++i)
        if (lvs[t][1 + i] != (uint8_t)(pmtr(db, t, i) + 1)) same = 0;
    if (same)
        return;
    for (int i = 0; i < 3; ++i) lvs[t][1 + i] = (uint8_t)(pmtr(db, t, i) + 1);
    SEL(t) = 7;
}

static unsigned page_lfos(int t)        /* the LFOs whose knob is on the page shown */
{
    uint32_t db = part();
    unsigned m = 0;
    int page = PAGE;
    if (page > 4) return 0;
    for (int i = 0; i < 3; ++i) {
        int pm = pmtr(db, t, i);
        if (pm < PMTR_COUNT && pm >= page_flat[page] && pm < page_flat[page] + 6) m |= 1u << i;
    }
    return m;
}

static int func_down;
static int mod_used, off_screen;        /* a knob or trig used since the key went down */
static int latched;                     /* the key a tap latched, or 0 */
static int press_key;                   /* the [UP]/[DOWN] down now, or 0 */
static uint32_t press_t;
static uint16_t trigs_held, trigs_taken;
static int32_t saved_mode = -1;
static uint32_t l0_draw, l0_tick;
static int led_shown = -1;              /* what the trig LEDs show: track << 3 | red LFOs, or -1 */

static int led_state(void)
{
    int t = ACTIVE & 7;                 /* (the track may change while latched) */
    sel_check(t);
    return t << 3 | (int)(SEL(t) & page_lfos(t));
}

static void leds_paint(void)
{
    if (LED_L0_DRAW) { l0_draw = LED_L0_DRAW; LED_L0_DRAW = 0; }
    if (LED_L0_TICK) { l0_tick = LED_L0_TICK; LED_L0_TICK = 0; }
    int st = led_state();
    unsigned m = (unsigned)st & 7u;     /* red: on, and on a knob of this page; else green */
    for (uint32_t k = 0; k < 16; ++k) {
        uint32_t red = k * 2, green = red + 1;
        int l = (int)k - SEL_TRIG;      /* the LFO this trig picks, 0-2 */
        if (l >= 0 && l < 3 && (m >> l & 1)) {
            fw_led_off(green);
            fw_led_level(red, 15);
            fw_led_on(red);
        } else if (l >= 0 && l < 3) {
            fw_led_off(red);
            fw_led_level(green, 15);
            fw_led_on(green);
        } else {
            fw_led_off(red);
            fw_led_off(green);
        }
    }
    led_shown = st;
}

static void leds_release(void)
{
    if (!LED_L0_DRAW && l0_draw) LED_L0_DRAW = l0_draw;
    if (!LED_L0_TICK && l0_tick) LED_L0_TICK = l0_tick;
    l0_draw = l0_tick = 0;
    led_shown = -1;
    fw_leds(0);
    fw_leds(7);
}

static void mod_enter(int key)
{
    mod_key = key;
    latched = off_screen = 0;
    if (TRIG_MODE != 0) {               /* the dials: TRACKS while held */
        saved_mode = (int32_t)TRIG_MODE;
        TRIG_MODE = 0;
        screen_refresh();
    }
    leds_paint();
}

static void mod_leave(void)
{
    mod_key = latched = press_key = 0;
    if (saved_mode >= 0) {
        TRIG_MODE = (uint32_t)saved_mode;
        saved_mode = -1;
        screen_refresh();
    }
    leds_release();
}

/* ==== [YES] in LFO SETUP (LFO 1-3 chosen in its list, a stock destination):
 * closes it as [NO] does, opens the parameter's page as its key does, and
 * flashes the parameter's name off, on, off, on in eighths at 110 BPM.
 * DESIGN and another module's destination: stock's [YES]. */
static int jump_pmtr = -1, jump_state, yes_taken;

/* The other keys down now, a bit a code, trigs and [UP]/[DOWN] apart (those
 * have their own state): [UP]/[DOWN] pressed while one is held is a chord of
 * stock's or of another module ([TRACK] + [UP]), never this module's. Kept
 * while OFF too, so a key held across the switch to ON counts. A release
 * another module takes is never seen here: the key's next one clears it. */
static uint32_t others[2];
static uint8_t passed;                  /* [UP] (1) / [DOWN] (2) given away: so are its repeats and release */

static void others_track(int32_t code, int32_t pressed)
{
    if (code < 16 || code > 63 || code == KEY_UP || code == KEY_DOWN)
        return;
    uint32_t bit = 1u << (code & 31);
    if (pressed) others[code >> 5] |= bit;
    else others[code >> 5] &= ~bit;
}

int lv_key(int32_t code, int32_t pressed)
{
    others_track(code, pressed);
    if (code == KEY_UP || code == KEY_DOWN) {
        uint8_t arrow = code == KEY_UP ? 1 : 2;
        if (passed & arrow) {
            if (!pressed) passed &= (uint8_t)~arrow;
            return 0;
        }
        if (pressed && !press_key && (others[0] | others[1])) {
            if (func_down && mod_key) mod_leave();   /* [FUNC]: stock's trig mode; a latch goes */
            passed |= arrow;
            return 0;                   /* any other chord: a latch stays */
        }
    }
    if (!enabled)
        return 0;
    if (code == KEY_YES) {
        if (!pressed) {
            if (yes_taken) { yes_taken = 0; return 1; }
            return 0;
        }
        if (mod_key || MIDI_MODE || PAGE != 1 || WINDOW != SETUP_WIN || ACTIVE > 7)
            return 0;
        int n = SETUP_LFO;
        if (n > 2)
            return 0;                   /* DESIGN: stock's */
        int pm = pmtr(part(), ACTIVE & 7, n);
        if (pm >= PMTR_COUNT)
            return 0;                   /* another module's destination: stock's */
        jump_pmtr = pm;
        jump_state = 1;
        yes_taken = 1;
        return 1;
    }
    if (code == KEY_FUNC) {
        func_down = pressed != 0;
        return 0;
    }
    if (code >= 0 && code < 16) {       /* the trigs */
        uint16_t bit = (uint16_t)(1u << code);
        if (mod_key) {
            if (pressed) {
                trigs_taken |= bit;
                mod_used = 1;
                if (code >= SEL_TRIG && code < SEL_TRIG + 3) {
                    int t = ACTIVE & 7;
                    sel_check(t);
                    SEL(t) ^= (uint8_t)(1u << (code - SEL_TRIG));
                    leds_paint();
                }
                return 1;
            }
            if (trigs_taken & bit) {
                trigs_taken &= (uint16_t)~bit;
                return 1;
            }
            return 0;
        }
        if (pressed) trigs_held |= bit;
        else trigs_held &= (uint16_t)~bit;
        if (!pressed && (trigs_taken & bit)) {   /* pressed while held, released after */
            trigs_taken &= (uint16_t)~bit;
            return 1;
        }
        return 0;
    }
    if (code == KEY_UP || code == KEY_DOWN) {
        if (pressed) {
            if (func_down) {            /* [FUNC] + [UP]/[DOWN]: stock's trig mode; a latch goes */
                if (mod_key) mod_leave();
                return 0;
            }
            if (press_key)
                return 1;               /* the other one while one is down: no effect */
            if (!mod_key) {
                if (MIDI_MODE || trigs_held || WINDOW || ACTIVE > 7 || PAGE > 4 || !param_screen) {
                    passed |= code == KEY_UP ? 1 : 2;
                    return 0;           /* stock's: locks, lists */
                }
                mod_enter(code);
            } else
                mod_key = code;         /* latched: this key's knobs while it's down */
            press_key = code;
            mod_used = 0;
            press_t = DTCN3;
            return 1;
        }
        if (code != press_key)
            return mod_key ? 1 : 0;
        press_key = 0;
        int tap = !mod_used && DTCN3 - press_t < DT_MS * TAP_MS;
        if (latched) {
            if (tap) mod_leave();       /* tapped again: unlatched */
            else mod_key = latched;     /* the other key held over the latch: back to it */
        } else if (tap)
            latched = code;             /* tapped: stays until the next tap */
        else
            mod_leave();                /* held: momentary */
        return 1;
    }
    return 0;
}

int lv_enc(int32_t enc, int32_t delta)
{
    if (!enabled || !mod_key)
        return 0;
    if (enc < 0 || enc > 5)
        return 0;                       /* LEVEL and the rest: stock's */
    int t = ACTIVE & 7, page = PAGE;
    if (page > 4)
        return 1;
    uint32_t db = part();
    unsigned mask = 0;
    for (int i = 0; i < 3; ++i) {
        int pm = pmtr(db, t, i);
        if (pm < PMTR_COUNT && pm == page_flat[page] + enc)
            mask |= 1u << i;
    }
    sel_check(t);
    mask &= SEL(t);
    for (int i = 0; i < 3; ++i) {
        if (!(mask >> i & 1)) continue;
        int off = mod_key == KEY_UP ? i : 3 + i;    /* SPD1-3, DEP1-3 on the LFO page */
        int v = DB(P_LFO + t * 24 + off) + delta;
        if (v < 0) v = 0;
        if (v > 127) v = 127;
        fw_page1_write(t, 6 + off, v);
    }
    mod_used = 1;
    return 1;                           /* the knob itself doesn't move while held */
}

static const uint8_t page_key[5] = { 0x22, 0x24, 0x23, 0x25, 0x26 };   /* SRC LFO AMP FX1 FX2 */

struct modwerk_runtime_api;

void lv_tick(struct modwerk_runtime_api *api)
{
    (void)api;
    if (!enabled)
        return;
    if (jump_state == 1) {              /* close LFO SETUP as [NO] does */
        fw_key(KEY_NO, 1);
        fw_key(KEY_NO, 0);
        jump_state = 2;
    } else if (jump_state == 2) {       /* then the parameter's page, as its key does */
        int pg = jump_pmtr / 6;
        if (WINDOW == SETUP_WIN) {      /* not closed yet: once more */
            jump_state = 1;
            return;
        }
        fw_key(page_key[pg], 1);
        fw_key(page_key[pg], 0);
        flash_page = pg;
        flash_slot = jump_pmtr % 6;
        flash_t0 = DTCN3;
        jump_state = 0;
    }
    if (!mod_key)
        return;
    /* off the Track Parameter pages (a window, MIDI, another screen for a
     * quarter second): let go, so the trigs are never kept elsewhere */
    off_screen = param_screen ? 0 : off_screen + 1;
    if (WINDOW || MIDI_MODE || off_screen > 15) {
        mod_leave();
        return;
    }
    /* repaint only when stock set its layer up again, or what the LEDs show changed */
    if (LED_L0_DRAW || LED_L0_TICK || led_state() != led_shown)
        leds_paint();
}

/* ==== ON / OFF: PROJ > MODWERK > SETTINGS (the base's ot_settings table) =====
 * The base keeps the choice through a power cycle under the label and calls
 * lv_apply with it at power-up, after every change of the installed modules,
 * and when the player takes a choice. OFF is the first choice, the one a new
 * unit starts with: installed, the module changes nothing until it is ON.
 * The record mirrors struct modwerk_setting (modwerk_events.h, ABI 1). */
struct lv_setting_record {
    uint32_t abi;
    const char *label;
    uint32_t count;
    const char *const *choices;
    void (*apply)(unsigned choice);
    uint32_t reserved;
};

static const char *const lv_choices[2] = { "OFF", "ON" };

static void lv_apply(unsigned choice)
{
    if (choice != 1u && mod_key)
        mod_leave();                    /* stock's LEDs and trig mode back before going quiet */
    enabled = choice == 1u;
    jump_state = 0;
    yes_taken = 0;
    flash_page = -1;
}

const struct lv_setting_record lv_setting = { 1u, "LFO VIEW", 2u, lv_choices, lv_apply, 0u };

#ifdef LV_HOST
void lv_setting_apply(unsigned choice) { lv_setting.apply(choice); }
const char *lv_setting_label(void) { return lv_setting.label; }
unsigned lv_setting_count(void) { return lv_setting.count; }
const char *lv_setting_choice(unsigned i) { return lv_setting.choices[i]; }
int lv_mod_key(void) { return mod_key; }
int lv_latched(void) { return latched; }
unsigned lv_selection(unsigned t) { return SEL(t & 7u); }
#endif
