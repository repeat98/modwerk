/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The Digitakt II base's side of the runtime tables (base/runtime-rows.c) on the host, the loader stubbed: a package's
 * generation copy, its saved data on arrival (again when tried again at the same address, never without a saved
 * project), and its SETTINGS rows through proxies that fall back to the base's stand-ins once it is gone. */
#include <assert.h>
#include <string.h>
#define core_startup_kitdata_layout (*layout_host) /* the base's is in .run; the host's changes */
#include "../machines/digitakt-ii/elekloader/base/runtime-rows.c"
#undef core_startup_kitdata_layout

static uintptr_t words[RUNTIME_SITE_EVENT_WORDS];
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = RUNTIME_SITE_EVENT_ROWS(words);
static int locked;
uint32_t modwerk_machine_lock(void) { assert(!locked); locked = 1; return 7; }
void modwerk_machine_unlock(uint32_t lock) { assert(locked && lock == 7); locked = 0; }
static uint32_t install = 1;                       /* the owner generation of whatever is live; 0: gone */
int modwerk_runtime_owner_at(uintptr_t address, struct runtime_owner *out)
{
    assert(locked);
    memset(out, 0, sizeof *out);
    out->generation = install;
    out->module = (uint32_t)address;
    return install != 0;
}
int modwerk_runtime_owner_valid(const struct runtime_owner *owner) { assert(locked); return owner->generation == install; }
const unsigned char modwerk_raise_mw_additem[1];

volatile uint32_t core_project_generation = 5;
static uint8_t file[64];
static uintptr_t layout[4] = {0, 0, 8, 16};
const uintptr_t (*layout_host)[4] = &layout;
static int kit_arrivals, archive_arrivals;
static const uint8_t *archive_file;
void core_kitdata_arrived(const core_kitdata_t *data, const uint8_t *(*record_of)(int kit))
{
    (void)data;
    assert(record_of(2) == file + 8 + 2 * 16);
    ++kit_arrivals;
}
void core_project_archive_arrived(const dt2_project_archive_t *block, const uint8_t *from)
{
    (void)block;
    archive_file = from;
    ++archive_arrivals;
}
static const void *const *added[2 * PROXIES];
static unsigned adds;
void core_additem(void *menu, const void *const row[4]) { (void)menu; added[adds++] = row; }
const unsigned char mw_proxy_empty_label[1], mw_proxy_nothing[1];
const void *const mw_proxy_rows[PROXIES][4];

static const core_kitdata_t kits;
static const dt2_project_archive_t archive;
static volatile uint32_t mirror;
static void label(void) {}
static void select_row(void) {}
static const void *const row[4] = {(const void *)label, (const void *)select_row, (const void *)label, (const void *)label};
static void settings(void *menu)
{
    for (int i = 0; i < 17; ++i)
        mw_runtime_additem(menu, row);
}

int main(void)
{
    uintptr_t volatile *const *const r = modwerk_runtime_event_row;
    assert(mw_runtime_row(3) == empty_row && mw_runtime_row(4 + RUNTIME_SITE_EVENTS) == empty_row && !*mw_runtime_row(8));

    /* Nothing live: no lock, no calls. */
    mw_runtime_arrivals();
    assert(!kit_arrivals && !archive_arrivals);

    /* A package arrives with no saved project: its copy is current, its own zeros stand. */
    r[MW_ROW_GENERATION_MIRROR - 4][0] = (uintptr_t)&mirror;
    r[MW_ROW_KITDATA - 4][0] = (uintptr_t)&kits;
    r[MW_ROW_PROJECT_ARCHIVE - 4][0] = (uintptr_t)&archive;
    mw_runtime_arrivals();
    assert(mirror == 5 && !kit_arrivals && !archive_arrivals);

    /* Tried again (a new install at the same address) with a saved project: loaded once, not at every tick. */
    memcpy(file, "\xbe\xef\xba\xce\0\0\0\x05", 8);
    layout[0] = (uintptr_t)file;
    install = 2;
    mw_runtime_arrivals();
    mw_runtime_arrivals();
    assert(kit_arrivals == 1 && archive_arrivals == 1 && archive_file == file);
    core_project_generation = 6;
    mw_runtime_sync();
    assert(mirror == 6 && !locked);

    /* SETTINGS: 16 proxies, the 17th row left out; each callback the package's while it is live. */
    r[MW_ROW_SETTINGS - 4][0] = (uintptr_t)settings;
    mw_runtime_settings(0);
    assert(adds == PROXIES && added[0] == mw_proxy_rows[0] && added[15] == mw_proxy_rows[15]);
    assert(mw_proxy_target(0) == (uintptr_t)label && mw_proxy_target(4 * 15 + 1) == (uintptr_t)select_row);
    assert(mw_proxy_target(4 * PROXIES) == (uintptr_t)mw_proxy_empty_label);
    install = 3;                                        /* gone, or another install */
    assert(mw_proxy_target(0) == (uintptr_t)mw_proxy_empty_label && mw_proxy_target(2) == (uintptr_t)mw_proxy_nothing);
    mw_runtime_settings(0);                             /* the menu built again: the slots start over */
    assert(adds == 2 * PROXIES && mw_proxy_target(0) == (uintptr_t)label && !locked);
    return 0;
}
