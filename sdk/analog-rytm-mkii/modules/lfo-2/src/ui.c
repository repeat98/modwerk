// SPDX-License-Identifier: GPL-2.0-only
// LFO 2's settings, page and storage, Analog Rytm MKII OS 1.74.
//
// The LFO key steps LFO 1 (stock's page 3, retitled) and LFO 2 (page 12, behind it through core_view_pages), on the
// voice tracks and the FX track. LFO 2's page shows stock's own LFO ids 64..71, so stock draws, names and scales its
// knobs exactly as LFO 1's and opens the same destination list. While page 12 is the page on screen, core_params
// answers those ids from LFO 2's fields: get reads them, delta steps them with stock's own step (or, with FUNC,
// the id's jump function) and writes them. On any other page every answer passes, and stock serves LFO 1.
//
// The page on screen is read from the view stack, as Sample Layer reads its SAMPLE view: the topmost sound page
// view (SoundPageView on a voice track, ParameterPageView on the FX track) keeps its page list at +124 and the selected
// index at +140.
//
// Storage: a voice track's LFO 2 is two sound fields (53 bits, the sound scope's share beside the voices base), the FX
// track's two kit fields. Each setting is kept as its difference from stock's default, so a field of 0 is stock's LFO
// at its defaults with depth 0. The audio block reads lfo2_set (engine.s): a sound's fields are copied there when
// stock applies the sound to its track (ev_sound_applied: kit and sound loads, a trig's sound lock), the kit's on
// every tick, and both after an edit.
#include <stdint.h>

#include "analog-rytm-mk2/pages.h"
#include "analog-rytm-mk2/store.h"

STORE_FIELD(lfo2_a);
STORE_FIELD(lfo2_b);
STORE_FIELD(lfo2_fx_a);
STORE_FIELD(lfo2_fx_b);

// ---------------------------------------------------------------- OS 1.74
#define PROJECT_AT 0x4017fa0a           // () -> the project
#define PROJECT_TRACKSEL 48             // project + 48: the track selection
#define PROJECT_KIT 352                 // project + 352: the active kit's sound accessors
#define TRACK_INDEX_AT 0x400b693e       // (selection) -> the track, 12 on the FX track
#define KIT_TRACK_SOUND_AT 0x400a67ca   // (project + 352, track) -> the track's sound accessor
#define ACC_LIVE_SOUND 0x28             // accessor vtable: () -> the live sound, or 0
#define ACC_CONFIG_CHANGED 0x10         // accessor vtable: stock's change notice
#define SOUND_CONFIG_CHANGED_VT 0x401cb88c
#define KIT_SOUND0 42                   // the live kit's first sound, bytes in
#define SOUND_LEN 152                   // a kit's sounds, one a track
#define BRAIN_AT 0x419f28f8             // stock's UI brain: +32 its view manager
#define BRAIN_VIEWS 32
#define MANAGER_LIST 20                 // the manager's list of views, the sentinel
#define MANAGER_LAST 24                 // its top node; a node's previous at +4, its view at +8
#define VT_SOUND_PAGE 0x401e3574        // SoundPageView: FILTER, AMP and LFO on a voice track
#define VT_PARAM_PAGE 0x401cc370        // ParameterPageView: the FX track's LFO
#define VT_DEST_LIST 0x401cf7a8         // ModDestListView: the destination list
#define PICKER_READ_RET 0x40039cd8      // the picker's read of the value it opens the list on
#define VIEW_PAGES 124                  // page view: its page ids, begin and end
#define VIEW_SELECTED 140               // and the index shown
#define VIEW_PARAM_SET 160              // page view vtable: (view, -1) -> its parameter set
#define SET_STEP 32                     // parameter set vtable: (set, id, value, delta) -> the stepped value
#define ID_ROWS 0x401bfbc8              // the id table: 52 bytes an id, min +8, max +12, default +16, fine +20
#define ID_ROW 52
#define ID_RAM 0x419a4888               // the RAM record: 84 bytes an id, FUNC's jump at +0x44 (manager +0x4c,
#define ID_RAM_REC 84                   //   invoker +0x50), as stock's 0x400a9648 calls it
#define DDR_LO 0x40000000u
#define DDR_HI 0x48000000u

