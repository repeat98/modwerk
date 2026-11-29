/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <mk2/mixer.h>

static int complete(const struct dt2_mixer_extension *entry)
{
    return entry && entry->descriptor && entry->draw;
}

unsigned int dt2_mixer_page_list(
    uint32_t pages[DT2_MIXER_PAGE_CAPACITY],
    const struct dt2_mixer_extension *fx,
    const struct dt2_mixer_extension *const extensions[DT2_MIXER_EXTENSION_COUNT])
{
    unsigned int next = 0;
    pages[next++] = 16;
    if (complete(fx)) {
        pages[next++] = DT2_MIXER_FX_PAGE;
    }
    for (unsigned int slot = 0; slot < DT2_MIXER_EXTENSION_COUNT && extensions[slot]; ++slot) {
        if (complete(extensions[slot])) {
            pages[next++] = DT2_MIXER_EXTENSION_FIRST + slot;
        }
    }
    for (uint32_t page = 17; page <= 20; ++page) {
        pages[next++] = page;
    }
    return next;
}

#ifdef MODWERK_MIXER_TEN_PAGES_TEST
/* Test only, never committed: four stand-in module pages, so the Mixer shows ten pages. */
#define core_mixer_pages core_mixer_test_pages
extern const struct dt2_mixer_extension *const core_mixer_test_pages[DT2_MIXER_EXTENSION_COUNT];
#else
extern const struct dt2_mixer_extension *const core_mixer_pages[DT2_MIXER_EXTENSION_COUNT];
#endif
const struct dt2_mixer_extension *core_fx_page(void); /* fx-page.c: the FX page, or null while it has nothing to show */
uint32_t core_mixer_page_ids[DT2_MIXER_PAGE_CAPACITY];

unsigned int core_mixer_prepare(void)
{
    return dt2_mixer_page_list(core_mixer_page_ids, core_fx_page(), core_mixer_pages);
}

static const struct dt2_mixer_extension *extension(uint32_t page)
{
    if (page == DT2_MIXER_FX_PAGE) {
        const struct dt2_mixer_extension *fx = core_fx_page();
        return complete(fx) ? fx : 0;
    }
    uint32_t slot = page - DT2_MIXER_EXTENSION_FIRST;
    if (slot >= DT2_MIXER_EXTENSION_COUNT) {
        return 0;
    }
    for (uint32_t i = 0; i <= slot; ++i) {
        if (!core_mixer_pages[i]) {
            return 0;
        }
    }
    const struct dt2_mixer_extension *entry = core_mixer_pages[slot];
    return complete(entry) ? entry : 0;
}

const void *core_mixer_descriptor(uint32_t page)
{
    const struct dt2_mixer_extension *entry = extension(page);
    return entry ? entry->descriptor : 0;
}

int core_mixer_draw(void *view, void *bitmap)
{
    typedef uint32_t (*page_id_fn)(const void *);
    const struct dt2_mixer_extension *entry = extension(((page_id_fn)0x40069214)(view));
    if (!entry) {
        return 0;
    }
    entry->draw(view, bitmap);
    return 1;
}
