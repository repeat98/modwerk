// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II effect pages (base/insert-fx-setup.c) on the host: the slot selector and a module effect's knobs on
// stock's send pages, the keys there (FUNC+FX and UP and DOWN stock's, the wrap at the ends on a fresh press only,
// the index kept in range, YES), the header left to stock's own messages, a send's effect list, FX Setup's refusals,
// the kit block (this format and the first) and the brake on a send. Stock's drawing routines, keys, view stack,
// parameter pages and their header, kit and link are stubbed. Run by test_dt2_link.py. Exit 0 and "ok" when
// every check holds; a failed check prints its line.
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stddef.h>
#include <string.h>

// Stock's parameter pages, laid out with the host's pointers: the pages object holds the group showing, a group its
// method table, its list of page ids, its index and its header object, which holds the message stock shows in the
// header and the ticks it still shows (the base's offsets are OS 1.17's, with four-byte pointers).
struct header { const char *text; int32_t left; };
struct group { void (*const *table)(void *, int32_t); void *spare; uint32_t *list, *end; uint32_t index; struct header *header; };
struct pages { void *spare[2]; struct group *showing; };
static struct pages *param_pages;
#define PARAM_PAGES_AT ((uintptr_t)&param_pages)
#define PAGES_GROUP offsetof(struct pages, showing)
#define GROUP_LIST offsetof(struct group, list)
#define GROUP_LIST_END offsetof(struct group, end)
#define GROUP_INDEX offsetof(struct group, index)
#define GROUP_HEADER offsetof(struct group, header)
#define HEADER_TEXT offsetof(struct header, text)
#define HEADER_TICKS offsetof(struct header, left)
#define NODE_PREV 0u
static const char track_view_vt[1];
#define TRACK_VIEW_VT ((uintptr_t)track_view_vt)
// Stock's parameter table, its rows of fifteen words with the host's pointers.
typedef uintptr_t param_word;
static param_word param_rows[275 * 15];
#define PARAM_ROWS param_rows

#include "../machines/digitakt-ii/elekloader/base/insert-fx-setup.c"

// ---- stock, stubbed ----------------------------------------------------------------------------------------------
const char fw_font[1], fw_font_narrow[1], fw_vt_main[1], fw_vt_func[1], fw_enc_param[1];
static uint8_t pattern_ui[0x40];
const void *volatile fw_pattern_ui = pattern_ui;
static unsigned int track_on;
unsigned int fw_track_at(const void *view) { (void)view; return track_on; }
static int held[64];
int fw_key_down(int code) { return code >= 0 && code < 64 ? held[code] : 0; }
void fw_enc_init(void *block) { (void)block; }
int fw_enc_list(void *block, void *event, const void *cfg) { (void)block; (void)cfg; return ((int32_t *)event)[4] * 256; }

// The view stack: brain + 0x40 is the controller, its +0x14 the list's end, its +0x18 the top node; a node holds the
// one under it and its object (NODE_PREV and +8 on the host).
static uint8_t brain[0x100];
static void *main_node[2], *hold_node[2];
static const void *const main_view[1] = { fw_vt_main };
static const void *const func_view[1] = { fw_vt_func };   // the views FUNC and TRK put on top while held
static const void *const trk_view[1] = { track_view_vt };
static const char menu_vt[1];
static const void *const menu_view[1] = { menu_vt };
uintptr_t fw_brain(void) { return (uintptr_t)brain; }
static void on_top(const void *object)                   // object alone on the stack, or over the main view
{
    main_node[0] = brain + BRAIN_CONTROLLER + 0x14, main_node[1] = (void *)main_view;
    hold_node[0] = main_node, hold_node[1] = (void *)object;
    *(void **)(brain + BRAIN_CONTROLLER + 0x18) = object == main_view ? (void *)main_node : (void *)hold_node;
}

// The parameter pages: the send group (pages 13-15) and SRC's (one page), the one showing as stock would set it.
static void set_index(void *group, int32_t index)
{
    struct group *g = group;
    const int32_t last = (int32_t)(g->end - g->list) - 1;
    g->index = (uint32_t)(index < 0 ? 0 : index > last ? last : index);
}
static void (*const group_table[1])(void *, int32_t) = { set_index };
// An arrow key on a send page as stock plays it once the base passes it on: the index one less (UP) or one more.
static int arrow(uint32_t k);
static uint32_t send_ids[3] = { 13, 14, 15 }, src_ids[1] = { 2 };
static struct header header_stub;
static struct group send_group_stub = { group_table, 0, send_ids, send_ids + 3, 0, &header_stub };
static struct group src_group = { group_table, 0, src_ids, src_ids + 1, 0, &header_stub };
// Stock puts up a message, as its setters do: the text into buffer `at`, the count at 120.
static char said[2][48];
static void stock_says(int at, const char *text)
{
    snprintf(said[at], sizeof said[at], "%s", text);
    header_stub.text = said[at], header_stub.left = 120;
}
static struct pages pages_stub = { { 0, 0 }, &src_group };
static void stock_shows(struct group *g, uint32_t index) { pages_stub.showing = g, g->index = index; }

struct text { const void *font; int x, y; char s[48]; };
static struct text texts[64];
static int text_count;
struct fill { int x0, y0, x1, y1, colour; };
static struct fill fills[256];
static int fill_count;
// The frame: 128 x 64 in OS 1.17's layout (two words a column, the lowest y the top bit), filled as stock fills.
static uint32_t frame_words[128 * 2];
static struct fw_bitmap frame = { 0, 128, 64, 2, frame_words };
static void put(int x, int y, int colour)
{
    if (x < 0 || x > 127 || y < 0 || y > 63) return;
    uint32_t *w = &frame_words[x * 2 + (y >> 5)], bit = UINT32_C(1) << (31 - (y & 31));
    *w = colour < 0 ? *w ^ bit : colour ? *w | bit : *w & ~bit;
}
void fw_fillrect(void *bmp, int x0, int y0, int x1, int y1, int colour)
{
    if (bmp == &frame)
        for (int x = x0; x <= x1; ++x) for (int y = y0; y <= y1; ++y) put(x, y, colour);
    if (fill_count < 256) fills[fill_count++] = (struct fill){ x0, y0, x1, y1, colour };
}
int fw_textf(void *bmp, const void *font, int x, int y, unsigned int flags, const char *fmt, ...)
{
    (void)flags;
    // Header text leaves a mark in the frame, as stock's glyphs would: a stroke over its seven rows at its x.
    if (bmp == &frame && font == FONT_HEADER) for (int r = 0; r < 7; ++r) put(x, y + r, SET);
    if (text_count < 64) {
        struct text *t = &texts[text_count++];
        va_list ap;
        va_start(ap, fmt);
        vsnprintf(t->s, sizeof t->s, fmt, ap);
        va_end(ap);
        t->font = font, t->x = x, t->y = y;
    }
    return 0;
}

