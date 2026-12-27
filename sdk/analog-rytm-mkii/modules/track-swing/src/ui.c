// SPDX-License-Identifier: GPL-2.0-only
// Track Swing's control: stock's PATTERN SWING popup (FUNC + the SWING key), drawn as two columns under SWING,
// PATTERN and TRACK, as the SCALE menu lays out TRACK and MASTER. The popup's own draw calls track_swing_popup_draw
// (site 0x40067754, track-swing.s), so the layout shows wherever stock shows the popup, under another menu too.
// LEVEL/DATA still sets the pattern's swing; knob A sets the selected track's in the pattern it edits: PTN (follow
// the pattern's SWING), then 50% up. The pads pick the track while the popup is open, as in stock. The view walk
// follows Sidechain Shaper's (chevyone, GPL-2.0-or-later).
#include <stdint.h>

#include "analog-rytm-mk2/store.h"

STORE_FIELD(track_swing);

// ---------------------------------------------------------------- OS 1.74
#define PROJECT_AT 0x4017fa0a           // () -> the project
#define TRACK_PATTERN_AT 0x400af0e2     // (project) -> the selected track's pattern object
#define VT_STORAGE 0x28                 // its vtable slot: () -> the live track it edits
#define LIVE_PAT0 0x407c89e3            // live pattern k = LIVE_PAT0 + 85760 k (0 the working pattern, 1 + n pattern n)
#define LIVE_PAT_SIZE 85760
#define LIVE_PATS 129
#define LIVE_TRK_SIZE 917
#define PTN_OF_AT 0x400af0ac            // the popup's own path to the SWING it shows (its draw, 0x40067770):
#define PTN_SETTINGS_AT 0x400ab34a      //   project -> pattern -> settings -> SWING - 50
#define PTN_SWING_AT 0x400aaf80
#define FILLRECT_AT 0x40070726
#define TEXT_DRAW_AT 0x4007154c         // (bmp, font, x, y, 0, 0, width, fmt, ...): the popup's title call
#define STR_DRAW_AT 0x400712d8          // (bmp, font, x, y, mode, str): its value call, digits mode 3, "%" mode 1
#define FONT_TITLE 0x4027af94           // the popup's fonts: PATTERN SWING
#define FONT_BIG 0x40272a58             // and its value
#define BRAIN_AT 0x419f28f8             // stock's UI brain: +32 its view manager
#define MANAGER_LIST 20                 // the manager's list of views, the sentinel
#define MANAGER_LAST 24                 // its top node; a node's previous at +4, its view at +8
#define VT_SWING_MENU 0x401d4ad8        // SwingMenuView, PatternGridView's popup for key 0xc6 (ctor 0x40067268)
#define CTRL_REDRAW 0x20

typedef void *(*project_t)(void);
typedef char *(*track_pattern_t)(void *project);
typedef char *(*vfn_t)(char *self);
typedef void *(*step_t)(void *self);
typedef int (*swing_t)(void *settings);
typedef void (*fillrect_t)(void *bmp, int x0, int y0, int x1, int y1, int colour);
typedef void (*text_draw_t)(void *bmp, void *font, int x, int y, int centred, int a5, const char *width, const char *fmt, ...);
typedef void (*str_draw_t)(void *bmp, void *font, int x, int y, int mode, const char *s);

#define TRACKS 12
#define SWING_MIN 50
#define SWING_MAX 80                    // stock's top; field value 31, the most 5 bits hold
#define V_MAX (SWING_MAX - SWING_MIN + 1)

// The popup's bitmap, 122 x 32, which stock centres in its frame: screen x 3-124, rows 16-47. The layout is in
// screen columns and rows (rows count down from the top, 0; bases are bottom rows); the bitmap's y counts up from its
// bottom row.
#define POP_X0 3
#define POP_ROW1 47
#define POP_CX 64
#define HEAD_BASE 22                    // SWING
#define LABEL_BASE 32                   // PATTERN | TRACK
#define VALUE_BASE 46
#define RULE_X 63
#define RULE_Y0 26
#define RULE_Y1 47
#define COL_PATTERN 32                  // column centres
#define COL_TRACK 96

// ---------------------------------------------------------------- the edited pattern and track
static char *edit_pattern;              // the live pattern the selected track edits, or 0
static int edit_track;

// The selected track's live track, as euclid-accents reaches it, turned back into (live pattern, track).
static int find_edit(void)
{
    char *p = ((track_pattern_t)TRACK_PATTERN_AT)(((project_t)PROJECT_AT)()), *lt;
    unsigned off, k, t;
    edit_pattern = 0;
    if (!p)
        return 0;
    lt = ((vfn_t)(*(char ***)p)[VT_STORAGE / 4])(p);
    off = (unsigned)lt - LIVE_PAT0;
    if (off >= (unsigned)LIVE_PATS * LIVE_PAT_SIZE)
        return 0;
    k = off / LIVE_PAT_SIZE;
    off -= k * LIVE_PAT_SIZE;
    t = off / LIVE_TRK_SIZE;
    if (off % LIVE_TRK_SIZE || t >= TRACKS)
        return 0;
    edit_pattern = (char *)LIVE_PAT0 + k * LIVE_PAT_SIZE;
    edit_track = (int)t;
    return 1;
}

