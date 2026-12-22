/* SPDX-License-Identifier: MIT
 * The audio editor's FILE page rows (events.json ot_aed_file_rows). For a Flex slot or a Flex recorder buffer stock
 * draws six rows (LOAD NEW SAMPLE, SAVE SAMPLE SETTINGS, SAVE SAMPLE COPY, SAVE AND ASSIGN SAMPLE, CLEAR SLOT, REVERT
 * TO SAVED FILE) from a table of label/callback pairs, 8 bytes a row, and runs the cursor row's callback on YES
 * through 0x40020c28 (a plain call). The base points both readers of that table at a resident copy: stock's six rows,
 * then the contributed rows in table order, up to four. The count goes to stock's list when the page opens, so the
 * list scrolls as stock's lists do. A contributed row's callback is the base's: it calls the record's choose only
 * while that same record is still installed, so stock keeps no module pointer. With no contribution the page is
 * stock's. UI task only. Stock addresses: OS 1.40C. */
#include <stdint.h>
#include "modwerk_events.h"
#include "loader.h"
#define AF_ROOM 4u /* the table's room (events.json) */
#ifndef AF_STOCK
#define AF_STOCK ((const volatile uint32_t *)0x400b2d92u) /* stock's six rows: label, callback */
#endif
typedef struct modwerk_aed_file_row AfRow;

uint32_t mw_aed_file_table[12u + 2u * AF_ROOM]; /* the table stock reads: stock's six rows, then the contributed ones */
static uint32_t af_text[AF_ROOM][6];            /* their labels, 22 characters and the end */
static const AfRow *af_shown[AF_ROOM];          /* the records behind them, as the page opened */
uint32_t mw_aed_file_count(void);
void mw_aed_file_tick(void);

static void af_choose(unsigned n)
{
    const AfRow *e = af_shown[n];
    if (!e) return;
    for (uintptr_t volatile *row = modwerk_runtime_event_row[MODWERK_OT_AED_FILE_ROWS - RUNTIME_EVENTS]; *row; ++row)
        if ((const AfRow *)*row == e) { e->choose(); return; }
}
static void af_choose0(void) { af_choose(0); }
static void af_choose1(void) { af_choose(1); }
static void af_choose2(void) { af_choose(2); }
static void af_choose3(void) { af_choose(3); }
static void (*const af_chosen[AF_ROOM])(void) = {af_choose0, af_choose1, af_choose2, af_choose3};

static void af_stock(void)
{
    for (unsigned i = 0; i < 12u; ++i) mw_aed_file_table[i] = AF_STOCK[i];
}
/* aed_file.s, as the FILE page's list opens for a Flex slot (stock's count is 6): the count to use. A label is
 * read as six words (records keep it word-aligned) and cut at 22 characters; a record that is not whole is left out. */
uint32_t mw_aed_file_count(void)
{
    unsigned n = 0;
    af_stock();
    for (uintptr_t volatile *row = modwerk_runtime_event_row[MODWERK_OT_AED_FILE_ROWS - RUNTIME_EVENTS]; *row && n < AF_ROOM; ++row) {
        const AfRow *e = (const AfRow *)*row;
        if (e->abi != MODWERK_AED_FILE_ROW_ABI || !e->choose || !e->label) continue;
        for (unsigned i = 0; i < 6u; ++i) af_text[n][i] = ((const uint32_t *)(const void *)e->label)[i];
        ((char *)af_text[n])[22] = 0;
        mw_aed_file_table[12u + 2u * n] = (uint32_t)(uintptr_t)af_text[n];
        mw_aed_file_table[13u + 2u * n] = (uint32_t)(uintptr_t)af_chosen[n];
        af_shown[n++] = e;
    }
    for (unsigned k = n; k < AF_ROOM; ++k) af_shown[k] = 0;
    return 6u + n;
}
/* Before the page first opens, stock's draw already reads this table: give it stock's rows at once. */
void mw_aed_file_tick(void)
{
    if (!mw_aed_file_table[0]) af_stock();
}