static int kit_on;
#ifndef DT2_REAL_STORE                                   // dt2_perform_kit_host.c links the core's own store
int core_kit_on(void) { return kit_on; }
int core_kit_performing(void) { return 0; }
volatile uint32_t core_perform_changes;
int core_perform_load(const core_kitdata_t *data, uint8_t *block) { (void)data; (void)block; return 0; }
void core_perform_save(const core_kitdata_t *data, const uint8_t *block) { (void)data; (void)block; }
#endif
static unsigned int loaded_track = 99, loaded_number = 99;
void core_fx_load_main(unsigned int track, unsigned int number) { loaded_track = track, loaded_number = number; }
uint8_t core_fx_insert[16];
volatile uint32_t core_fx_asked_page, core_fx_asked;
uint32_t mw_dsp_wmax, mw_load_windows;
static int stopped;
int modwerk_machine_stopped(void) { return stopped; }
static int insert_showing;                      // insert-fx.c: row 67 carries an insert's value
int core_fx_insert_showing(void) { return insert_showing; }
// Stock's words on the rows that name a send, as OS 1.17's table holds them.
static const struct { uint16_t code; const char *name, *label; } STOCK_ROWS[] = {
    { 68, "Delay Send", "DEL" }, { 69, "Reverb Send", "REV" }, { 67, "Chorus Send", "CHR" },
    { 119, "Reverb Send", "REV" }, { 109, "Delay Send", "DEL" }, { 110, "Reverb Send", "REV" },
    { 120, "Delay Mix Vol.", "DEL" }, { 129, "Reverb Mix Vol.", "REV" }, { 111, "Chorus Mix Vol.", "CHR" },
    { 122, "Delay FX Routing", "DEL" }, { 131, "Reverb FX Routing", "REV" },
    { 142, "In Delay Send", "DEL" }, { 143, "In Delay Send L", "LDEL" }, { 144, "In Delay Send R", "RDEL" },
    { 145, "In Reverb Send", "REV" }, { 146, "In Reverb Send L", "LREV" }, { 147, "In Reverb Send R", "RREV" },
    { 139, "In Chorus Send", "CHR" }, { 140, "In Chorus Send L", "LCHR" }, { 141, "In Chorus Send R", "RCHR" },
};
#define STOCK_ROW_COUNT (sizeof STOCK_ROWS / sizeof STOCK_ROWS[0])
static const char *row_name(unsigned int code) { return (const char *)param_rows[code * 15 + 10]; }
static const char *row_label(unsigned int code) { return (const char *)param_rows[code * 15 + 12]; }
// Every row of send s holds stock's own words (the same pointers), or the other sends' rows do.
static int send_rows_stock(int s, int others)
{
    static const int8_t SEND_OF[STOCK_ROW_COUNT] = { 0, 1, 2, 1, 0, 1, 0, 1, 2, 0, 1, 0, 0, 0, 1, 1, 1, 2, 2, 2 };
    for (unsigned int k = 0; k < STOCK_ROW_COUNT; ++k)
        if ((SEND_OF[k] == s) != others && (row_name(STOCK_ROWS[k].code) != STOCK_ROWS[k].name ||
                                            row_label(STOCK_ROWS[k].code) != STOCK_ROWS[k].label)) return 0;
    return 1;
}
static int row_is(unsigned int code, const char *name, const char *label)
{
    return !strcmp(row_name(code), name) && !strcmp(row_label(code), label);
}

// ---- the effects -------------------------------------------------------------------------------------------------
static const char *const MODES[] = { "LO", "MID", "HI", 0 };
#define V(name, label, kind, initial) { name, label, kind, initial, { 0 }, 0 }
static const struct dt2_fx ALPHA = {
    DT2_FX_MAGIC, { 'A', 'A', 'A', 'A' }, "ALPHA",
    { V("Rate", "RATE", DT2_FX_PLAIN, 40), V("Mix", "MIX", DT2_FX_PLAIN, 100), { 0 }, { 0 }, { 0 }, V("Tone", "TONE", DT2_FX_BIPOLAR, 64) },
    { { "Mode", "MODE", DT2_FX_STEPPED, 0, { 0 }, MODES }, V("Size", "SIZE", DT2_FX_PLAIN, 99), { 0 }, { 0 }, { 0 }, { 0 } },
    1000u, 500u, 0u,
};
static const struct dt2_fx BETA = {
    DT2_FX_MAGIC, { 'B', 'B', 'B', 'B' }, "BETA",
    { V("Drive", "DRV", DT2_FX_PLAIN, 10), { 0 }, { 0 }, { 0 }, { 0 }, { 0 } },
    { V("Bias", "BIAS", DT2_FX_PLAIN, 5), { 0 }, { 0 }, { 0 }, { 0 }, { 0 } },
    800u, 300u, 0u,
};
static const struct dt2_fx CHORUS = {
    DT2_FX_MAGIC, { 'C', 'H', 'O', 'R' }, "CHORUS",
    { V("Depth", "DEP", DT2_FX_PLAIN, 64), { 0 }, { 0 }, { 0 }, { 0 }, { 0 } },
    { { 0 }, { 0 }, { 0 }, { 0 }, { 0 }, { 0 } },
    900u, 900u, DT2_FX_SEND_ONLY,
};
static const struct dt2_fx DELTA = { DT2_FX_MAGIC, { 'D', 'D', 'D', 'D' }, "DELTA", { { 0 } }, { { 0 } }, 100u, 100u, 0u };
static const struct dt2_fx ECHO = { DT2_FX_MAGIC, { 'E', 'E', 'E', 'E' }, "ECHO", { { 0 } }, { { 0 } }, 100u, 100u, 0u };
static const struct dt2_fx BIG = { DT2_FX_MAGIC, { 'G', 'G', 'G', 'G' }, "BIG", { { 0 } }, { { 0 } }, 300000u, 300000u, 0u };
enum { E_ALPHA = 1, E_BETA, E_CHORUS, E_DELTA, E_ECHO, E_BIG };
const struct dt2_fx *const core_fx[DT2_FX_COUNT] = { &ALPHA, &BETA, &CHORUS, &DELTA, &ECHO, &BIG };

// ---- driving -----------------------------------------------------------------------------------------------------
static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

