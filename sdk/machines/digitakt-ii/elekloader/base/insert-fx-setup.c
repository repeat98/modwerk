/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Insert effects: the setup page a double tap on FX opens (OS 1.17). Development bases only until the proofs in
 * docs/verification/2026-12-10-digitakt-ii-insert-fx.md have passed.
 *
 * As the Octatrack's FX SETUP page, and with its mechanics: the effect list on the left, where the loaded effect is a
 * solid bar and the cursor, when elsewhere, a one-pixel outline; the cursor starts on the track's effect; UP, DOWN
 * and LEVEL move the cursor and load nothing, YES loads the effect under it (with its
 * initial setup values) and the page stays. On the right a grid of the loaded effect's six setup values, three over
 * three, on knobs A, B, C and E, F, G, drawn as stock draws a page's knobs (a knob turned shows its value under it
 * and Name=value in the header for a second). An effect with fewer setup values shows stock's empty-slot mark;
 * Default has none. A double tap on FX opens it (on the Octatrack FUNC+FX does too, but on the Digitakt II FUNC+FX
 * is stock's send effect pages, Delay (1/3), Reverb (2/3) and so on, and stays stock's); FX or NO goes back to the FX page;
 * FUNC+FX goes to stock's send effect pages; another page key goes to its page. The page is drawn over the composed frame (ev_draw) while it is
 * open; the FX page stays the view underneath, so the LEVEL knob, the trig keys and TRK work as there.
 *
 * Whether the FX page is showing: the parameter pages are drawn inside the main view, which is the top of the view
 * stack on every one of them, so the stack cannot tell. The FX page asks the page descriptor lookup (insert-fx.c) for
 * page 12 while it shows, at irregular times (gaps of more than half a second), MOD for page 4, and SRC nothing (read
 * in the emulator). So the page follows the keys: FX without FUNC opens the FX page, any other key that is not one of
 * the FX page's own leaves it. As on the Octatrack, a double tap opens the page, from the FX page or from any other
 * page: stock's key scan marks the second press of a key inside its double-press time (flag 4, as on the other
 * Elektron machines), and that press counts while the keys say the FX page (its first press said so) and the main view
 * is on top. A slower second press stays stock's. FX closes the page again; the second press of a double tap that
 * closed it does not reopen it. The setup page closes when the lookup is asked for another page or another view comes
 * on top.
 *
 * Saved per kit (proof 4): the base's kit-data block FXI1, 72 bytes of the 143 every module shares (Euclidean Scale
 * takes 64): the tags of up to four effects the kit uses, each track's choice as a nibble (0 Default, 1-4 a tag) and
 * the six setup values of up to eight tracks with an effect, in track order. The six main values are the track's stock
 * FX parameters, saved by stock with the sound. A kit with no block, as every kit saved before this, reads Default on
 * every track; a tag no installed effect has reads Default too. A choice past four effects or eight tracks in a kit is
 * refused with a header message. */
#include <stdint.h>
#include "mk2/core.h"
#include "digitakt-mk2/core.h"

extern uint8_t core_fx_insert[16];                      /* insert-fx.c: 0 Default, else the sound chip's insert */
extern volatile uint32_t core_fx_asked_page, core_fx_asked; /* insert-fx.c: the lookup's last page, and its count */

enum {
    FXK_TRIG_PAGE = 1, FXK_FX = 5, FXK_MOD = 6, FXK_YES = 0x0a, FXK_UP = 0x0b, FXK_NO = 0x0c, FXK_DOWN = 0x0e, FXK_TRK = 0x10, FXK_FUNC = 0x11,
    FXK_PLAY = 20, FXK_STOP = 21, TRIG_1 = 25, TRIG_16 = 40,
    FXK_PRESS = 1, FXK_WITH_FUNC = 2, FXK_DOUBLE = 4, FXK_RELEASE = 0x10,
    FXK_LEVEL = 9,
    BRAIN_CONTROLLER = 0x40, PATTERN_TRACK_VIEW = 0x30,
    FX_PAGE = 12, TRACKS = 16, SETUP_VALUES = 6,
    TEXT_LEFT = 0, TEXT_CENTER = 2, SET = 1, CLEAR = 0, INVERT = -1,
};

/* The list. Entries past the test insert are the first ports, named here so the list can be seen; until their code
 * exists they act as Default. */
