/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 jonathanwardle1992-beep
 *
 * LEVEL SCROLL. LEVEL moves the cursor in stock's pop-up action menu (AED >
 * SLICE > YES is one). Stock's key layer for that menu lists every encoder
 * with no handler, so there a turn does nothing.
 *
 * module_enc runs on the UI task, as the keys do, before stock looks the
 * encoder up. The turn is taken only while all of this holds:
 *   - the menu's window is open;
 *   - its key layer is the last one pushed, so nothing is on top of it;
 *   - stock's live handler for LEVEL is empty, so stock would do nothing.
 * The row is set and the menu drawn by the two routines stock's opener uses.
 * A turn adds its delta to the row, as in stock's scrolling lists, and stops
 * at both ends.
 *
 * Addresses are OS 1.40C. LS_HOST builds the file for test_level_scroll.py.
 */
#include <stdint.h>

#ifdef LS_HOST
uint32_t ls_read(uint32_t address);
void ls_select(uint32_t list, int32_t row);
void ls_draw(void);
#define M32(a) ls_read(a)
#define SELECT ls_select
#define DRAW   ls_draw
#else
#define M32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define SELECT ((void (*)(uint32_t, int32_t))(uintptr_t)0x4007edb0u) /* set a list's row; keeps it in view */
#define DRAW   ((void (*)(void))(uintptr_t)0x4006d784u)              /* draw the menu */
#endif

#define MENU_WINDOW  0x460e5e30u    /* the open menu's window, or 0 */
#define MENU_LIST    0x460e5e38u    /* first row shown, row on screen, row, rows shown, rows */
#define MENU_ROW     (MENU_LIST + 8u)
#define MENU_ROWS    (MENU_LIST + 16u)
#define LAYERS       0x460d165cu    /* the pushed key layers, first to last; each starts with its next */
#define MENU_LAYER   0x400ce0c4u
#define ENC_HANDLERS 0x46c7dedeu    /* the live encoder handlers, 20 bytes apart */
#define LEVEL        6
#define MOST_LAYERS  32u
#define MOST_ROWS    64u

static int menu_on_top(void)
{
    uint32_t layer = M32(LAYERS);
    for (unsigned i = 0; layer && i < MOST_LAYERS; ++i) {
        uint32_t next = M32(layer);
        if (!next) return layer == MENU_LAYER;
        layer = next;
    }
    return 0;
}

int module_enc(int encoder, int delta)
{
    if (encoder != LEVEL || !delta || !M32(MENU_WINDOW)) return 0;
    if (M32(ENC_HANDLERS + 20u * LEVEL) || !menu_on_top()) return 0;
    uint32_t rows = M32(MENU_ROWS), row = M32(MENU_ROW);
    if (!rows || rows > MOST_ROWS || row >= rows) return 0;
    int32_t last = (int32_t)rows - 1, to;
    if (delta > last) delta = last;
    if (delta < -last) delta = -last;
    to = (int32_t)row + delta;
    if (to < 0) to = 0;
    if (to > last) to = last;
    if (to != (int32_t)row) { SELECT(MENU_LIST, to); DRAW(); }
    return 1;
}
