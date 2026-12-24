/* SPDX-License-Identifier: MIT
 * Host check of ot_aed_file_rows (aed_file.c): stock's rows first, contributed rows in table order, labels cut at 22
 * characters, records that are not whole left out, and choose called only for a record still installed. No stock bytes. */
#include <stdint.h>
#include <stdio.h>
#include <string.h>
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
static uint32_t stock_rows[12];
#define AF_STOCK stock_rows
#include "loader.h"
#include "modwerk_events.h"
static uintptr_t volatile rows[MODWERK_OT_AED_FILE_ROWS - RUNTIME_EVENTS + 1][17];
#define modwerk_runtime_event_row rows
#include "aed_file.c"
#define ROW rows[MODWERK_OT_AED_FILE_ROWS - RUNTIME_EVENTS]

static int called[5];
static void c0(void) { called[0]++; }
static void c1(void) { called[1]++; }
static void c2(void) { called[2]++; }
static void c3(void) { called[3]++; }
static void c4(void) { called[4]++; }
static void put(const AfRow *const *list, unsigned n)
{
    for (unsigned i = 0; i < 17; ++i) ROW[i] = i < n ? (uintptr_t)list[i] : 0;
}

int main(void)
{
    static uint32_t text[5][8];
    const char *names[5] = {"RESAMPLE", "A LABEL OF MORE THAN 22 CHARS", "THIRD", "FOURTH", "FIFTH"};
    void (*const go[5])(void) = {c0, c1, c2, c3, c4};
    AfRow r[5];
    for (unsigned i = 0; i < 12; ++i) stock_rows[i] = 100 + i;
    for (unsigned i = 0; i < 5; ++i) {
        memcpy(text[i], names[i], strlen(names[i]) + 1);
        r[i] = (AfRow){MODWERK_AED_FILE_ROW_ABI, (const char *)text[i], go[i]};
    }

    mw_aed_file_tick();
    CHECK(!memcmp(mw_aed_file_table, stock_rows, sizeof stock_rows));
    CHECK(mw_aed_file_count() == 6);
    af_choose0();                                       /* no record behind the row: nothing */

    const AfRow *all[5] = {&r[0], &r[1], &r[2], &r[3], &r[4]};
    put(all, 5);
    CHECK(mw_aed_file_count() == 10);                   /* the fifth has no room */
    CHECK(!memcmp(mw_aed_file_table, stock_rows, sizeof stock_rows));
    CHECK(!strcmp((char *)af_text[0], "RESAMPLE"));
    CHECK(!strcmp((char *)af_text[1], "A LABEL OF MORE THAN 2"));
    for (unsigned i = 0; i < 4; ++i) {
        CHECK(mw_aed_file_table[12 + 2 * i] == (uint32_t)(uintptr_t)af_text[i]);
        CHECK(mw_aed_file_table[13 + 2 * i] == (uint32_t)(uintptr_t)af_chosen[i]);
        af_chosen[i]();
        CHECK(called[i] == 1);
    }
    CHECK(!called[4]);

    const AfRow *left[2] = {&r[0], &r[2]};              /* the second is removed with the page still open */
    put(left, 2);
    af_choose1(); CHECK(called[1] == 1);
    af_choose2(); CHECK(called[2] == 2);                /* the third moved up in the table: its own row still finds it */
    CHECK(mw_aed_file_count() == 8);
    af_choose1(); CHECK(called[2] == 3);
    af_choose2(); CHECK(called[2] == 3);

    r[0].abi++;                                         /* not whole: left out, the next one takes the row */
    CHECK(mw_aed_file_count() == 7 && af_shown[0] == &r[2]);
    r[0].abi--; r[0].choose = 0; CHECK(mw_aed_file_count() == 7);
    r[0].choose = c0; r[0].label = 0; CHECK(mw_aed_file_count() == 7);
    if (!failures) puts("ok");
    return failures != 0;
}
