/* SPDX-License-Identifier: GPL-2.0-or-later */
/* SETTINGS > MODWERK, as on the Octatrack: one stock-looking entry (its 9x9 icon, YES opens it) at the end of the
 * SETTINGS list, with three pages:
 *   STATUS    load, peak, pool memory, modules live, the base's version: a readout with no rows (nothing to
 *             select), drawn over the stock page and redrawn twice a second while it is open
 *   MODULES   every live or stored module as a stock switch row (SYNC's page and box): YES toggles, RIGHT turns it on,
 *             LEFT off (mw_set_switch)
 *   SETTINGS  BOOT ANIMATION, module rows and REMOTE CTRL on a dev base, a row's draw
 *             getting the value column as x; the base's voices row stays in
 *             SETTINGS itself, where the released base put it
 * A page is a stock VerticalMenuView made once; stock wires NO back to the page that opened it. MODULES and SETTINGS
 * are rebuilt on every open, so a module installed or removed since shows up. */
#include <stdint.h>
#include "loader.h"
#include "setstore.h"

struct function { void *storage[2]; uintptr_t manager; const void *invoker; };
struct sp { void *ptr, *ctrl; };                       /* a std::shared_ptr<View> */
struct icon { const void *vt; int w, h, words; const uint32_t *px, *mask; uint8_t owns; };

extern const char MW_ICON_VT[];
#define ICON_VT MW_ICON_VT
#include "menu-icons.h"

extern void *OP_NEW(uint32_t bytes);
extern void MENU_ADD(void *menu, void *item);
extern const char FN_MGR[];
extern void FW_STR_NEW(void *dst, const char *s, void *alloc);
extern void MW_STR_DTOR(void *str);
extern void MW_SUBMENU_ITEM(void *item, const char *label, struct function *select, const struct icon *icon,
                            struct function *change);
extern void MW_VMV_CTOR(void *page, const char *class_name, int reserve, void *title, const struct icon *icon, int one);
extern void MW_VSMV_CTOR(void *page, const char *class_name, int reserve, void *title, const struct icon *icon, int x1,
                         int x2);                       /* stock's settings page (SYNC, ROUTING): label and value columns */
extern void MW_VIEW_TAG(void *view, int tag);
extern void MW_OPEN_CHILD(void *parent, const struct sp *child);
extern void MW_BLIT(void *bitmap, const struct icon *icon, int x, int y, int zero);
extern const uint32_t MW_BOX_PX[], MW_TICK_PX[], MW_BOX_MASK[];   /* stock's switch rows' 9x9 checkboxes */
extern void mw_make_child(struct sp *out, void *parent, void *view);   /* menu.s */
extern void core_addrow(void *menu, const void *const invokers[4], void *payload);
extern void core_value_label(void);
extern void fw_invalidate(void *view);
extern int fw_textbox(void *bitmap, const void *font, int x, int y, int align, int deco, const void *pattern,
                      const char *format, ...);
extern const char fw_font_menu[];
extern void mw_runtime_settings(void *menu);
extern void mw_link_settings(void *menu);
extern uint32_t mw_load_avg, mw_load_peak;
extern const char mw_base_version[];                    /* version.c */

#define VMV_BYTES 0x1ac
#define VSMV_BYTES 0x1b4
#define VIEW(page) ((uint8_t *)(page) + 0x38)

typedef void (*menu_fn)(void *page);
static void clear(void *page) { ((menu_fn)(*(void ***)page)[5])(page); }
static void to_top(void *page) { ((void (*)(void *, int, int))(*(void ***)page)[7])(page, 0, 2); }

/* A page and the shared_ptr that keeps it, made on first open with parent as the page NO returns to. */
struct page { void *menu; struct sp sp; };

/* tag: the page's layer. Opening a page closes every open page with its tag, so a page inside a page needs the next
 * one (stock: SETTINGS 2, its pages 3, SYSTEM's pages 4). */