static uint8_t ctrl[0x40];
static int key(uint32_t k, uint32_t flags)
{
    uint32_t event[5] = { 0, 0, 0, k, flags };
    return core_fx_setup_key(brain, event);
}
static int press(uint32_t k) { return key(k, FXK_PRESS); }
static int let_go(uint32_t k) { return key(k, FXK_RELEASE); }
static int tap(uint32_t k) { const int took = press(k); return let_go(k) == took ? took : -1; }   // -1: release not as the press
static int func_fx(void)
{
    held[FXK_FUNC] = 1;
    const int took = key(FXK_FX, FXK_PRESS | FXK_WITH_FUNC), released = let_go(FXK_FX);
    held[FXK_FUNC] = 0;
    return took && released ? 1 : !took && !released ? 0 : -1;
}
static int arrow(uint32_t k)
{
    const int took = tap(k);
    if (!took) set_index(&send_group_stub, (int32_t)send_group_stub.index + (k == FXK_UP ? -1 : 1));
    return took;
}
// A press stock's key scan repeats while the arrow is held (flag 8; no release between), and stock's step.
static int held_arrow(uint32_t k)
{
    const int took = key(k, FXK_PRESS | FXK_REPEAT);
    if (!took) set_index(&send_group_stub, (int32_t)send_group_stub.index + (k == FXK_UP ? -1 : 1));
    return took;
}
static int turn(int32_t encoder, int32_t detents)
{
    int32_t event[5] = { 0, 0, 0, encoder, detents };
    return core_fx_setup_enc(brain, event);
}
static void tick(int n) { while (n-- > 0) core_fx_setup_tick(ctrl); }
// Stock's composed frame before the base draws: its header the page title's solid bar down to this line (54 in place,
// higher while it slides in), or 0 for none (the pattern's name).
static int stock_title = 54;
static void draw(void)
{
    memset(frame_words, 0, sizeof frame_words);
    if (stock_title) for (int x = 18; x <= 127; ++x) for (int y = stock_title; y <= 63; ++y) put(x, y, SET);
    text_count = 0, fill_count = 0;
    core_fx_setup_draw(&frame, ctrl);
}
static const char *header_at(int y)            // the last text drawn in the header at y
{
    for (int i = text_count - 1; i >= 0; --i) if (texts[i].y == y && texts[i].font == FONT_HEADER) return texts[i].s;
    return "";
}
static const char *header(void) { return header_at(56); }
static int header_drawn(void)                   // the base drew anything in the header: text or a fill there
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == FONT_HEADER) return 1;
    for (int i = 0; i < fill_count; ++i) if (fills[i].x0 == 18 && fills[i].y1 == 63) return 1;
    return 0;
}
static const char *row(int r)                   // a list's row r from the top, "" for none
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == fw_font_narrow && texts[i].y == 47 - 9 * r) return texts[i].s;
    return "";
}
static const char *selector(int k)              // the selector's row k (Delay, Reverb, Chorus), "" for none
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == fw_font_narrow && texts[i].y == SELECTOR_Y[k]) return texts[i].s;
    return "";
}
static int inverted(void)                       // the selector's inverted row, -1 for none
{
    for (int i = 0; i < fill_count; ++i)
        if (fills[i].colour == INVERT && fills[i].x0 == 1 && fills[i].x1 == BOX_RIGHT - 1)
            for (int k = 0; k < SENDS; ++k) if (fills[i].y0 == SELECTOR_Y[k] - 1 && fills[i].y1 == SELECTOR_Y[k] + 5) return k;
    return -1;
}
static int label_count(const char *label)       // knob labels drawn with this text
{
    int n = 0;
    for (int i = 0; i < text_count; ++i) n += texts[i].font == fw_font && !strcmp(texts[i].s, label);
    return n;
}
static int label_x(const char *label)           // the centre of a knob label, -1 for none
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == fw_font && !strcmp(texts[i].s, label)) return texts[i].x;
    return -1;
}
static int label_y(const char *label)
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == fw_font && !strcmp(texts[i].s, label)) return texts[i].y;
    return -1;
}

