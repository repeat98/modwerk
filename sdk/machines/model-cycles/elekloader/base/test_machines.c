// SPDX-License-Identifier: GPL-3.0-or-later
// machines.c on the host (sdk/tests/test_machine_base.py): the moved descriptors at boot, records coming into and
// leaving the loader's row, the MACHINES wheel and marks, and the silence of an empty slot, against made-up stock
// descriptors. cc -std=c11 -DMODWERK_HOST -DMODWERK_RUNTIME_EVENTS -I . -I <loader> -I <upload> -I <include>
//     machines.c test_machines.c
#include <stdio.h>
#include <string.h>
#include "loader.h"
#include "mc/machine.h"

#define DSTRIDE 56
#define L(p, o) (*(int32_t *)((uint8_t *)(p) + (o)))

uint8_t mw_test_stock_desc[76 * DSTRIDE];
static uintptr_t volatile words[RUNTIME_SITE_EVENT_WORDS];
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = RUNTIME_SITE_EVENT_ROWS(words);
#define ROW (modwerk_runtime_event_row[MODWERK_MW_MACHINES - RUNTIME_EVENTS])

extern uint8_t mw_desc[], mw_selectable[], mw_machines_installed;
extern const char *mw_names[];
void mw_machines_boot(void);
void mw_machines_tick(void *ctrl);
int32_t mw_wheel_step(int32_t current, int32_t delta);
void mw_marks_draw(void *bmp, int32_t current);
int32_t mw_desc_machine(int32_t d);
int32_t mw_desc_row(int32_t d, int32_t field);
void mw_test_render(unsigned slot, int32_t *out, char *voice);
const char *mw_test_knob_name(unsigned slot, unsigned k, int label);

static int failed;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

static int marks, filled, mark[16][5];
void mw_test_mark(void *bmp, int x0, int y0, int x1, int y1, int f)
{
    (void)bmp;
    if (marks < 16) {
        int *m = mark[marks];
        m[0] = x0, m[1] = y0, m[2] = x1, m[3] = y1, m[4] = f;
    }
    marks++;
    filled += f;
}

static int played;
static void sine_update(int32_t p, char *v, const char *q) { (void)p; (void)v; (void)q; }
static void sine_render(int32_t *out, char *v) { (void)v; played++; for (int i = 0; i < 32; i++) out[i] = 7; }
static const struct mw_machine sine = {
    MW_MACHINE_ABI, 7, 4, "SINE", 0,
    { { "Tone", "TONE", 64, {0} }, { "Level", "LEV", 100, {0} }, { "Drift", "DRFT", 0, {0} }, { "Shape", "SHP", 127, {0} } },
    90, {0}, sine_update, sine_render, { { 0 } } };
static const struct mw_machine second = { MW_MACHINE_ABI, 9, 1, "TWOTWOTWOTWO", 0, { { 0, 0, 200, {0} } }, 5, {0}, 0, 0, { { 0 } } };
static const struct mw_machine late = { MW_MACHINE_ABI, 7, 0, "LATE", 0, { { 0 } }, 0, {0}, 0, 0, { { 0 } } };
static const struct mw_machine wrong = { MW_MACHINE_ABI + 1, 11, 0, "NEXT", 0, { { 0 } }, 0, {0}, 0, 0, { { 0 } } };

static uint8_t *desc(int d) { return mw_desc + DSTRIDE * d; }
static int stock_step(int c, int d) { c += d; c = c > 5 ? 5 : c; return c < 0 ? 0 : c; }