static void *make(struct page *pg, void *parent, const char *class_name, const char *title, int tag, int columns)
{
    if (pg->menu)
        return pg->menu;
    void *const p = OP_NEW(columns ? VSMV_BYTES : VMV_BYTES);
    if (!p)
        return 0;
    void *str;
    char alloc;
    FW_STR_NEW(&str, title, &alloc);
    if (columns)
        MW_VSMV_CTOR(p, class_name, 8, &str, &mw_icon_title, 0x40, 0x80);   /* as SYNC */
    else
        MW_VMV_CTOR(p, class_name, 8, &str, &mw_icon_title, 1);
    MW_STR_DTOR(&str);
    MW_VIEW_TAG(VIEW(p), tag);
    mw_make_child(&pg->sp, parent, VIEW(p));
    pg->menu = p;
    return p;
}

/* Our rows. core_value_label reads the label through payload -> row -> label, so the payload is &row->self. */
struct row {
    const char *label;
    struct row *self;
    uint8_t kind, on;
    uint32_t id;
    char name[16];
};
#define ROW(storage) (**(struct row ***)(storage))
enum { MODULE = 1 };

static struct row module_rows[RUNTIME_MODULES];
static struct page root, status, modules, settings;
static void *root_parent;

static char *put_uint(char *p, uint32_t v)
{
    char d[10];
    int n = 0;
    do d[n++] = (char)('0' + v % 10u); while ((v /= 10u) && n < 10);
    while (n) *p++ = d[--n];
    return p;
}

static char *put_tenths(char *p, uint32_t tenths)
{
    p = put_uint(p, tenths / 10u);
    *p++ = '.';
    p = put_uint(p, tenths % 10u);
    *p++ = '%';
    return p;
}

/* What a switch that did not happen says in place of the module's name, until the next try. */
static const char *refusal(uint32_t result)
{
    switch (result) {
    case MW_SET_PLAYING: return "STOP PLAYBACK FIRST";
    case MW_SET_BUSY: return "BUSY, TRY AGAIN";
    case MW_SET_FULL: return "+DRIVE FULL";
    case MW_SET_LOST: return "KEEP IT FIRST";
    case MW_SET_SKIPPED: return "SKIPPED AT START";
    case MW_SET_WAITING: return "NOT RESTORED YET";
    case MW_SET_DAMAGED: return "SET DAMAGED";
    case MW_SET_FOREIGN: return "FOLDER NOT OURS";
    case MW_SET_IO: return "+DRIVE ERROR";
    default: return "REFUSED";
    }
}

static void nothing(void *storage) { (void)storage; }

/* Stock's switch box, empty or ticked, at x, y (rows count upward). Also REMOTE CTRL's (link.c). */
void mw_menu_checkbox(void *bitmap, int x, int y, int on)
{
    static const struct icon boxes[2] = {
        { ICON_VT, 9, 9, 1, MW_BOX_PX, MW_BOX_MASK, 0 }, { ICON_VT, 9, 9, 1, MW_TICK_PX, MW_BOX_MASK, 0 },
    };
    MW_BLIT(bitmap, &boxes[on ? 1 : 0], x, y, 0);
}

static void row_draw(void *storage, void *item, void *bitmap, int x, int y)
{
    (void)item;
    mw_menu_checkbox(bitmap, x + 11, y, ROW(storage)->on);   /* where SYNC's switch rows put it */
}

/* STATUS: stock's page (title, mark) with no rows, then our lines where its rows would be. Its draw is stock's
 * VerticalMenuView vtable with the draw slot ours: the primary's at +0x7c and the view's (+0x38) thunk in slot 4. */
#define VT_FROM 0x4021dcf4u                             /* offset-to-top, typeinfo, then the primary vtable */
#define VT_WORDS 60                                     /* through the view's vtable at 0x4021dd98 */
#define VT_PRIMARY 2
#define VT_VIEW ((0x4021dd98u - VT_FROM) / 4)
extern void MW_PAGE_DRAW(void *menu, void *bitmap);
extern void mw_status_draw_view(void);                  /* menu.s: the view's thunk to mw_status_draw */
static uint32_t status_vt[VT_WORDS];

