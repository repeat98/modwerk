/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 jonathanwardle1992-beep
 *
 * LEVEL moves the cursor in two stock lists where stock ignores it: the pop-up action menu (AED > SLICE > YES is
 * one) and AED's FILE page.
 *
 * The encoder handler runs on the UI task, as the keys do, before stock looks the encoder up, and after everything
 * else on ev_enc (build_core.py: order 92; the base's own windows are at 87 to 89, the modules' module_enc at 90), so
 * it sees only a turn that nobody took. One rule then decides: the live handler for UP is the one that moves this
 * list, and the live handler for LEVEL is the one that does nothing. A window on top, or FUNC held in the menu,
 * changes the first; a page where LEVEL has a use, such as ATTR, has another second.
 *
 * The row is set and drawn as stock does it. A turn adds its delta to the row, as in stock's scrolling lists, and
 * stops at both ends.
 *
 * Stock draws the menu at once, but an AED page only every fourth UI tick, about 15 times a second, which looks
 * coarse under a knob. So a turn on FILE draws the page itself, once in a UI tick at most: later turns in the same
 * tick are drawn together on the next. Stock's draw runs on this task too.
 *
 * Addresses: OS 1.40C. test_level_scroll.c includes this file with LS_HOST. */
#include <stdint.h>

#ifndef LS_HOST
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define LS_SELECT(list, row) ((void (*)(uint32_t, int32_t))(uintptr_t)0x4007edb0u)(list, row) /* a list's row, kept in view */
#define LS_DRAW(routine) ((void (*)(void))(uintptr_t)(routine))()
#endif

#define LS_UP_HANDLER    0x46c7dda6u /* the live handler of key 0x33: 0x46c7d8de + 24 * 0x33 */
#define LS_LEVEL_HANDLER 0x46c7df56u /* of encoder 6: 0x46c7dede + 20 * 6 */
#define LS_LEVEL     6
#define LS_ROW       8u              /* a list: first row shown, row on screen, row, rows shown, rows */
#define LS_ROWS      16u
#define LS_MOST_ROWS 64u
/* The pop-up action menu: LEVEL has no handler. */
#define LS_MENU_UP     0x4006d938u
#define LS_MENU_WINDOW 0x460e5e30u   /* 0 when closed; its draw reads it */
#define LS_MENU_LIST   0x460e5e38u
#define LS_MENU_DRAW   0x4006d784u
/* AED > FILE: LEVEL has a handler that returns at once. */
#define LS_FILE_UP     0x40076f5cu
#define LS_FILE_LEVEL  0x40076900u
#define LS_FILE_LIST   0x460e7086u
#define LS_FILE_DRAW   0x4006df20u   /* draw the open AED page now */
#define LS_FILE_ASK    0x4006dbdcu   /* have stock draw it on its next turn */

static uint8_t ls_drew, ls_waiting;  /* FILE: drawn since the last tick; a row not drawn yet */

static int ls_on_file(void) { return U32(LS_UP_HANDLER) == LS_FILE_UP && U32(LS_LEVEL_HANDLER) == LS_FILE_LEVEL; }

void mw_level_scroll_tick(void);
void mw_level_scroll_tick(void)
{
    ls_drew = ls_waiting;
    if (!ls_waiting) return;
    ls_waiting = 0;
    LS_DRAW(ls_on_file() ? LS_FILE_DRAW : LS_FILE_ASK); /* something opened over it: leave the draw to stock */
}

int mw_level_scroll_enc(int encoder, int delta);
int mw_level_scroll_enc(int encoder, int delta)
{
    uint32_t list, draw;
    if (encoder != LS_LEVEL || !delta) return 0;
    if (ls_on_file()) { list = LS_FILE_LIST; draw = LS_FILE_DRAW; }
    else if (U32(LS_UP_HANDLER) == LS_MENU_UP && !U32(LS_LEVEL_HANDLER) && U32(LS_MENU_WINDOW)) { list = LS_MENU_LIST; draw = LS_MENU_DRAW; }
    else return 0;
    uint32_t rows = U32(list + LS_ROWS), row = U32(list + LS_ROW);
    if (!rows || rows > LS_MOST_ROWS || row >= rows) return 0;
    int32_t last = (int32_t)rows - 1, to;
    if (delta > last) delta = last;
    if (delta < -last) delta = -last;
    to = (int32_t)row + delta;
    if (to < 0) to = 0;
    if (to > last) to = last;
    if (to == (int32_t)row) return 1;
    LS_SELECT(list, to);
    if (draw == LS_FILE_DRAW) {
        if (ls_drew) { ls_waiting = 1; return 1; }
        ls_drew = 1;
    }
    LS_DRAW(draw);
    return 1;
}