struct effect {
    const char *name; char tag[4]; uint8_t insert; uint8_t initial[SETUP_VALUES];
    struct { const char *name, *label; } setup[SETUP_VALUES];
};
static const struct effect EFFECTS[] = {
    { "DEFAULT", { 0 }, 0, { 0 }, { { 0 } } },
    { "TEST FX", { 'T', 'S', 'T', '1' }, 1, { 64, 0, 127, 32, 100, 20 }, { { "Test Setup A", "TSA" }, { "Test Setup B", "TSB" }, { "Test Setup C", "TSC" },
                     { "Test Setup E", "TSE" }, { "Test Setup F", "TSF" }, { "Test Setup G", "TSG" } } },
    /* The sound chip's test inserts in C (dt2-sharc.ts, planDt2Inserts): 2 halves the level, 3 a drive. */
    { "TEST C", { 'T', 'S', 'C', '1' }, 2, { 0 }, { { 0 } } },
    { "TEST DRIVE", { 'T', 'D', 'R', '1' }, 3, { 0 }, { { 0 } } },
    { "FUZZBOX", { 'F', 'U', 'Z', 'Z' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "LO-FI 2", { 'L', 'O', 'F', '2' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "MACKITY", { 'M', 'A', 'C', 'K' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "VCA160", { 'V', '1', '6', '0' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "FET76", { 'F', 'T', '7', '6' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "TRANSIENT", { 'T', 'R', 'N', 'S' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "PHASER", { 'P', 'H', 'A', 'S' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
    { "VIBRATO", { 'V', 'I', 'B', 'R' }, 0, { 64, 64, 64, 64, 64, 64 }, { { 0 } } },
};
#define EFFECT_COUNT (sizeof EFFECTS / sizeof EFFECTS[0])
#define LIST_ROWS 6u
/* Stock's header font (the bar's "FX", "Test Rate=10"): the fifteenth of OS 1.17's font objects, which matches
 * stock's header pixel for pixel; its text sits at x 19 with the glyphs' last row at y 56. Knob labels are fw_font. */
#define FONT_HEADER ((const void *)0x44d2e6fcu)
#define DIVIDER_X 98                                   /* between knobs C and D (G and H): the insert's and the sends */
#define LIST_RIGHT 42                                 /* the list's last column; the knobs start right of it */
#define TURN_TICKS 30u                                 /* a second: how long a turned knob shows its value */

static uint8_t open, dirty, top_row, shown_track = 0xff, turned, turned_ticks, refused_ticks;
static uint8_t cursor;                                 /* the list's cursor; the track's effect changes only on YES */
/* The kit on's state: each track's entry in the list and its setup values, unpacked from the kit's block. */
uint8_t core_fx_choice[TRACKS];
uint8_t core_fx_setup[TRACKS][SETUP_VALUES];

#define KIT_EFFECTS 4u                                 /* different effects a kit may use */
#define KIT_TRACKS 8u                                  /* tracks of a kit that may have an effect */
struct kit_block {
    char tag[KIT_EFFECTS][4];                          /* zero: unused */
    uint8_t choice[TRACKS / 2];                        /* track t in the low nibble of byte t / 2 for even t */
    uint8_t setup[KIT_TRACKS][SETUP_VALUES];
};
typedef char kit_block_size[sizeof(struct kit_block) == 72 ? 1 : -1];
static struct kit_block kit_blocks[CORE_KITS];
static int live_kit = -2;                              /* the kit core_fx_choice holds; -2 none yet */
static volatile uint8_t reload;                        /* the live kit's block was replaced (a load, a paste) */

static int same_tag(const char *a, const char *b) { return a[0] == b[0] && a[1] == b[1] && a[2] == b[2] && a[3] == b[3]; }

static void unpack(int kit)
{
    const struct kit_block *b = kit >= 0 && kit < CORE_KITS ? &kit_blocks[kit] : 0;
    unsigned int record = 0;
    for (unsigned int t = 0; t < TRACKS; ++t) {
        unsigned int choice = 0;
        const unsigned int n = b ? (b->choice[t / 2] >> (t % 2 ? 4 : 0)) & 15u : 0;
        if (n >= 1 && n <= KIT_EFFECTS && record < KIT_TRACKS) {
            for (unsigned int e = 1; e < EFFECT_COUNT && !choice; ++e)
                if (same_tag(EFFECTS[e].tag, b->tag[n - 1])) choice = e;
        }
        core_fx_choice[t] = (uint8_t)choice;
        core_fx_insert[t] = EFFECTS[choice].insert;
        for (unsigned int i = 0; i < SETUP_VALUES; ++i)
            core_fx_setup[t][i] = choice ? (b->setup[record][i] & 127u) : EFFECTS[0].initial[i];
        if (n) ++record;                               /* a record stays a track's even when its tag is unknown */
    }
}

/* The live state into the kit's block; 0 when it would pass four effects or eight tracks. */
static int pack(int kit, const uint8_t *choice, int dry)
{
    struct kit_block b;
    for (unsigned int k = 0; k < sizeof b; ++k) ((uint8_t *)&b)[k] = 0;
    unsigned int tags = 0, records = 0;
    for (unsigned int t = 0; t < TRACKS; ++t) {
        const struct effect *e = &EFFECTS[choice[t]];
        if (!choice[t]) continue;
        unsigned int n = 0;
        for (unsigned int k = 0; k < tags && !n; ++k) if (same_tag(b.tag[k], e->tag)) n = k + 1;
        if (!n) {
            if (tags == KIT_EFFECTS) return 0;
            for (unsigned int c = 0; c < 4; ++c) b.tag[tags][c] = e->tag[c];
            n = ++tags;
        }
        if (records == KIT_TRACKS) return 0;
        b.choice[t / 2] |= (uint8_t)(n << (t % 2 ? 4 : 0));
        for (unsigned int i = 0; i < SETUP_VALUES; ++i) b.setup[records][i] = core_fx_setup[t][i];
        ++records;
    }
    if (!dry && kit >= 0 && kit < CORE_KITS) kit_blocks[kit] = b;
    return 1;
}

/* core_kitdata's changed(kit, found), in any task: the tick unpacks the live kit again. */
static void kit_changed(int kit, int found)
{
    (void)found;
    if (kit == live_kit) reload = 1;
}

const core_kitdata_t core_fx_kitdata = {
    .tag = { 'F', 'X', 'I', '1' }, .size = sizeof(struct kit_block), .data = kit_blocks, .changed = kit_changed,
};

/* Follow the kit on: after a pattern change or a load, the live state is that kit's. */
static void follow_kit(void)
{
    const int kit = core_kit_on();
    if (kit != live_kit || reload) {
        reload = 0;
        live_kit = kit;
        unpack(kit);
        dirty = 1;
    }
}

static uint32_t asked_seen;
static uint8_t on_fx;                                  /* the keys last opened the FX page */
static uint8_t closed_by_fx;                           /* FX closed the page: a double tap's second press stays closed */
static uint32_t taken;                                 /* keys whose press this page took: their release too */

/* OS 1.17's encoder listener (chord-arp's): object header, then 11 five-word states. */
static struct { uint32_t header[8]; uint32_t states[11][5]; } encoders;
static uint8_t encoders_ready;

static unsigned int active_track(void)
{
    const uint8_t *const ui = fw_pattern_ui;
    const unsigned int track = ui ? fw_track_at(ui + PATTERN_TRACK_VIEW) : 0;
    return track < TRACKS ? track : 0;
}

/* The keys that change the parameter page under the menus: TRIG, SRC, FLTR, AMP and MOD. Other keys
 * open menus over the main view, and the FX page is still there when they close. */
static int page_key(uint32_t key)
{
    return key >= FXK_TRIG_PAGE && key <= FXK_MOD && key != FXK_FX;
}

static const void *top_object(const uint8_t *brain)
{
    const uint8_t *ctrl = brain + BRAIN_CONTROLLER;
    const uint8_t *node = *(const uint8_t *const *)(ctrl + 0x18);
    return node && node != ctrl + 0x14 ? *(const void *const *)(node + 8) : 0;
}

static int main_view_on_top(const uint8_t *brain)
{
    const void *top = top_object(brain);
    return top && *(const void *const *)top == (const void *)fw_vt_main;
}

/* Keys the FX page keeps: it stays while they are pressed, with the setup page open or not. */
static int fx_page_key(uint32_t key)
{
    return key == FXK_TRK || key == FXK_FUNC || key == FXK_PLAY || key == FXK_STOP || (key >= TRIG_1 && key <= TRIG_16);
}

static void reset_encoders(void)
{
    if (!encoders_ready) {
        fw_enc_init(&encoders);
        encoders_ready = 1;
    }
    for (unsigned int k = 0; k < 11; ++k) {
        for (unsigned int f = 0; f < 4; ++f) encoders.states[k][f] = 0;
        encoders.states[k][4] = 48;
    }
}

static void keep_in_view(unsigned int choice)
{
    if (choice < top_row) top_row = (uint8_t)choice;
    if (choice >= top_row + LIST_ROWS) top_row = (uint8_t)(choice - LIST_ROWS + 1u);
}

/* UP, DOWN or LEVEL: the cursor moves; nothing is loaded. */
static void move_cursor(int step)
{
    int next = (int)cursor + step;
    next = next < 0 ? 0 : next >= (int)EFFECT_COUNT ? (int)EFFECT_COUNT - 1 : next;
    if (next == (int)cursor) return;
    cursor = (uint8_t)next;
    keep_in_view(cursor);
    dirty = 1;
}

/* YES: the effect under the cursor becomes the track's, with its initial setup values. */
static void choose(unsigned int track, unsigned int next)
{
    if (next >= EFFECT_COUNT || next == core_fx_choice[track]) return;
    uint8_t choice[TRACKS];
    for (unsigned int t = 0; t < TRACKS; ++t) choice[t] = core_fx_choice[t];
    choice[track] = (uint8_t)next;
    if (!pack(live_kit, choice, 1)) {                 /* the kit's block is full: the track keeps its effect */
        refused_ticks = 2 * TURN_TICKS, turned_ticks = 0;   /* the header says why */
        return;
    }
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[track][i] = EFFECTS[next].initial[i];
    core_fx_choice[track] = (uint8_t)next;
    core_fx_insert[track] = EFFECTS[next].insert;
    pack(live_kit, core_fx_choice, 0);
    turned_ticks = 0;
    reset_encoders();
}

static void open_page(void)
{
    open = 1, dirty = 1, shown_track = 0xff;            /* the tick puts the cursor on the track's effect */
    reset_encoders();
}

/* ev_key: (brain, event); the key at event[3], its flags at event[4]. */
int core_fx_setup_key(const uint8_t *brain, const uint32_t *event)
{
    const uint32_t key = event[3], flags = event[4];
    const uint32_t bit = key < 32 ? UINT32_C(1) << key : 0;
    if (!(flags & FXK_PRESS)) {
        if (bit && (taken & bit)) {
            taken &= ~bit;
            return 1;
        }
        return 0;
    }
    const int func = (flags & FXK_WITH_FUNC) || (fw_key_down(FXK_FUNC) & 1);
    if (!open) {
        if (key != FXK_FX) {
            if (page_key(key)) on_fx = 0;
            closed_by_fx = 0;
            return 0;
        }
        const int second = closed_by_fx;
        closed_by_fx = 0;
        if (func) return 0;                            /* FUNC+FX: stock's send effect pages (Delay, Reverb, ...) */
        if (!(flags & FXK_DOUBLE) || second || !on_fx || !main_view_on_top(brain)) {
            on_fx = 1;                                 /* stock opens the FX page */
            return 0;
        }
        open_page();
        taken |= bit;
        return 1;
    }
    const unsigned int track = active_track();
    switch (key) {
    case FXK_FX: case FXK_NO:
        open = 0, dirty = 1;
        if (key == FXK_FX && func) return 0;           /* stock's send effect pages open */
        closed_by_fx = key == FXK_FX;
        break;
    case FXK_UP: case FXK_DOWN:
        move_cursor(key == FXK_UP ? -1 : 1);
        break;
    case FXK_YES:
        choose(track, cursor);
        dirty = 1;
        break;
    default:
        if (fx_page_key(key)) return 0;                /* the page stays */
        open = 0, dirty = 1;                           /* a menu or another page */
        if (page_key(key)) on_fx = 0;
        return 0;
    }
    taken |= bit;
    return 1;
}

/* ev_enc: knobs A, B, C, E, F and G set the loaded effect's setup values; D and H do nothing here; LEVEL scrolls the
 * list, as on the Octatrack. */
int core_fx_setup_enc(const uint8_t *brain, int32_t *event)
{
    static const int8_t SETUP_OF[9] = { -1, 0, 1, 2, -1, 3, 4, 5, -1 };
    (void)brain;
    const int32_t encoder = event[3];
    if (!open) return 0;
    if (encoder == FXK_LEVEL) {                        /* one row a detent: the raw count */
        const int32_t detents = event[4];
        move_cursor(detents < -(int32_t)EFFECT_COUNT ? -(int)EFFECT_COUNT : detents > (int32_t)EFFECT_COUNT ? (int)EFFECT_COUNT : (int)detents);
        return 1;
    }
    if (encoder < 1 || encoder > 8) return 0;
    const unsigned int track = active_track();
    const struct effect *e = &EFFECTS[core_fx_choice[track]];
    const int i = SETUP_OF[encoder];
    if (i < 0 || !e->setup[i].label) return 1;
    const int delta = fw_enc_list(&encoders, event, fw_enc_param) / 256;
    int v = (int)core_fx_setup[track][i] + delta;
    v = v < 0 ? 0 : v > 127 ? 127 : v;
    core_fx_setup[track][i] = (uint8_t)v;
    pack(live_kit, core_fx_choice, 0);
    turned = (uint8_t)i, turned_ticks = TURN_TICKS, refused_ticks = 0, dirty = 1;
    return 1;
}

/* ev_tick: redraw when something changed or the active track did. */
void core_fx_setup_tick(uint8_t *ctrl)
{
    follow_kit();
    const uint32_t asked = core_fx_asked;
    if (asked != asked_seen) on_fx = core_fx_asked_page == FX_PAGE;   /* the page that asks shows */
    asked_seen = asked;
    /* Not the main view on top: holding TRK puts stock's track chooser there, and the page stays open over it.
     * Menus close the page through their keys. */
    if (open && !on_fx) open = 0, dirty = 1;
    if (open) {
        const unsigned int track = active_track();
        if (track != shown_track) {
            shown_track = (uint8_t)track;
            cursor = core_fx_choice[track];
            keep_in_view(cursor);
            reset_encoders();
            turned_ticks = 0;
            dirty = 1;
        }
        if (turned_ticks && !--turned_ticks) dirty = 1;
        if (refused_ticks && !--refused_ticks) dirty = 1;
    }
    if (dirty) {
        ctrl[0x20] = 1;
        dirty = 0;
    }
}

static void dot(void *bmp, int x, int y) { fw_fillrect(bmp, x, y, x, y, SET); }

/* Stock's knob, as its FX page draws one: a ring 17 pixels across and a pointer from the middle, 0 at seven o'clock
 * and 127 at five. */
static void knob(void *bmp, int cx, int cy, unsigned int value)
{
    /* the ring's half width on each row from the middle out, read from stock's frame: rows 0-2 at 8, 3-4 at 7, 5 at 6,
     * 6 at 5, 7 at 3 and 4, 8 a run from -2 to 2 */
    static const int8_t HALF[8] = { 8, 8, 8, 7, 7, 6, 5, 4 };
    /* sin of 0, 5, ... 90 degrees, times 256 */
    static const uint16_t SIN[19] = { 0, 22, 44, 66, 88, 108, 128, 147, 164, 181, 196, 210, 222, 232, 241, 247, 252, 255, 256 };
    for (int dy = 0; dy < 8; ++dy) {
        dot(bmp, cx - HALF[dy], cy + dy), dot(bmp, cx + HALF[dy], cy + dy);
        dot(bmp, cx - HALF[dy], cy - dy), dot(bmp, cx + HALF[dy], cy - dy);
    }
    dot(bmp, cx - 3, cy + 7), dot(bmp, cx + 3, cy + 7), dot(bmp, cx - 3, cy - 7), dot(bmp, cx + 3, cy - 7);
    fw_fillrect(bmp, cx - 2, cy + 8, cx + 2, cy + 8, SET);
    fw_fillrect(bmp, cx - 2, cy - 8, cx + 2, cy - 8, SET);
    int angle = -135 + (int)((value * 270u + 63u) / 127u);   /* degrees from straight up, clockwise */
    const int a = angle < 0 ? -angle : angle;
    const int sx = a <= 90 ? SIN[a / 5] : SIN[(180 - a) / 5];
    const int cy_ = a <= 90 ? SIN[(90 - a) / 5] : -(int)SIN[(a - 90) / 5];
    const int dx = angle < 0 ? -sx : sx;
    for (int s = 0; s <= 7; ++s)
        dot(bmp, cx + (dx * s + (dx < 0 ? -128 : 128)) / 256, cy + (cy_ * s + (cy_ < 0 ? -128 : 128)) / 256);
}

/* Stock's mark for a slot with no parameter: a dotted square. */
static void empty_slot(void *bmp, int cx, int cy)
{
    for (int k = -8; k <= 8; k += 2) {
        dot(bmp, cx + k, cy + 8), dot(bmp, cx + k, cy - 8);
        dot(bmp, cx + 8, cy + k), dot(bmp, cx - 8, cy + k);
    }
}

/* ev_draw: (bitmap, controller), y counted from the bottom. Stock's geometry, measured on its FX page: knob columns
 * centred at x 33, 59, 85 and 111 (here B, C and D's places, the list taking the left column and A's), rings centred
 * at y 42 and 15, labels in fw_font with their last row at y 27 and 0. */
void core_fx_setup_draw(void *bmp, const uint8_t *ctrl)
{
    (void)ctrl;
    const unsigned int track = active_track();
    if (!open) {
        /* the FX page of an insert track: a dotted rule between the insert's knobs and the two sends */
        if (on_fx && core_fx_insert[track] && main_view_on_top((const uint8_t *)fw_brain()))
            for (int y = 1; y <= 51; y += 2) dot(bmp, DIVIDER_X, y);
        return;
    }
    const unsigned int choice = core_fx_choice[track];
    const struct effect *e = &EFFECTS[choice];

    /* stock's header stays (the pattern in its box); the bar names the page, or the value a knob turns */
    fw_fillrect(bmp, 0, 0, 127, 53, CLEAR);
    fw_fillrect(bmp, 18, 54, 127, 63, CLEAR);
    if (refused_ticks)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 4 FX, 8 tracks");
    else if (turned_ticks && e->setup[turned].name)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s=%u", e->setup[turned].name, core_fx_setup[track][turned]);
    else
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "FX Setup");
    fw_fillrect(bmp, 18, 54, 127, 63, INVERT);

    /* the list: six rows of 8 */
    for (unsigned int r = 0; r < LIST_ROWS && top_row + r < EFFECT_COUNT; ++r) {
        const unsigned int i = top_row + r;
        const int y = 46 - 9 * (int)r;                 /* rows from 46 down to 1: an outline fits from 53 to 0 */
        /* the name's five rows are y + 1 to y + 5, its columns from 2 */
        fw_textf(bmp, fw_font_narrow, 2, y + 1, TEXT_LEFT, "%s", EFFECTS[i].name);
        if (i == choice) {                             /* the loaded effect: a solid bar, as the Octatrack's */
            fw_fillrect(bmp, 0, y, LIST_RIGHT, y + 6, INVERT);
        } else if (i == cursor) {                      /* the cursor elsewhere: an outline a pixel clear of the name */
            fw_fillrect(bmp, 0, y + 7, LIST_RIGHT, y + 7, SET);
            fw_fillrect(bmp, 0, y - 1, LIST_RIGHT, y - 1, SET);
            fw_fillrect(bmp, 0, y - 1, 0, y + 7, SET);
            fw_fillrect(bmp, LIST_RIGHT, y - 1, LIST_RIGHT, y + 7, SET);
        }
    }
    if (top_row) {                                     /* more above */
        dot(bmp, LIST_RIGHT + 3, 52);
        fw_fillrect(bmp, LIST_RIGHT + 2, 51, LIST_RIGHT + 4, 51, SET);
    }
    if (top_row + LIST_ROWS < EFFECT_COUNT) {          /* more below */
        fw_fillrect(bmp, LIST_RIGHT + 2, 1, LIST_RIGHT + 4, 1, SET);
        dot(bmp, LIST_RIGHT + 3, 0);
    }

    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        const int cx = 59 + 26 * (int)(i % 3u);
        const int cy = i < 3u ? 42 : 15;
        if (!e->setup[i].label) {
            empty_slot(bmp, cx, cy);
            continue;
        }
        knob(bmp, cx, cy, core_fx_setup[track][i]);
        if (turned_ticks && turned == i)
            fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%u", core_fx_setup[track][i]);
        else
            fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%s", e->setup[i].label);
    }
}
