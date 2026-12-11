// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II effect pages (base/insert-fx-setup.c) on the host: Send FX's keys and knobs, the keys it posts for
// stock's send pages, FX Setup's refusals, the kit block (this format and the first) and the brake on a send. Stock's
// drawing routines, keys, kit and link are stubbed. Run by test_dt2_link.py. Exit 0 and "ok" when every check holds; a
// failed check prints its line.
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

// Stock's UI queue: what the base posts there, in order (the stubs below).
static void *stub_ui_queue(void);
static void stub_queue_post(void *queue, const void *message);
#define UI_QUEUE_AT ((uintptr_t)stub_ui_queue)
#define QUEUE_POST_AT ((uintptr_t)stub_queue_post)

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

// The view stack: brain + 0x40 is the controller, its +0x18 the top node, the node's +8 the object on top.
static uint8_t brain[0x100];
static void *node[4];
static const void *const main_view[1] = { fw_vt_main };
static const void *const menu_view[1] = { fw_vt_func };
uintptr_t fw_brain(void) { return (uintptr_t)brain; }
static void on_top(const void *object)
{
    node[1] = (void *)object;
    *(void **)(brain + BRAIN_CONTROLLER + 0x18) = node;
}

struct text { const void *font; int x, y; char s[48]; };
static struct text texts[64];
static int text_count;
void fw_fillrect(void *bmp, int x0, int y0, int x1, int y1, int colour) { (void)bmp; (void)x0; (void)y0; (void)x1; (void)y1; (void)colour; }
int fw_textf(void *bmp, const void *font, int x, int y, unsigned int flags, const char *fmt, ...)
{
    (void)bmp; (void)flags;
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
int core_kit_on(void) { return kit_on; }
static unsigned int loaded_track = 99, loaded_number = 99;
void core_fx_load_main(unsigned int track, unsigned int number) { loaded_track = track, loaded_number = number; }
uint8_t core_fx_insert[16];
volatile uint32_t core_fx_asked_page, core_fx_asked;
uint32_t mw_dsp_wmax, mw_load_windows;
static int stopped;
int modwerk_machine_stopped(void) { return stopped; }

struct post { int key, flags; };
static struct post posts[32];
static int post_count, odd_posts;
static int queue_object;
static void *stub_ui_queue(void) { return &queue_object; }
static void stub_queue_post(void *queue, const void *message)
{
    const int32_t *m = message;
    odd_posts += queue != &queue_object || m[0] != 0 || m[3] != 0;   // a key message (kind 0), no time
    if (post_count < 32) posts[post_count] = (struct post){ m[1], m[2] };
    ++post_count;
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
static int turn(int32_t encoder, int32_t detents)
{
    int32_t event[5] = { 0, 0, 0, encoder, detents };
    return core_fx_setup_enc(brain, event);
}
static void tick(int n) { while (n-- > 0) core_fx_setup_tick(ctrl); }
static void draw(void)
{
    static uint8_t bmp[1024];
    text_count = 0;
    core_fx_setup_draw(bmp, ctrl);
}
static const char *header(void)
{
    for (int i = 0; i < text_count; ++i) if (texts[i].y == 56 && texts[i].font == FONT_HEADER) return texts[i].s;
    return "";
}
static const char *row(int r)                   // the list's row r from the top, "" for none
{
    for (int i = 0; i < text_count; ++i) if (texts[i].font == fw_font_narrow && texts[i].y == 47 - 9 * r) return texts[i].s;
    return "";
}
static int label_count(const char *label)       // knob labels drawn with this text
{
    int n = 0;
    for (int i = 0; i < text_count; ++i) n += texts[i].font == fw_font && !strcmp(texts[i].s, label);
    return n;
}
// The highlighted row is drawn as stock's cursor; which one is the state's: the slot list reads `slot`.
static void wait_for_posts(void) { for (int k = 0; k < 120 && stock_step; ++k) tick(1); }

int main(void)
{
    on_top(main_view);
    tick(1);                                    // kit 0, blank: Default and STOCK everywhere
    CHECK(live_kit == 0 && !core_fx_send[0] && !core_fx_send[1] && !core_fx_send[2]);

    // FUNC+FX from any page opens the send slots, takes the press and its release; stock never sees it.
    CHECK(func_fx() == 1 && open && sends == 1 && slot == 0);
    tick(SETTLE_TICKS + 1);
    draw();
    CHECK(!strcmp(header(), "Send FX: Delay"));
    CHECK(!strcmp(row(0), "STOCK") && !strcmp(row(1), "STOCK") && !strcmp(row(2), "STOCK") && !strcmp(row(3), ""));

    // UP, DOWN and LEVEL move the highlight within the three sends.
    CHECK(tap(FXK_UP) == 1 && slot == 0);
    CHECK(tap(FXK_DOWN) == 1 && slot == 1);
    CHECK(tap(FXK_DOWN) == 1 && tap(FXK_DOWN) == 1 && slot == 2);
    CHECK(turn(FXK_LEVEL, -5) == 1 && slot == 0);
    CHECK(turn(FXK_LEVEL, 9) == 1 && slot == 2);
    CHECK(turn(FXK_LEVEL, -1) == 1 && slot == 1);
    draw();
    CHECK(!strcmp(header(), "Send FX: Reverb"));
    CHECK(label_count("RATE") == 0);            // a STOCK send: six empty slots

    // YES: the reverb's effect list, the cursor on its effect (STOCK), the knobs not yet anything.
    CHECK(tap(FXK_YES) == 1 && sends == 2 && cursor == 0);
    draw();
    CHECK(!strcmp(header(), "Reverb Setup (2/3)"));
    CHECK(!strcmp(row(0), "STOCK") && !strcmp(row(1), "ALPHA") && !strcmp(row(5), "ECHO"));
    // YES on ALPHA loads it with its initial values (MIX pinned fully wet) and goes back to the slots on the reverb.
    CHECK(tap(FXK_DOWN) == 1 && cursor == 1);
    CHECK(tap(FXK_YES) == 1 && sends == 1 && slot == 1 && core_fx_send[1] == E_ALPHA);
    CHECK(core_fx_send_values[1][0] == 40 && core_fx_send_values[1][1] == 127 && core_fx_send_values[1][5] == 64);
    CHECK(core_fx_send_values[1][6] == 21 && core_fx_send_values[1][7] == 99);   // MODE at its first zone's middle
    draw();
    CHECK(!strcmp(row(1), "ALPHA") && !strcmp(header(), "Send FX: Reverb"));
    CHECK(label_count("RATE") == 1 && label_count("TONE") == 1 && label_count("MIX") == 0);
    // Its main values on the knobs: B (RATE) turns, C (MIX) is an empty slot and does nothing.
    CHECK(turn(2, 5) == 1 && core_fx_send_values[1][0] == 45);
    CHECK(turn(3, 5) == 1 && core_fx_send_values[1][1] == 127);
    draw();
    CHECK(!strcmp(header(), "Rate=45"));
    // The kit's block holds it at once: this format's mark, the tag, the reverb's nibble.
    CHECK(kit_blocks[0][0] == KIT_MARK && !memcmp(kit_blocks[0] + KIT_TAGS, "AAAA", 4));
    CHECK(nibble(kit_blocks[0] + KIT_CHOICES, TRACKS + 1) == 1 && nibble(kit_blocks[0] + KIT_CHOICES, TRACKS) == 0);

    // YES again: the list on ALPHA, the knobs its setup values (MODE a choice, one detent a step); NO goes back
    // without loading anything.
    CHECK(tap(FXK_YES) == 1 && sends == 2 && cursor == E_ALPHA);
    CHECK(turn(2, 1) == 1 && core_fx_send_values[1][6] == 64);
    CHECK(turn(3, -9) == 1 && core_fx_send_values[1][7] == 90);
    CHECK(tap(FXK_DOWN) == 1 && cursor == E_BETA);
    CHECK(tap(FXK_NO) == 1 && sends == 1 && core_fx_send[1] == E_ALPHA && open);
    draw();
    CHECK(!strcmp(header(), "Send FX: Reverb"));

    // A send-only effect: on one send at a time, never on a track.
    CHECK(tap(FXK_UP) == 1 && slot == 0 && tap(FXK_YES) == 1);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(cursor == E_CHORUS && tap(FXK_YES) == 1 && core_fx_send[0] == E_CHORUS && sends == 1);
    CHECK(tap(FXK_DOWN) == 1 && tap(FXK_DOWN) == 1 && slot == 2 && tap(FXK_YES) == 1);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(tap(FXK_YES) == 1 && core_fx_send[2] == 0 && sends == 2);
    draw();
    CHECK(!strcmp(header(), "On another send"));
    // The sound chip's line: a pick past it is refused and named.
    recent[0] = BLOCK / 100u * 90u;
    for (int k = E_CHORUS; k < E_BIG; ++k) tap(FXK_DOWN);
    CHECK(cursor == E_BIG && tap(FXK_YES) == 1 && core_fx_send[2] == 0 && refusal == 1);
    draw();
    CHECK(!strncmp(header(), "DSP FULL +", 10));
    recent[0] = 0;

    // NO backs out, NO again closes; FX closes too; keys and releases are taken.
    CHECK(tap(FXK_NO) == 1 && open && sends == 1);
    CHECK(tap(FXK_NO) == 1 && !open && !sends);
    CHECK(func_fx() == 1 && open && sends == 1 && slot == 2);   // the highlight stays where it was
    CHECK(tap(FXK_FX) == 1 && !open);
    // PLAY, TRK and the trigs stay stock's and the page stays; SRC (a page key) closes it and goes on to stock.
    CHECK(func_fx() == 1 && tap(FXK_PLAY) == 0 && tap(TRIG_1 + 2) == 0 && open);
    CHECK(tap(2) == 0 && !open);
    // A prompt or menu coming on top closes it.
    CHECK(func_fx() == 1 && open);
    tick(SETTLE_TICKS + 1);
    on_top(menu_view);
    tick(1);
    CHECK(!open);
    on_top(main_view);

    // YES on STOCK: the send goes back to stock's effect, the page closes, and once YES is let go the base posts FX
    // with FUNC's flag (stock's FUNC+FX), then DOWN once for each send past the delay (here the chorus: twice).
    CHECK(func_fx() == 1 && slot == 2 && tap(FXK_YES) == 1 && sends == 2 && cursor == 0);
    held[FXK_YES] = 1;
    CHECK(press(FXK_YES) == 1 && !open && stock_step);
    tick(10);
    CHECK(post_count == 0);                    // YES still held: nothing yet
    held[FXK_YES] = 0;
    CHECK(let_go(FXK_YES) == 1);
    wait_for_posts();
    static const struct post CHORUS_PAGE[] = {
        { FXK_FX, FXK_PRESS | FXK_WITH_FUNC }, { FXK_FX, FXK_RELEASE },
        { FXK_DOWN, FXK_PRESS }, { FXK_DOWN, FXK_RELEASE }, { FXK_DOWN, FXK_PRESS }, { FXK_DOWN, FXK_RELEASE },
    };
    CHECK(post_count == 6 && !memcmp(posts, CHORUS_PAGE, sizeof CHORUS_PAGE) && !odd_posts);
    // As the UI queue plays them: every one goes on to stock, the base's own FUNC+FX does not open Send FX.
    for (int k = 0; k < post_count && k < 6; ++k) CHECK(key((uint32_t)posts[k].key, (uint32_t)posts[k].flags) == 0);
    CHECK(!open && !own_func_fx);
    // A person's FUNC+FX after it is theirs again: Send FX opens (over stock's send page).
    CHECK(func_fx() == 1 && open && sends == 1);
    // On the delay with an effect, STOCK loads stock's and the page is the delay's: FUNC+FX alone. YES held on past
    // three seconds posts nothing.
    CHECK(tap(FXK_UP) == 1 && tap(FXK_UP) == 1 && slot == 0 && core_fx_send[0] == E_CHORUS);
    CHECK(tap(FXK_YES) == 1 && cursor == E_CHORUS);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_UP);
    post_count = 0;
    CHECK(tap(FXK_YES) == 1 && !open && core_fx_send[0] == 0);
    wait_for_posts();
    CHECK(post_count == 2 && posts[0].key == FXK_FX && posts[0].flags == (FXK_PRESS | FXK_WITH_FUNC) && posts[1].flags == FXK_RELEASE);
    for (int k = 0; k < 2; ++k) CHECK(key((uint32_t)posts[k].key, (uint32_t)posts[k].flags) == 0);
    CHECK(!open && !own_func_fx);
    CHECK(func_fx() == 1 && tap(FXK_YES) == 1 && cursor == 0);
    post_count = 0, held[FXK_YES] = 1;
    CHECK(press(FXK_YES) == 1 && !open && stock_step);
    tick(STOCK_GIVE_UP + 5);
    CHECK(!stock_step && post_count == 0);
    held[FXK_YES] = 0;
    CHECK(let_go(FXK_YES) == 1);
    tick(30);
    CHECK(post_count == 0);
    CHECK(!open && !own_func_fx);
    CHECK(kit_blocks[0][0] == KIT_MARK && nibble(kit_blocks[0] + KIT_CHOICES, TRACKS) == 0);

    // FX Setup: FUNC+FX goes to Send FX; a send-only effect is refused on a track.
    on_fx = 1;
    CHECK(tap(FXK_FX) == 0);                    // stock's FX page
    tick(10);
    CHECK(key(FXK_FX, FXK_PRESS | FXK_DOUBLE) == 1 && open && !sends);
    CHECK(let_go(FXK_FX) == 1);
    tick(1);
    for (int k = 0; k < E_CHORUS; ++k) tap(FXK_DOWN);
    CHECK(tap(FXK_YES) == 1 && core_fx_choice[0] == 0);
    draw();
    CHECK(!strcmp(header(), "Send effect only"));
    CHECK(func_fx() == 1 && open && sends == 1);
    CHECK(tap(FXK_NO) == 1 && !open);

    // The kit: the reverb's ALPHA with its turned values comes back after another kit, which has its own (none).
    const uint8_t reverb[12] = { 45, 127, 0, 0, 0, 64, 64, 90, 0, 0, 0, 0 };
    CHECK(!memcmp(core_fx_send_values[1], reverb, 12));
    kit_on = 1;
    tick(1);
    CHECK(core_fx_send[1] == 0 && core_fx_send_values[1][0] == 0);
    kit_on = 0;
    tick(1);
    CHECK(core_fx_send[1] == E_ALPHA && !memcmp(core_fx_send_values[1], reverb, 12) && !core_fx_send[0] && !core_fx_send[2]);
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
    CHECK(core_fx_choice[6] == 0 && refusal == 0 && refused_ticks);
    open = 1, sends = 0;
    draw();
    CHECK(!strcmp(header(), "Max 4 FX, 8 slots"));
    open = 0, refused_ticks = 0;
    // A send's pick past the room is refused the same way.
    for (int k = 0; k < 1; ++k) {
        refused_ticks = 0;
        CHECK(!choose_send(0, E_BETA) && core_fx_send[0] == 0 && refusal == 0 && refused_ticks);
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
    // and track 4 on BBBB (tag 1) with their values; an unknown tag keeps its record; the sends read STOCK.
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

    // The brake: past the ceiling two windows running it takes off the dearest effect running, here the chorus send's
    // BETA (first 800) over the tracks' (each 500 and 300): the send goes back to stock's effect and the header says
    // so; STOP lets go of it.
    stopped = 0, was_stopped = 0;
    for (int k = 0; k < 2; ++k) { mw_dsp_wmax = BLOCK; ++mw_load_windows; tick(1); }
    CHECK(core_fx_send_braked == 1u << 2 && !core_fx_braked && braked_track == TRACKS + 2);
    open = 1, sends = 1;
    draw();
    CHECK(!strcmp(header(), "BUSY: BETA CHR OFF"));
    open = 0, sends = 0;
    // Still hot: the next dearest, the track on ALPHA (each 500).
    for (int k = 0; k < 3; ++k) { ++mw_load_windows; tick(1); }
    CHECK(core_fx_braked == 1u << 0 && braked_track == 0);
    mw_dsp_wmax = 0, stopped = 1;
    ++mw_load_windows;
    tick(1);
    CHECK(!core_fx_send_braked && !core_fx_braked);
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
