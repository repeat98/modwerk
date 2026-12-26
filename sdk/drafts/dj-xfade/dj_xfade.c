/* SPDX-License-Identifier: MIT
 * DJ XFADE: the stock crossfader fades between two groups of audio tracks and inputs.
 *
 * Each of the ten MAIN level slots (T1-T8, inputs AB and CD) is in group A, group B
 * or neither. Once a frame, after stock and every mute mode have written the level
 * page, the module scales the MAIN level word of each grouped slot by the chosen
 * curve at the crossfader's position. CUE sends, FX and recorder track taps are not
 * touched (the recorders take a track before its level). The DSP ramps every level
 * change over a few samples, so a fade needs no smoothing here.
 *
 * Everything the player sets is one saved word on PROJ > MODWERK > SETTINGS:
 *   bits 2k..2k+1  slot k: 0 none, 1 A, 2 B (k = 0..7 T1-T8, 8 AB, 9 CD)
 *   bits 20..21    the curve: 0 EQP, 1 LIN, 2 CUT
 * A new unit starts at 0: no slot grouped, and the module rests.
 */
#include <stdint.h>
#include "modwerk_events.h"
#include "xf_tables.h"

#define XF_SLOTS 10u
#define XF_CURVE_SHIFT 20u
#define XF_GROUPS_MASK 0x000fffffu
#define XF_WORD_MASK (XF_GROUPS_MASK | (3u << XF_CURVE_SHIFT))
#define XF_FIELDS (XF_SLOTS + 1u)

#ifndef XF_POSITION
/* The crossfader, 0..127, a long; 127 plays the scene at A's side
 * (octabam docs/firmware/MIDI.md, "Morph arithmetic"). */
#define XF_POSITION (*(volatile int32_t *)0x460d16c8)
#endif

static volatile uint32_t xf_word;

static uint32_t xf_clean(uint32_t w)
{
    uint32_t out = w & (3u << XF_CURVE_SHIFT);
    if ((out >> XF_CURVE_SHIFT) >= XF_CURVES) out = 0;
    for (unsigned k = 0; k < XF_SLOTS; ++k) {
        uint32_t g = (w >> (2u * k)) & 3u;
        if (g <= 2u) out |= g << (2u * k);
    }
    return out;
}

/* ev_level_page (proposed): a2 is the page; halfword 4k+1 is slot k's MAIN level word. */
void xf_level_page(uint16_t *page)
{
    uint32_t w = xf_word;
    if (!(w & XF_GROUPS_MASK)) return;
    int32_t xf = XF_POSITION;
    if (xf < 0) xf = 0;
    if (xf > 127) xf = 127;
    const uint16_t *curve = xf_curve[w >> XF_CURVE_SHIFT];
    uint32_t scale[3] = {0x8000u, curve[127 - xf], curve[xf]};
    uint16_t *word = page + 1;
    for (unsigned k = 0; k < XF_SLOTS; ++k, w >>= 2, word += 4) {
        uint32_t g = w & 3u;
        if (g) *word = (uint16_t)(((uint32_t)*word * scale[g]) >> 15);
    }
}

unsigned xf_in_use(void)
{
    return (xf_word & XF_GROUPS_MASK) != 0;
}

/* The settings page */
static const char *const xf_field_names[XF_FIELDS] = {
    "TRACK 1", "TRACK 2", "TRACK 3", "TRACK 4", "TRACK 5", "TRACK 6", "TRACK 7", "TRACK 8",
    "INPUT AB", "INPUT CD", "CURVE"};
static const char *const xf_group_names[3] = {"NONE", "GROUP A", "GROUP B"};
static const char *const xf_group_values[3] = {"-", "A", "B"};
static const char *const xf_curve_names[XF_CURVES] = {"EQUAL POWER", "LINEAR", "CUT"};
static const char *const xf_curve_values[XF_CURVES] = {"EQP", "LIN", "CUT"};

static void xf_page(uint32_t saved, unsigned field, struct modwerk_choice_page *page)
{
    uint32_t w = xf_clean(saved);
    unsigned curve = w >> XF_CURVE_SHIFT;
    page->count = page->active = 0;
    if (field == MODWERK_SETTING_FIELDS) {
        page->count = XF_FIELDS;
        for (unsigned k = 0; k < XF_SLOTS; ++k) {
            page->names[k] = xf_field_names[k];
            page->values[k] = xf_group_values[(w >> (2u * k)) & 3u];
        }
        page->names[XF_SLOTS] = xf_field_names[XF_SLOTS];
        page->values[XF_SLOTS] = xf_curve_values[curve];
        return;
    }
    if (field >= XF_FIELDS) return;
    page->label = xf_field_names[field];
    if (field == XF_SLOTS) {
        page->count = XF_CURVES;
        page->active = curve;
        for (unsigned i = 0; i < XF_CURVES; ++i) page->names[i] = xf_curve_names[i];
        return;
    }
    page->count = 3;
    page->active = (w >> (2u * field)) & 3u;
    for (unsigned i = 0; i < 3; ++i) page->names[i] = xf_group_names[i];
}

static uint32_t xf_choose(uint32_t saved, unsigned field, unsigned choice)
{
    uint32_t w = xf_clean(saved);
    if (field == XF_SLOTS) {
        if (choice < XF_CURVES) w = (w & ~(3u << XF_CURVE_SHIFT)) | (choice << XF_CURVE_SHIFT);
    } else if (field < XF_SLOTS && choice < 3u) {
        w = (w & ~(3u << (2u * field))) | (choice << (2u * field));
    }
    return w;
}

static void xf_apply(unsigned saved)
{
    xf_word = xf_clean(saved);
}

static const struct modwerk_setting_pages xf_pages = {xf_page, xf_choose};
const struct modwerk_setting xf_setting = {MODWERK_SETTING_GROUP_ABI, "DJ XFADE", 0,
    (const char *const *)(const void *)&xf_pages, xf_apply, 0};
