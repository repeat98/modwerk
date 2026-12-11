/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Insert and send effects: FX Setup (a double tap on FX) and Send FX (FUNC+FX) (OS 1.17). Development bases only
 * until the proofs in docs/verification/2026-12-10-digitakt-ii-insert-fx.md have passed.
 *
 * FX SETUP, as the Octatrack's FX SETUP page and with its mechanics: the effect list on the left, where the loaded
 * effect is a solid bar and the cursor, when elsewhere, a one-pixel outline; the cursor starts on the track's effect;
 * UP, DOWN and LEVEL move the cursor and load nothing, YES loads the effect under it (with its initial setup values)
 * and the page stays. On the right a grid of the loaded effect's six setup values, three over three, on knobs B, C, D
 * and F, G, H, drawn as stock draws a page's knobs (a knob turned shows its value under it and Name=value in the header
 * for a second). An effect with fewer setup values shows stock's empty-slot mark; Default has none. FX or NO goes back
 * to the FX page; FUNC+FX goes to Send FX; another page key goes to its page. The page is drawn over the composed frame
 * (ev_draw) while it is open; the FX page stays the view underneath, so the LEVEL knob, the trig keys and TRK work as
 * there.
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
 * SEND FX: FUNC+FX, from any page, opens the send slots; the base takes it from stock, whose send pages (Delay (1/3),
 * Reverb, Chorus) it opened. On the left the three sends in stock's page order, Delay, Reverb and Chorus, each with its
 * effect's name (STOCK: stock's own effect); UP, DOWN and LEVEL move the highlight (the list's cursor), the header
 * names the highlighted send, and the right side shows its effect's six main values on B, C, D and F, G, H, live on
 * the knobs (MIX is fully wet on a send and shows as an empty slot; a STOCK send shows six). YES opens the effect list
 * for the send, the cursor on its effect and its setup values on the right, as FX Setup is a track's; YES there loads
 * the effect and goes back to the slots, NO goes back without loading. YES on STOCK puts the send back on stock's
 * effect and opens stock's page for it: once YES is let go, the base posts FX with FUNC's flag (stock's FUNC+FX) and
 * then DOWN once for Reverb, twice for Chorus on stock's UI queue, as the development link posts a host's keys. The
 * link counts them as a person's presses: with REMOTE CTRL on, it refuses the host for about three seconds after.
 * NO or FX on the slots closes them.
 *
 * Saved per kit (proof 4): the base's kit-data block FXI1, 72 bytes of the 143 every module shares (Euclidean Scale
 * takes 64). Its first byte 0xf1 marks this format: the tags of up to four effects the kit uses (16 bytes), each
 * track's and each send's choice as a nibble (0 Default or STOCK, 1-4 a tag; tracks 1-16, then Delay, Reverb, Chorus:
 * 10 bytes) and up to eight records of six values, seven bits each (42 bytes), in that order: a track with an effect
 * takes one record (its setup values), a send with an effect two (its main values, then its setup values). A track's
 * six main values are its stock FX parameters, saved by stock with the sound. The first format (10 December 2026: four
 * tags, sixteen track nibbles, eight records of six bytes, no mark) still loads, every send on STOCK. A kit with no
 * block, as every kit saved before either, reads Default and STOCK; a tag no installed effect has reads Default too. A
 * choice past four effects or eight records is refused with a header message. The block keeps its tag and size, so
 * the core's layout id, and with it every other linked module's saved data, stays as it was. */
#include <stdint.h>
#include "mk2/core.h"
#include "digitakt-mk2/core.h"
#include "mk2/fx.h"

void core_fx_load_main(unsigned int track, unsigned int number); /* insert-fx.c */
extern uint8_t core_fx_insert[16];                      /* insert-fx.c: 0 Default, else the sound chip's insert */
extern volatile uint32_t core_fx_asked_page, core_fx_asked; /* insert-fx.c: the lookup's last page, and its count */
/* Stock's UI task queue (OS 1.17, development bases' cflags, as link.c posts the host's keys): a key message posted
 * there plays through ev_key and stock as the panel's. */
#define UI_QUEUE ((void *(*)(void))UI_QUEUE_AT)
#define QUEUE_POST ((void (*)(void *, const void *))QUEUE_POST_AT)

enum {
    FXK_TRIG_PAGE = 1, FXK_FX = 5, FXK_MOD = 6, FXK_YES = 0x0a, FXK_UP = 0x0b, FXK_NO = 0x0c, FXK_DOWN = 0x0e, FXK_TRK = 0x10, FXK_FUNC = 0x11,
    FXK_PLAY = 20, FXK_STOP = 21, TRIG_1 = 25, TRIG_16 = 40,
    FXK_PRESS = 1, FXK_WITH_FUNC = 2, FXK_DOUBLE = 4, FXK_RELEASE = 0x10,
    FXK_LEVEL = 9,
    BRAIN_CONTROLLER = 0x40, PATTERN_TRACK_VIEW = 0x30,
    FX_PAGE = 12, TRACKS = 16, SETUP_VALUES = 6, SENDS = 3,
    TEXT_LEFT = 0, TEXT_CENTER = 2, SET = 1, CLEAR = 0, INVERT = -1,
};

/* The list: Default, then the effects of core_fx (digitakt-ii/tables/6) in its order, up to its first null entry. A
 * track's choice is its place here, which is also its insert number on the sound chip. */
extern const struct dt2_fx *const core_fx[DT2_FX_COUNT];
static unsigned int effect_count(void)
{
    unsigned int n = 0;
    while (n < DT2_FX_COUNT && core_fx[n]) ++n;
    return n + 1u;
}
/* The record of list entry i; 0 for Default and for a record without the magic (it acts as Default). */
static const struct dt2_fx *effect(unsigned int i)
{
    const struct dt2_fx *fx = i && i < effect_count() ? core_fx[i - 1u] : 0;
    return fx && fx->magic == DT2_FX_MAGIC ? fx : 0;
}
static const char *effect_name(unsigned int i)
{
    const struct dt2_fx *fx = effect(i);
    return !i ? "DEFAULT" : fx && fx->name ? fx->name : "?";
}
/* A send's list names entry 0 STOCK: the send runs stock's own effect. */
static const char *send_effect_name(unsigned int i) { return i ? effect_name(i) : "STOCK"; }
static const struct dt2_fx_value *setup_value(unsigned int choice, unsigned int i)
{
    const struct dt2_fx *fx = effect(choice);
    return fx && fx->setup[i].name ? &fx->setup[i] : 0;
}
static unsigned int words_in(const struct dt2_fx_value *v)
{
    unsigned int n = 0;
    while (v->kind == DT2_FX_STEPPED && v->words && n < 128u && v->words[n]) ++n;
    return n;
}
static const struct dt2_fx_value *main_value(unsigned int choice, unsigned int i)
{
    const struct dt2_fx *fx = effect(choice);
    return fx && fx->main[i].name ? &fx->main[i] : 0;
}
/* On a send an effect's MIX is fully wet, and not a knob: the send's level is the dry/wet balance. */
static int is_mix(const struct dt2_fx_value *v)
{
    return v && v->label && v->label[0] == 'M' && v->label[1] == 'I' && v->label[2] == 'X' && !v->label[3];
}
static const struct dt2_fx_value *send_value(unsigned int choice, unsigned int i)
{
    const struct dt2_fx_value *v = main_value(choice, i);
    return is_mix(v) ? 0 : v;
}
/* A value's default as the pages hold it: 0-127, a choice at its zone's middle. */
static uint8_t initial_of(const struct dt2_fx_value *v)
{
    const unsigned int steps = v ? words_in(v) : 0u, initial = v ? v->initial & 127u : 0u;
    return (uint8_t)(steps ? (initial * steps / 128u * 128u + 64u) / steps : initial);
}
#define LIST_ROWS 6u
/* Stock's header font (the bar's "FX", "Test Rate=10"): the fifteenth of OS 1.17's font objects, which matches
 * stock's header pixel for pixel; its text sits at x 19 with the glyphs' last row at y 56. Knob labels are fw_font. */
#define FONT_HEADER ((const void *)0x44d2e6fcu)
#define DIVIDER_X 46                                   /* between knobs A and B (E and F): the sends and the insert's */
#define LIST_RIGHT 42                                 /* the list's last column; the knobs start right of it */
#define TURN_TICKS 30u                                 /* a second: how long a turned knob shows its value */

static uint8_t open, dirty, top_row, shown_track = 0xff, turned, turned_ticks, refused_ticks;
static uint8_t cursor;                                 /* the list's cursor; the track's effect changes only on YES */
/* The kit on's state: each track's entry in the list and its setup values, unpacked from the kit's block. */
uint8_t core_fx_choice[TRACKS];
uint8_t core_fx_setup[TRACKS][SETUP_VALUES];
/* And each send's, in stock's page order (0 delay, 1 reverb, 2 chorus): its list place (0 STOCK) and its twelve
 * values, 0-127 (a choice at its zone's middle): the six main values, then the six setup values. insert-fx.c sends
 * them to the sound chip, which runs the effect in stock's place. */
uint8_t core_fx_send[SENDS];
uint8_t core_fx_send_values[SENDS][2 * SETUP_VALUES];

#define KIT_EFFECTS 4u                                 /* different effects a kit may use */
#define KIT_RECORDS 8u                                 /* records of six values: a track with an effect one, a send two */
#define KIT_BYTES 72u
#define KIT_MARK 0xf1u                                 /* this format's first byte; the first began with a tag or 0 */
#define KIT_TAGS 1u                                    /* four tags of four characters, zero: unused */
#define KIT_CHOICES 17u                                /* nibbles, the low one first: tracks 1-16, then the sends */
#define KIT_VALUES 27u                                 /* 48 values of seven bits, the lowest bit first */
/* The first format, read only: tags at 0, track nibbles at 16, eight records of six bytes at 24. */
#define OLD_CHOICES 16u
#define OLD_VALUES 24u
typedef char kit_room[KIT_VALUES + (KIT_RECORDS * SETUP_VALUES * 7u + 7u) / 8u + 1u <= KIT_BYTES ? 1 : -1];
static uint8_t kit_blocks[CORE_KITS][KIT_BYTES];
static int live_kit = -2;                              /* the kit core_fx_choice holds; -2 none yet */
static volatile uint8_t reload;                        /* the live kit's block was replaced (a load, a paste) */

/* The guard, as the Octatrack's admission (docs/MODULE_PERFORMANCE.md) on the sound chip's own block time (load.c):
 * a pick is judged by the dearest block of the last four seconds plus picks not yet measured, never under stock's busy
 * floor plus the effects' prices, with what it adds on top and what it replaces taken off, and refused past LINE. A
 * pick adding ALWAYS or less, Default, STOCK and every stock parameter are never refused. Past CEILING two windows
 * running (a second of crackle), the brake takes off the dearest effect running (a track's price for each further
 * track, a send's first; ties: the last, the sends after the tracks): a track goes dry, a send back to stock's effect,
 * until STOP, a kit change or a new pick there. Figures from the owner's MKII, 10 December 2026: 16 busy stock tracks
 * took 66.2 %, crackle began at a dearest block of 99-102 % and the sound chip ran on past it (the frames never
 * stalled). */
extern uint32_t mw_dsp_wmax, mw_load_windows;          /* load.c: the last window's dearest block, windows so far */
int modwerk_machine_stopped(void);                     /* runtime.c */
uint16_t core_fx_braked;                               /* insert-fx.c sends Default for these, still clearing their knobs */
uint8_t core_fx_send_braked;                           /* insert-fx.c sends STOCK for these sends */
#define BLOCK 666667u                                  /* sound chip cycles a block */
#define LINE (BLOCK / 100u * 95u)
#define FLOOR (BLOCK / 100u * 68u)
#define ALWAYS (BLOCK / 50u)
#define CEILING (BLOCK / 100u * 99u)
#define SEND_BRAKED 16u                                /* in a braked set the sends from this bit, the tracks below */
static uint32_t recent[8], seen_windows, pending, pending_at, braked_at, refused_need;
static uint8_t hot, brake_ticks, braked_track, refusal; /* braked_track: a track, or TRACKS + a send. refusal: 0 the
                                                       * kit's block, 1 the sound chip, 2 a send effect on a track, 3
                                                       * one already on another send */
static uint8_t was_stopped = 1;
static const char *const SEND_NAMES[SENDS] = { "Delay", "Reverb", "Chorus" };
static const char *const SEND_LABELS[SENDS] = { "DEL", "REV", "CHR" };   /* stock's short names of the sends */

static int same_tag(const char *a, const char *b) { return a[0] == b[0] && a[1] == b[1] && a[2] == b[2] && a[3] == b[3]; }

static unsigned int nibble(const uint8_t *at, unsigned int k) { return (at[k / 2u] >> (k % 2u ? 4 : 0)) & 15u; }
static unsigned int get7(const uint8_t *b, unsigned int k)
{
    const unsigned int bit = 7u * k, at = KIT_VALUES + bit / 8u;
    return ((unsigned int)b[at] | (unsigned int)b[at + 1u] << 8) >> (bit % 8u) & 127u;
}
static void put7(uint8_t *b, unsigned int k, unsigned int v)
{
    const unsigned int bit = 7u * k, at = KIT_VALUES + bit / 8u;
    const unsigned int both = ((unsigned int)b[at] | (unsigned int)b[at + 1u] << 8) & ~(127u << (bit % 8u));
    const unsigned int set = both | (v & 127u) << (bit % 8u);
    b[at] = (uint8_t)set, b[at + 1u] = (uint8_t)(set >> 8);
}
/* What a slot's record or records hold: a track's setup values; a send's main values, then its setup values. */
static uint8_t *values_of(unsigned int s) { return s < TRACKS ? core_fx_setup[s] : core_fx_send_values[s - TRACKS]; }
static unsigned int records_of(unsigned int s) { return s < TRACKS ? 1u : 2u; }

/* The installed effect with this tag, 0 for none. */
static unsigned int with_tag(const uint8_t *tag)
{
    for (unsigned int e = 1; e < effect_count(); ++e)
        if (effect(e) && same_tag(effect(e)->tag, (const char *)tag)) return e;
    return 0;
}

static void unpack(int kit)
{
    const uint8_t *b = kit >= 0 && kit < CORE_KITS ? kit_blocks[kit] : 0;
    const int marked = b && b[0] == KIT_MARK;
    unsigned int record = 0;
    for (unsigned int s = 0; s < TRACKS + SENDS; ++s) {
        unsigned int choice = 0;
        const unsigned int n = !b ? 0 : marked ? nibble(b + KIT_CHOICES, s) : s < TRACKS ? nibble(b + OLD_CHOICES, s) : 0;
        const unsigned int records = records_of(s);
        if (n >= 1 && n <= KIT_EFFECTS && record + records <= KIT_RECORDS)
            choice = with_tag(b + (marked ? KIT_TAGS : 0u) + 4u * (n - 1u));
        uint8_t *values = values_of(s);
        for (unsigned int i = 0; i < records * SETUP_VALUES; ++i)
            values[i] = (uint8_t)(!choice ? 0u : marked ? get7(b, record * SETUP_VALUES + i)
                                                         : b[OLD_VALUES + record * SETUP_VALUES + i] & 127u);
        if (s < TRACKS) {
            core_fx_choice[s] = (uint8_t)choice;
            core_fx_insert[s] = (uint8_t)choice;
        } else {
            core_fx_send[s - TRACKS] = (uint8_t)choice;
            for (unsigned int i = 0; i < SETUP_VALUES; ++i)
                if (is_mix(main_value(choice, i))) values[i] = 127u;   /* fully wet, whatever the block says */
        }
        if (n) record += records;                     /* a record stays its slot's even when its tag is unknown */
    }
}

/* The live values with these choices into the kit's block; 0 when they would pass four effects or eight records. A
 * kit with no effect anywhere gets a blank block, as a kit saved without any. */
static int pack(int kit, const uint8_t *choice, const uint8_t *send, int dry)
{
    uint8_t b[KIT_BYTES];
    for (unsigned int k = 0; k < KIT_BYTES; ++k) b[k] = 0;
    unsigned int tags = 0, records = 0;
    for (unsigned int s = 0; s < TRACKS + SENDS; ++s) {
        const struct dt2_fx *e = effect(s < TRACKS ? choice[s] : send[s - TRACKS]);
        if (!e) continue;
        unsigned int n = 0;
        for (unsigned int k = 0; k < tags && !n; ++k) if (same_tag((const char *)b + KIT_TAGS + 4u * k, e->tag)) n = k + 1;
        if (!n) {
            if (tags == KIT_EFFECTS) return 0;
            for (unsigned int c = 0; c < 4; ++c) b[KIT_TAGS + 4u * tags + c] = (uint8_t)e->tag[c];
            n = ++tags;
        }
        if (records + records_of(s) > KIT_RECORDS) return 0;
        b[KIT_CHOICES + s / 2u] |= (uint8_t)(n << (s % 2u ? 4 : 0));
        const uint8_t *values = values_of(s);
        for (unsigned int i = 0; i < records_of(s) * SETUP_VALUES; ++i) put7(b, records * SETUP_VALUES + i, values[i]);
        records += records_of(s);
    }
    if (tags) b[0] = KIT_MARK;
    if (!dry && kit >= 0 && kit < CORE_KITS)
        for (unsigned int k = 0; k < KIT_BYTES; ++k) kit_blocks[kit][k] = b[k];
    return 1;
}
static void save(void) { pack(live_kit, core_fx_choice, core_fx_send, 0); }

/* core_kitdata's changed(kit, found), in any task: the tick unpacks the live kit again. */
static void kit_changed(int kit, int found)
{
    (void)found;
    if (kit == live_kit) reload = 1;
}

const core_kitdata_t core_fx_kitdata = {
    .tag = { 'F', 'X', 'I', '1' }, .size = KIT_BYTES, .data = kit_blocks, .changed = kit_changed,
};

/* Follow the kit on: after a pattern change or a load, the live state is that kit's. */
static void follow_kit(void)
{
    const int kit = core_kit_on();
    if (kit != live_kit || reload) {
        reload = 0;
        live_kit = kit;
        core_fx_braked = 0, core_fx_send_braked = 0;
        unpack(kit);
        dirty = 1;
    }
}

static uint32_t asked_seen;
static uint8_t on_fx;                                  /* the keys last opened the FX page */
static uint8_t closed_by_fx;                           /* FX closed the page: a double tap's second press stays closed */
static uint32_t taken;                                 /* keys whose press this page took: their release too */
/* The page's own double tap: a second FX press within DOUBLE_TICKS of the first, beside stock's flag, which only the
 * panel's presses carry (the link's posted keys have none). */
#define DOUBLE_TICKS 9u                                /* 0.3 s at the UI's 30 ticks a second */
static uint32_t ticks, fx_pressed_at = 0x80000000u;
/* SEND FX: 0 closed (FX Setup when the page is open), 1 the send slots, 2 a send's effect list. */
static uint8_t sends;
static uint8_t slot;                                   /* the highlighted send: 0 delay, 1 reverb, 2 chorus */
static const void *sends_top;                          /* the screen on top once it settled: another one closes it */
static uint32_t sends_at;                              /* when it opened, or FUNC or TRK was last held */
#define SETTLE_TICKS 4u
/* YES on STOCK: stock's send page, as FUNC+FX and DOWN reach it (post_stock_page). */
static uint8_t stock_step, stock_downs, stock_first, own_func_fx; /* own_func_fx: the next FUNC+FX is the base's */
static uint32_t stock_at, stock_wait, own_at;
#define STOCK_TICKS 3u                                 /* a tenth of a second between posted keys */
#define STOCK_PAGE_TICKS 9u                            /* stock's send page coming up before the first DOWN */
#define STOCK_GIVE_UP 90u                              /* YES held three seconds: no stock page */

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

/* Keys the FX page keeps: it stays while they are pressed, with the setup page or Send FX open or not. */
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

/* UP, DOWN or LEVEL: the cursor moves; nothing is loaded. On the send slots it is the highlight, and the knobs then
 * turn the highlighted send's values. */
static void move_cursor(int step)
{
    const int count = sends == 1 ? (int)SENDS : (int)effect_count();
    const int at = sends == 1 ? (int)slot : (int)cursor;
    int next = at + step;
    next = next < 0 ? 0 : next >= count ? count - 1 : next;
    if (next == at) return;
    if (sends == 1) {
        slot = (uint8_t)next, turned_ticks = 0;
        reset_encoders();
    } else {
        cursor = (uint8_t)next;
        keep_in_view(cursor);
    }
    dirty = 1;
}

static uint32_t braked_now(void) { return core_fx_braked | (uint32_t)core_fx_send_braked << SEND_BRAKED; }

/* The price with these choices, braked ones left out: per effect, first plus each for every further track; a send's
 * effect, first. */
static uint32_t price(const uint8_t *choice, const uint8_t *send, uint32_t braked)
{
    uint8_t on[16] = { 0 };
    uint32_t sum = 0;
    for (unsigned int k = 0; k < SENDS; ++k) {
        const struct dt2_fx *e = braked >> (SEND_BRAKED + k) & 1u ? 0 : effect(send[k]);
        if (e) sum += e->first;
    }
    for (unsigned int t = 0; t < TRACKS; ++t) {
        const struct dt2_fx *e = braked >> t & 1u ? 0 : effect(choice[t]);
        if (e) sum += on[choice[t] & 15u]++ ? e->each : e->first;
    }
    return sum;
}

/* 0 when the choices fit; else the cycles they need past the line. */
static uint32_t over_line(const uint8_t *choice, const uint8_t *send, uint32_t braked)
{
    const uint32_t now = price(core_fx_choice, core_fx_send, braked_now()), next = price(choice, send, braked);
    if (next <= now + ALWAYS) return 0;
    uint32_t judged = 0;
    for (unsigned int i = 0; i < 8; ++i) judged = recent[i] > judged ? recent[i] : judged;
    judged += pending;
    if (judged < FLOOR + now) judged = FLOOR + now;
    judged += next - now;
    return judged > LINE ? judged - LINE : 0;
}

/* Each load window (0.5 s): keep its dearest block, let measured picks go, and brake. */
static void watch(void)
{
    const uint32_t w = mw_load_windows, dearest = mw_dsp_wmax;
    if (w == seen_windows) return;
    seen_windows = w;
    recent[w & 7u] = dearest;
    if (pending && w - pending_at >= 8u) pending = 0;
    const uint8_t stopped = (uint8_t)modwerk_machine_stopped();
    if (stopped && !was_stopped && braked_now())       /* at STOP, not while stopped */
        core_fx_braked = 0, core_fx_send_braked = 0, dirty = 1;
    was_stopped = stopped;
    hot = dearest > CEILING && dearest < 4u * BLOCK ? (uint8_t)(hot + 1u) : 0u;
    if (hot < 2u || w - braked_at < 2u) return;
    int pick = -1;
    uint32_t dear = 0;
    for (unsigned int t = 0; t < TRACKS; ++t) {
        const struct dt2_fx *e = core_fx_braked >> t & 1u ? 0 : effect(core_fx_choice[t]);
        if (e && e->each >= dear) dear = e->each, pick = (int)t;
    }
    for (unsigned int k = 0; k < SENDS; ++k) {
        const struct dt2_fx *e = core_fx_send_braked >> k & 1u ? 0 : effect(core_fx_send[k]);
        if (e && e->first >= dear) dear = e->first, pick = (int)(TRACKS + k);
    }
    if (pick < 0) return;                              /* stock's own load: nothing of ours to take off */
    if (pick < TRACKS) core_fx_braked |= (uint16_t)(1u << pick);
    else core_fx_send_braked |= (uint8_t)(1u << (pick - TRACKS));
    braked_track = (uint8_t)pick, brake_ticks = 2 * TURN_TICKS, braked_at = w, hot = 0, dirty = 1;
}

static void refuse(uint8_t why)
{
    refusal = why, refused_ticks = 2 * TURN_TICKS, turned_ticks = 0;
}

/* YES: the effect under the cursor becomes the track's, with its initial setup values. */
static void choose(unsigned int track, unsigned int next)
{
    if (next >= effect_count() || next == core_fx_choice[track] || (next && !effect(next))) return;
    if (next && effect(next)->flags & DT2_FX_SEND_ONLY) { /* a send effect: Send FX offers it */
        refuse(2);
        return;
    }
    uint8_t choice[TRACKS];
    for (unsigned int t = 0; t < TRACKS; ++t) choice[t] = core_fx_choice[t];
    choice[track] = (uint8_t)next;
    if (!pack(live_kit, choice, core_fx_send, 1)) {   /* the kit's block is full: the track keeps its effect */
        refuse(0);                                     /* the header says why */
        return;
    }
    const uint32_t braked = braked_now() & ~(1u << track), need = over_line(choice, core_fx_send, braked);
    if (need) {                                        /* the sound chip has no room: the track keeps its effect */
        refused_need = need;
        refuse(1);
        return;
    }
    const uint32_t was = price(core_fx_choice, core_fx_send, braked_now()), will = price(choice, core_fx_send, braked);
    if (will > was) pending += will - was, pending_at = seen_windows;
    core_fx_braked = (uint16_t)braked;
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        const struct dt2_fx_value *v = setup_value(next, i);
        core_fx_setup[track][i] = v ? (uint8_t)(v->initial & 127u) : 0u;
    }
    core_fx_choice[track] = (uint8_t)next;
    core_fx_insert[track] = (uint8_t)next;
    core_fx_load_main(track, next);
    save();
    turned_ticks = 0;
    reset_encoders();
}

