/* SPDX-License-Identifier: MIT
 *
 * BoomKick's machine descriptor and its SRC page, as machine-pages draws
 * it (elekloader docs/ADAPTING.md, "Machine pages"). The layout follows
 * STRING's ui.c (Alez22, MIT).
 *
 * BoomKick keeps SLICE's eight parameter slots (params machine 3), so its
 * values are saved, p-locked and reached by MIDI like any stock parameter.
 * machine-pages applies the names, ranges and defaults below only while
 * the sound's machine is BoomKick.
 */
#include <stdint.h>
#include "cm_ui.h"

#define BK_MACHINE 11
#define PARAM_BR 0x86 /* SLICE's plain 0..127 knob: the UI record we borrow */
#define V(n) ((int32_t)(n) << 8) /* a value in 8.8, as the firmware keeps it */

/* OS 1.53 / 1.54 Bitmap vtable (STRING's ui.c, same addresses). */
#ifdef BOOMKICK_OS154
#define BK_BMP_VT 0x401b7734u
#else
#define BK_BMP_VT 0x401b73b4u
#endif

struct bk_bitmap {
    uint32_t vtable;
    int32_t width, height, stride;
    const uint32_t *pixels, *mask;
    int32_t unused;
};

/* Menu icon, 11 x 7: a kick drum head seen from the front.
 * Pixels by column, bit 31 the bottom row.
 *   ...#####...
 *   ..#.....#..
 *   .#..###..#.
 *   .#..###..#.
 *   .#..###..#.
 *   ..#.....#..
 *   ...#####...  */
static const uint32_t bk_menu_px[11] = {
    0x00000000, 0x38000000, 0x44000000, 0x82000000, 0xba000000, 0xba000000,
    0xba000000, 0x82000000, 0x44000000, 0x38000000, 0x00000000,
};
static const uint32_t bk_menu_mask[11] = {
    0xfe000000, 0xfe000000, 0xfe000000, 0xfe000000, 0xfe000000, 0xfe000000,
    0xfe000000, 0xfe000000, 0xfe000000, 0xfe000000, 0xfe000000,
};
static const struct bk_bitmap bk_menu_icon = {
    BK_BMP_VT, 11, 7, 1, bk_menu_px, bk_menu_mask, 0
};

static uint32_t bk_value(int32_t value)
{
    return ((uint32_t)value >> 8) & 0x7fu;
}

/** 0..127 as decimal text, without printf. */
static void bk_number(char *out, uint32_t n)
{
    char *p = out;
    if (n >= 100) { *p++ = '1'; n -= 100; *p++ = (char)('0' + n / 10); }
    else if (n >= 10) *p++ = (char)('0' + n / 10);
    *p++ = (char)('0' + n % 10);
    *p = 0;
}

/** @brief Value text of a plain number control. @return 1: written. */
int32_t boomkick_fmt_number(char *buf, int32_t value, int32_t ctx,
                            int32_t machine)
{
    (void)ctx;
    (void)machine;
    bk_number(buf, bk_value(value));
    return 1;
}

/** @brief DCAY's text: 127 holds forever. */
int32_t boomkick_fmt_decay(char *buf, int32_t value, int32_t ctx,
                           int32_t machine)
{
    uint32_t n = bk_value(value);
    (void)ctx;
    (void)machine;
    if (n == 127) { buf[0] = 'I'; buf[1] = 'N'; buf[2] = 'F'; buf[3] = 0; }
    else bk_number(buf, n);
    return 1;
}

/** @brief SWTM's text, in milliseconds; 0 is OFF. */
int32_t boomkick_fmt_ms(char *buf, int32_t value, int32_t ctx,
                        int32_t machine)
{
    uint32_t n = bk_value(value);
    char *p = buf;
    (void)ctx;
    (void)machine;
    if (n == 0) {
        p[0] = 'O'; p[1] = 'F'; p[2] = 'F'; p[3] = 0;
        return 1;
    }
    bk_number(p, n);
    while (*p) ++p;
    p[0] = 'm'; p[1] = 's'; p[2] = 0;
    return 1;
}

/** @brief TGHT's text: 0 is OFF. */
int32_t boomkick_fmt_off(char *buf, int32_t value, int32_t ctx,
                         int32_t machine)
{
    uint32_t n = bk_value(value);
    (void)ctx;
    (void)machine;
    if (n == 0) { buf[0] = 'O'; buf[1] = 'F'; buf[2] = 'F'; buf[3] = 0; }
    else bk_number(buf, n);
    return 1;
}

/** @brief SWEP (0..24 semitones) shown on the 0..127 knob graphic. */
int32_t boomkick_gfx_sweep(int32_t value)
{
    uint32_t scaled = bk_value(value) * 16u / 3u;
    return V(scaled > 127u ? 127u : scaled);
}

#define BK_KNOB(n, ln, hi, dflt, text, graph)                              \
    { .name = (n), .lname = (ln), .look = PARAM_BR,                       \
      .flags = CM_RANGE | CM_DEFAULT, .min = 0, .max = V(hi),             \
      .def = V(dflt), .fmt = (text), .u.gfx = (graph) }

/* Knobs A..H. TUNE stays stock; D is TGHT, as BoomKick plays no sample.
 * Defaults are the measured drum. */
static const struct cm_ui bk_page = {
    .abi = cm_ui_v31,
    .page_from = 3,
    .group = "BOOM",
    .knob = {
        { 0 },                                                       /* A TUNE */
        BK_KNOB("PNCH", "Punch", 127, 0, boomkick_fmt_number, 0),  /* B */
        BK_KNOB("TONE", "Tone", 127, 64, boomkick_fmt_number, 0),    /* C */
        /* D: SLICE's sample slot, a plain control here (CM_NOT_SAMPLE). */
        { .name = "TGHT", .lname = "Tight", .look = PARAM_BR,        /* D */
          .flags = CM_RANGE | CM_DEFAULT | CM_NOT_SAMPLE, .min = 0,
          .max = V(127), .def = V(0), .fmt = boomkick_fmt_off },
        BK_KNOB("DCAY", "Decay", 127, 64, boomkick_fmt_decay, 0),   /* E */
        BK_KNOB("SWEP", "Sweep", 24, 2, boomkick_fmt_number,        /* F */
                boomkick_gfx_sweep),
        BK_KNOB("SWTM", "Sweep time", 127, 38, boomkick_fmt_ms, 0),   /* G */
        BK_KNOB("CLIK", "Click", 127, 64, boomkick_fmt_number, 0),   /* H */
    },
};

/* core_machines descriptor: id, name, short name, menu icon, params
 * machine (3: SLICE's eight slots), render machine (its own id: an empty
 * voice window), then the page's tag and the page. */
const struct cm_machine boomkick_machine = {
    BK_MACHINE, "BOOMKICK", "BOOM", &bk_menu_icon, 3, BK_MACHINE,
    CM_UI_TAG, &bk_page,
};
