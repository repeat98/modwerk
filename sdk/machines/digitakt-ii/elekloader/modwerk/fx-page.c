/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The base's FX page in the Mixer (OS 1.17): page DT2_MIXER_FX_PAGE, after COMP and before the modules' pages, shown
 * while core_fx holds an effect that has no page of its own (docs/verification/2026-11-25-digitakt-ii-fx-slot.md).
 * It takes none of core_mixer_pages' entries.
 *
 * On the page: UP and DOWN choose the effect, a TRIG key switches it on or off for that track, knobs A-H set its values
 * (twelve encoder counts a step, as Sidechain's page). Each change goes to the sound chip through core_fx_set, and the
 * project saves it (fx.c). Key and knob events reach the stock OS unchanged while the page is not on screen. */
#include <stdint.h>
#include <mk2/core.h>
#include <mk2/mixer.h>
#include <mk2/fx.h>

#define MIXER_PAGE_FRAME 0x4006b0b0u /* draws the Mixer page's frame and level strip, as for the stock pages */
#define KEY_EVENT_DOWN 0x40114a28u   /* (event): low byte 1 for a key-down event (Mute Latch's MLK_EV_DOWN) */
#define EVENT_CODE 12u               /* u32 in a key event: the panel key; in an encoder event: the knob, 1-8 */
#define EVENT_DELTA 16u              /* s32 in an encoder event: the counts turned */
#define KEY_UP 11u
#define KEY_DOWN 14u
#define KEY_TRIG1 25u                /* TRIG 1-16: 25-40 */
#define COUNTS_PER_STEP 12

extern const struct dt2_fx *const core_fx[];
unsigned int core_fx_count(void);

static const struct {
    const char *name;
    const char *title;
    uint32_t knobs[9];
} fx_descriptor = {"FX", "Effects", {[8] = 0x9f}};

static unsigned int selected;        /* a position among the effects the page shows */
static int8_t pending[DT2_FX_VALUES];
static uint8_t drawn, active;        /* drawn: the page drew this frame; active: it is on screen */
static uint8_t taken_trig[16];       /* a TRIG key-down the page took, so it takes the key-up too */

/* The slot of the n-th effect the page shows (those without a page of their own), or -1. */
static int shown_slot(unsigned int n)
{
    for (unsigned int slot = 0, count = core_fx_count(); slot < count; ++slot) {
        if (!(core_fx[slot]->flags & DT2_FX_OWN_PAGE) && n-- == 0) {
            return (int)slot;
        }
    }
    return -1;
}

static unsigned int shown_count(void)
{
    unsigned int n = 0;
    while (shown_slot(n) >= 0) {
        ++n;
    }
    return n;
}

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
    drawn = 1;
    const unsigned int count = shown_count();
    if (selected >= count) {
        selected = 0;
    }
    const int slot = shown_slot(selected);
    if (slot < 0) {
        return;
    }
    const struct dt2_fx *fx = core_fx[slot];
    fw_textf(bmp, fw_font_narrow, 18, 44, 0, "%s", fx->name);
    fw_textf(bmp, fw_font_narrow, 116, 44, 4, "%u/%u", selected + 1, count);
    for (unsigned int k = 0; k < DT2_FX_VALUES && k < fx->values; ++k) {
        const int x = 18 + 27 * (int)(k % 4), y = k < 4 ? 32 : 18;
        fw_textf(bmp, fw_font_narrow, x, y, 0, "%s", fx->value[k].name);
        fw_textf(bmp, fw_font_narrow, x, y - 7, 0, "%u", (unsigned int)core_fx_get((unsigned int)slot, k));
    }
    const uint32_t tracks = core_fx_get((unsigned int)slot, DT2_FX_TRACKS);
    for (unsigned int t = 0; t < 16; ++t) {
        const int x = 18 + 6 * (int)t + (t >= 8 ? 4 : 0);
        fw_fillrect(bmp, x, 1, x + 4, 5, 1);
        if (!(tracks & (1u << t))) {
            fw_fillrect(bmp, x + 1, 2, x + 3, 4, 0);
        }
    }
}

static const struct dt2_mixer_extension fx_page = { &fx_descriptor, draw_fx };

/* ev_draw, after the frame is composed: the page is on screen while it drew this frame. */
void core_fx_page_after_draw(void *bmp, void *ctrl)
{
    (void)bmp;
    (void)ctrl;
    active = drawn;
    drawn = 0;
}

static uint32_t word(const void *event, unsigned int offset)
{
    return *(const uint32_t *)((const uint8_t *)event + offset);
}

int core_fx_page_enc(void *brain, void *event)
{
    (void)brain;
    const int slot = active ? shown_slot(selected) : -1;
    const unsigned int knob = word(event, EVENT_CODE);
    if (slot < 0 || knob < 1 || knob > DT2_FX_VALUES) {
        return 0;
    }
    const struct dt2_fx *fx = core_fx[slot];
    if (knob > fx->values) {
        return 1; /* a knob the effect does not use: nothing happens, as on a stock page's empty knob */
    }
    int8_t *count = &pending[knob - 1];
    const int32_t raw = (int32_t)word(event, EVENT_DELTA);
    int32_t total = *count + raw;
    int32_t steps = total / COUNTS_PER_STEP;
    *count = (int8_t)(total - steps * COUNTS_PER_STEP);
    if (steps) {
        int32_t value = (int32_t)core_fx_get((unsigned int)slot, knob - 1) + steps;
        const int32_t max = fx->value[knob - 1].max;
        value = value < 0 ? 0 : value > max ? max : value;
        core_fx_set((unsigned int)slot, knob - 1, (uint32_t)value);
    }
    return 1;
}

int core_fx_page_key(void *brain, void *event)
{
    (void)brain;
    const unsigned int code = word(event, EVENT_CODE);
    const int down = ((int (*)(void *))KEY_EVENT_DOWN)(event) & 0xff;
    if (code >= KEY_TRIG1 && code < KEY_TRIG1 + 16 && !down && taken_trig[code - KEY_TRIG1]) {
        taken_trig[code - KEY_TRIG1] = 0;
        return 1;
    }
    const int slot = active ? shown_slot(selected) : -1;
    if (slot < 0 || !down || fw_key_down(17) /* FUNC: FUNC + MOD and other gestures stay stock */) {
        return 0;
    }
    if (code == KEY_UP || code == KEY_DOWN) {
        const unsigned int count = shown_count();
        selected = code == KEY_DOWN ? (selected + 1) % count : (selected + count - 1) % count;
        for (unsigned int k = 0; k < DT2_FX_VALUES; ++k) {
            pending[k] = 0;
        }
        return 1;
    }
    if (code >= KEY_TRIG1 && code < KEY_TRIG1 + 16) {
        const uint32_t tracks = core_fx_get((unsigned int)slot, DT2_FX_TRACKS) ^ (1u << (code - KEY_TRIG1));
        core_fx_set((unsigned int)slot, DT2_FX_TRACKS, tracks);
        taken_trig[code - KEY_TRIG1] = 1;
        return 1;
    }
    return 0;
}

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
    return shown_count() ? &fx_page : 0;
}
#endif
