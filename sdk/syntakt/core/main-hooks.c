/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "../../runtime/loader/loader.h"
#include "../../machines/syntakt/include/modwerk_events.h"

_Static_assert(MODWERK_EV_TICK == RUNTIME_TICK && MODWERK_EV_DRAW == RUNTIME_DRAW &&
               MODWERK_EV_KEY == RUNTIME_KEY && MODWERK_EV_ENC == RUNTIME_ENC &&
               MODWERK_EV_SETTINGS == RUNTIME_EVENTS, "Syntakt hook indices must match the MWRM loader");
_Static_assert(__builtin_types_compatible_p(modwerk_ev_key, modwerk_ev_enc),
               "Syntakt key and encoder handlers share the input dispatcher");

extern int mw_syntakt_ui_begin(void);
extern void mw_syntakt_ui_end(void);

static uintptr_t next_handler(enum runtime_event event, unsigned *position)
{
    while (*position < RUNTIME_MODULES) {
        const struct runtime_module *module = modwerk_runtime_module((*position)++);
        if (module && module->hook[event]) return module->hook[event];
    }
    return 0;
}

void mw_syntakt_main_tick(void *view)
{
    if (!mw_syntakt_ui_begin()) return;
    unsigned next = 0;
#ifdef MODWERK_SYNTAKT_PANEL_ACTIVITY
    /* Refresh stock when the last overlay leaves the live set. */
    static int tick_subscribed;
    uintptr_t handler = next_handler(RUNTIME_TICK, &next);
    if (tick_subscribed && !handler && view) ((uint8_t *)view)[0x20] = 1;
    tick_subscribed = handler != 0;
    for (; handler; handler = next_handler(RUNTIME_TICK, &next))
#else
    uintptr_t handler;
    while ((handler = next_handler(RUNTIME_TICK, &next)))
#endif
        ((modwerk_ev_tick *)handler)(&modwerk_runtime_api, view);
    mw_syntakt_ui_end();
}

void mw_syntakt_main_draw(void *bitmap, void *view)
{
    if (!mw_syntakt_ui_begin()) return;
    unsigned next = 0;
    uintptr_t handler;
    while ((handler = next_handler(RUNTIME_DRAW, &next)))
        ((modwerk_ev_draw *)handler)(bitmap, view, &modwerk_runtime_api);
    mw_syntakt_ui_end();
}

static int input(enum runtime_event event, void *brain, const void *input_event)
{
    if (!mw_syntakt_ui_begin()) return 0;
    unsigned next = 0;
    uintptr_t handler;
    int consumed = 0;
    while (!consumed && (handler = next_handler(event, &next)))
        consumed = ((modwerk_ev_key *)handler)(
            brain, input_event, &modwerk_runtime_api);
    mw_syntakt_ui_end();
    return consumed;
}

int mw_syntakt_main_key(void *brain, const void *key) { return input(RUNTIME_KEY, brain, key); }
int mw_syntakt_main_enc(void *brain, const void *encoder) { return input(RUNTIME_ENC, brain, encoder); }

/* The menu owns the item after add. All pointers it keeps belong to the base,
 * including the callbacks of an item left open across Undo or Clear. */
struct menu_function {
    const void *capture;
    uint32_t reserved;
    int (*manage)(const void **, const void *const *, unsigned);
    uintptr_t invoke;
};

extern void *mw_syntakt_menu_item_new(unsigned bytes);
extern void mw_syntakt_menu_item_ctor(void *, const struct menu_function *, const struct menu_function *,
                                     const struct menu_function *, const struct menu_function *, int, int);
extern void mw_syntakt_menu_add(void *menu, void *item);
extern void mw_syntakt_settings_label(void);
const char mw_syntakt_settings_title[] = "MODWERK";
uint8_t mw_syntakt_string_allocator;
volatile uint8_t mw_syntakt_settings_row_built;

static int manage_capture(const void **dest, const void *const *source, unsigned operation)
{
    switch (operation) {
    case 0: *dest = 0; break;
    case 1: *dest = source; break;
    case 2: *dest = *source; break;
    default: break;
    }
    return 0;
}

static void settings_dispatch(void *menu, unsigned selected)
{
    uintptr_t volatile *handlers = modwerk_runtime_event_row[0];
    for (uintptr_t handler; (handler = *handlers++);)
        ((modwerk_ev_settings *)handler)(&modwerk_runtime_api, menu, selected);
}

static void settings_select(const struct menu_function *select)
{
    if (!mw_syntakt_ui_begin()) return;
    settings_dispatch((void *)select->capture, 1);
    mw_syntakt_ui_end();
}

static void settings_draw(void) {}
static void settings_change(void) {}

void mw_syntakt_settings_build(void *menu)
{
    /* Stock can build this menu before the first UI tick and before any module
     * is live. It owns the lifetime of the row and its base-owned callbacks. */
    const struct menu_function label = {0, 0, manage_capture, (uintptr_t)mw_syntakt_settings_label};
    const struct menu_function select = {menu, 0, manage_capture, (uintptr_t)settings_select};
    const struct menu_function draw = {0, 0, manage_capture, (uintptr_t)settings_draw};
    const struct menu_function change = {menu, 0, manage_capture, (uintptr_t)settings_change};
    void *item = mw_syntakt_menu_item_new(0x54);
    if (!item) return;
    mw_syntakt_menu_item_ctor(item, &label, &select, &draw, &change, -1, 8);
    mw_syntakt_menu_add(menu, item);
    mw_syntakt_settings_row_built = 1;
    if (modwerk_runtime_event_row[0][0] && mw_syntakt_ui_begin()) {
        settings_dispatch(menu, 0);
        mw_syntakt_ui_end();
    }
}