/* YES in a send's effect list: the send runs the effect with its defaults, or stock's own again. 1 when the send
 * holds it (now or already), 0 when it was refused. */
static int choose_send(unsigned int page, unsigned int next)
{
    if (next >= effect_count() || (next && !effect(next))) return 0;
    if (next == core_fx_send[page]) return 1;
    if (next && effect(next)->flags & DT2_FX_SEND_ONLY)
        for (unsigned int k = 0; k < SENDS; ++k)
            if (k != page && core_fx_send[k] == next) { /* one block of state: one send at a time */
                refuse(3);
                return 0;
            }
    uint8_t send[SENDS];
    for (unsigned int k = 0; k < SENDS; ++k) send[k] = core_fx_send[k];
    send[page] = (uint8_t)next;
    if (!pack(live_kit, core_fx_choice, send, 1)) {
        refuse(0);
        return 0;
    }
    const uint32_t braked = braked_now() & ~(1u << (SEND_BRAKED + page)), need = over_line(core_fx_choice, send, braked);
    if (need) {
        refused_need = need;
        refuse(1);
        return 0;
    }
    const uint32_t was = price(core_fx_choice, core_fx_send, braked_now()), will = price(core_fx_choice, send, braked);
    if (will > was) pending += will - was, pending_at = seen_windows;
    core_fx_send_braked = (uint8_t)(braked >> SEND_BRAKED);
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        core_fx_send_values[page][i] = is_mix(main_value(next, i)) ? 127u : initial_of(main_value(next, i));
        core_fx_send_values[page][SETUP_VALUES + i] = initial_of(setup_value(next, i));
    }
    core_fx_send[page] = (uint8_t)next;
    save();
    turned_ticks = 0;
    reset_encoders();
    return 1;
}

