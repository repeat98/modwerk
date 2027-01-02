/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <mk2/core.h>
#include <mk2/machines.h>
#include "dt2-src.h"

enum { TYPE = 7, DENSITY = 32, MODE = 26, SRC = 7, NO_TRACK = 16 };
#define WORD(address) (*(const volatile uint32_t *)(uintptr_t)(address))
#define PTR(base, offset) (*(const uint8_t *const *)((base) + (offset)))
#define PARAM_PAGES_AT 0x44f370f0u

const struct dt2_machine granello_machine = {
    .type = TYPE, .stands_for = 0,
    .strings = {"Granello", "GRN", 0},
    .knobs = {
        { "Scan Speed", "SCAN", 0 },
        { "Grain Size", "SIZE", 0 },
        { "Position", "POS", 0 },
        { "Density", "DENS", 0 },
        { "Spray", "SPRY", 0 },
    },
};

static volatile int16_t scan[GRANELLO_DT2_TRACKS];
static unsigned dirty;

static const volatile uint8_t *active_sounds(void)
{
    uintptr_t kit = WORD(0x80004704u);
    if ((kit & 1u) || kit < 0x40000000u || kit > 0x48000000u - 0x34u - 0x450u * GRANELLO_DT2_TRACKS)
        return 0;
    return (const volatile uint8_t *)(kit + 0x34u);
}

static bool is_granello(const volatile uint8_t *sounds, unsigned track)
{
    return sounds && track < GRANELLO_DT2_TRACKS && sounds[track * 0x450u + 0xa2u] == TYPE;
}

static unsigned selected_src(const uint8_t *controller)
{
    const uint8_t *node = PTR(controller, 0x18);
    const uint8_t *view = node && node != controller + 0x14 ? PTR(node, 8) : 0;
    if (!view || PTR(view, 0) != (const uint8_t *)fw_vt_main) return NO_TRACK;
    const uint8_t *pages = (const uint8_t *)(uintptr_t)WORD(PARAM_PAGES_AT);
    const uint8_t *group = pages ? PTR(pages, 0xbc) : 0;
    const uint8_t *list = group ? PTR(group, 0x7c) : 0;
    const uint8_t *end = group ? PTR(group, 0x80) : 0;
    if (!list || (uintptr_t)end < (uintptr_t)list + 4u ||
        WORD((uintptr_t)group + 0x90) || WORD((uintptr_t)list) != SRC) return NO_TRACK;
    const uint8_t *ui = fw_pattern_ui;
    unsigned track = ui ? fw_track_at(ui + 0x30) : NO_TRACK;
    return is_granello(active_sounds(), track) ? track : NO_TRACK;
}

int granello_encoder(const uint8_t *brain, const int32_t *event)
{
    if (event[3] != GRANELLO_DT2_SCAN_ENCODER || !event[4]) return 0;
    unsigned track = selected_src(brain + 0x40);
    if (track == NO_TRACK) return 0;
    scan[track] = (int16_t)granello_dt2_scan_detents(scan[track], event[4]);
    dirty = 1;
    return 1;
}

void granello_tick(uint8_t *controller)
{
    if (dirty) {
        controller[0x20] = 1;
        dirty = 0;
    }
}

void granello_draw(void *bmp, const uint8_t *controller)
{
    unsigned track = selected_src(controller);
    if (track == NO_TRACK) return;
    int value = scan[track];
    fw_fillrect(bmp, 21, 34, 45, 50, 0);
    fw_textf(bmp, fw_font, 33, 40, 2, "%s%d", value > 0 ? "+" : "", value);
}

void granello_frame(int16_t *values, int stride)
{
    if (stride != GRANELLO_DT2_FRAME_STRIDE) return;
    const volatile uint8_t *sounds = active_sounds();
    for (unsigned track = 0; track < GRANELLO_DT2_TRACKS; track++, values += stride) {
        if (!is_granello(sounds, track)) continue;
        unsigned density = (uint16_t)values[DENSITY] >> 8;
        if (density > 120) density = 120;
        /* The native player uses the source buffer bounds. Its inherited
         * length lane carries scan and density through the existing frame. */
        values[DENSITY] = (int16_t)(((unsigned)(scan[track] + 64) << 7) | density);
        values[MODE] = 0;
    }
}
