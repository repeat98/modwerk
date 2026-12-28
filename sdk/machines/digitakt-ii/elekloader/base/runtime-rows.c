/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The runtime packages' side of the Digitakt II base's tables (sdk/machines/digitakt-ii/events.json): the rows the
 * base walks after the linked records (modwerk/runtime-rows.h), a package's copies of the project generation, its
 * saved data when it arrives, and its SETTINGS rows through proxies that do nothing once it is gone. */
#include <stdint.h>
#include "loader.h"
#include "runtime_events.h"
#include "../modwerk/runtime-rows.h"
#include "../modwerk/project-archive.h"
#include "digitakt-mk2/core.h"

_Static_assert(MW_ROW_SETTINGS == MODWERK_EV_SETTINGS && MW_ROW_SEQ_NOTE == MODWERK_EV_SEQ_NOTE &&
               MW_ROW_SEQ_AUDIO_PHRASE == MODWERK_EV_SEQ_AUDIO_PHRASE &&
               MW_ROW_SEQ_MIDI_PHRASE == MODWERK_EV_SEQ_MIDI_PHRASE &&
               MW_ROW_MIDI_KEY_NOTE == MODWERK_EV_MIDI_KEY_NOTE &&
               MW_ROW_PROJECT_ARCHIVE == MODWERK_CORE_PROJECT_ARCHIVE && MW_ROW_KITDATA == MODWERK_CORE_KITDATA &&
               MW_ROW_GENERATION_MIRROR == MODWERK_CORE_GENERATION_MIRROR &&
               MW_ROW_LED_FRAME == MODWERK_EV_LED_FRAME, "runtime-rows.h and events.json disagree");

extern volatile uint32_t core_project_generation;
extern const uintptr_t core_startup_kitdata_layout[4];
extern void core_kitdata_arrived(const core_kitdata_t *data, const uint8_t *(*record_of)(int kit));
extern void core_additem(void *menu, const void *const row[4]);

static const uintptr_t empty_row[1];

const uintptr_t volatile *mw_runtime_row(unsigned index)
{
    return index >= 4 && index < 4 + RUNTIME_SITE_EVENTS && modwerk_runtime_event_row[index - 4]
        ? modwerk_runtime_event_row[index - 4] : empty_row;
}

/* Each package's copy of core_project_generation (core_project_kitdata_generation is the same word). Locked: a row
 * entry is a package's address, written only while that package is live. */
void mw_runtime_sync(void)
{
    if (!*mw_runtime_row(MW_ROW_GENERATION_MIRROR))
        return;                                         /* no package: no lock at every tick */
    const uint32_t lock = modwerk_machine_lock();
    for (const uintptr_t volatile *row = mw_runtime_row(MW_ROW_GENERATION_MIRROR); *row; ++row)
        *(volatile uint32_t *)*row = core_project_generation;
    modwerk_machine_unlock(lock);
}

/* The startup container: the active project as last loaded or saved; 0 when stock has none. */
static const uint8_t *container(void)
{
    const uint8_t *const file = (const uint8_t *)core_startup_kitdata_layout[0];
    return file && file[0] == 0xbe && file[1] == 0xef && file[2] == 0xba && file[3] == 0xce &&
           file[4] == 0 && file[5] == 0 && file[6] == 0 && file[7] == 5 ? file : 0;
}

static const uint8_t *saved_record(int kit)
{
    const uint8_t *const file = container();
    return file ? file + core_startup_kitdata_layout[2] + (uint32_t)kit * core_startup_kitdata_layout[3] : 0;
}

/* A record seen in a row: the record and the install that brought it, so a package tried again at the same
 * address arrives again. */
struct seen { uintptr_t record; uint32_t generation; };
#define SEEN 8
static struct seen seen_archive[SEEN], seen_kitdata[SEEN];

static uint32_t install_of(uintptr_t record)
{
    struct runtime_owner owner;
    const uint32_t lock = modwerk_machine_lock();
    const uint32_t generation = modwerk_runtime_owner_at(record, &owner) ? owner.generation : 0;
    modwerk_machine_unlock(lock);
    return generation;
}

/* The records in `index`'s row not in `seen`, each handed to `arrive`; `seen` becomes the row. */
static void arrivals(unsigned index, struct seen *seen, const uint8_t *file, int kitdata)
{
    struct seen now[SEEN] = {{0, 0}};
    unsigned n = 0;
    for (const uintptr_t volatile *row = mw_runtime_row(index); *row && n < SEEN; ++row, ++n) {
        now[n].record = *row;
        now[n].generation = install_of(now[n].record);
        int known = 0;
        for (unsigned k = 0; k < SEEN; ++k)
            known |= seen[k].record == now[n].record && seen[k].generation == now[n].generation;
        if (known || !file)
            continue;                                   /* no saved project: its own zeros stand */
        if (kitdata)
            core_kitdata_arrived((const core_kitdata_t *)now[n].record, saved_record);
        else
            core_project_archive_arrived((const dt2_project_archive_t *)now[n].record, file);
    }
    for (unsigned k = 0; k < SEEN; ++k)
        seen[k] = now[k];
}

/* From the UI task's tick, before the packages' own: their copies of the generation first, so what they load
 * belongs to the project they see. */
void mw_runtime_arrivals(void)
{
    mw_runtime_sync();
    const uint8_t *const file = container();
    arrivals(MW_ROW_KITDATA, seen_kitdata, file, 1);
    arrivals(MW_ROW_PROJECT_ARCHIVE, seen_archive, file, 0);
}

/* SETTINGS. A package's ev_settings handler adds its row through modwerk_raise_mw_additem; the menu gets a base proxy
 * row (settings-proxy.s) whose callbacks reach the package's only while it is the same live install. */
#define PROXIES 16
static struct proxy { const void *const *row; struct runtime_owner owner; } proxies[PROXIES];
static unsigned proxies_used;
extern const void *const mw_proxy_rows[PROXIES][4];

void mw_runtime_settings(void *menu)
{
    proxies_used = 0;
    for (const uintptr_t volatile *row = mw_runtime_row(MW_ROW_SETTINGS); *row; ++row)
        ((void (*)(void *))*row)(menu);
}

void mw_runtime_additem(void *menu, const void *const row[4])
{
    if (proxies_used >= PROXIES)
        return;
    struct proxy *const p = &proxies[proxies_used];
    const uint32_t lock = modwerk_machine_lock();
    const int owned = modwerk_runtime_owner_at((uintptr_t)row, &p->owner);
    modwerk_machine_unlock(lock);
    if (!owned)
        return;
    p->row = row;
    core_additem(menu, mw_proxy_rows[proxies_used++]);
}

extern const unsigned char mw_proxy_empty_label[], mw_proxy_nothing[];

/* settings-proxy.s: the callback to run for proxy row index / 4, callback index % 4: the package's own while it is
 * the same live install, else the base's stand-in (an empty label, or nothing). */
uintptr_t mw_proxy_target(uint32_t index)
{
    const unsigned slot = index / 4;
    uintptr_t target = 0;
    if (slot < proxies_used) {
        const uint32_t lock = modwerk_machine_lock();
        if (modwerk_runtime_owner_valid(&proxies[slot].owner))
            target = (uintptr_t)proxies[slot].row[index % 4];
        modwerk_machine_unlock(lock);
    }
    return target ? target : index % 4 ? (uintptr_t)mw_proxy_nothing : (uintptr_t)mw_proxy_empty_label;
}