int main(void)
{
    param_pages = &pages_stub;
    for (unsigned int k = 0; k < STOCK_ROW_COUNT; ++k) {
        param_rows[STOCK_ROWS[k].code * 15 + 10] = (param_word)STOCK_ROWS[k].name;
        param_rows[STOCK_ROWS[k].code * 15 + 12] = (param_word)STOCK_ROWS[k].label;
    }
    on_top(main_view);
    tick(1);                                    // kit 0, blank: no insert and stock's sends everywhere
    CHECK(live_kit == 0 && !core_fx_send[0] && !core_fx_send[1] && !core_fx_send[2]);
    CHECK(send_rows_stock(0, 0) && send_rows_stock(1, 0) && send_rows_stock(2, 0));   // stock's own words

    // The names in stock's readout style: a word of letters a capital and small letters, a word with a digit as is.
    static const char *const NAMED[][2] = { { "FLANGER", "Flanger" }, { "AIR CHORUS", "Air Chorus" }, { "LOFI2", "LOFI2" },
                                           { "VCA160", "VCA160" }, { "TUNED COMB", "Tuned Comb" }, { "FET76", "FET76" } };
    for (unsigned int k = 0; k < sizeof NAMED / sizeof NAMED[0]; ++k) {
        char out[12];
        readout_name(out, sizeof out, NAMED[k][0]);
        CHECK(!strcmp(out, NAMED[k][1]));
    }
    // Every name leaves room for stock's Name=value readout (23 characters, values to 127): a form that would not
    // fit drops its In, then takes the tag. In Air Chorus Send L=127 would be 24 (stock cut it to ...L=12).
    {
        static const struct dt2_fx LONG10 = { DT2_FX_MAGIC, { 'A', 'I', 'R', 'C' }, "AIR CHORUS", { { 0 } }, { { 0 } }, 1u, 1u, 0u };
        static const struct dt2_fx LONG11 = { DT2_FX_MAGIC, { 'L', 'O', 'N', 'G' }, "ELEVENWORDS", { { 0 } }, { { 0 } }, 1u, 1u, 0u };
        make_names(0, &LONG10);
        CHECK(!strcmp(send_names[0][NAME_SEND], "Air Chorus Send") && !strcmp(send_names[0][NAME_IN], "In Air Chorus Send"));
        CHECK(!strcmp(send_names[0][NAME_IN_L], "Air Chorus Send L") && !strcmp(send_names[0][NAME_IN_R], "Air Chorus Send R"));
        CHECK(!strcmp(send_names[0][NAME_MIX], "Air Chorus Mix Vol.") && !strcmp(send_names[0][NAME_ROUTING], "AIRC FX Routing"));
        make_names(0, &LONG11);
        CHECK(!strcmp(send_names[0][NAME_IN], "In Elevenwords Send") && !strcmp(send_names[0][NAME_IN_L], "Elevenwords Send L"));
        CHECK(!strcmp(send_names[0][NAME_MIX], "LONG Mix Vol."));
        for (unsigned int s = 0; s < 2; ++s) {
            make_names(0, s ? &LONG11 : &LONG10);
            for (unsigned int f = 0; f < NAME_FORMS; ++f) CHECK(strlen(send_names[0][f]) + strlen("=127") <= 23u);
        }
        memset(send_names, 0, sizeof send_names);
    }
    // AUDIO ROUTING's SEND FX buttons: stock's own words while every send runs stock's effect.
    {
        static const char DL[] = "DL", RV[] = "RV", CH[] = "CH";
        CHECK(core_fx_routing_word(0, DL) == DL && core_fx_routing_word(1, RV) == RV && core_fx_routing_word(2, CH) == CH);
    }

    // Not on a send page (SRC's group): nothing drawn, YES and the arrows stock's.
    draw();
    CHECK(text_count == 0 && fill_count == 0);
    CHECK(tap(FXK_YES) == 0 && tap(FXK_UP) == 0 && !open);

    // FUNC+FX stays stock's: it opens the Delay page, and again it cycles; the base takes none of it.
    CHECK(func_fx() == 0 && !open);
    stock_shows(&send_group_stub, 0);
    draw();
    CHECK(!strcmp(selector(0), "DEL") && !strcmp(selector(1), "REV") && !strcmp(selector(2), "CHO") && inverted() == 0);
    CHECK(!strcmp(header(), "") && label_count("RATE") == 0);   // stock's page otherwise: no header, no knobs drawn
    CHECK(func_fx() == 0 && !open);
    send_group_stub.index = 1;                  // stock: Reverb (2/3)
    draw();
    CHECK(inverted() == 1);
    CHECK(func_fx() == 0);
    send_group_stub.index = 2;                  // Chorus (3/3)
    draw();
    CHECK(inverted() == 2);

    // UP and DOWN go on to stock, which steps the index through the group's method; on Chorus DOWN and on Delay UP,
    // where stock's stop, the base first sets the index one past the far end, so stock's step wraps round.
    CHECK(arrow(FXK_DOWN) == 0 && send_group_stub.index == 0);
    draw();
    CHECK(inverted() == 0);
    CHECK(arrow(FXK_DOWN) == 0 && send_group_stub.index == 1);
    CHECK(arrow(FXK_UP) == 0 && send_group_stub.index == 0);
    CHECK(arrow(FXK_UP) == 0 && send_group_stub.index == 2);
    CHECK(arrow(FXK_UP) == 0 && arrow(FXK_UP) == 0 && send_group_stub.index == 0);
    // With FUNC held they stay stock's alone.
    held[FXK_FUNC] = 1;
    CHECK(key(FXK_UP, FXK_PRESS | FXK_WITH_FUNC) == 0 && let_go(FXK_UP) == 0 && send_group_stub.index == 0);
    held[FXK_FUNC] = 0;
    // Held, an arrow's repeats go on to stock untouched, which stops at the end: only a fresh press wraps. Held UP
    // from Chorus, as on the stock OS: Reverb, then Delay, and there it stays.
    send_group_stub.index = 2;
    CHECK(arrow(FXK_UP) == 0 && send_group_stub.index == 1);
    for (int k = 0; k < 6; ++k) CHECK(held_arrow(FXK_UP) == 0 && send_group_stub.index == 0);
    CHECK(let_go(FXK_UP) == 0 && send_group_stub.index == 0);
    CHECK(arrow(FXK_UP) == 0 && send_group_stub.index == 2);     // a fresh press on Delay wraps
    for (int k = 0; k < 6; ++k) CHECK(held_arrow(FXK_DOWN) == 0 && send_group_stub.index == 2);
    CHECK(arrow(FXK_DOWN) == 0 && send_group_stub.index == 0);
    // The index stays within the three pages after every tick. A wrap stock did not step goes back to the page it
    // still shows; any other index out of range to the nearer end, also once another group shows.
    CHECK(tap(FXK_UP) == 0 && send_group_stub.index == SENDS);   // stock skipped its step
    tick(1);
    CHECK(send_group_stub.index == 0);
    send_group_stub.index = 2;
    CHECK(tap(FXK_DOWN) == 0 && send_group_stub.index == UINT32_MAX);
    tick(1);
    CHECK(send_group_stub.index == 2);
    send_group_stub.index = SENDS;
    tick(1);
    CHECK(send_group_stub.index == 2);
    send_group_stub.index = UINT32_MAX - 3;
    tick(1);
    CHECK(send_group_stub.index == 0);
    CHECK(tap(FXK_UP) == 0 && send_group_stub.index == SENDS);
    stock_shows(&src_group, 0);                 // another group shows before the tick
    tick(1);
    CHECK(send_group_stub.index == 0 && src_group.index == 0);
    stock_shows(&send_group_stub, 0);
    tick(1);

    // YES on a send page: that send's effect list, the cursor on its effect, the first entry named after stock's.
    for (unsigned int s = 0; s < SENDS; ++s) {
        static const char *const FIRST[SENDS] = { "DELAY", "REVERB", "CHORUS" };
        static const char *const TITLE[SENDS] = { "Delay Setup (1/3)", "Reverb Setup (2/3)", "Chorus Setup (3/3)" };
        send_group_stub.index = s;
        CHECK(tap(FXK_YES) == 1 && open && sends && slot == s && cursor == 0);
        draw();
        CHECK(!strcmp(header(), TITLE[s]) && !strcmp(row(0), FIRST[s]) && !strcmp(row(1), "ALPHA") && !strcmp(row(5), "ECHO"));
        CHECK(tap(FXK_NO) == 1 && !open && core_fx_send[s] == 0);   // NO: back, nothing loaded
    }
    // YES held: its repeats on a send page or in the list load nothing and leave the list open.
    send_group_stub.index = 0;
    CHECK(press(FXK_YES) == 1 && open && sends && cursor == 0);
    CHECK(key(FXK_YES, FXK_PRESS | FXK_REPEAT) == 1 && open && sends && core_fx_send[0] == 0);
    CHECK(let_go(FXK_YES) == 1);
    CHECK(tap(FXK_DOWN) == 1 && cursor == 1 && key(FXK_YES, FXK_PRESS | FXK_REPEAT) == 1 && open && core_fx_send[0] == 0);
    CHECK(tap(FXK_NO) == 1 && !open);
    // Never STOCK: not in a send's list (nor the selector and a track's list, below).
    send_group_stub.index = 1;
    CHECK(tap(FXK_YES) == 1 && cursor == 0);
    draw();
    for (int i = 0; i < text_count; ++i) CHECK(!strstr(texts[i].s, "STOCK") && !strstr(texts[i].s, "Stock"));

    // YES on ALPHA loads it with its initial values (MIX pinned fully wet) and goes back to the Reverb page.
    CHECK(tap(FXK_DOWN) == 1 && cursor == 1);
    CHECK(tap(FXK_YES) == 1 && !open && core_fx_send[1] == E_ALPHA);
    CHECK(core_fx_send_values[1][0] == 40 && core_fx_send_values[1][1] == 127 && core_fx_send_values[1][5] == 64);
    CHECK(core_fx_send_values[1][6] == 21 && core_fx_send_values[1][7] == 99);   // MODE at its first zone's middle
    // Wherever stock names the reverb send, the rows now name ALPHA, from the next tick: the FX page's REV, the Delay
    // page's and the Chorus page's routing, the FX Mixer's return, the hidden FX routing and the External Mixer's
    // sends with their L and R halves. The delay's and the chorus's rows keep stock's words.
    tick(1);
    CHECK(row_is(69, "Alpha Send", "AAAA") && row_is(119, "Alpha Send", "AAAA") && row_is(110, "Alpha Send", "AAAA"));
    CHECK(row_is(129, "Alpha Mix Vol.", "AAAA") && row_is(131, "Alpha FX Routing", "AAAA"));
    CHECK(row_is(145, "In Alpha Send", "AAAA") && row_is(146, "In Alpha Send L", "LAAA") && row_is(147, "In Alpha Send R", "RAAA"));
    CHECK(send_rows_stock(1, 1));
    {
        static const char DL[] = "DL", RV[] = "RV", CH[] = "CH";   // the routing buttons: AAA for RV, as many as fit
        CHECK(core_fx_routing_word(0, DL) == DL && !strcmp(core_fx_routing_word(1, RV), "AAA") && core_fx_routing_word(2, CH) == CH);
    }
    draw();
    CHECK(!strcmp(selector(0), "DEL") && !strcmp(selector(1), "AAAA") && !strcmp(selector(2), "CHO") && inverted() == 1);
    CHECK(!header_drawn());                     // stock's message is not this page's title: the header is stock's
    stock_says(0, "Reverb (2/3)");              // stock names the page (as it does when the page opens)
    draw();
    CHECK(!strcmp(header(), "ALPHA (2/3)"));
    stock_says(0, "Delay (1/3)");               // another page's title is not this page's
    draw();
    CHECK(!header_drawn());
    stock_says(0, "Reverb (2/3)");
    draw();
    CHECK(!strcmp(header(), "ALPHA (2/3)"));
    // Once stock shows the pattern's name in place of the title, the header is stock's.
    stock_title = 0;
    draw();
    CHECK(!strcmp(header(), "") && label_count("RATE") == 1 && inverted() == 1);
    // While stock's title slides in, the base's slides with it from the first frame, as stock's text does: drawn in
    // place, then moved up with the bar, its rows past the top cut off, and stock's rows under the bar kept.
    stock_title = 54;
    draw();                                     // in place: the stroke on rows 56-62, inverted in the bar
    CHECK(!strcmp(header(), "ALPHA (2/3)") && pixel(&frame, 19, 55) && !pixel(&frame, 19, 56) && !pixel(&frame, 19, 62));
    CHECK(pixel(&frame, 19, 63) && pixel(&frame, 20, 56) && pixel(&frame, 18, 54));
    stock_title = 60;
    memset(frame_words, 0, sizeof frame_words);
    for (int x = 18; x <= 127; ++x) for (int y = 60; y <= 63; ++y) put(x, y, SET);
    put(30, 57, SET);                           // stock's pattern name under the bar, sliding out
    put(127, 60, CLEAR);                        // and a rounded corner of stock's bar: its last column stays stock's
    text_count = 0, fill_count = 0;
    core_fx_setup_draw(&frame, ctrl);
    CHECK(!strcmp(header(), "ALPHA (2/3)"));    // the stroke moved up 6: rows 62 and 63 show, cut off above
    CHECK(!pixel(&frame, 19, 62) && !pixel(&frame, 19, 63) && pixel(&frame, 19, 61) && pixel(&frame, 19, 60));
    CHECK(pixel(&frame, 20, 63) && pixel(&frame, 30, 57) && !pixel(&frame, 19, 59) && !pixel(&frame, 19, 56));
    CHECK(!pixel(&frame, 127, 60) && pixel(&frame, 127, 61));
    stock_title = 63;
    draw();                                     // only the bar's top line shows: no text yet
    CHECK(pixel(&frame, 19, 63) && !pixel(&frame, 19, 62));
    stock_title = 54;
    // Its main values in stock's places: RATE on A, MIX (main 2) an empty slot, TONE (main 6) on G.
    CHECK(label_x("RATE") == 33 && label_y("RATE") == 27 && label_x("TONE") == 85 && label_y("TONE") == 0);
    CHECK(label_count("MIX") == 0);
    // A turns RATE, B (MIX) and D (a stock reverb value) take the turn and change nothing; H, LEVEL (VOL) stock's.
    CHECK(turn(1, 5) == 1 && core_fx_send_values[1][0] == 45);
    CHECK(turn(2, 5) == 1 && core_fx_send_values[1][1] == 127);
    CHECK(turn(4, 5) == 1);
    draw();
    CHECK(!strcmp(header(), "Rate=45"));
    stock_title = 0;
    draw();
    CHECK(!strcmp(header(), "Rate=45"));       // over the pattern's name too, as stock shows a turned value
    CHECK(pixel(&frame, 127, 54) && pixel(&frame, 18, 63));   // in a whole bar of the base's own
    stock_title = 54;
    tick(TURN_TICKS + 1);
    draw();
    CHECK(!strcmp(header(), "ALPHA (2/3)"));
    // VOL (LEVEL) and the routings are stock's, and so is the Name=value stock shows for them: the base draws nothing
    // in the header for exactly as long as stock counts its message, then stock's pattern name, and the bar sliding.
    CHECK(turn(FXK_LEVEL, 3) == 0 && turn(8, 3) == 0);
    stock_says(1, "Mix Volume=67");
    for (int t = 120; t >= 0; --t) {
        header_stub.left = t;
        tick(1);
        draw();
        CHECK(!header_drawn() && label_count("RATE") == 1);
    }
    stock_title = 57;                           // its bar sliding out
    draw();
    CHECK(!header_drawn());
    stock_title = 0;
    draw();
    CHECK(!header_drawn());
    stock_title = 54;
    // A value turned here shows until stock puts up a message of its own: another text, the same buffer with new
    // words, or the same words again (the count started over); each ends the base's at once.
    CHECK(turn(1, 1) == 1);
    draw();
    CHECK(!strcmp(header(), "Rate=46"));
    stock_says(1, "Mix Volume=68");             // same buffer, new words
    draw();
    CHECK(!header_drawn() && !turned_ticks);
    header_stub.left = 90;
    tick(1);
    CHECK(turn(1, 1) == 1);
    tick(1);
    draw();
    CHECK(!strcmp(header(), "Rate=47"));
    stock_says(1, "Mix Volume=68");             // the same words again
    tick(1);
    draw();
    CHECK(!header_drawn() && !turned_ticks);
    CHECK(turn(1, 1) == 1);
    stock_says(0, "Func+Press to enable");      // any other message of stock's
    draw();
    CHECK(!header_drawn());
    CHECK(turn(1, -3) == 1 && core_fx_send_values[1][0] == 45);
    stock_says(0, "Reverb (2/3)");              // the page's title does not end it
    tick(1);
    draw();
    CHECK(!strcmp(header(), "Rate=45"));
    tick(TURN_TICKS + 1);
    draw();
    CHECK(!strcmp(header(), "ALPHA (2/3)"));
    // The kit's block holds it at once: this format's mark, the tag, the reverb's nibble.
    CHECK(kit_blocks[0][0] == KIT_MARK && !memcmp(kit_blocks[0] + KIT_TAGS, "AAAA", 4));
    CHECK(nibble(kit_blocks[0] + KIT_CHOICES, TRACKS + 1) == 1 && nibble(kit_blocks[0] + KIT_CHOICES, TRACKS) == 0);
    // Another send's page with stock's effect is stock's again; the Delay's knobs are stock's.
    send_group_stub.index = 0;
    draw();
    CHECK(inverted() == 0 && !strcmp(header(), "") && label_count("RATE") == 0);
    CHECK(turn(1, 5) == 0 && core_fx_send_values[0][0] == 0);

    // YES again on Reverb: the list on ALPHA, the knobs its setup values (MODE a choice, two detents from the end of its
    // short list to the next); NO goes back without loading anything.
    send_group_stub.index = 1;
    CHECK(tap(FXK_YES) == 1 && sends && cursor == E_ALPHA);
    CHECK(turn(2, 1) == 1 && core_fx_send_values[1][6] * 3 / 128 == 0);
    CHECK(turn(2, 1) == 1 && core_fx_send_values[1][6] * 3 / 128 == 1);
    CHECK(turn(2, 1) == 1 && core_fx_send_values[1][6] == 64);
    CHECK(turn(3, -9) == 1 && core_fx_send_values[1][7] == 90);
    CHECK(tap(FXK_DOWN) == 1 && cursor == E_BETA);
    CHECK(turn(FXK_LEVEL, -1) == 1 && cursor == E_ALPHA && turn(FXK_LEVEL, 1) == 1 && cursor == E_BETA);
    CHECK(tap(FXK_NO) == 1 && !open && core_fx_send[1] == E_ALPHA);

    // On the Chorus page an effect's sixth value goes on D: G and H are stock's routings (DEL, REV).
    send_group_stub.index = 2;
    CHECK(tap(FXK_YES) == 1 && slot == 2);
    // While an insert track shows its page, row 67 is the insert's value (G there): a change leaves it, and insert-fx.c
    // asks for the chorus send's words when it gives the row back.
    insert_showing = 1;
    param_rows[67 * 15 + 10] = (param_word)"Test Depth", param_rows[67 * 15 + 12] = (param_word)"TDEP";
    CHECK(tap(FXK_DOWN) == 1 && tap(FXK_YES) == 1 && core_fx_send[2] == E_ALPHA);
    tick(1);
    CHECK(row_is(67, "Test Depth", "TDEP") && row_is(111, "Alpha Mix Vol.", "AAAA") && row_is(139, "In Alpha Send", "AAAA"));
    CHECK(row_is(140, "In Alpha Send L", "LAAA") && row_is(141, "In Alpha Send R", "RAAA"));
    {
        param_word name = 0, label = 0;
        core_fx_send_row_words(67, &name, &label);
        CHECK(!strcmp((const char *)name, "Alpha Send") && !strcmp((const char *)label, "AAAA"));
        param_rows[67 * 15 + 10] = name, param_rows[67 * 15 + 12] = label;
    }
    insert_showing = 0;
    CHECK(send_rows_stock(0, 0) && row_is(69, "Alpha Send", "AAAA"));   // the delay's stock, the reverb's still ALPHA
    stock_says(0, "Chorus (3/3)");
    draw();
    CHECK(label_x("TONE") == 111 && label_y("TONE") == 27 && !strcmp(header(), "ALPHA (3/3)"));
    CHECK(turn(4, -4) == 1 && core_fx_send_values[2][5] == 60);
    CHECK(turn(7, 1) == 0 && turn(8, 1) == 0);
    // Back on stock's effect: YES on the first entry, CHORUS; the page is stock's again.
    CHECK(tap(FXK_YES) == 1 && cursor == E_ALPHA && tap(FXK_UP) == 1 && tap(FXK_YES) == 1 && !open && core_fx_send[2] == 0);
    draw();
    CHECK(!strcmp(selector(2), "CHO") && !strcmp(header(), "") && label_count("TONE") == 0);
    tick(1);
    CHECK(send_rows_stock(2, 0));               // the chorus's rows: stock's own words again
    {
        param_word name = 0, label = 0;
        core_fx_send_row_words(67, &name, &label);
        CHECK(name == (param_word)STOCK_ROWS[2].name && label == (param_word)STOCK_ROWS[2].label);
    }

    // A send-only effect: on one send at a time, never on a track.
    send_group_stub.index = 0;
    CHECK(tap(FXK_YES) == 1 && slot == 0);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(cursor == E_CHORUS && tap(FXK_YES) == 1 && core_fx_send[0] == E_CHORUS && !open);
    send_group_stub.index = 2;
    CHECK(tap(FXK_YES) == 1);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(tap(FXK_YES) == 1 && core_fx_send[2] == 0 && open && sends);
    draw();
    CHECK(!strcmp(header(), "On another send"));
    // The sound chip's line: a pick past it is refused and named.
    recent[0] = BLOCK / 100u * 90u;
    for (int k = E_CHORUS; k < E_BIG; ++k) tap(FXK_DOWN);
    CHECK(cursor == E_BIG && tap(FXK_YES) == 1 && core_fx_send[2] == 0 && refusal == 1 && open);
    draw();
    CHECK(!strncmp(header(), "DSP FULL +", 10));
    recent[0] = 0;

    // The list keeps the FX page's own keys (PLAY, TRK, the trigs); FUNC+FX, FX or a page key closes it and goes on to
    // stock; a menu on top closes it.
    CHECK(tap(FXK_PLAY) == 0 && tap(TRIG_1 + 2) == 0 && open);
    CHECK(func_fx() == 0 && !open);
    CHECK(tap(FXK_YES) == 1 && open && tap(FXK_FX) == 0 && !open);
    CHECK(tap(FXK_YES) == 1 && open && tap(2) == 0 && !open);
    CHECK(tap(FXK_YES) == 1 && open);
    on_top(menu_view);
    tick(1);
    CHECK(!open);
    draw();
    CHECK(text_count == 0 && fill_count == 0);   // a menu over the send page: nothing drawn
    // FUNC or TRK held: the view each puts on top leaves the page in sight, the selector and a list stay.
    on_top(func_view);
    draw();
    CHECK(inverted() == 2);
    on_top(trk_view);
    draw();
    CHECK(inverted() == 2);
    on_top(main_view);
    CHECK(tap(FXK_YES) == 1 && open);
    on_top(func_view);
    tick(1);
    CHECK(open);
    on_top(menu_view);
    tick(1);
    CHECK(!open);
    on_top(main_view);
    // Delay back on stock's effect for the kit's checks below.
    send_group_stub.index = 0;
    CHECK(tap(FXK_YES) == 1 && cursor == E_CHORUS);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_UP);
    CHECK(tap(FXK_YES) == 1 && !open && core_fx_send[0] == 0);
    // Releases of taken keys are taken, of others not.
    CHECK(press(FXK_YES) == 1 && open && let_go(FXK_YES) == 1 && let_go(FXK_YES) == 0);
    CHECK(tap(FXK_NO) == 1 && !open);

    // FX Setup: its first entry names a track's own effects; FUNC+FX goes on to stock's send pages; a send-only
    // effect is refused on a track.
    stock_shows(&src_group, 0);
    on_fx = 1;
    CHECK(tap(FXK_FX) == 0);                    // stock's FX page
    tick(10);
    CHECK(key(FXK_FX, FXK_PRESS | FXK_DOUBLE) == 1 && open && !sends);
    CHECK(let_go(FXK_FX) == 1);
    tick(1);
    draw();
    CHECK(!strcmp(header(), "FX Setup") && !strcmp(row(0), "BR OD SRR"));
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(tap(FXK_YES) == 1 && core_fx_choice[0] == 0);
    draw();
    CHECK(!strcmp(header(), "Send effect only"));
    CHECK(func_fx() == 0 && !open);

    // The kit: the reverb's ALPHA with its turned values comes back after another kit, which has its own (none).
    const uint8_t reverb[12] = { 45, 127, 0, 0, 0, 64, 64, 90, 0, 0, 0, 0 };
    CHECK(!memcmp(core_fx_send_values[1], reverb, 12));
    kit_on = 1;
    tick(1);
    CHECK(core_fx_send[1] == 0 && core_fx_send_values[1][0] == 0);
    CHECK(send_rows_stock(1, 0));               // another kit: its sends' words, stock's
    kit_on = 0;
    tick(1);
    CHECK(core_fx_send[1] == E_ALPHA && !memcmp(core_fx_send_values[1], reverb, 12) && !core_fx_send[0] && !core_fx_send[2]);
    CHECK(row_is(69, "Alpha Send", "AAAA"));
    // A project load replaces the block (changed): the tick unpacks it again.
    core_fx_send[1] = 0;
    kit_changed(0, 1);
    tick(1);
    CHECK(core_fx_send[1] == E_ALPHA);

    // Room: eight records, a send's effect two; the reverb's ALPHA and six tracks fill it, a seventh is refused.
    for (unsigned int t = 0; t < 6; ++t) {
        choose(t, t % 2 ? E_BETA : E_ALPHA);
        CHECK(core_fx_choice[t] == (t % 2 ? E_BETA : E_ALPHA) && loaded_track == t);
        core_fx_setup[t][0] = (uint8_t)(100 + t), core_fx_setup[t][5] = (uint8_t)(7 * t);
    }
    save();
    choose(6, E_BETA);
    CHECK(core_fx_choice[6] == 0 && refusal == 7 && refused_ticks);
    open = 1, sends = 0;
    draw();
    CHECK(!strcmp(header(), "Max 8 FX slots"));   // two effects only: the slots are what ran out
    open = 0, refused_ticks = 0;
    // A send's pick past the room is refused the same way.
    for (int k = 0; k < 1; ++k) {
        refused_ticks = 0;
        CHECK(!choose_send(0, E_BETA) && core_fx_send[0] == 0 && refusal == 7 && refused_ticks);
    }
    // Four different effects, no fifth: a kit's tags.
    choose(5, 0);
    choose(4, 0);
    CHECK(core_fx_choice[4] == 0 && core_fx_choice[5] == 0);
    choose(4, E_DELTA);
    choose(5, E_ECHO);
    CHECK(core_fx_choice[4] == E_DELTA && core_fx_choice[5] == E_ECHO);
    choose(6, E_BIG);
    CHECK(core_fx_choice[6] == 0 && refusal == 0);
    open = 1, sends = 0;
    draw();
    CHECK(!strcmp(header(), "Max 4 FX, 8 slots"));   // a fifth effect and a ninth slot: both ran out
    // Two slots free: only the fifth effect is one too many, on a track and on a send.
    choose(2, 0);
    choose(3, 0);
    choose(6, E_BIG);
    CHECK(core_fx_choice[6] == 0 && refusal == 6);
    draw();
    CHECK(!strcmp(header(), "Max 4 FX types"));
    CHECK(!choose_send(0, E_BIG) && core_fx_send[0] == 0 && refusal == 6);
    // One slot free: a send needs two, a track still fits.
    choose(2, E_ALPHA);
    CHECK(core_fx_choice[2] == E_ALPHA && !choose_send(0, E_BETA) && refusal == 7);
    choose(3, E_BETA);
    CHECK(core_fx_choice[3] == E_BETA);
    open = 0, refused_ticks = 0;
    // Round trip: every value back as it was, through the seven-bit packing.
    uint8_t setup_was[TRACKS][SETUP_VALUES], send_was[SENDS][12], choice_was[TRACKS], send_choice_was[SENDS];
    memcpy(setup_was, core_fx_setup, sizeof setup_was), memcpy(send_was, core_fx_send_values, sizeof send_was);
    memcpy(choice_was, core_fx_choice, sizeof choice_was), memcpy(send_choice_was, core_fx_send, sizeof send_choice_was);
    memset(core_fx_setup, 0x55, sizeof core_fx_setup), memset(core_fx_send_values, 0x55, sizeof core_fx_send_values);
    memset(core_fx_choice, 0, sizeof core_fx_choice), memset(core_fx_send, 0, sizeof core_fx_send);
    unpack(0);
    CHECK(!memcmp(core_fx_setup, setup_was, sizeof setup_was) && !memcmp(core_fx_choice, choice_was, sizeof choice_was));
    CHECK(!memcmp(core_fx_send_values, send_was, sizeof send_was) && !memcmp(core_fx_send, send_choice_was, sizeof send_choice_was));
    CHECK(!memcmp(core_fx_insert, core_fx_choice, TRACKS));
    // Every value of every record and every bit of a value: 0-127 survive the packing.
    for (unsigned int v = 0; v < 128; v += 9) {
        for (unsigned int t = 0; t < 6; ++t) for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[t][i] = (uint8_t)((v + 13 * t + i) & 127);
        for (unsigned int i = 0; i < 12; ++i) core_fx_send_values[1][i] = (uint8_t)((v + 5 * i) & 127);
        memcpy(setup_was, core_fx_setup, sizeof setup_was), memcpy(send_was, core_fx_send_values, sizeof send_was);
        save();
        unpack(0);
        send_was[1][1] = 127;                   // MIX: fully wet whatever was set
        CHECK(!memcmp(core_fx_setup, setup_was, sizeof setup_was) && !memcmp(core_fx_send_values[1], send_was[1], 12));
    }
    // Nothing chosen anywhere: a blank block, as a kit never touched.
    for (unsigned int t = 0; t < TRACKS; ++t) core_fx_choice[t] = 0;
    for (unsigned int k = 0; k < SENDS; ++k) core_fx_send[k] = 0;
    save();
    int blank = 1;
    for (unsigned int k = 0; k < KIT_BYTES; ++k) blank &= !kit_blocks[0][k];
    CHECK(blank);

    // The first format (10 December 2026): tags at 0, a nibble a track, records of six bytes. Track 1 on AAAA (tag 2)
    // and track 4 on BBBB (tag 1) with their values; an unknown tag keeps its record; the sends read stock's effects.
    uint8_t *old = kit_blocks[5];
    memcpy(old, "BBBBAAAAZZZZ", 12);
    old[16] = 2;                                // track 1: tag 2
    old[17] = 3 << 4 | 0;                       // track 4: tag 3 (unknown), its record kept
    old[18] = 1;                                // track 5: tag 1
    for (unsigned int i = 0; i < 18; ++i) old[24 + i] = (uint8_t)(10 + i);
    memset(core_fx_send, 7, sizeof core_fx_send);
    kit_on = 5;
    tick(1);
    CHECK(core_fx_choice[0] == E_ALPHA && core_fx_choice[3] == 0 && core_fx_choice[4] == E_BETA && core_fx_choice[1] == 0);
    CHECK(core_fx_setup[0][0] == 10 && core_fx_setup[0][5] == 15 && core_fx_setup[4][0] == 22 && core_fx_setup[4][5] == 27);
    CHECK(!core_fx_send[0] && !core_fx_send[1] && !core_fx_send[2]);
    // A change saves the kit in this format, the tracks kept.
    CHECK(choose_send(2, E_BETA) && core_fx_send[2] == E_BETA && old[0] == KIT_MARK);
    unpack(5);
    CHECK(core_fx_choice[0] == E_ALPHA && core_fx_choice[4] == E_BETA && core_fx_setup[4][5] == 27 && core_fx_send[2] == E_BETA);
    tick(1);
    CHECK(row_is(67, "Beta Send", "BBBB") && row_is(111, "Beta Mix Vol.", "BBBB"));

    // The brake: past the ceiling two windows running it takes off the dearest effect running, here the chorus send's
    // BETA (first 800) over the tracks' (each 500 and 300): the send goes back to stock's effect and the header says
    // so; STOP lets go of it.
    stopped = 0, was_stopped = 0;
    for (int k = 0; k < 2; ++k) { mw_dsp_wmax = BLOCK; ++mw_load_windows; tick(1); }
    CHECK(core_fx_send_braked == 1u << 2 && !core_fx_braked && braked_track == TRACKS + 2);
    // The braked send runs stock's chorus again until STOP: its rows read stock's words, and the header names it so.
    CHECK(send_rows_stock(2, 0));
    {
        static const char CH[] = "CH";          // and AUDIO ROUTING's button
        CHECK(core_fx_routing_word(2, CH) == CH);
    }
    open = 1, sends = 1;
    draw();
    CHECK(!strcmp(header(), "BUSY: BETA CHR OFF"));
    open = 0, sends = 0;
    stock_shows(&send_group_stub, 2);           // and on the send page, over its own header
    draw();
    CHECK(!strcmp(header(), "BUSY: BETA CHR OFF") && !strcmp(selector(2), "BBBB"));
    stock_shows(&src_group, 0);
    // Still hot: the next dearest, the track on ALPHA (each 500).
    for (int k = 0; k < 3; ++k) { ++mw_load_windows; tick(1); }
    CHECK(core_fx_braked == 1u << 0 && braked_track == 0);
    mw_dsp_wmax = 0, stopped = 1;
    ++mw_load_windows;
    tick(1);
    CHECK(!core_fx_send_braked && !core_fx_braked);
    tick(1);
    CHECK(row_is(67, "Beta Send", "BBBB") && row_is(141, "In Beta Send R", "RBBB"));   // STOP: BETA's words again
    // A new pick on a braked send lets go of it.
    stopped = 0;
    for (int k = 0; k < 2; ++k) { mw_dsp_wmax = BLOCK; ++mw_load_windows; tick(1); }
    CHECK(core_fx_send_braked == 1u << 2);
    mw_dsp_wmax = 0;
    CHECK(choose_send(2, E_ALPHA) && !core_fx_send_braked);
    // A kit change lets go of every brake.
    for (int k = 0; k < 2; ++k) { mw_dsp_wmax = BLOCK; ++mw_load_windows; tick(1); }
    CHECK(core_fx_send_braked || core_fx_braked);
    kit_on = 0;
    tick(1);
    CHECK(!core_fx_send_braked && !core_fx_braked);

    if (!failed) printf("ok\n");
    return failed;
}
