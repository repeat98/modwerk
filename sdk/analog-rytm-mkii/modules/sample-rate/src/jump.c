// SPDX-License-Identifier: GPL-3.0-or-later
// Improved SMPL: FUNC + UP and FUNC + DOWN in the sample list jump a page,
// as they do in stock's other lists.
//
// Stock's menus (VerticalMenuView, 0x40077ae4) move a page on FUNC + UP or
// DOWN: by the list's visible rows (its Menu + 28, read through the Menu's
// slot + 64), clamped at the ends, then redraw. The sample list
// (SampleListView, built by SamplePageView when D turns, 0x400d280a) has no
// such page: its key routine (0x400e449e) sends UP and DOWN, with or without
// FUNC, as -256 or +256 to the std::function at + 196, which changes SMP by
// one slot through the page's own parameter change (0x400d29e8 ->
// 0x400378a6), loads the sample and moves the list. Here FUNC + UP or DOWN
// sends the same function the list's rows times that step: one change, which
// stock's parameter change clamps at the ends and the list follows, as one
// UP or DOWN would. With a trig held it changes that trig's lock, as UP and
// DOWN do. Plain UP and DOWN stay stock.

#define WORD(p, off) (*(unsigned long *)((char *)(p) + (off)))

// Stock routines and vtables (build.json's defsyms for OS 1.74).
unsigned long sample_rate_key_id(void *event);      // event -> key
unsigned long sample_rate_key_down(void *event);    // event -> bit 0: down, repeats too
unsigned long sample_rate_key_func(void *event);    // event -> bit 0: FUNC held
void sample_rate_fn_call(void *function, int arg);  // std::function<void(int)>::operator()
extern char sample_rate_vt_list[];                  // SampleListView's vtable
extern char sample_rate_vt_popup[];                 // a popup's, which passes keys on

#define KEY_UP 0x42
#define KEY_DOWN_ARROW 0x43
#define BRAIN_VIEWS 32      // brain + 32: the view manager
#define MANAGER_LIST 20     // its list's sentinel node
#define MANAGER_LAST 24     // the top view's node
#define NODE_PREV 4
#define NODE_VIEW 8
#define STACK_MAX 32        // views searched at most
#define LIST_MENU 76        // SampleListView + 76: its Menu
#define MENU_ROWS 28        // Menu + 28: the rows it shows (6 in the sample list)
#define LIST_STEP 196       // SampleListView + 196: UP and DOWN's std::function
#define FN_MANAGER 8        // a std::function + 8: its manager, 0 when empty
#define SLOT_STEP 256       // the step stock's UP and DOWN send: one slot
#define ROWS_MAX 16

// The sample list when it is the screen on top, past the popups above it
// (they pass these keys on, as on stock), or 0.
static char *sample_list(void *brain)
{
    char *views = brain ? (char *)WORD(brain, BRAIN_VIEWS) : 0, *node, *view;
    int n;
    if (!views)
        return 0;
    node = (char *)WORD(views, MANAGER_LAST);
    for (n = 0; node && node != views + MANAGER_LIST && n < STACK_MAX; n++) {
        view = (char *)WORD(node, NODE_VIEW);
        if (!view)
            return 0;
        if (WORD(view, 0) == (unsigned long)sample_rate_vt_list)
            return view;
        if (WORD(view, 0) != (unsigned long)sample_rate_vt_popup)
            return 0;
        node = (char *)WORD(node, NODE_PREV);
    }
    return 0;
}

int sample_rate_key(void *brain, void *event)
{
    char *list;
    unsigned long key = sample_rate_key_id(event);
    int rows;
    if (key != KEY_UP && key != KEY_DOWN_ARROW)
        return 0;
    if (!(sample_rate_key_func(event) & 1) || !(sample_rate_key_down(event) & 1))
        return 0;                       // plain arrows, and every release: stock
    list = sample_list(brain);
    if (!list || !WORD(list, LIST_STEP + FN_MANAGER))
        return 0;                       // stock: no list, or the list has no step
    rows = (int)WORD(list + LIST_MENU, MENU_ROWS);
    if (rows < 1 || rows > ROWS_MAX)
        return 0;
    sample_rate_fn_call(list + LIST_STEP, (key == KEY_UP ? -SLOT_STEP : SLOT_STEP) * rows);
    return 1;
}