void mw_status_draw(void *menu, void *bitmap)
{
    static const char *const labels[] = { "LOAD", "PEAK", "MEMORY FREE", "MODULES ON", "BASE" };
    MW_PAGE_DRAW(menu, bitmap);
    for (unsigned i = 0; i < sizeof labels / sizeof *labels; ++i) {
        char text[16], *p = text;
        if (i < 2) {
            p = put_tenths(p, i == 0 ? mw_load_avg : mw_load_peak);
        } else if (i == 2) {
            uint32_t largest;
            p = put_uint(p, modwerk_runtime_free(&largest) >> 10);
            *p++ = 'K';
        } else if (i == 3) {
            p = put_uint(p, modwerk_runtime_active());
        } else {
            for (const char *t = mw_base_version; *t;)
                *p++ = *t++;
        }
        *p = 0;
        const int y = 55 - 13 * (int)i;                 /* where stock's rows put their text; rows count upward */
        fw_textbox(bitmap, fw_font_menu, 53, y, 0, 0, 0, "%s", labels[i]);
        fw_textbox(bitmap, fw_font_menu, 123, y, 2, 0, 0, "%s", text);
    }
}

static void readout(void *page)
{
    const uint32_t *const stock = (const uint32_t *)VT_FROM;
    for (unsigned i = 0; i < VT_WORDS; ++i)
        status_vt[i] = stock[i];
    status_vt[VT_PRIMARY + 0x7c / 4] = (uint32_t)(uintptr_t)mw_status_draw;
    status_vt[VT_VIEW + 4] = (uint32_t)(uintptr_t)mw_status_draw_view;
    *(uint32_t **)page = &status_vt[VT_PRIMARY];
    *(uint32_t **)VIEW(page) = &status_vt[VT_VIEW];
}

/* ev_tick: STATUS' numbers move, so redraw it about twice a second; fw_invalidate does nothing while it is closed. */
void mw_menu_tick(void)
{
    static unsigned ticks;
    if (status.menu && ++ticks >= 30)
        ticks = 0, fw_invalidate(VIEW(status.menu));
}

static void flip(struct row *r, int on)
{
    if (r->kind != MODULE || on == r->on)
        return;
    const uint32_t result = mw_set_switch(r->id, on);
    if (result == MW_SET_SAVED) {
        r->on = (uint8_t)on;
        r->label = r->name;
    } else {
        r->label = refusal(result);
    }
    fw_invalidate(VIEW(modules.menu));
}

static void row_select(void *storage) { struct row *r = ROW(storage); flip(r, !r->on); }
static void row_change(void *storage, void *item, int delta) { (void)item; flip(ROW(storage), delta > 0); }

static const void *const row_invokers[4] = {
    (const void *)core_value_label, (const void *)row_select, (const void *)row_draw, (const void *)row_change,
};

static void add_row(void *menu, struct row *r)
{
    r->self = r;
    core_addrow(menu, row_invokers, &r->self);
}

static void fill_modules(void *menu)
{
    struct mw_set_module m[RUNTIME_MODULES];
    const unsigned n = mw_set_modules(m, RUNTIME_MODULES);
    for (unsigned i = 0; i < n; ++i) {
        struct row *const r = &module_rows[i];
        r->kind = MODULE, r->on = m[i].on, r->id = m[i].id, r->label = r->name;
        for (unsigned k = 0; k < sizeof r->name; ++k) {
            const char c = k + 1 < sizeof r->name ? m[i].name[k] : 0;
            r->name[k] = c >= 'a' && c <= 'z' ? (char)(c - 32) : c == '-' || c == '_' ? ' ' : c;   /* track-names: TRACK NAMES */
        }
        if (!r->name[0]) {                              /* a package from before packages carried a name: its id */
            static const char hex[] = "0123456789ABCDEF";
            const char *t = "MODULE ";
            char *q = r->name;
            while (*t) *q++ = *t++;
            for (int k = 7; k >= 0 && q < r->name + sizeof r->name - 1; --k)
                *q++ = hex[(m[i].id >> (4 * k)) & 15u];
            *q = 0;
        }
        add_row(menu, r);
    }
}

static void fill_settings(void *menu)
{
#ifdef MODWERK_DEV
    mw_link_settings(menu);
#endif
    mw_runtime_settings(menu);
}