int main(void)
{
    for (int d = 0; d < 76; d++) {
        L(mw_test_stock_desc + DSTRIDE * d, 0x00) = d >= 46 && d % 5 == 0 ? 7 : d >= 46 ? (d - 46) / 5 : -1;
        L(mw_test_stock_desc + DSTRIDE * d, 0x04) = d;
        L(mw_test_stock_desc + DSTRIDE * d, 0x0c) = (d == 41 ? 5 : 127) << 8;
        L(mw_test_stock_desc + DSTRIDE * d, 0x10) = d << 8;
    }
    mw_machines_boot();

    // boot: the stock table moved, eight empty slots on SNARE's descriptors, nothing more to pick than stock
    CHECK(!memcmp(mw_desc, mw_test_stock_desc, sizeof mw_test_stock_desc));
    for (int s = 0; s < 8; s++)
        for (int k = 0; k < 5; k++) {
            uint8_t *d = desc(76 + 5 * s + k);
            CHECK(L(d, 0x04) == 51 + k);                               // SNARE's slot
            CHECK(L(d, 0x00) == (k < 4 ? 6 : 7));                      // a knob: field 6; Amp Decay: SNARE's group
            CHECK(L(d, 0x10) == (51 + k) << 8);                        // SNARE's default while empty
            if (k < 4)
                CHECK(!strcmp(mw_test_knob_name(6 + s, k, 0), "----") && !strcmp(mw_test_knob_name(6 + s, k, 1), "----"));
        }
    CHECK(L(desc(41), 0x0c) == 5 << 8 && !mw_machines_installed);
    for (int m = 0; m < 14; m++)
        CHECK(mw_selectable[m] == (m < 6));
    for (int s = 6; s < 14; s++)
        CHECK(!strcmp(mw_names[s], "----"));

    // without an added machine, the wheel is stock's, from every machine a project may name
    for (int c = -2; c < 16; c++)
        for (int d = -20; d <= 20; d++)
            if (c >= 0 || d >= 0)
                CHECK(mw_wheel_step(c, d) == stock_step(c, d));

    // a descriptor's machine and row
    CHECK(mw_desc_machine(76) == 6 && mw_desc_machine(79) == 6 && mw_desc_machine(81) == 7 && mw_desc_machine(115) == 7);
    CHECK(mw_desc_machine(111) == 13 && mw_desc_machine(110) == 7 && mw_desc_machine(114) == 13 && mw_desc_machine(106) == 12);
    CHECK(mw_desc_machine(80) == 7 && mw_desc_machine(51) == 1 && mw_desc_machine(55) == 7);  // Amp Decay: the group
    CHECK(mw_desc_machine(-1) == -1 && mw_desc_machine(116) == -1);  // past the table: the first descriptor's field
    CHECK(mw_desc_row(86, 6) == 8 && mw_desc_row(51, 1) == 1 && mw_desc_row(90, 7) == 7);

    // SINE on slot 7 and a second machine on 9 come in; a later record for 7 and another ABI do not count
    unsigned char ctrl[0x24] = {0};
    ROW[0] = (uintptr_t)&sine, ROW[1] = (uintptr_t)&wrong, ROW[2] = (uintptr_t)&second, ROW[3] = (uintptr_t)&late, ROW[4] = 0;
    mw_machines_tick(ctrl);
    CHECK(ctrl[0x20] == 1 && mw_machines_installed == 2);
    CHECK(!strcmp(mw_names[7], "SINE") && !strcmp(mw_names[9], "TWOTWOT") && !strcmp(mw_names[6], "----"));
    CHECK(!strcmp(mw_test_knob_name(7, 0, 0), "Tone") && !strcmp(mw_test_knob_name(7, 1, 1), "LEV"));
    CHECK(L(desc(81), 0x10) == 64 << 8 && L(desc(84), 0x10) == 127 << 8 && L(desc(85), 0x10) == 90 << 8);
    CHECK(L(desc(91), 0x10) == 127 << 8 && L(desc(95), 0x10) == 5 << 8);   // 200 held to 127
    CHECK(!strcmp(mw_test_knob_name(9, 1, 0), ""));                          // no name: empty, never another's
    CHECK(L(desc(41), 0x0c) == 9 << 8);
    for (int m = 0; m < 14; m++)
        CHECK(mw_selectable[m] == (m < 6 || m == 7 || m == 9));
    ctrl[0x20] = 0;
    mw_machines_tick(ctrl);
    CHECK(ctrl[0x20] == 0);                                                  // nothing changed: no redraw

    // the wheel: over empty slots, held at both ends, from an empty slot to its neighbours
    CHECK(mw_wheel_step(5, 1) == 7 && mw_wheel_step(7, 1) == 9 && mw_wheel_step(9, 1) == 9 && mw_wheel_step(5, 2) == 9);
    CHECK(mw_wheel_step(9, -1) == 7 && mw_wheel_step(7, -1) == 5 && mw_wheel_step(9, -3) == 4 && mw_wheel_step(0, -1) == 0);
    CHECK(mw_wheel_step(6, 1) == 7 && mw_wheel_step(6, -1) == 5 && mw_wheel_step(8, 1) == 9 && mw_wheel_step(8, -1) == 7);
    CHECK(mw_wheel_step(13, -1) == 9 && mw_wheel_step(13, 1) == 9 && mw_wheel_step(3, 9) == 9);

    // the marks: eight on two rows, the current one filled; seven on stock's row
    marks = filled = 0;
    mw_marks_draw(0, 9);
    CHECK(marks == 8 && filled == 1 && mark[7][4] == 1);
    CHECK(mark[0][0] == 76 && mark[0][1] == 11 && mark[0][3] == 15 && mark[6][0] == 118 && mark[7][0] == 76 && mark[7][1] == 4);
    ROW[2] = 0;
    mw_machines_tick(ctrl);
    marks = filled = 0;
    mw_marks_draw(0, 6);                                                     // an empty slot: none filled
    CHECK(marks == 7 && filled == 0 && mark[6][0] == 118 && mark[6][1] == 8 && mark[6][3] == 12);

    // the voice loop: the row's record plays; once it leaves, silence at once, before any tick
    int32_t out[32];
    mw_test_render(7, out, 0);
    CHECK(played == 1 && out[31] == 7);
    ROW[0] = 0;
    memset(out, 0x55, sizeof out);
    mw_test_render(7, out, 0);
    CHECK(played == 1 && out[0] == 0 && out[31] == 0);

    // gone at the next tick: "----", SNARE's defaults, nothing more to pick than stock
    mw_machines_tick(ctrl);
    CHECK(!mw_machines_installed && !strcmp(mw_names[7], "----") && L(desc(81), 0x10) == 51 << 8 && L(desc(85), 0x10) == 55 << 8);
    CHECK(L(desc(41), 0x0c) == 5 << 8 && !mw_selectable[7] && mw_wheel_step(5, 1) == 5);

    if (!failed)
        printf("machines: ok\n");
    return failed;
}
