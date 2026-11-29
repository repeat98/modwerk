/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The base's FX page in the Mixer (OS 1.17): page DT2_MIXER_FX_PAGE, after COMP and before the modules' pages, shown
 * while core_fx holds an effect that has no page of its own (docs/verification/2026-11-25-digitakt-ii-fx-slot.md).
 * It takes none of core_mixer_pages' entries. */
#include <stdint.h>
#include <mk2/core.h>
#include <mk2/mixer.h>
#include <mk2/fx.h>

extern const struct dt2_fx *const core_fx[];
unsigned int core_fx_count(void);

#define MIXER_PAGE_FRAME 0x4006b0b0u /* draws the Mixer page's frame and track strip, as for the stock pages */

static const struct {
    const char *name;
    const char *title;
    uint32_t knobs[9];
} fx_descriptor = {"FX", "Effects", {[8] = 0x9f}};

static void label(void *view, void *bmp, const char *text)
{
    ((void (*)(void *, void *))MIXER_PAGE_FRAME)(view, bmp);
    fw_fillrect(bmp, 15, 0, 124, 53, 0);
    fw_fillrect(bmp, 0, 27, 14, 50, 0);
    fw_textf(bmp, fw_font_narrow, 7, 36, 2, text);
}

static void draw_fx(void *view, void *bmp)
{
    label(view, bmp, "FX");
}

static const struct dt2_mixer_extension fx_page = { &fx_descriptor, draw_fx };

#ifdef MODWERK_MIXER_TEN_PAGES_TEST
/* Test only, never committed: the FX page always, and four stand-in module pages (mixer.c), so the Mixer has ten. */
static const typeof(fx_descriptor) test_descriptor[4] = {
    {"T1", "Test 1", {[8] = 0x9f}}, {"T2", "Test 2", {[8] = 0x9f}},
    {"T3", "Test 3", {[8] = 0x9f}}, {"T4", "Test 4", {[8] = 0x9f}},
};
static void draw_t1(void *view, void *bmp) { label(view, bmp, "T1"); }
static void draw_t2(void *view, void *bmp) { label(view, bmp, "T2"); }
static void draw_t3(void *view, void *bmp) { label(view, bmp, "T3"); }
static void draw_t4(void *view, void *bmp) { label(view, bmp, "T4"); }
static const struct dt2_mixer_extension test_pages[4] = {
    { &test_descriptor[0], draw_t1 }, { &test_descriptor[1], draw_t2 },
    { &test_descriptor[2], draw_t3 }, { &test_descriptor[3], draw_t4 },
};
const struct dt2_mixer_extension *const core_mixer_test_pages[DT2_MIXER_EXTENSION_COUNT] = {
    &test_pages[0], &test_pages[1], &test_pages[2], &test_pages[3],
};

const struct dt2_mixer_extension *core_fx_page(void)
{
    return &fx_page;
}
#else
const struct dt2_mixer_extension *core_fx_page(void)
{
    for (unsigned int slot = 0, n = core_fx_count(); slot < n; ++slot) {
        if (!(core_fx[slot]->flags & DT2_FX_OWN_PAGE)) {
            return &fx_page;
        }
    }
    return 0;
}
#endif
