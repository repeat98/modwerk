/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <stdint.h>
#include <string.h>

static volatile uint32_t word;
#define MW_BOOT_WORD word
#define MODWERK_SETTINGS
#define main module_settings_fixture
#include "test_settings.c"
#undef main

int main(void)
{
    struct modwerk_setting_view view;
    assert(modwerk_settings_count() == 1);
    assert(!boot_docking());
    word = MW_DOCKING ^ 1u;
    assert(modwerk_settings_read(0, &view) && view.active == 0 && view.fields == 0);
    assert(!strcmp(view.label, "BOOT ANIMATION") && view.count == 2);
    assert(!strcmp(view.choices[0], "ORIGINAL") && !strcmp(view.choices[1], "MODWERK"));
    assert(!modwerk_settings_read(1, &view));
    modwerk_settings_select(0, epoch, 2);
    modwerk_settings_select(0, epoch + 2, 1);
    modwerk_settings_choose(0, epoch, 0, 1);
    assert(word == (MW_DOCKING ^ 1u));
    modwerk_settings_select(0, epoch, 1);
    assert(boot_docking() && modwerk_settings_read(0, &view) && view.active == 1);

    /* A full module table moves the row. A stale selection must affect neither store. */
    struct modwerk_setting entry = {MODWERK_SETTING_ABI, "MODULE", 2, two, apply0, 0};
    for (unsigned i = 0; i < MODWERK_SETTINGS_ROOM; ++i) table_row[i] = (uintptr_t)&entry;
    epoch += 2;
    modwerk_settings_select(0, epoch - 2, 0);
    assert(boot_docking() && !calls[0]);
    assert(modwerk_settings_count() == MODWERK_SETTINGS_ROOM + 1);
    assert(modwerk_settings_read(MODWERK_SETTINGS_ROOM - 1, &view) && !strcmp(view.label, "MODULE"));
    modwerk_settings_select(0, epoch, 1);
    assert(applied[0] == 1 && boot_docking());
    uint32_t saved[32];
    memcpy(saved, store, sizeof saved);
    modwerk_settings_select(MODWERK_SETTINGS_ROOM, epoch, 0);
    assert(!boot_docking() && !memcmp(saved, store, sizeof saved));
    assert(!failures && !masked);
    return 0;
}
