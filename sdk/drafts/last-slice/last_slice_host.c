/* SPDX-License-Identifier: MIT */
#define LAST_SLICE_HOST
#include "last_slice.c"

#include <stdio.h>
#include <stdlib.h>

#define PARTS_BASE 0x10000000u

static uint8_t track = 0;
static uint8_t machine[8];
static uint8_t part = 0;
static uint8_t start_raw[8][2];
static uint32_t selector_open = 1;
static uint32_t trig_mode = STOCK_LAST_MODE;
static uint32_t grid_rec = 0;
static uint32_t slices_page = 1;
static uint32_t flat_param = 0;
static unsigned setter_calls;

static void check(int ok, const char *message)
{
    if (!ok) {
        fprintf(stderr, "[FAIL] %s\n", message);
        exit(1);
    }
}

uint8_t ls_host_read8(uint32_t address)
{
    if (address == OT_TRACK) return track;
    if (address == OT_PART) return part;
    if (address >= PARTS_BASE + PART_MACHINE && address < PARTS_BASE + PART_MACHINE + 8u)
        return machine[address - PARTS_BASE - PART_MACHINE];
    for (unsigned t = 0; t < 8; ++t)
        for (unsigned m = 0; m < 2; ++m)
            if (address == PARTS_BASE + PART_PLAYBACK + t * TRACK_BYTES + m * MACHINE_BYTES + START_SLOT)
                return start_raw[t][m];
    check(0, "unexpected read8 address");
    return 0;
}

uint32_t ls_host_read32(uint32_t address)
{
    if (address == OT_PARTS) return PARTS_BASE;
    if (address == OT_SELECTOR_HANDLE) return selector_open;
    if (address == OT_TRIG_MODE) return trig_mode;
    if (address == OT_GRID_REC) return grid_rec;
    if (address == OT_SLICES_PAGE) return slices_page;
    if (address == OT_FLAT_PARAM) return flat_param;
    check(0, "unexpected read32 address");
    return 0;
}

void ls_host_write32(uint32_t address, uint32_t value)
{
    check(address == OT_TRIG_MODE, "only the stock trig mode is changed");
    trig_mode = value;
}

void ls_host_start_setter(int slot, int delta)
{
    check(slot == (int)START_SLOT, "stock setter receives the START slot");
    start_raw[track][machine[track]] = (uint8_t)(start_raw[track][machine[track]] + delta);
    ++setter_calls;
}

int main(void)
{
    uint8_t frame[1024] = {0};
    machine[0] = 0; /* Static */
    machine[1] = 1; /* Flex */

    ls_host_reset();
    flat_param = 2;
    check(ls_key(K_DOWN, 1) == 0, "selector row is not intercepted outside Playback");
    flat_param = 0;
    check(ls_key(K_DOWN, 1) == 1, "DOWN enters LAST SLICE from the final stock row");
    check(trig_mode == STOCK_SLICES_MODE, "LAST SLICE uses stock slice paging and LED behavior");
    check(ls_key(K_DOWN, 0) == 1, "consumed DOWN release is swallowed");
    selector_open = 0; /* The stock selector closes after the row is chosen. */

    for (unsigned page = 0; page < 4; ++page) {
        track = (uint8_t)(page % 2); /* exercise both sample machine types */
        machine[track] = (uint8_t)(page % 2);
        slices_page = page;
        for (unsigned trig = 0; trig < 16; ++trig) {
            unsigned slice = page * 16u + trig;
            unsigned calls_before = setter_calls;
            check(ls_key((int)trig, 1) == 1, "slice trig press is consumed");
            check(start_raw[track][machine[track]] == slice * 2u, "A/B/C/D trig maps to the matching START value");
            check(setter_calls == calls_before + (slice * 2u != 0u), "only START is written through the stock setter");
            check(ls_key((int)trig, 0) == 1, "consumed slice trig release is swallowed");
        }
    }

    track = 0;
    slices_page = 1;
    check(ls_key(8, 1) == 1 && start_raw[0][0] == 48u, "Bank B trig 9 selects SL25 (raw START 48)");
    slices_page = 4;
    unsigned setter_before_invalid_page = setter_calls;
    unsigned start_before_invalid_page = start_raw[0][0];
    check(ls_key(0, 1) == 1 && start_raw[0][0] == start_before_invalid_page &&
          setter_calls == setter_before_invalid_page, "invalid slice page is consumed without resetting START to page A");
    grid_rec = 1;
    check(ls_key(9, 1) == 0 && start_raw[0][0] == 48u, "GRID REC keeps normal sequencer recording keys");
    grid_rec = 0;

    selector_open = 0;
    ls_draw(frame);
    for (unsigned i = 0; i < sizeof frame; ++i) check(frame[i] == 0, "selector drawing is inactive outside the selector");
    selector_open = 1;
    ls_draw(frame);
    int ink = 0;
    for (unsigned i = 0; i < sizeof frame; ++i) ink |= frame[i] != 0;
    check(ink, "LAST SLICE selector row and smiley draw into the frame");

    check(ls_key(K_UP, 1) == 1, "UP exits LAST SLICE to the stock selector");
    check(trig_mode == STOCK_LAST_MODE, "UP restores the stock DELAY CTRL mode");
    check(ls_key(K_UP, 0) == 1, "consumed UP release is swallowed");
    check(ls_key(0, 1) == 0, "trig keys return to stock after leaving LAST SLICE");
    puts("[PASS] LAST SLICE host checks: selector, playback gate, 64 slice mappings, silent key handling, GRID REC, drawing and exit");
    return 0;
}