static void open_page(void)
{
    open = 1, sends = 0, dirty = 1, shown_track = 0xff; /* the tick puts the cursor on the track's effect */
    reset_encoders();
}

static void open_sends(void)
{
    open = 1, sends = 1, dirty = 1, turned_ticks = 0, refused_ticks = 0;
    sends_top = 0, sends_at = ticks;
    reset_encoders();
}

static void close_page(void)
{
    open = 0, sends = 0, dirty = 1;
}

/* Send FX's keys; 1 takes the key. NO backs out of the effect list; FX, or NO on the slots, closes; the FX page's own
 * keys (FUNC, TRK, PLAY, STOP, the trigs) stay stock's and the page stays; any other key closes it and goes on. */
static int sends_key(const uint8_t *brain, uint32_t key)
{
    if (sends_top && top_object(brain) != sends_top) { /* a prompt or menu on top: its keys are stock's */
        close_page();
        return 0;
    }
    switch (key) {
    case FXK_UP: case FXK_DOWN:
        move_cursor(key == FXK_UP ? -1 : 1);
        return 1;
    case FXK_YES:
        if (sends == 1) {                              /* the send's effect list, the cursor on its effect */
            sends = 2, cursor = core_fx_send[slot], top_row = 0, turned_ticks = 0, refused_ticks = 0, dirty = 1;
            keep_in_view(cursor);
            reset_encoders();
        } else if (choose_send(slot, cursor)) {
            if (!cursor) {                             /* STOCK: stock's own page for the send */
                close_page();
                stock_step = 1, stock_downs = slot, stock_first = 1, stock_at = ticks, stock_wait = 0;
            } else {
                sends = 1, turned_ticks = 0, dirty = 1;
                reset_encoders();
            }
        } else {
            dirty = 1;                                 /* refused: the header says why */
        }
        return 1;
    case FXK_NO:
        if (sends == 2) {
            sends = 1, turned_ticks = 0, refused_ticks = 0, dirty = 1;
            reset_encoders();
            return 1;
        }
        close_page();
        return 1;
    case FXK_FX:
        close_page();
        return 1;
    default:
        if (fx_page_key(key)) return 0;
        close_page();
        return 0;
    }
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
        if (func) {                                    /* FUNC+FX: Send FX, from any page */
            if (own_func_fx) {                         /* the base's own, for stock's send page */
                own_func_fx = 0;
                return 0;
            }
            closed_by_fx = 0, stock_step = 0;          /* a person's FUNC+FX ends a stock page still being opened */
            taken |= bit;
            open_sends();
            return 1;
        }
        const int second = closed_by_fx;
        const int quick = ticks - fx_pressed_at <= DOUBLE_TICKS;
        fx_pressed_at = ticks;
        closed_by_fx = 0;
        if (!((flags & FXK_DOUBLE) || quick) || second || !on_fx || !main_view_on_top(brain)) {
            on_fx = 1;                                 /* stock opens the FX page */
            return 0;
        }
        open_page();
        taken |= bit;
        return 1;
    }
    if (sends) {
        const int took = sends_key(brain, key);
        if (took) taken |= bit;
        return took;
    }
    const unsigned int track = active_track();
    switch (key) {
    case FXK_FX: case FXK_NO:
        if (key == FXK_FX && func) {                   /* FUNC+FX: Send FX */
            open_sends();
            break;
        }
        open = 0, dirty = 1;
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

/* ev_enc: knobs B, C, D, F, G and H set the values drawn in their places (the list takes A's column): on FX Setup the
 * track's setup values, on the send slots the highlighted send's main values, in a send's effect list its setup
 * values. A and E do nothing here; LEVEL moves the cursor or the highlight, as on the Octatrack. */
int core_fx_setup_enc(const uint8_t *brain, int32_t *event)
{
    static const int8_t SETUP_OF[9] = { -1, -1, 0, 1, 2, -1, 3, 4, 5 };
    (void)brain;
    const int32_t encoder = event[3];
    if (!open) return 0;
    if (encoder == FXK_LEVEL) {                        /* one row a detent: the raw count */
        const int32_t detents = event[4];
        const int32_t most = (int32_t)effect_count();
        move_cursor(detents < -most ? -(int)most : detents > most ? (int)most : (int)detents);
        return 1;
    }
    if (encoder < 1 || encoder > 8) return 0;
    const unsigned int track = active_track();
    const int i = SETUP_OF[encoder];
    uint8_t *values = sends == 1 ? core_fx_send_values[slot]
                    : sends ? core_fx_send_values[slot] + SETUP_VALUES : core_fx_setup[track];
    const struct dt2_fx_value *value = i < 0 ? 0 : sends == 1 ? send_value(core_fx_send[slot], (unsigned int)i)
                                     : sends ? setup_value(core_fx_send[slot], (unsigned int)i)
                                     : setup_value(core_fx_choice[track], (unsigned int)i);
    if (!value) return 1;
    const int delta = fw_enc_list(&encoders, event, fw_enc_param) / 256;
    const int steps = (int)words_in(value);
    int v;
    if (steps) {                                       /* a choice: one detent a step, each at its zone's middle */
        const int32_t detents = event[4];              /* the raw count, as LEVEL reads it: a slow detent scales to 0 */
        int zone = (int)values[i] * steps / 128 + (detents > 0) - (detents < 0);
        zone = zone < 0 ? 0 : zone >= steps ? steps - 1 : zone;
        v = (zone * 128 + 64) / steps;
    } else {
        v = (int)values[i] + delta;
    }
    v = v < 0 ? 0 : v > 127 ? 127 : v;
    values[i] = (uint8_t)v;
    save();
    turned = (uint8_t)i, turned_ticks = TURN_TICKS, refused_ticks = 0, dirty = 1;
    return 1;
}

/* A key message on stock's UI queue, as the panel's: {kind 0 << 24, key, flags, time}. The queue keeps a pointer, so
 * each message has its own slot until the queue has long played it. */
static int32_t posted[8][4];
static uint8_t posted_next;
static void post_key(uint32_t key, uint32_t flags)
{
    int32_t *m = posted[posted_next++ % 8u];
    m[0] = 0, m[1] = (int32_t)key, m[2] = (int32_t)flags, m[3] = 0;
    QUEUE_POST(UI_QUEUE(), m);
}

/* YES on STOCK, from the tick: once YES and FUNC are let go, FX with FUNC's flag, which stock reads as FUNC+FX (it
 * opens Delay (1/3)), then DOWN for each send past the delay, a key every STOCK_TICKS (the first DOWN once the page is
 * up). Steps: 1 wait for the keys, 2 FX down, 3 FX up, 4 DOWN down, 5 DOWN up. */
static void post_stock_page(void)
{
    if (!stock_step || ticks - stock_at < stock_wait) return;
    switch (stock_step) {
    case 1:
        if (fw_key_down(FXK_YES) & 1 || fw_key_down(FXK_FUNC) & 1) {
            if (ticks - stock_at > STOCK_GIVE_UP) stock_step = 0;   /* YES held on: stock's page stays shut */
            return;
        }
        break;
    case 2:
        own_func_fx = 1, own_at = ticks;
        post_key(FXK_FX, FXK_PRESS | FXK_WITH_FUNC);
        break;
    case 3:
        post_key(FXK_FX, FXK_RELEASE);
        break;
    case 4:
        if (!stock_downs) {
            stock_step = 0;
            return;
        }
        post_key(FXK_DOWN, FXK_PRESS);
        stock_first = 0;
        break;
    default:
        post_key(FXK_DOWN, FXK_RELEASE);
        --stock_downs, stock_step = 3;                 /* the next DOWN, or the end */
        break;
    }
    ++stock_step, stock_at = ticks;
    stock_wait = stock_step == 4 && stock_first ? STOCK_PAGE_TICKS : STOCK_TICKS;
}

/* ev_tick: redraw when something changed or the active track did. */
void core_fx_setup_tick(uint8_t *ctrl)
{
    ++ticks;
    follow_kit();
    watch();
    post_stock_page();
    if (own_func_fx && ticks - own_at > 2u * TURN_TICKS) own_func_fx = 0;   /* never seen: a person's again */
    if (brake_ticks && !--brake_ticks) dirty = 1;
    const uint32_t asked = core_fx_asked;
    if (asked != asked_seen) on_fx = core_fx_asked_page == FX_PAGE;   /* the page that asks shows */
    asked_seen = asked;
    /* Not the main view on top: holding TRK puts stock's track chooser there, and the page stays open over it.
     * Menus close the page through their keys. */
    if (open && !sends && !on_fx) open = 0, dirty = 1;
    /* Send FX stays over any screen; another coming on top (a prompt) closes it. Stock swaps screens while FUNC or
     * TRK is held: the screen on top is read again once they are let go. */
    if (open && sends && ((fw_key_down(FXK_FUNC) & 1) || (fw_key_down(FXK_TRK) & 1))) sends_top = 0, sends_at = ticks;
    if (open && sends && !sends_top && ticks - sends_at >= SETTLE_TICKS) sends_top = top_object((const uint8_t *)fw_brain());
    if (open && sends && sends_top && top_object((const uint8_t *)fw_brain()) != sends_top) close_page();
    if (open && !sends) {
        const unsigned int track = active_track();
        if (track != shown_track) {
            shown_track = (uint8_t)track;
            cursor = core_fx_choice[track];
            keep_in_view(cursor);
            reset_encoders();
            turned_ticks = 0;
            dirty = 1;
        }
    }
    if (open) {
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

/* A value as its kind shows it: a number, -64..+63 around the centre, or the choice's word. */
static void shown_value(char *text, const struct dt2_fx_value *v, unsigned int value)
{
    const unsigned int steps = words_in(v);
    if (steps) {
        const char *w = v->words[value * steps / 128u];
        unsigned int k = 0;
        while (k < 5u && w[k]) text[k] = w[k], ++k;
        text[k] = 0;
        return;
    }
    int n = v->kind == DT2_FX_BIPOLAR ? (int)value - 64 : (int)value;
    unsigned int k = 0;
    if (n < 0) text[k++] = '-', n = -n;
    if (n >= 100) text[k++] = (char)('0' + n / 100);
    if (n >= 10) text[k++] = (char)('0' + n / 10 % 10);
    text[k++] = (char)('0' + n % 10);
    text[k] = 0;
}

/* The list column, six rows of 8 from the top: entry `loaded` a solid bar, as the Octatrack's, the cursor elsewhere
 * an outline (loaded past count: none, the cursor an outline wherever it is), marks for more above and below. */
static void draw_list(void *bmp, unsigned int count, unsigned int top, unsigned int at, unsigned int loaded,
                      const char *(*name)(unsigned int))
{
    for (unsigned int r = 0; r < LIST_ROWS && top + r < count; ++r) {
        const unsigned int i = top + r;
        const int y = 46 - 9 * (int)r;                 /* rows from 46 down to 1: an outline fits from 53 to 0 */
        /* the name's five rows are y + 1 to y + 5, its columns from 2 */
        fw_textf(bmp, fw_font_narrow, 2, y + 1, TEXT_LEFT, "%s", name(i));
        if (i == loaded) {
            fw_fillrect(bmp, 0, y, LIST_RIGHT, y + 6, INVERT);
        } else if (i == at) {                          /* an outline a pixel clear of the name */
            fw_fillrect(bmp, 0, y + 7, LIST_RIGHT, y + 7, SET);
            fw_fillrect(bmp, 0, y - 1, LIST_RIGHT, y - 1, SET);
            fw_fillrect(bmp, 0, y - 1, 0, y + 7, SET);
            fw_fillrect(bmp, LIST_RIGHT, y - 1, LIST_RIGHT, y + 7, SET);
        }
    }
    if (top) {                                         /* more above */
        dot(bmp, LIST_RIGHT + 3, 52);
        fw_fillrect(bmp, LIST_RIGHT + 2, 51, LIST_RIGHT + 4, 51, SET);
    }
    if (top + LIST_ROWS < count) {                     /* more below */
        fw_fillrect(bmp, LIST_RIGHT + 2, 1, LIST_RIGHT + 4, 1, SET);
        dot(bmp, LIST_RIGHT + 3, 0);
    }
}

/* The knob grid: the six values value_of gives for choice, in B, C, D and F, G, H's places. */
static void draw_values(void *bmp, unsigned int choice, const uint8_t *values,
                        const struct dt2_fx_value *(*value_of)(unsigned int, unsigned int))
{
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        const int cx = 59 + 26 * (int)(i % 3u);
        const int cy = i < 3u ? 42 : 15;
        const struct dt2_fx_value *v = value_of(choice, i);
        if (!v) {
            empty_slot(bmp, cx, cy);
            continue;
        }
        char text[8];
        if (words_in(v)) {
            /* a choice: its word where the knob would be, as stock draws its routings and modes, the label below */
            fw_textf(bmp, fw_font, cx, cy - 3, TEXT_CENTER, "%s", v->words[values[i] * words_in(v) / 128u]);
            fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%s", v->label);
            continue;
        }
        knob(bmp, cx, cy, values[i]);
        if (turned_ticks && turned == i) shown_value(text, v, values[i]);
        fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%s", turned_ticks && turned == i ? text : v->label);
    }
}

static const char *slot_name(unsigned int k) { return send_effect_name(core_fx_send[k]); }

static void brake_header(void *bmp)
{
    if (braked_track < TRACKS)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "BUSY: %s T%u OFF", effect_name(core_fx_choice[braked_track]),
                 braked_track + 1u);
    else
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "BUSY: %s %s OFF",
                 effect_name(core_fx_send[braked_track - TRACKS]), SEND_LABELS[braked_track - TRACKS]);
}