static unsigned value_of(int t)
{
    unsigned v = core_store_get(STORE(track_swing), edit_pattern, t);
    return v > V_MAX ? V_MAX : v;
}

static int pattern_swing(void)
{
    void *p = ((step_t)PTN_OF_AT)(((project_t)PROJECT_AT)());
    return ((swing_t)PTN_SWING_AT)(((step_t)PTN_SETTINGS_AT)(p)) + SWING_MIN;
}

// ---------------------------------------------------------------- the popup
static int redraw;
static unsigned shown_sig = ~0u;

// The topmost view is stock's swing popup.
static int up(void)
{
    char *brain = *(char *volatile *)BRAIN_AT, *views = brain ? *(char **)(brain + 32) : 0, *node;
    int n;
    if (!views)
        return 0;
    for (node = *(char **)(views + MANAGER_LAST), n = 0; node && node != views + MANAGER_LIST && n < 32;
         node = *(char **)(node + 4), n++) {
        char *view = *(char **)(node + 8);
        if (view)
            return *(unsigned *)view == VT_SWING_MENU;
    }
    return 0;
}

static int px(int x)
{
    return x - POP_X0;
}

static int py(int row)
{
    return POP_ROW1 - row;
}

static void fill(void *bmp, int x0, int y0, int x1, int y1, int on)
{
    ((fillrect_t)FILLRECT_AT)(bmp, px(x0), py(y1), px(x1), py(y0), on);
}

// The title font's width as measured on stock's popup: 5 + 1 a glyph, I 1 + 1.
static int title_width(const char *s)
{
    int w = 0;
    for (; *s; s++)
        w += *s == 'I' ? 2 : 6;
    return w - 1;
}

static void title(void *bmp, int cx, int base, const char *s)
{
    ((text_draw_t)TEXT_DRAW_AT)(bmp, (void *)FONT_TITLE, px(cx - title_width(s) / 2), py(base), 0, 0, s, "%s", s);
}

// A value as the popup draws its own, centred on cx: digits (5 + 1 each) then "%" from one pixel after them; PTN
// (pct < 0) in the title font.
static void value(void *bmp, int cx, int base, int pct)
{
    char n[3];
    int right = cx + 2;                 // "57%" is 19 pixels wide: digits end 2 right of its centre
    if (pct < 0) {
        title(bmp, cx, base, "PTN");
        return;
    }
    n[0] = (char)('0' + pct / 10), n[1] = (char)('0' + pct % 10), n[2] = 0;
    ((str_draw_t)STR_DRAW_AT)(bmp, (void *)FONT_BIG, px(right - 11), py(base), 3, n);
    ((str_draw_t)STR_DRAW_AT)(bmp, (void *)FONT_BIG, px(right + 1), py(base), 1, "%");
}

static void draw_popup(void *bmp)
{
    unsigned v = value_of(edit_track);

    title(bmp, POP_CX, HEAD_BASE, "SWING");
    fill(bmp, RULE_X, RULE_Y0, RULE_X, RULE_Y1, 1);
    title(bmp, COL_PATTERN, LABEL_BASE, "PATTERN");
    value(bmp, COL_PATTERN, VALUE_BASE, pattern_swing());
    title(bmp, COL_TRACK, LABEL_BASE, "TRACK");
    value(bmp, COL_TRACK, VALUE_BASE, v ? (int)v - 1 + SWING_MIN : -1);
}

static unsigned signature(void)
{
    return (unsigned)edit_pattern ^ (unsigned)edit_track << 28 ^ value_of(edit_track) << 20;
}

// From the popup's draw, into its bitmap, which stock has just cleared. 0: stock draws its own.
int track_swing_popup_draw(void *bmp)
{
    if (!find_edit())
        return 0;
    draw_popup(bmp);
    shown_sig = signature();
    return 1;
}

// ev_tick, about 20 Hz: redraw when the selected track, its pattern or its value changed.
void track_swing_tick(char *ctrl)
{
    if (up() && find_edit() && signature() != shown_sig)
        redraw = 1;
    if (redraw) {
        redraw = 0;
        ctrl[CTRL_REDRAW] = 1;
    }
}

// ev_enc while the popup is up: knob A steps the selected track's value, PTN then 50% up. Stock's popup ignores
// knobs A to H; its own value is on LEVEL/DATA.
int track_swing_enc(void *brain, char *event)
{
    int k = *(int *)(event + 12), d = *(int *)(event + 16), v;

    (void)brain;
    if (k != 0 || !up() || !find_edit())
        return 0;
    v = (int)value_of(edit_track) + d;
    v = v < 0 ? 0 : v > V_MAX ? V_MAX : v;
    core_store_set(STORE(track_swing), edit_pattern, edit_track, (unsigned)v);
    redraw = 1;
    return 1;
}
