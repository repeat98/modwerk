// SPDX-License-Identifier: GPL-3.0-or-later
// Output Trim for the Analog Rytm MKII, OS 1.74: each rear track output turned down by itself, 0 to -12 dB, while
// the drum keeps its level in the main mix. trim.h is the audio; this file is the page, the settings and the addresses.
//
// GLOBAL > OUTPUT TRIM opens a page over the menu: knobs A-H are the eight outputs, NO closes it. It takes keys and
// knobs only while it is open. The trims are kept with the project.
//
// The voice routing and its addresses follow Sidechain Shaper (chevyone, GPL-2.0-or-later) and rytm-mods-src's notes.
#include <stdint.h>

#include "analog-rytm-mk2/store.h"
#include "trim.h"

STORE_FIELD(output_trim_a);             // project: outputs A-D, 5 bits each, 0.5 dB steps down
STORE_FIELD(output_trim_b);             // and E-H
extern void core_additem(void *menu, const void *row);
extern void output_trim_label(void);

// ---------------------------------------------------------------- OS 1.74
#define RX_AT 0x80007440
#define TX_RING_AT 0x80000000
#define TX_SLOT_AT 0x42f92124
#define TX_SLOT_BYTES 2048
#define TX_PRE 12
#define LEVEL_L_AT 0x800063ca
#define LEVEL_R_AT 0x800063da
#define MAIN_OFF_AT 0x80006466
#define HOLD_AT 0x8000e578              // not 0: the audio interrupt skips the voices and leaves the control frame as it is
#define VOICE_SLOT_AT 0x401ef480
#define SEND_GAINS_AT 0x419c9f98
#define BRAIN_AT 0x419f28f8             // the UI: +32 its view manager, whose list ends at +20, last node at +24
#define FILLRECT ((void (*)(void *, int, int, int, int, int))0x40070726)
#define TEXT_DRAW ((void (*)(void *, void *, int, int, int, int, const char *, const char *, ...))0x4007154c)
#define TEXT_FONT ((unsigned long (*)(void *))0x40071be8)
#define TEXT_CTX ((void *)0x417e389c)
#define GLYPH_MAKE ((void (*)(void *, int, int, const uint32_t *, const uint32_t *))0x4006fa2e)
#define GLYPH_DRAW ((void (*)(void *, void *, int, int, int))0x400716e0)

#define KEY_LEFT 0x40                   // LEFT, RIGHT, UP, DOWN, YES, NO in order
#define KEY_NO 0x45
#define KEY_PUSH_A 0x70
#define KEY_PUSH_H 0x77
#define CTRL_REDRAW 0x20

// ---------------------------------------------------------------- audio
static const uint8_t voice_of[OT_VOICES] = { 0, 2, 7, 1, 3, 5, 4, 6 };   // knob -> physical voice
static volatile uint8_t want[OT_VOICES];                                 // by physical voice
static struct ot_state audio;

// ev_fx_sends, once an audio block: stock has written the level words and read the voices, and sends the words later.
void output_trim_sends(int *delay_send, int *reverb_send)
{
    struct ot_io io;
    io.rx = (int32_t *)RX_AT;
    io.pre = (int32_t *)(TX_RING_AT + (*(volatile int32_t *)TX_SLOT_AT & 3) * TX_SLOT_BYTES) + TX_PRE;
    io.left = (volatile uint16_t *)LEVEL_L_AT;
    io.right = (volatile uint16_t *)LEVEL_R_AT;
    io.off = (volatile uint8_t *)MAIN_OFF_AT;
    io.slot = (const volatile int32_t *)VOICE_SLOT_AT;
    io.gain = (const volatile int32_t *)SEND_GAINS_AT;
    io.held = (const volatile int32_t *)HOLD_AT;
    ot_block(&audio, &io, want, delay_send, reverb_send);
}

// ---------------------------------------------------------------- settings
static unsigned kept[2];

static void settings_read(void)
{
    int k;
    kept[0] = core_store_get(STORE(output_trim_a), 0, 0);
    kept[1] = core_store_get(STORE(output_trim_b), 0, 0);
    for (k = 0; k < OT_VOICES; k++) {
        unsigned v = kept[k >> 2] >> ((k & 3) * 5) & 31;
        want[voice_of[k]] = (uint8_t)(v > OT_STEPS ? OT_STEPS : v);
    }
}

static void trim_set(int k, int v)
{
    unsigned sh = (unsigned)(k & 3) * 5, f = (kept[k >> 2] & ~(31u << sh)) | (unsigned)v << sh;
    if (k < 4)
        core_store_set(STORE(output_trim_a), 0, 0, f);
    else
        core_store_set(STORE(output_trim_b), 0, 0, f);
    settings_read();
}

