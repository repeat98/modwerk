/* SPDX-License-Identifier: MIT
 * Host check of LEVEL in the pop-up action menu and on AED > FILE (level_scroll.c) over a model of the words it reads:
 * every row and turn lands and stops at the ends, each list is drawn when it should be, and every turn that is not
 * this file's goes on to stock with nothing touched. No stock byte is used. The model can't show that the addresses
 * are right. */
#define LS_HOST
#include <stdint.h>
#include <stdio.h>
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)

static struct { uint32_t at, value; } cell[16];
static unsigned cells, unknown, selects, draws;
static uint32_t selected, drawn;
static uint32_t *word(uint32_t at)
{
    static uint32_t none;
    for (unsigned i = 0; i < cells; ++i) if (cell[i].at == at) return &cell[i].value;
    ++unknown; none = 0;
    return &none;
}
static void set(uint32_t at, uint32_t value)
{
    for (unsigned i = 0; i < cells; ++i) if (cell[i].at == at) { cell[i].value = value; return; }
    cell[cells].at = at; cell[cells++].value = value;
}
static void host_select(uint32_t list, int32_t row) { ++selects; selected = list; set(list + 8u, (uint32_t)row); }
#define U32(a) (*word(a))
#define LS_SELECT(list, row) host_select(list, row)
#define LS_DRAW(routine) (++draws, (void)(drawn = (routine)))
#include "level_scroll.c"

enum { MENU, FILES, PLACES };
static const struct { uint32_t list, draw, up, level; } place[PLACES] = {
    {0x460e5e38u, 0x4006d784u, 0x4006d938u, 0u}, {0x460e7086u, 0x4006df20u, 0x40076f5cu, 0x40076900u}};
#define UP 0x46c7dda6u
#define LEVEL 0x46c7df56u
#define WINDOW 0x460e5e30u
#define ATTR_UP 0x4006f088u
#define ATTR_LEVEL 0x4006ecf8u
#define FILE_DRAW 0x4006df20u
#define FILE_ASK 0x4006dbdcu

static void clear(void) { cells = unknown = selects = draws = 0; selected = drawn = 0; }
static void show(unsigned p, uint32_t rows, uint32_t row)
{
    clear(); mw_level_scroll_tick(); mw_level_scroll_tick(); clear();
    set(UP, place[p].up); set(LEVEL, place[p].level); set(WINDOW, 0x1234u);
    set(place[p].list + 8u, row); set(place[p].list + 16u, rows);
}
static int turn(int delta) { return mw_level_scroll_enc(6, delta); }
static int stocks(int encoder, int delta) { return !mw_level_scroll_enc(encoder, delta) && !selects && !draws && !unknown; }

static void every_turn(void)
{
    static const int far[] = {INT32_MIN, INT32_MAX};
    for (unsigned p = 0; p < PLACES; ++p)
        for (int rows = 1; rows <= 12; ++rows)
            for (int row = 0; row < rows; ++row)
                for (int d = -14; d <= 16; ++d) {
                    int delta = d > 14 ? far[d - 15] : d;
                    if (!delta) continue;
                    long long want = (long long)row + delta;
                    if (want < 0) want = 0;
                    if (want > rows - 1) want = rows - 1;
                    unsigned moved = want != row;
                    show(p, (uint32_t)rows, (uint32_t)row);
                    CHECK(turn(delta) == 1);
                    CHECK(*word(place[p].list + 8u) == (uint32_t)want);
                    CHECK(selects == moved && draws == moved && !unknown);
                    CHECK(selected == (moved ? place[p].list : 0u) && drawn == (moved ? place[p].draw : 0u));
                }
}
static void left_to_stock(void)
{
    static const uint32_t ups[] = {0u, 0x40012345u, 0x4006d8e0u, 0x40076e88u, ATTR_UP}, levels[] = {0x40012345u, ATTR_LEVEL, 0x40072a68u};
    static const uint32_t bad[][2] = {{0u, 0u}, {6u, 6u}, {6u, 0xffffffffu}, {65u, 0u}, {0xffffffffu, 0u}};
    for (unsigned p = 0; p < PLACES; ++p) {
        for (int encoder = 0; encoder < 8; ++encoder) if (encoder != 6) { show(p, 6u, 0u); CHECK(stocks(encoder, 1)); }
        show(p, 6u, 0u); CHECK(stocks(6, 0));
        for (unsigned i = 0; i < 5u; ++i) { show(p, 6u, 0u); set(UP, ups[i]); CHECK(stocks(6, 1)); } /* a window on top, FUNC, another page */
        for (unsigned i = 0; i < 3u; ++i) { show(p, 6u, 0u); set(LEVEL, levels[i]); CHECK(stocks(6, 1)); } /* LEVEL has a use */
        for (unsigned i = 0; i < 5u; ++i) { show(p, bad[i][0], bad[i][1]); CHECK(stocks(6, 1)); }
    }
    show(MENU, 6u, 0u); set(WINDOW, 0u); CHECK(stocks(6, 1)); /* closed */
    show(MENU, 6u, 0u); set(LEVEL, place[FILES].level); CHECK(stocks(6, 1)); /* the two places are not mixed */
    show(FILES, 6u, 0u); set(LEVEL, 0u); CHECK(stocks(6, 1));
    show(FILES, 6u, 0u); set(UP, ATTR_UP); set(LEVEL, ATTR_LEVEL); CHECK(stocks(6, 1));
    show(FILES, 6u, 0u); set(WINDOW, 0u); CHECK(turn(1) == 1); /* FILE needs no menu window */
}
static void drawing(void)
{
    show(MENU, 6u, 0u);
    for (unsigned n = 1; n < 4u; ++n) { turn(1); CHECK(draws == n && drawn == place[MENU].draw); } /* every turn */
    show(FILES, 12u, 0u);
    turn(1); CHECK(draws == 1u && drawn == FILE_DRAW); /* at once, then once a tick */
    for (unsigned n = 2; n < 6u; ++n) {
        for (int k = 0; k < 3; ++k) { CHECK(turn(n & 1u ? 1 : -1) == 1); CHECK(draws == n - 1u); } /* taken, drawn later */
        mw_level_scroll_tick(); CHECK(draws == n && drawn == FILE_DRAW);
    }
    mw_level_scroll_tick(); CHECK(draws == 5u);
    turn(1); CHECK(draws == 6u);
    static const uint32_t over[][2] = {{0x4006d938u, 0u}, {ATTR_UP, ATTR_LEVEL}, {0x40076f5cu, 0u}, {0u, 0x40076900u}};
    for (unsigned i = 0; i < 4u; ++i) { /* something opened with a row waiting */
        show(FILES, 6u, 0u); turn(1); turn(1);
        set(UP, over[i][0]); set(LEVEL, over[i][1]);
        mw_level_scroll_tick(); CHECK(draws == 2u && drawn == FILE_ASK);
        mw_level_scroll_tick(); CHECK(draws == 2u);
    }
    show(MENU, 6u, 0u); clear();
    for (int k = 0; k < 3; ++k) mw_level_scroll_tick();
    CHECK(!draws && !unknown); /* an idle tick reads and draws nothing */
}
int main(void)
{
    every_turn(); left_to_stock(); drawing();
    if (failures) return 1;
    puts("level scroll: OK");
    return 0;
}