typedef uintptr_t word_t;
typedef word_t (*fn0_t)(void);
typedef word_t (*fn1_t)(word_t);
typedef word_t (*fn2_t)(word_t, word_t);
typedef int32_t (*step_t)(word_t set, int32_t id, int32_t value, int32_t delta);
typedef int32_t (*jump_t)(word_t functor, int32_t value, int32_t delta, int32_t min, int32_t max, int32_t def);

#define TRACKS 13
#define FX_TRACK 12
#define PAGE_LFO 3
#define PAGE_LFO2 12
#define ID_FIRST 64                     // SPD MUL FAD DST WAV SPH MOD DEP
#define ID_LAST 71
#define ID_DST 67

// lfo2_set's words in engine order (stock's sound words 1..8: an id's container index, row + 4, less 1).
enum { S_MUL, S_WAV, S_MOD, S_DST, S_SPD, S_FAD, S_SPH, S_DEP, SLOTS };

// Per slot: its field (0 a, 1 b), first bit and width there, stock's default, whole steps or fine.
static const struct {
    uint8_t field, shift, bits, fine;
    int16_t def;
} slot_of[SLOTS] = {
    [S_MUL] = { 0, 19, 5, 0, 0x0400 },
    [S_WAV] = { 0, 16, 3, 0, 0 },
    [S_MOD] = { 0, 13, 3, 0, 0 },
    [S_DST] = { 0, 7, 6, 0, 0 },
    [S_SPD] = { 0, 0, 7, 0, 0x7000 },
    [S_FAD] = { 1, 22, 7, 0, 0x4000 },
    [S_SPH] = { 1, 15, 7, 0, 0 },
    [S_DEP] = { 1, 0, 15, 1, 0x4000 },
};

#define DEFAULTS { 0x0400, 0, 0, 0, 0x7000, 0x4000, 0, 0x4000 }
int16_t lfo2_set[TRACKS][SLOTS] = {
    DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS,
    DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS, DEFAULTS,
};

static int reread = 1;                  // read every track's fields at the next tick

static int row(int32_t id, int at)
{
    return *(const int32_t *)(ID_ROWS + ID_ROW * id + at);
}

static int slot(int32_t id)
{
    return row(id, 4) - 1;
}

// ---------------------------------------------------------------- the fields

static void decode(unsigned a, unsigned b, int16_t *w)
{
    int s;
    for (s = 0; s < SLOTS; s++) {
        unsigned mask = (1u << slot_of[s].bits) - 1, v = ((s < S_FAD ? a : b) >> slot_of[s].shift) & mask;
        int x;
        if (slot_of[s].fine)
            x = (int)((v + (unsigned)slot_of[s].def) & mask);
        else
            x = (int)(((v + ((unsigned)slot_of[s].def >> 8)) & mask) << 8);
        w[s] = (int16_t)x;
    }
}

static void encode(const int16_t *w, unsigned *a, unsigned *b)
{
    int s;
    *a = *b = 0;
    for (s = 0; s < SLOTS; s++) {
        unsigned mask = (1u << slot_of[s].bits) - 1, v;
        if (slot_of[s].fine)
            v = ((unsigned)w[s] - (unsigned)slot_of[s].def) & mask;
        else
            v = (((unsigned)w[s] >> 8) - ((unsigned)slot_of[s].def >> 8)) & mask;
        if (slot_of[s].field)
            *b |= v << slot_of[s].shift;
        else
            *a |= v << slot_of[s].shift;
    }
}

static word_t project(void)
{
    return ((fn0_t)PROJECT_AT)();
}