/* ev_draw: (bitmap, controller), y counted from the bottom. Stock's geometry, measured on its FX page: knob columns
 * centred at x 33, 59, 85 and 111 (here B, C and D's places, the list taking the left column and A's), rings centred
 * at y 42 and 15, labels in fw_font with their last row at y 27 and 0. */
void core_fx_setup_draw(void *bmp, const uint8_t *ctrl)
{
    (void)ctrl;
    const unsigned int track = active_track();
    if (!open) {
        /* the FX page of an insert track: a dotted rule between the two sends and the insert's knobs */
        if (on_fx && core_fx_insert[track] && main_view_on_top((const uint8_t *)fw_brain()))
            for (int y = 5; y <= 45; y += 4) dot(bmp, DIVIDER_X, y); /* light, clear of the header and labels */
        if (brake_ticks && main_view_on_top((const uint8_t *)fw_brain())) {   /* the brake names what went, on any page */
            fw_fillrect(bmp, 18, 54, 127, 63, CLEAR);
            brake_header(bmp);
            fw_fillrect(bmp, 18, 54, 127, 63, INVERT);
        }
        return;
    }
    /* FX Setup: the track's; the send slots: the highlighted send's main values; its effect list: its setup values */
    const unsigned int choice = sends ? core_fx_send[slot] : core_fx_choice[track];
    const uint8_t *values = sends == 1 ? core_fx_send_values[slot]
                          : sends ? core_fx_send_values[slot] + SETUP_VALUES : core_fx_setup[track];
    const struct dt2_fx_value *(*const value_of)(unsigned int, unsigned int) = sends == 1 ? send_value : setup_value;

    /* stock's header stays (the pattern in its box); the bar names the page, or the value a knob turns */
    fw_fillrect(bmp, 0, 0, 127, 53, CLEAR);
    fw_fillrect(bmp, 18, 54, 127, 63, CLEAR);
    if (brake_ticks)
        brake_header(bmp);
    else if (refused_ticks && refusal == 1)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "DSP FULL +%u%%", (refused_need * 100u + BLOCK - 1u) / BLOCK);
    else if (refused_ticks && refusal == 2)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Send effect only");
    else if (refused_ticks && refusal == 3)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "On another send");
    else if (refused_ticks)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 4 FX, 8 slots");
    else if (turned_ticks && value_of(choice, turned)) {
        const struct dt2_fx_value *v = value_of(choice, turned);
        char text[8];
        shown_value(text, v, values[turned]);
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s=%s", v->name, text);
    }
    else if (sends == 1)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Send FX: %s", SEND_NAMES[slot]);
    else if (sends)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s Setup (%u/3)", SEND_NAMES[slot], slot + 1u);
    else
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "FX Setup");
    fw_fillrect(bmp, 18, 54, 127, 63, INVERT);

    if (sends == 1)                                    /* the three sends, the highlight the list's cursor */
        draw_list(bmp, SENDS, 0, slot, SENDS, slot_name);
    else
        draw_list(bmp, effect_count(), top_row, cursor, choice, sends ? send_effect_name : effect_name);
    draw_values(bmp, choice, values, value_of);
}
