/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 jonathanwardle1992-beep
 *
 * LEVEL SCROLL. LEVEL moves the cursor in two stock lists where it does
 * nothing: the pop-up action menu (AED > SLICE > YES is one) and AED's FILE
 * page.
 *
 * module_enc runs on the UI task, as the keys do, before stock looks the
 * encoder up. One rule decides: the live handler for UP is the one that moves
 * this list, and the live handler for LEVEL is the one that does nothing. A
 * window on top, or FUNC held in the menu, changes the first; a page where
 * LEVEL has a use, such as ATTR, has another second.
 *
 * The row is set and drawn as stock does it. A turn adds its delta to the
 * row, as in stock's scrolling lists, and stops at both ends.
 *
 * Stock draws the menu at once, but an AED page only every fourth UI tick,
 * about 15 times a second, which looks coarse under a knob. So a turn on FILE
 * draws the page itself, once in a UI tick at most: later turns in the same
 * tick are drawn together on the next. Stock's draw runs on this task too.
 *
 * Addresses are OS 1.40C. LS_HOST builds the file for test_level_scroll.py.
 */
#include <stdint.h>
#include "modwerk_module.h"

#ifdef LS_HOST
uint32_t ls_read(uint32_t address);
void ls_select(uint32_t list, int32_t row);
void ls_draw(uint32_t routine);
#define M32(a) ls_read(a)
#define SELECT ls_select
#define DRAW   ls_draw
#else
#define M32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define SELECT ((void (*)(uint32_t, int32_t))(uintptr_t)0x4007edb0u) /* set a list's row; keeps it in view */
#define DRAW(routine) ((void (*)(void))(uintptr_t)(routine))()
#endif

#define UP_HANDLER    0x46c7dda6u   /* the live handler of key 0x33: 0x46c7d8de + 24 * 0x33 */
#define LEVEL_HANDLER 0x46c7df56u   /* of encoder 6: 0x46c7dede + 20 * 6 */
#define LEVEL         6
#define ROW           8u            /* a list: first row shown, row on screen, row, rows shown, rows */
#define ROWS          16u
#define MOST_ROWS     64u

/* The pop-up action menu: LEVEL has no handler. */
#define MENU_UP     0x4006d938u
#define MENU_WINDOW 0x460e5e30u     /* 0 when closed; its draw reads it */
#define MENU_LIST   0x460e5e38u
#define MENU_DRAW   0x4006d784u
/* AED > FILE: LEVEL has a handler that returns at once. */
#define FILE_UP     0x40076f5cu
#define FILE_LEVEL  0x40076900u
#define FILE_LIST   0x460e7086u
#define FILE_DRAW   0x4006df20u     /* draw the open AED page now */
#define FILE_ASK    0x4006dbdcu     /* have stock draw it on its next turn */

static uint8_t drew, waiting;       /* FILE: drawn since the last tick; a row not drawn yet */

static int on_file(void) { return M32(UP_HANDLER) == FILE_UP && M32(LEVEL_HANDLER) == FILE_LEVEL; }

void module_tick(struct modwerk_runtime_api *api)
{
    (void)api;
    drew = waiting;
    if (!waiting) return;
    waiting = 0;
    DRAW(on_file() ? FILE_DRAW : FILE_ASK);     /* something opened over it: leave the draw to stock */
}

int module_enc(int encoder, int delta)
{
    uint32_t list, draw;
    if (encoder != LEVEL || !delta) return 0;
    if (on_file()) { list = FILE_LIST; draw = FILE_DRAW; }
    else if (M32(UP_HANDLER) == MENU_UP && !M32(LEVEL_HANDLER) && M32(MENU_WINDOW)) { list = MENU_LIST; draw = MENU_DRAW; }
    else return 0;
    uint32_t rows = M32(list + ROWS), row = M32(list + ROW);
    if (!rows || rows > MOST_ROWS || row >= rows) return 0;
    int32_t last = (int32_t)rows - 1, to;
    if (delta > last) delta = last;
    if (delta < -last) delta = -last;
    to = (int32_t)row + delta;
    if (to < 0) to = 0;
    if (to > last) to = last;
    if (to == (int32_t)row) return 1;
    SELECT(list, to);
    if (draw == FILE_DRAW) {
        if (drew) { waiting = 1; return 1; }
        drew = 1;
    }
    DRAW(draw);
    return 1;
}