static int selected_track(void)
{
    return (int)((fn1_t)TRACK_INDEX_AT)(project() + PROJECT_TRACKSEL);
}

static word_t accessor(int track)
{
    return ((fn2_t)KIT_TRACK_SOUND_AT)(project() + PROJECT_KIT, (word_t)track);
}

static word_t live_sound(word_t acc)
{
    return acc ? ((fn1_t)(*(word_t **)acc)[ACC_LIVE_SOUND / 4])(acc) : 0;
}

// The kit now in use, as the base's send bus finds it: its first sound less KIT_SOUND0.
static word_t live_kit(void)
{
    word_t s = live_sound(accessor(0));
    return s ? s - KIT_SOUND0 : 0;
}

// A track's LFO 2 as stored: the sound's fields, the kit's on the FX track. 0 when there is no sound.
static int read_track(int track, int16_t *w)
{
    word_t item = track == FX_TRACK ? live_kit() : live_sound(accessor(track));
    if (!item)
        return 0;
    if (track == FX_TRACK)
        decode(core_store_get(STORE(lfo2_fx_a), (void *)item, 0), core_store_get(STORE(lfo2_fx_b), (void *)item, 0), w);
    else
        decode(core_store_get(STORE(lfo2_a), (void *)item, 0), core_store_get(STORE(lfo2_b), (void *)item, 0), w);
    return 1;
}

static void engine_copy(int track, const int16_t *w)
{
    int s;
    for (s = 0; s < SLOTS; s++)
        lfo2_set[track][s] = w[s];
}

// The notice stock's sound setters send, without which a sound field is lost at a reboot unless the kit is saved.
static void notify(word_t acc)
{
    struct { word_t vtable; unsigned char kind; } info = { SOUND_CONFIG_CHANGED_VT, 1 };
    ((fn2_t)(*(word_t **)acc)[ACC_CONFIG_CHANGED / 4])(acc, (word_t)&info);
}

static void write_track(int track, const int16_t *w)
{
    unsigned a, b;
    word_t acc, item;
    encode(w, &a, &b);
    if (track == FX_TRACK) {
        if (!(item = live_kit()))
            return;
        core_store_set(STORE(lfo2_fx_a), (void *)item, 0, a);
        core_store_set(STORE(lfo2_fx_b), (void *)item, 0, b);
    } else {
        acc = accessor(track);
        if (!(item = live_sound(acc)))
            return;
        core_store_set(STORE(lfo2_a), (void *)item, 0, a);
        core_store_set(STORE(lfo2_b), (void *)item, 0, b);
        notify(acc);
    }
    engine_copy(track, w);
}

// ---------------------------------------------------------------- the page on screen

static int in_ddr(word_t p)
{
    return p >= DDR_LO && p < DDR_HI && !(p & 1);
}

static word_t view_class(word_t view)
{
    return in_ddr(view) ? *(word_t *)view : 0;
}

// The page a sound page view shows, -1 for none.
static int view_page(word_t view)
{
    int32_t *pages = *(int32_t **)(view + VIEW_PAGES), *end = *(int32_t **)(view + VIEW_PAGES + 4);
    int32_t i = *(int32_t *)(view + VIEW_SELECTED);
    if (!in_ddr((word_t)pages) || end < pages || end - pages > 16 || i < 0 || i >= end - pages)
        return -1;
    return pages[i];
}

// Walks the view stack from the top: the topmost sound page view, and in *list whether a destination list lies
// above it.
static word_t page_view(int *list)
{
    word_t brain = *(volatile word_t *)BRAIN_AT, views, node, view, vt;
    int n;
    if (list)
        *list = 0;
    if (!in_ddr(brain) || !in_ddr(views = *(word_t *)(brain + BRAIN_VIEWS)))
        return 0;
    node = *(word_t *)(views + MANAGER_LAST);
    for (n = 0; in_ddr(node) && node != views + MANAGER_LIST && n < 32; n++) {
        view = *(word_t *)(node + 8);
        vt = view_class(view);
        if (vt == VT_SOUND_PAGE || vt == VT_PARAM_PAGE)
            return view;
        if (vt == VT_DEST_LIST && list)
            *list = 1;
        node = *(word_t *)(node + 4);
    }
    return 0;
}