static void open_page(void *storage)
{
    const uintptr_t which = (uintptr_t)*(void **)storage;
    struct page *const pg = which == 0 ? &status : which == 1 ? &modules : &settings;
    void *const p = make(pg, root.menu, "ModwerkPage", which == 0 ? "STATUS" : which == 1 ? "MODULES" : "SETTINGS", 4, which != 0);
    if (!p)
        return;
    if (which == 0) {
        if (*(uint32_t **)p != &status_vt[VT_PRIMARY])
            readout(p);
    } else {
        clear(p);
        if (which == 1)
            fill_modules(p);
        else
            fill_settings(p);
        to_top(p);
    }
    MW_OPEN_CHILD(root.menu, &pg->sp);
}

static unsigned add_entry(void *menu, const char *label, const struct icon *icon, const void *invoker, void *arg)
{
    struct function select = { { arg, 0 }, (uintptr_t)FN_MGR, invoker }, none = { { 0, 0 }, 0, 0 };
    void *const item = OP_NEW(0x54);
    if (!item)
        return 0;
    MW_SUBMENU_ITEM(item, label, &select, icon, &none);
    MENU_ADD(menu, item);
    return 1;
}

/* A full-width entry opens two stock switch rows, so both names fit on
 * screen. YES selects the highlighted row. NO alone never changes it. */
static struct page boot_page;
static struct row boot_rows[2];
static const char *const boot_labels[] = {"ORIGINAL", "MODWERK"};

static void boot_select(void *storage)
{
    struct row *r = ROW(storage);
    int result = mw_boot_select(r->id);
    for (unsigned i = 0; i < 2; ++i) boot_rows[i].label = boot_labels[i];
    if (result == MW_SET_PLAYING) r->label = "STOP PLAYBACK";
    else if (result == MW_SET_SKIPPED) r->label = "SKIPPED";
    else if (result == MW_SET_WAITING || result == MW_SET_BUSY) r->label = "TRY AGAIN";
    else if (result != MW_SET_SAVED) r->label = refusal(result);
    fw_invalidate(VIEW(boot_page.menu));
}

static void boot_draw(void *storage, void *item, void *bitmap, int x, int y)
{
    (void)item;
    mw_menu_checkbox(bitmap, x + 11, y, mw_boot_choice() == ROW(storage)->id);
}

static void open_boot(void *storage)
{
    (void)storage;
    static const void *const callbacks[] = {
        (const void *)core_value_label, (const void *)boot_select, (const void *)boot_draw, (const void *)nothing,
    };
    void *p = make(&boot_page, settings.menu, "ModwerkBoot", "BOOT", 5, 1);
    if (!p) return;
    clear(p);
    for (unsigned i = 0; i < 2; ++i) {
        struct row *r = &boot_rows[i];
        r->self = r;
        r->id = i;
        r->label = boot_labels[i];
        core_addrow(p, callbacks, &r->self);
    }
    to_top(p);
    MW_OPEN_CHILD(settings.menu, &boot_page.sp);
}

unsigned mw_boot_settings(void *menu)
{
    return add_entry(menu, "BOOT ANIMATION", &mw_icon_settings, (const void *)open_boot, menu);
}

static void open_root(void *storage)
{
    void *const parent = *(void **)storage;
    if (root.menu && root_parent != parent) {
        /* A SETTINGS menu we have not seen: start over rather than return NO to a gone one (the old pages leak). */
        root = status = modules = settings = boot_page = (struct page){ 0 };
    }
    root_parent = parent;
    void *const p = make(&root, parent, "ModwerkMenu", "MODWERK", 3, 0);
    if (!p)
        return;
    static void *filled;
    if (filled != p) {
        filled = p;
        add_entry(p, "STATUS", &mw_icon_status, (const void *)open_page, (void *)0);
        add_entry(p, "MODULES", &mw_icon_modules, (const void *)open_page, (void *)1);
        add_entry(p, "SETTINGS", &mw_icon_settings, (const void *)open_page, (void *)2);
    }
    MW_OPEN_CHILD(parent, &root.sp);
}

/* ev_settings: the MODWERK entry, after stock's last (SYSTEM). */
void mw_menu_entry(void *settings_menu)
{
    add_entry(settings_menu, "MODWERK", &mw_icon_entry, (const void *)open_root, settings_menu);
}
