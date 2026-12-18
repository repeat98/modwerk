/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Host side of the OS 1.17 empty-menu regression. The stock key handler needs
 * a current item even to leave the page. Exercise the real list builders. */
#include <assert.h>
#include <string.h>
#include "base/menu.c"

static unsigned installed, added, toggled, boxes, contributed;
static struct row *last;
const char MW_ICON_VT[] = "";
const uint32_t MW_BOX_PX[1], MW_TICK_PX[1], MW_BOX_MASK[1];
void core_value_label(void) {}
void fw_invalidate(void *view) { (void)view; }
void MW_BLIT(void *bmp, const struct icon *icon, int x, int y, int zero)
{ (void)bmp; (void)icon; (void)x; (void)y; (void)zero; ++boxes; }
unsigned mw_set_modules(struct mw_set_module *out, unsigned room)
{
    assert(room && installed <= 1);
    if (installed) *out = (struct mw_set_module){ .id = 42, .name = "test" };
    return installed;
}
int mw_set_switch(uint32_t id, int on)
{
    assert(id == 42 && on);
    ++toggled;
    return MW_SET_SAVED;
}
void core_addrow(void *menu, const void *const callbacks[4], void *payload)
{
    (void)menu;
    assert(callbacks == row_invokers && payload);
    last = *(struct row **)payload;
    ++added;
    row_draw(&payload, 0, 0, 0, 0);
    row_select(&payload);
    row_change(&payload, 0, 1);
}
unsigned mw_runtime_settings(void *menu) { (void)menu; added += contributed; return contributed; }
void mw_link_settings(void *menu) { (void)menu; ++added; }
int main(void)
{
    for (unsigned i = 0; i < 3; ++i) {
        installed = i == 1;
        added = boxes = toggled = 0;
        fill_modules(0);
        assert(added == 1 && boxes == installed && toggled == installed);
        assert(!strcmp(last->label, installed ? "TEST" : "NO MODULES"));
    }
    for (contributed = 0; contributed < 3; ++contributed) {
        last = 0;
        added = 0;
        fill_settings(0);
#ifdef MODWERK_DEV
        assert(added == 1 + contributed && !last);
#else
        assert(added == (contributed ? contributed : 1));
        assert(contributed ? !last : last && !strcmp(last->label, "NO SETTINGS"));
#endif
        assert(!boxes && !toggled);
    }
    return 0;
}