static int lfo2_up(void)
{
    word_t view = page_view(0);
    return view && view_page(view) == PAGE_LFO2;
}

// For gates.s: LFO 2's page is the page on screen.
int32_t lfo2_on_page(void)
{
    return lfo2_up();
}

// ---------------------------------------------------------------- core_params: ids 64..71 on LFO 2's page

static int lfo2_get(int32_t id, int32_t *value)
{
    int16_t w[SLOTS];
    int t;
    if (!lfo2_up() || (t = selected_track()) < 0 || t >= TRACKS || !read_track(t, w))
        return 0;
    *value = w[slot(id)];
    return 1;
}

// A turn: stock's step for the id on LFO 2's value (0x400a9648's path), or with FUNC the id's jump, clamped to the
// id's range. Taking the turn keeps stock from editing LFO 1 or making a lock. A turn from a view above the page
// (a scene or performance edit) changes nothing. DST turned while its destination list is open passes: stock moves
// the list's choice through the parameter set's read (param_set_read, or the FX track's 0x400a8efc) and
// param_set_value, which answer LFO 2's (lfo2_pick_read, lfo2_pick_set).
static int list_on_lfo2(void);

static int lfo2_delta(void *view, int32_t id, int32_t delta, int32_t func)
{
    int16_t w[SLOTS];
    int32_t cur, nv, min = row(id, 8), max = row(id, 12);
    word_t vt = view_class((word_t)view), set, rec = ID_RAM + ID_RAM_REC * (word_t)id;
    int t, s = slot(id);
    if (!lfo2_up() || (id == ID_DST && list_on_lfo2()))
        return 0;
    if (vt != VT_SOUND_PAGE && vt != VT_PARAM_PAGE)
        return 1;
    if ((t = selected_track()) < 0 || t >= TRACKS || !read_track(t, w))
        return 1;
    cur = w[s];
    if (func && *(word_t *)(rec + 0x4c))
        nv = ((jump_t) * (word_t *)(rec + 0x50))(rec + 0x44, cur, delta, min, max, row(id, 16));
    else {
        set = ((fn2_t)(*(word_t **)view)[VIEW_PARAM_SET / 4])((word_t)view, (word_t)-1);
        if (!set)
            return 1;
        nv = ((step_t)(*(word_t **)set)[SET_STEP / 4])(set, id, cur, delta);
    }
    if (nv < min)
        nv = min;
    if (nv > max)
        nv = max;
    if (!slot_of[s].fine)
        nv &= ~0xff;
    if (nv != cur) {
        w[s] = (int16_t)nv;
        write_track(t, w);
    }
    return 1;
}

const struct core_param lfo2_params = { ID_FIRST, ID_LAST, lfo2_get, lfo2_delta, 0 };

// ---------------------------------------------------------------- the destination list (gates.s)

// The list open over LFO 2's page.
static int list_on_lfo2(void)
{
    int list;
    word_t view = page_view(&list);
    return list && view && view_page(view) == PAGE_LFO2;
}

// param_set_read(set, 67) returning to ret: LFO 2's DST for the picker on LFO 2's page (it reads before the list
// exists) and while its list is open, else -1 (stock's).
int32_t lfo2_pick_read(word_t set, word_t ret)
{
    int16_t w[SLOTS];
    int t;
    (void)set;
    if (!(ret == PICKER_READ_RET ? lfo2_up() : list_on_lfo2()) || (t = selected_track()) < 0 || t >= TRACKS
        || !read_track(t, w))
        return -1;
    return w[S_DST];
}