// ---------------------------------------------------------------- the page
static int page_open, no_down, redraw;
static void *menu_view;                 // the menu the page lies over; the page closes when another view covers it

static void *top_view(void)
{
    char *brain = *(char *volatile *)BRAIN_AT, *views = brain ? *(char **)(brain + 32) : 0, *node;
    node = views ? *(char **)(views + 24) : 0;
    return node && node != views + 20 ? *(void **)(node + 8) : 0;
}

static void page_show(void)
{
    menu_view = top_view();
    page_open = menu_view != 0;
    redraw = 1;
}

// The menu row's icon, 9 x 9 like stock's: a jack, and an arrow down. A word a column; bit 23 is the top row.
static const uint32_t icon_dots[9] = {
    0x07000000, 0x08800000, 0x0a800000, 0x08800000, 0x27000000,
    0x60000000, 0xfe000000, 0x60000000, 0x20000000
};
static const uint32_t icon_mask[9] = {
    0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000
};

static void icon(void *self, void *item, void *bmp, int x, int y)
{
    static uint32_t glyph[7];           // stock's bitmap object
    (void)self;
    (void)item;
    GLYPH_MAKE(glyph, 9, 9, icon_dots, icon_mask);
    GLYPH_DRAW(bmp, glyph, x, y, 0);
}

static int nothing(void) { return 0; }
static const void *const row[] = { output_trim_label, page_show, icon, nothing };

void output_trim_settings(void *menu)
{
    core_additem(menu, row);
}

void output_trim_tick(char *ctrl)
{
    settings_read();
    if (page_open && top_view() != menu_view) {
        page_open = 0;
        redraw = 1;
    }
    if (redraw) {
        redraw = 0;
        ctrl[CTRL_REDRAW] = 1;
    }
}

static void text(void *bmp, int x, int y, const char *t)
{
    TEXT_DRAW(bmp, (void *)TEXT_FONT(TEXT_CTX), x, y, 1, 0, "XXXXX", "%s", t);
}

void output_trim_draw(void *bmp, void *ctrl)
{
    static const char name[OT_VOICES][6] = { "BD", "SD", "RS/CP", "BT", "LT", "MT/HT", "CH/OH", "CY/CB" };
    int k;
    (void)ctrl;
    if (!page_open)
        return;
    FILLRECT(bmp, 0, 0, 127, 63, 0);
    TEXT_DRAW(bmp, (void *)TEXT_FONT(TEXT_CTX), 64, 55, 1, 0, "XXXXXXXXXXXXXXXX", "%s", "OUTPUT TRIM dB");
    FILLRECT(bmp, 0, 52, 127, 52, 1);
    for (k = 0; k < OT_VOICES; k++) {
        int x = 16 + (k & 3) * 32, y = k < 4 ? 43 : 17, v = want[voice_of[k]], i = 0;
        char num[6];
        if (v) num[i++] = '-';
        if (v >= 20) num[i++] = '1';
        num[i++] = (char)('0' + (v >> 1) - (v >= 20 ? 10 : 0));
        num[i++] = '.';
        num[i++] = v & 1 ? '5' : '0';
        num[i] = 0;
        text(bmp, x, y, name[k]);
        text(bmp, x, y - 9, num);
        // A bar of the level that is left, a dot a step, and a dotted line over what the trim took off.
        FILLRECT(bmp, x - 12, y - 14, x + 12 - v, y - 12, 1);
        for (i = x + 14 - v; i <= x + 12; i += 2)
            FILLRECT(bmp, i, y - 13, i, y - 13, 1);
    }
}

// While the page is open every knob is its own, so LEVEL does not scroll the menu under it.
int output_trim_enc(void *brain, char *event)
{
    int k = *(int *)(event + 12), d = *(int *)(event + 16), v;
    (void)brain;
    if (!page_open)
        return 0;
    if (k >= 0 && k < OT_VOICES && d) {
        v = want[voice_of[k]] - d;      // clockwise is louder, up to 0 dB
        trim_set(k, v < 0 ? 0 : v > OT_STEPS ? OT_STEPS : v);
        redraw = 1;
    }
    return 1;
}

// NO closes the page. Arrows, YES and the knobs' presses would act on the menu underneath, so they do nothing; pads,
// trigs, transport and page keys stay stock's.
int output_trim_key(void *brain, char *event)
{
    int key = *(int *)(event + 12), down = *(int *)(event + 16) & 1;
    (void)brain;
    if (key == KEY_NO && no_down) {     // the rest of the press that closed it
        no_down = down;
        return 1;
    }
    if (!page_open)
        return 0;
    if (key == KEY_NO) {
        if (down) {
            page_open = 0;
            no_down = 1;
            redraw = 1;
        }
        return 1;
    }
    return (key >= KEY_LEFT && key < KEY_NO) || (key >= KEY_PUSH_A && key <= KEY_PUSH_H);
}