// param_set_value(set, 67, value): the list's choice into LFO 2's DST; 0 passes to stock.
int32_t lfo2_pick_set(word_t set, int32_t value)
{
    int16_t w[SLOTS];
    int t;
    (void)set;
    if (!list_on_lfo2() || (t = selected_track()) < 0 || t >= TRACKS)
        return 0;
    if (!read_track(t, w))
        return 1;
    value &= ~0xff;
    if (value < 0)
        value = 0;
    if (value > 63 << 8)
        value = 63 << 8;
    if (w[S_DST] != value) {
        w[S_DST] = (int16_t)value;
        write_track(t, w);
    }
    return 1;
}

// ---------------------------------------------------------------- the page reload (gates.s)

// [LFO]+NO on LFO 2's page: stock's copy (0x400af32c) would bring the page's ids 64..71 back into LFO 1. With every id
// in 64..71 and LFO 2's page on screen, LFO 2's fields come back from the saved kit (a sound 152 bytes a track at
// KIT_SOUND0, the FX track's from the kit), and 1 tells the gate to give stock no ids. Only when stock's live kit is
// the one write_track writes, else 0 and stock's reload as before.
int32_t lfo2_page_reload(word_t live, word_t saved, int32_t track, const int32_t *id, const int32_t *end)
{
    int16_t w[SLOTS];
    const int32_t *p;
    if (id == end || track < 0 || track >= TRACKS || !lfo2_up() || live != live_kit())
        return 0;
    for (p = id; p != end; p++)
        if (*p < ID_FIRST || *p > ID_LAST)
            return 0;
    if (track == FX_TRACK)
        decode(core_store_get(STORE(lfo2_fx_a), (void *)saved, 0), core_store_get(STORE(lfo2_fx_b), (void *)saved, 0), w);
    else {
        saved += KIT_SOUND0 + SOUND_LEN * (word_t)track;
        decode(core_store_get(STORE(lfo2_a), (void *)saved, 0), core_store_get(STORE(lfo2_b), (void *)saved, 0), w);
    }
    write_track(track, w);
    return 1;
}

// ---------------------------------------------------------------- pages

const struct core_page lfo2_page_lfo1 = { PAGE_LFO, "LFO 1", { 64, 65, 66, 67, 68, 69, 70, 71 } };
const struct core_page lfo2_page_lfo2 = { PAGE_LFO2, "LFO 2", { 64, 65, 66, 67, 68, 69, 70, 71 } };
const struct core_view_page lfo2_view_voice = { CORE_VIEW_LFO, PAGE_LFO2, 0 };
const struct core_view_page lfo2_view_fx = { CORE_VIEW_FX_LFO, PAGE_LFO2, 0 };

// ---------------------------------------------------------------- events

// ev_sound_applied: stock applied a sound to a track; its LFO 2 plays from now on.
void lfo2_sound_applied(void *sound, int track)
{
    if (!sound || track < 0 || track >= FX_TRACK)
        return;
    int16_t w[SLOTS];
    decode(core_store_get(STORE(lfo2_a), sound, 0), core_store_get(STORE(lfo2_b), sound, 0), w);
    engine_copy(track, w);
}

// ev_project: read every track again at the next tick; the kit may not be built yet.
void lfo2_project(int how, unsigned dropped)
{
    (void)how;
    (void)dropped;
    reread = 1;
}

// ev_tick: the FX track's LFO 2 from the kit (it follows kit loads), and every track after a project load.
void lfo2_tick(void *ctrl)
{
    int16_t w[SLOTS];
    int t;
    (void)ctrl;
    if (reread) {
        reread = 0;
        for (t = 0; t < FX_TRACK; t++)
            if (read_track(t, w))
                engine_copy(t, w);
    }
    if (read_track(FX_TRACK, w))
        engine_copy(FX_TRACK, w);
}
