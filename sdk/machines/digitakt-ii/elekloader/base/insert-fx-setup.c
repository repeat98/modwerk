/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Insert and send effects: FX Setup (a double tap on FX) and the send slots on stock's send pages (OS 1.17).
 * Development bases only until the proofs in docs/verification/2026-12-10-digitakt-ii-insert-fx.md have passed.
 *
 * FX SETUP, as the Octatrack's FX SETUP page and with its mechanics: the effect list on the left, where the loaded
 * effect is a solid bar and the cursor, when elsewhere, a one-pixel outline; the cursor starts on the track's effect;
 * UP, DOWN and LEVEL move the cursor and load nothing, YES loads the effect under it (with its initial setup values)
 * and the page stays. The list's first entry, a track without an insert, is named after what then runs: stock's bit
 * reduction, overdrive and sample rate reduction, BR OD SRR (TRACK_OWN_NAME says why OD and not stock's OVER). On
 * the right a grid of the loaded effect's six setup values, three over three, on knobs B, C, D and F, G, H, drawn as
 * stock draws a page's knobs (a knob turned shows its value under it and Name=value in the header for a second). An
 * effect with fewer setup values shows stock's empty-slot mark; the first entry has none. FX or NO goes back to the
 * FX page; FUNC+FX goes on to stock's send pages; another page key goes to its page. The page is drawn over the
 * composed frame (ev_draw) while it is open; the FX page stays the view underneath, so the LEVEL knob, the trig keys
 * and TRK work as there.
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
 * THE SENDS: stock's own send pages, Delay (1/3), Reverb (2/3) and Chorus (3/3), which FUNC+FX opens and cycles
 * (Delay, Reverb, Chorus, Delay) and UP and DOWN step, stay stock's. The base changes one thing on them: the icon box
 * at the left (DEL, REV or CHO) becomes the slot selector, three rows naming what each send holds, stock's own effect
 * as stock's icon names it (DEL, REV, CHO), a module effect by its four-character tag (FLNG); the send whose page
 * shows is the inverted row. The box is four columns wider than stock's, into the blank gap before knob A, so a tag
 * fits; its frame, height and place are stock's. UP on Delay and DOWN on Chorus, where stock's stop, wrap round as
 * FUNC+FX does: the base sets stock's page index one past the far end and stock's own step does the rest. Only a
 * fresh press wraps: the presses stock's key scan repeats while an arrow is held (flag 8) go on to stock untouched,
 * so a held arrow stops at the end as stock's does. A tick puts an index stock left out of range back.
 * Which send page shows is stock's: the parameter pages' object (PARAM_PAGES_AT) holds the page group showing, and
 * the send group is the one whose pages are 13, 14 and 15, its index the page. It shows when the main view is on top,
 * or right under the view FUNC or TRK puts there while held (stock's views for them, read in the emulator).
 * A send holding a module effect: its page shows the effect's main values in stock's knob drawing on A, B and C and on
 * E, F and G (MIX, fully wet on a send, as an empty slot), the knobs turn them and stock never sees those turns. D, a
 * stock effect's own value on the Delay and Reverb pages, is an empty slot and does nothing; stock's VOL (LEVEL) and
 * its send routings stay stock's and drawn: H on Delay (REV), G and H on Chorus (DEL, REV), so on Chorus the effect's
 * sixth value goes on D. The header: stock shows a message in it (the page's title when the page opens, a knob's
 * Name=value, any other) for as long as its header object counts, then the pattern's name. While stock's message is
 * the page's own title, the base names the effect and the slot in its place (FLANGER (1/3), the owner's words: "just
 * the FX name please and the slot number behind it"); any other message (VOL's or a routing's Name=value among them)
 * is stock's alone, for as long as stock shows it. A value turned here, which stock never sees,
 * shows as stock shows one (Speed=50) until stock puts up a message of its own.
 * YES on a send page (stock's does nothing with it) opens that send's effect list, Delay Setup (1/3) and so on, the
 * cursor on its effect and its setup values on the knobs, as FX Setup is a track's; the first entry is stock's
 * effect, named as stock names the send (DELAY, REVERB, CHORUS). YES there loads the effect under the cursor and goes
 * back to the send page; NO goes back without loading. FUNC+FX, FX or another page key closes the list and goes on to
 * stock.
 *
 * Saved per kit (proof 4): the base's kit-data block FXI1, 72 bytes of the 143 every module shares (Euclidean Scale
 * takes 64). Its first byte 0xf1 marks this format: the tags of up to four effects the kit uses (16 bytes), each
 * track's and each send's choice as a nibble (0 the track's own or the send's stock effect, 1-4 a tag; tracks 1-16,
 * then Delay, Reverb, Chorus: 10 bytes) and up to eight records of six values, seven bits each (42 bytes), in that
 * order: a track with an effect takes one record (its setup values), a send with an effect two (its main values, then
 * its setup values). A track's six main values are its stock FX parameters, saved by stock with the sound. The first
 * format (10 December 2026: four tags, sixteen track nibbles, eight records of six bytes, no mark) still loads, every
 * send on stock's effect. A kit with no block, as every kit saved before either, reads no insert and stock's sends; a
 * tag no installed effect has reads no insert too. A choice past four effects or eight records is refused with a
 * header message. The block keeps its tag and size, so the core's layout id, and with it every other linked module's
 * saved data, stays as it was. */
#include <stdint.h>
#include "mk2/core.h"
#include "digitakt-mk2/core.h"
#include "mk2/fx.h"
#include "fx-steps.h"

void core_fx_load_main(unsigned int track, unsigned int number); /* insert-fx.c */
extern uint8_t core_fx_insert[16];                      /* insert-fx.c: 0 no insert, else the sound chip's insert */
extern volatile uint32_t core_fx_asked_page, core_fx_asked; /* insert-fx.c: the lookup's last page, and its count */

enum {
    FXK_TRIG_PAGE = 1, FXK_FX = 5, FXK_MOD = 6, FXK_YES = 0x0a, FXK_UP = 0x0b, FXK_NO = 0x0c, FXK_DOWN = 0x0e, FXK_TRK = 0x10, FXK_FUNC = 0x11,
    FXK_PLAY = 20, FXK_STOP = 21, TRIG_1 = 25, TRIG_16 = 40,
    FXK_PRESS = 1, FXK_WITH_FUNC = 2, FXK_DOUBLE = 4, FXK_REPEAT = 8, FXK_RELEASE = 0x10,
    FXK_LEVEL = 9,
    BRAIN_CONTROLLER = 0x40, PATTERN_TRACK_VIEW = 0x30,
    FX_PAGE = 12, TRACKS = 16, SETUP_VALUES = 6, SENDS = 3,
    TEXT_LEFT = 0, TEXT_CENTER = 2, SET = 1, CLEAR = 0, INVERT = -1,
};

/* Stock's parameter pages (OS 1.17, read in the emulator): the object at PARAM_PAGES_AT (development bases' cflags)
 * holds the page group showing at +0xbc. A group lists its page ids from +0x7c to +0x80 (words) and its index at
 * +0x90 (the header's "(2/3)"). UP and DOWN on a group's page set the index one less or one more through the group's
 * own method, which keeps it within the list, then name the page in the header and redraw. The send group lists 13,
 * 14 and 15. A group's header object (+0x6c) holds the message stock shows in the header: its text (+0x48, a C
 * string) and the ticks it still shows (+0x4c); stock's two setters (0x4005b1e0 for a text, 0x4005b23a for a format,
 * "%s=%s" among them for a turned knob) write both, the ticks 120 (30 by a setting), and the count runs down to 0,
 * when the pattern's name shows again. The page's title ("Delay (1/3)") is such a message too. A key's event flags:
 * 1 pressed, 8 a press stock's key scan repeats while the key is held (its fresh-press test is 1 without 8). The host
 * test lays its stand-ins out with its own offsets. */
#ifndef PAGES_GROUP
#define PAGES_GROUP 0xbcu
#define GROUP_LIST 0x7cu
#define GROUP_LIST_END 0x80u
#define GROUP_INDEX 0x90u
#define GROUP_HEADER 0x6cu
#define HEADER_TEXT 0x48u
#define HEADER_TICKS 0x4cu
#define NODE_PREV 4u                                   /* a view stack node: next, prev, the object */
#endif
#define AT(object, offset) (*(uint8_t *const volatile *)((const uint8_t *)(object) + (offset)))
#define SEND_PAGE_FIRST 13u

/* The list: no insert (a track) or stock's effect (a send), then the effects of core_fx (digitakt-ii/tables/6) in
 * its order, up to its first null entry. A track's choice is its place here, which is also its insert number on the
 * sound chip. */
#ifdef MODWERK_FX_PACKAGES
#include "fx-packages.h"
static uint32_t available;  /* one snapshot for the whole UI tick */
#endif
extern const struct dt2_fx *const core_fx[DT2_FX_COUNT];
static unsigned int effect_count(void)
{
    unsigned int n = 0;
    while (n < DT2_FX_COUNT && core_fx[n]) ++n;
    return n + 1u;
}
/* The record of list entry i; 0 for entry 0 and for a record without the magic (it acts as entry 0). */
static const struct dt2_fx *effect(unsigned int i)
{
    const struct dt2_fx *fx = i && i < effect_count() ? core_fx[i - 1u] : 0;
#ifdef MODWERK_FX_PACKAGES
    if (fx && !(available & (1u << (i - 1u)))) return 0;
#endif
    return fx && fx->magic == DT2_FX_MAGIC ? fx : 0;
}
/* A track's list names entry 0 after what a track without an insert runs: stock's bit reduction, overdrive and sample
 * rate reduction. Stock's FX page labels them BR, OVER and SRR; "BR OVER SRR" is 41 pixels wide in the list's narrow
 * font (letters 3 columns, a space 2, a column between), and a row's text has 39 (x 2-40: inside the outline at x 0
 * and LIST_RIGHT, a blank column each side), so the entry reads BR OD SRR (33 pixels), OD for stock's OVER. */
#define TRACK_OWN_NAME "BR OD SRR"
static const char *effect_name(unsigned int i)
{
    const struct dt2_fx *fx = effect(i);
    return !i ? TRACK_OWN_NAME : fx && fx->name ? fx->name : "?";
}
static const char *const SEND_NAMES[SENDS] = { "Delay", "Reverb", "Chorus" };    /* stock's page titles */
static const char *const SEND_EFFECTS[SENDS] = { "DELAY", "REVERB", "CHORUS" };  /* a send's list: its stock effect */
static const char *const SEND_ICONS[SENDS] = { "DEL", "REV", "CHO" };            /* stock's send page icons */
static const char *const SEND_LABELS[SENDS] = { "DEL", "REV", "CHR" };           /* stock's FX page labels */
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
/* A value's default as the pages hold it: 0-127, a choice inside its zone. */
static uint8_t initial_of(const struct dt2_fx_value *v)
{
    const unsigned int steps = v ? words_in(v) : 0u, initial = v ? v->initial & 127u : 0u;
    return (uint8_t)(steps ? fx_step_word(initial * steps / 128u, steps) : initial);
}
#define LIST_ROWS 6u
/* Stock's header font (the bar's "FX", "Test Rate=10"): the fifteenth of OS 1.17's font objects, which matches
 * stock's header pixel for pixel; its text sits at x 19 with the glyphs' last row at y 56. Knob labels are fw_font. */
#define FONT_HEADER ((const void *)0x44d2e6fcu)
#define DIVIDER_X 46                                   /* between knobs A and B (E and F): the sends and the insert's */
#define LIST_RIGHT 42                                 /* the list's last column; the knobs start right of it */
#define TURN_TICKS 30u                                 /* a second: how long a turned knob shows its value */

static uint8_t open, dirty, top_row, shown_track = 0xff, turned, turned_ticks, refused_ticks;
static uint8_t cursor;                                 /* the list's cursor; the choice changes only on YES */
/* The kit on's state: each track's entry in the list and its setup values, unpacked from the kit's block. */
uint8_t core_fx_choice[TRACKS];
uint8_t core_fx_setup[TRACKS][SETUP_VALUES];
/* And each send's, in stock's page order (0 delay, 1 reverb, 2 chorus): its list place (0 stock's effect) and its
 * twelve values, 0-127 (a choice at its zone's middle): the six main values, then the six setup values. insert-fx.c
 * sends them to the sound chip, which runs the effect in stock's place. */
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
#define PERFORM_BLOCK CORE_KITS                         /* after the project's: what PERFORM KIT plays (store.c) */
static uint8_t kit_blocks[CORE_KITS + 1][KIT_BYTES];
static int live_kit = -2;                              /* the kit core_fx_choice holds; -2 none yet */
static volatile uint8_t reload;                        /* the live kit's block was replaced (a load, a paste) */

/* The guard, as the Octatrack's admission (docs/MODULE_PERFORMANCE.md) on the sound chip's own block time (load.c):
 * a pick is judged by the dearest block of the last four seconds plus picks not yet measured, never under stock's busy
 * floor plus the effects' prices, with what it adds on top and what it replaces taken off, and refused past LINE. A
 * pick adding ALWAYS or less, a track's own effects, a send's stock effect and every stock parameter are never refused. Past CEILING two windows
 * running (a second of crackle), the brake takes off the dearest effect running (a track's price for each further
 * track, a send's first; ties: the last, the sends after the tracks): a track goes dry, a send back to stock's effect,
 * until STOP, a kit change or a new pick there. Figures from the owner's MKII, 10 December 2026: 16 busy stock tracks
 * took 66.2 %, crackle began at a dearest block of 99-102 % and the sound chip ran on past it (the frames never
 * stalled). */
extern uint32_t mw_dsp_wmax, mw_load_windows;          /* load.c: the last window's dearest block, windows so far */
int modwerk_machine_stopped(void);                     /* runtime.c */
uint16_t core_fx_braked;                               /* insert-fx.c sends no insert for these, still clearing their knobs */
uint8_t core_fx_send_braked;                           /* insert-fx.c sends stock's effect for these sends */
#define BLOCK 666667u                                  /* sound chip cycles a block */
#define LINE (BLOCK / 100u * 95u)
#define FLOOR (BLOCK / 100u * 68u)
#define ALWAYS (BLOCK / 50u)
#define CEILING (BLOCK / 100u * 99u)
#define SEND_BRAKED 16u                                /* in a braked set the sends from this bit, the tracks below */
static uint32_t recent[8], seen_windows, pending, pending_at, braked_at, refused_need;
static uint8_t hot, brake_ticks, braked_track, refusal; /* braked_track: a track, or TRACKS + a send. refusal: 0, 6, 7
                                                       * the kit's block (full_kit), 1 the sound chip, 2 a send
                                                       * effect on a track, 3 one already on another send */
static uint8_t was_stopped = 1;

#ifdef MODWERK_FX_PACKAGES
/* A second independent long reverb needs a live measurement of the first playing
 * on this kit. On recall its assignment is saved, but held until measured. */
static unsigned int played_windows;
static uint32_t held_voice;
static uint32_t reverb_mask(const uint8_t *choice, const uint8_t *send)
{
    uint32_t mask = 0;
    for (unsigned i = 0; i < TRACKS + SENDS; ++i)
        if ((i < TRACKS ? choice[i] : send[i - TRACKS]) == DT2_FX_MVRB) mask |= 1u << i;
    return mask;
}
static void hold_second(void)
{
    uint32_t mask = reverb_mask(core_fx_choice, core_fx_send);
    held_voice = mask & (mask - 1u);
    core_fx_braked |= (uint16_t)held_voice;
    core_fx_send_braked |= (uint8_t)(held_voice >> SEND_BRAKED);
    played_windows = 0;
}
#endif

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

/* Keep a missing package's record until the musician explicitly replaces
 * it. A send falls back to stock. The frame keeps an insert's stored values
 * away from stock until the effect returns or the musician picks Default. */
uint8_t core_fx_absent[TRACKS + SENDS];
static unsigned int with_tag(const uint8_t *tag)
{
    for (unsigned int e = 1; e < effect_count(); ++e)
        if (core_fx[e - 1u]->magic == DT2_FX_MAGIC && same_tag(core_fx[e - 1u]->tag, (const char *)tag)) return e;
    return 0;
}

static void unpack(int kit)
{
    const uint8_t *b = kit >= 0 && kit <= PERFORM_BLOCK ? kit_blocks[kit] : 0;
    const int marked = b && b[0] == KIT_MARK;
    unsigned int record = 0;
#ifdef MODWERK_FX_PACKAGES
    unsigned int voices = 0;
#endif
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
        core_fx_absent[s] = choice && !effect(choice) ? (uint8_t)choice : 0;
#ifdef MODWERK_FX_PACKAGES
        if (choice && effect(choice) && (effect(choice)->flags & (s < TRACKS ? DT2_FX_SEND_ONLY : DT2_FX_TRACK_ONLY)))
            core_fx_absent[s] = (uint8_t)choice;
        if (choice == DT2_FX_MVRB && ++voices > 2u) core_fx_absent[s] = (uint8_t)choice;
#endif
        if (core_fx_absent[s]) choice = 0;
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
        unsigned selected = s < TRACKS ? choice[s] : send[s - TRACKS];
        const struct dt2_fx *e = !selected && core_fx_absent[s] ? core_fx[core_fx_absent[s] - 1u] : effect(selected);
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
    if (!dry && kit >= 0 && kit <= PERFORM_BLOCK)
        for (unsigned int k = 0; k < KIT_BYTES; ++k) kit_blocks[kit][k] = b[k];
    return 1;
}
extern const core_kitdata_t core_fx_kitdata;
/* Only a new insert choice initializes main values. Native turns already
 * update those values, and a setup or send edit must not touch any sound. */
static void save_edit(unsigned track)
{
    if (!pack(live_kit, core_fx_choice, core_fx_send, 0)) return;
    if (live_kit == PERFORM_BLOCK) core_perform_save(&core_fx_kitdata, kit_blocks[PERFORM_BLOCK]);
#ifdef MODWERK_FX_PACKAGES
    extern void core_fx_startup_save(int kit, unsigned track);
    core_fx_startup_save(live_kit, track);
#else
    (void)track;
#endif
}
static void save(void) { save_edit(TRACKS); }

/* core_kitdata's changed(kit, found), in any task: the tick unpacks the live kit again. */
static void kit_changed(int kit, int found)
{
    (void)found;
    if (kit == live_kit) reload = 1;
}

const core_kitdata_t core_fx_kitdata = {
    .tag = { 'F', 'X', 'I', '1' }, .size = KIT_BYTES, .data = kit_blocks, .changed = kit_changed,
};

static int same_block(int a, int b)
{
    for (unsigned int k = 0; k < KIT_BYTES; ++k) if (kit_blocks[a][k] != kit_blocks[b][k]) return 0;
    return 1;
}

/* Follow the kit on: after a pattern change or a load, the live state is that kit's. PERFORM KIT plays a copy of the
 * pattern's kit, so edits go to the copy's block and leaving it unpacks the pattern's own; into it or out of it with
 * equal blocks nothing is unpacked, so what plays (a braked effect too) goes on as it was. */
static void follow_kit(void)
{
    static uint32_t perform_seen;
    const int performing = core_kit_performing(), kit = performing ? PERFORM_BLOCK : core_kit_on();
    const uint32_t changes = core_perform_changes;
    if (performing && (kit != live_kit || changes != perform_seen)) {
        if (kit == live_kit) reload = 1;
        perform_seen = changes;
        core_perform_load(&core_fx_kitdata, kit_blocks[PERFORM_BLOCK]);
    }
    if (kit != live_kit || reload) {
        const int was = live_kit;
        const int keep = !reload && kit >= 0 && was >= 0 && (performing || was == PERFORM_BLOCK);
        reload = 0;
        live_kit = kit;                 /* before comparing: an edit made meanwhile is this kit's */
        if (keep && same_block(kit, was)) return;
        core_fx_braked = 0, core_fx_send_braked = 0;
        unpack(kit);
#ifdef MODWERK_FX_PACKAGES
        hold_second();
#endif
        dirty = 1;
    }
}

/* THE SENDS' NAMES. Wherever stock names a send, a send running a module effect is named after it, and a send running
 * stock's effect keeps stock's words. Stock takes those words from its parameter table (PARAM_ROWS, 0x3c bytes a row,
 * the name at +0x28 and the label at +0x30, read by every page, readout and list when it draws), so the base points
 * the rows below at its own words and back at stock's, as insert-fx.c names an insert's values; no stock string is
 * written (stock shares their tails: DEL is the end of Fn+N:DEL, REV of LREV). The rows, OS 1.17's codes (stock's
 * page descriptors list them): the FX page's sends (68 DEL, 69 REV, 67 CHR, also the LFO destinations and a trig
 * lock's readout), the Delay page's routing (119 REV), the Chorus page's (109 DEL, 110 REV), the FX Mixer's send
 * returns (120 DEL, 129 REV, 111 CHR: Delay Mix Vol. and so on), the External Mixer's sends (142-147, 139-141: In
 * Delay Send, its L and R halves LDEL and RDEL, and the same for REV and CHR) and two switches no page shows (122,
 * 131: Delay FX Routing, Reverb FX Routing). Row 67 is the insert's while insert-fx.c shows one (G on its page), and
 * insert-fx.c asks here for its words when it gives the row back. A send runs stock's effect while braked, so its rows
 * read stock's words until STOP; the send page, its selector and its title show the send's choice, as before.
 *
 * Words: a label is the effect's tag (FLNG for DEL); stock's L and R labels put L or R before the send's three
 * letters (LDEL), so a module effect's put it before the tag's first three (LFLN). A name follows stock's readouts,
 * where words start with a capital and abbreviations stay capitals (Delay Send, SRR Routing, BW Routing): the list
 * name's words of letters only start with a capital (FLANGER: Flanger Send, AIR CHORUS: Air Chorus Mix Vol.), and a
 * word with a digit, a model name as LOFI2, FET76 or VCA160, stays as written, as stock's abbreviations do. A name
 * must leave room in the header for stock's Name=value readout: the header holds 23 characters and these rows' values
 * run to 127, so a name has 19 (READOUT_ROOM). Stock's own longest, In Reverb Send L, has 16; a long list name does
 * not fit every form (In Air Chorus Send L=127 is 24, and stock cut it to In Air Chorus Send L=12), so a form that
 * would not fit drops its In (Air Chorus Send L), and one that still would not takes the tag for the name (an
 * eleven-letter name's Mix Vol.: ABCD Mix Vol.).
 *
 * SETTINGS > AUDIO ROUTING (TO MAIN, TO SEND FX), its second page: stock's SEND FX buttons DL, RV and CH. These are
 * no parameter row: stock's AudioRoutingMenuView builds them from its own strings each time it draws that page (its
 * pea of "DL" at 0x4009311e, "RV" at 0x40093130, "CH" at 0x4009313e). A site on each of the three (base.json's dev,
 * insert-fx-routing.s) asks core_fx_routing_word for the word instead: stock's string while the send runs stock's
 * effect, else the first three letters of the effect's tag, as its L and R labels take them (FLN, AIR, LOF): a
 * button's inside is 13 columns, room for three of stock's letters with a column each side. */
#ifndef PARAM_ROWS
#define PARAM_ROWS ((uint32_t *)0x4020f59cu)
typedef uint32_t param_word;
#endif
#define ROW_WORDS 15u
#define ROW_NAME 10u
#define ROW_LABEL 12u
#define CHORUS_SEND_ROW 67u
enum { NAME_SEND, NAME_MIX, NAME_ROUTING, NAME_IN, NAME_IN_L, NAME_IN_R, NAME_FORMS };
enum { LABEL_TAG, LABEL_L, LABEL_R, LABEL_FORMS };
static const char *const NAME_FORMAT[NAME_FORMS] = { "%s Send", "%s Mix Vol.", "%s FX Routing", "In %s Send",
                                                     "In %s Send L", "In %s Send R" };
static const struct { uint16_t code; uint8_t send, name, label; } SEND_ROWS[] = {
    { 68, 0, NAME_SEND, LABEL_TAG }, { 69, 1, NAME_SEND, LABEL_TAG }, { 67, 2, NAME_SEND, LABEL_TAG },
    { 119, 1, NAME_SEND, LABEL_TAG }, { 109, 0, NAME_SEND, LABEL_TAG }, { 110, 1, NAME_SEND, LABEL_TAG },
    { 120, 0, NAME_MIX, LABEL_TAG }, { 129, 1, NAME_MIX, LABEL_TAG }, { 111, 2, NAME_MIX, LABEL_TAG },
    { 122, 0, NAME_ROUTING, LABEL_TAG }, { 131, 1, NAME_ROUTING, LABEL_TAG },
    { 142, 0, NAME_IN, LABEL_TAG }, { 143, 0, NAME_IN_L, LABEL_L }, { 144, 0, NAME_IN_R, LABEL_R },
    { 145, 1, NAME_IN, LABEL_TAG }, { 146, 1, NAME_IN_L, LABEL_L }, { 147, 1, NAME_IN_R, LABEL_R },
    { 139, 2, NAME_IN, LABEL_TAG }, { 140, 2, NAME_IN_L, LABEL_L }, { 141, 2, NAME_IN_R, LABEL_R },
};
#define SEND_ROW_COUNT (sizeof SEND_ROWS / sizeof SEND_ROWS[0])
static param_word stock_words[SEND_ROW_COUNT][2];      /* each row's name and label as stock set them */
static uint8_t rows_captured;
static const struct dt2_fx *named[SENDS];              /* the effect each send's words are made for, 0 stock's */
static uint8_t names_made;
#define NAME_BYTES 24u                                 /* "In " + eleven letters + " Send L", or + " FX Routing" */
static char send_names[SENDS][NAME_FORMS][NAME_BYTES];
#define READOUT_ROOM 19u                               /* the header's 23 characters less "=127" */
static char send_labels[SENDS][LABEL_FORMS][5];
int core_fx_insert_showing(void);                      /* insert-fx.c: row 67 carries an insert's value */

/* The module effect send s runs, 0 for stock's (none chosen, or braked). */
static const struct dt2_fx *send_runs(unsigned int s)
{
    return s < SENDS && !(core_fx_send_braked >> s & 1u) ? effect(core_fx_send[s]) : 0;
}

/* The list name in stock's readout style: a word of letters a capital and small letters, a word with a digit as is. */
static void readout_name(char *out, unsigned int room, const char *name)
{
    unsigned int n = 0;
    for (const char *word = name; *word && n + 1u < room;) {
        const char *end = word;
        int digit = 0;
        while (*end && *end != ' ') digit |= *end >= '0' && *end <= '9', ++end;
        for (const char *c = word; c < end && n + 1u < room; ++c)
            out[n++] = !digit && c != word && *c >= 'A' && *c <= 'Z' ? (char)(*c - 'A' + 'a') : *c;
        while (*end == ' ' && n + 1u < room) out[n++] = *end++;
        word = end;
    }
    out[n] = 0;
}

/* format with word for its %s into out (NAME_BYTES); the length. */
static unsigned int fill_form(char *out, const char *format, const char *word)
{
    unsigned int n = 0;
    for (; *format && n + 1u < NAME_BYTES; ++format)
        if (format[0] == '%' && format[1] == 's') {
            for (const char *c = word; *c && n + 1u < NAME_BYTES; ++c) out[n++] = *c;
            ++format;
        } else {
            out[n++] = *format;
        }
    out[n] = 0;
    return n;
}

/* Stock routes Delay into Reverb and Chorus into both. If two slots use
 * Midiverb, number both destinations by page, including the first
 * one. Leave the permanent kit tag and the actual signal path alone. */
static int repeated_send(unsigned int s)
{
    const struct dt2_fx *fx = effect(core_fx_send[s]);
    if (!fx || !same_tag(fx->tag, "MVRB")) return 0;
    for (unsigned int k = 0; k < SENDS; ++k)
        if (s != k && core_fx_send[s] == core_fx_send[k]) return 1;
    return 0;
}
static void number_slot(char *tag, unsigned int n, unsigned int room, unsigned int s)
{
    unsigned int at = n < room ? n : room - 1u;
    tag[at] = (char)('1' + s);
    tag[at + 1u] = 0;
}

/* The words for send s's rows, made when the effect it runs changes. A form too long for the header's readout drops
 * its In, then takes the tag for the name (READOUT_ROOM). */
static void make_names(unsigned int s, const struct dt2_fx *fx)
{
    char name[12], tag[5];
    readout_name(name, sizeof name, fx->name ? fx->name : "?");
    unsigned int t = 0;
    while (t < 4u && fx->tag[t] > ' ' && fx->tag[t] < 127) tag[t] = fx->tag[t], ++t;
    tag[t] = 0;
    const int numbered = repeated_send(s);
    if (numbered) {
        number_slot(tag, t, 4, s);
        if (t < 4u) ++t;
        unsigned int end = 0;
        while (name[end]) ++end;
        if (end + 3u > sizeof name) end = sizeof name - 3u;
        name[end++] = ' ';
        name[end++] = (char)('1' + s);
        name[end] = 0;
    }
    for (unsigned int f = 0; f < NAME_FORMS; ++f) {
        const char *format = NAME_FORMAT[f];
        char *out = send_names[s][f];
        if (fill_form(out, format, name) <= READOUT_ROOM) continue;
        if (format[0] == 'I' && format[1] == 'n' && format[2] == ' ') format += 3;
        if (fill_form(out, format, name) <= READOUT_ROOM) continue;
        fill_form(out, format, tag);
    }
    for (unsigned int k = 0; k < 4u; ++k) send_labels[s][LABEL_TAG][k] = k < t ? tag[k] : 0;
    send_labels[s][LABEL_TAG][4] = 0;
    for (unsigned int side = LABEL_L; side <= LABEL_R; ++side) {
        send_labels[s][side][0] = side == LABEL_L ? 'L' : 'R';
        for (unsigned int k = 0; k < 3u; ++k) send_labels[s][side][1u + k] = k < t ? tag[k] : 0;
        send_labels[s][side][4] = 0;
        if (numbered) number_slot(&send_labels[s][side][1], t - 1u, 3, s);
    }
}

/* The shared helper: a send's word in a form (NAME_* or, with label set, LABEL_*), 0 while it runs stock's effect. */
static const char *send_word(unsigned int s, int label, unsigned int form)
{
    if (!send_runs(s)) return 0;
    return label ? send_labels[s][form] : send_names[s][form];
}

/* A send's label as the FX page shows it now: the tag of the module effect it runs, or stock's (DEL, REV, CHR). */
static const char *send_label(unsigned int s)
{
    const char *const tag = send_word(s, 1, LABEL_TAG);
    return tag ? tag : SEND_LABELS[s];
}

/* For the three sites in stock's AUDIO ROUTING page (insert-fx-routing.s): send s's SEND FX button, stock's word
 * (DL, RV, CH) while it runs stock's effect, else the first three letters of its effect's tag. Stock copies it into a
 * string of its own at once. */
static char routing_words[SENDS][4];
const char *core_fx_routing_word(uint32_t s, const char *stock)
{
    const struct dt2_fx *const fx = send_runs(s);
    if (!fx) return stock;
    unsigned int n = 0;
    while (n < 3u && fx->tag[n] > ' ' && fx->tag[n] < 127) routing_words[s][n] = fx->tag[n], ++n;
    routing_words[s][n] = 0;
    if (repeated_send(s)) number_slot(routing_words[s], n, 3, s);
    return n ? routing_words[s] : stock;
}

/* Stock's words of every row, once, before the base names any (insert-fx.c calls it before it names row 67). */
void core_fx_send_rows_capture(void)
{
    if (rows_captured) return;
    for (unsigned int k = 0; k < SEND_ROW_COUNT; ++k) {
        const param_word *row = &PARAM_ROWS[SEND_ROWS[k].code * ROW_WORDS];
        stock_words[k][0] = row[ROW_NAME], stock_words[k][1] = row[ROW_LABEL];
    }
    rows_captured = 1;
}

/* Row k's words now: the module effect's its send runs, or stock's. */
static void row_words(unsigned int k, param_word *name, param_word *label)
{
    const unsigned int s = SEND_ROWS[k].send;
    const char *const n = send_word(s, 0, SEND_ROWS[k].name), *const l = send_word(s, 1, SEND_ROWS[k].label);
    *name = n ? (param_word)(uintptr_t)n : stock_words[k][0];
    *label = l ? (param_word)(uintptr_t)l : stock_words[k][1];
}

/* For insert-fx.c, giving row `code` back from an insert's names: the words it shows now. */
void core_fx_send_row_words(uint32_t code, param_word *name, param_word *label)
{
    core_fx_send_rows_capture();
    for (unsigned int k = 0; k < SEND_ROW_COUNT; ++k)
        if (SEND_ROWS[k].code == code) {
            row_words(k, name, label);
            return;
        }
}

/* Each tick: when the effect a send runs changes (a pick, a kit, the brake), its rows get its words. */
static void follow_send_names(void)
{
    core_fx_send_rows_capture();
    int changed = !names_made;
    for (unsigned int s = 0; s < SENDS; ++s) {
        const struct dt2_fx *const fx = send_runs(s);
        if (fx != named[s]) named[s] = fx, changed = 1;
    }
    names_made = 1;
    if (!changed) return;
    for (unsigned int s = 0; s < SENDS; ++s)
        if (named[s]) make_names(s, named[s]);
    for (unsigned int k = 0; k < SEND_ROW_COUNT; ++k) {
        if (SEND_ROWS[k].code == CHORUS_SEND_ROW && core_fx_insert_showing()) continue;
        param_word *const row = &PARAM_ROWS[SEND_ROWS[k].code * ROW_WORDS];
        row_words(k, &row[ROW_NAME], &row[ROW_LABEL]);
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
/* What open shows: 0 FX Setup (a track's list), 1 a send's effect list (the send in slot). */
static uint8_t sends;
static uint8_t slot;                                   /* the send whose list is open: 0 delay, 1 reverb, 2 chorus */
static uint8_t turned_send;                            /* the send page whose knob turned (turned, turned_ticks) */
static uint8_t *wrapped_group;                         /* a send group whose index the base set one past an end, */
static uint32_t wrapped_from;                          /* and the index it had: back to it if stock did not step */
static const char *seen_text;                          /* stock's header message when last looked at */
static int32_t seen_left;
static char seen_copy[24];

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

/* The object under the top one, 0 when there is none. */
static const void *object_below_top(const uint8_t *brain)
{
    const uint8_t *ctrl = brain + BRAIN_CONTROLLER;
    const uint8_t *node = *(const uint8_t *const *)(ctrl + 0x18);
    const uint8_t *below = node && node != ctrl + 0x14 ? AT(node, NODE_PREV) : 0;
    return below && below != ctrl + 0x14 ? *(const void *const *)(below + 8) : 0;
}

static int is_main_view(const void *object) { return object && *(const void *const *)object == (const void *)fw_vt_main; }
static int main_view_on_top(const uint8_t *brain) { return is_main_view(top_object(brain)); }
/* The views stock puts over the main view while FUNC or TRK is held (TRACK_VIEW_VT: development bases' cflags); the
 * page under them stays in sight. */
static int is_hold_view(const void *object)
{
    const void *const table = object ? *(const void *const *)object : 0;
    return table && (table == (const void *)fw_vt_func || table == (const void *)TRACK_VIEW_VT);
}

/* A page group is stock's send group: its page list is 13, 14 and 15. */
static int is_send_group(const uint8_t *group)
{
    const uint32_t *list = group ? (const uint32_t *)AT(group, GROUP_LIST) : 0;
    const uint8_t *end = group ? AT(group, GROUP_LIST_END) : 0;
    if (!list || end != (const uint8_t *)(list + SENDS)) return 0;
    for (unsigned int k = 0; k < SENDS; ++k)
        if (list[k] != SEND_PAGE_FIRST + k) return 0;
    return 1;
}

/* Stock's send page group, when it is the group the parameter pages show; 0 otherwise. */
static uint8_t *send_group(void)
{
    const uint8_t *pages = *(const uint8_t *const volatile *)PARAM_PAGES_AT;
    uint8_t *group = pages ? AT(pages, PAGES_GROUP) : 0;
    return is_send_group(group) ? group : 0;
}

/* The send page showing on the screen, 1 Delay to 3 Chorus; 0 for none: the parameter pages show the send group and
 * the main view is on top, or right under the view FUNC or TRK puts on top while held. */
static unsigned int send_page(const uint8_t *brain)
{
    uint8_t *const group = send_group();
    if (!group) return 0;
    const void *const top = top_object(brain);
    if (!is_main_view(top) && !(is_hold_view(top) && is_main_view(object_below_top(brain)))) return 0;
    const uint32_t index = *(const volatile uint32_t *)(group + GROUP_INDEX);
    return index < SENDS ? index + 1u : 0u;
}

/* UP on Delay or DOWN on Chorus: stock's index set one past the far end, so stock's own step (the index plus or minus
 * one, the header and the page redrawn) lands on Chorus or Delay. The tick checks the index (keep_index). */
static void wrap_index(uint32_t before)
{
    uint8_t *const group = send_group();
    if (!group) return;
    volatile uint32_t *const index = (volatile uint32_t *)(group + GROUP_INDEX);
    wrapped_group = group, wrapped_from = *index;
    *index = before;
}

/* The send group's index within its three pages after every tick. A wrap stock did not step (in a state the emulator
 * never showed) goes back to the page stock still shows; any other index out of range, 3 and up or wrapped below 0,
 * to the nearer end. The group the base wrapped is checked even when another group shows by then. */
static void keep_index(void)
{
    uint8_t *const groups[2] = { wrapped_group, send_group() };
    for (unsigned int k = 0; k < 2; ++k) {
        uint8_t *const group = groups[k];
        if (!is_send_group(group)) continue;
        volatile uint32_t *const index = (volatile uint32_t *)(group + GROUP_INDEX);
        const uint32_t was = *index;
        if (was < SENDS) continue;
        *index = k == 0 && wrapped_from < SENDS ? wrapped_from : (int32_t)was < 0 ? 0u : SENDS - 1u;
        dirty = 1;
    }
    wrapped_group = 0;
}

/* Stock's header message on the send page: its text, 0 for none, and the ticks it still shows. */
static const char *stock_message(const uint8_t *group, int32_t *left)
{
    const uint8_t *const header = group ? AT(group, GROUP_HEADER) : 0;
    *left = header ? *(const volatile int32_t *)(header + HEADER_TICKS) : 0;
    return header ? *(const char *const volatile *)(header + HEADER_TEXT) : 0;
}

/* The message is send page s's own title, as stock names the page ("Delay (1/3)"). */
static int is_title(const char *text, unsigned int s)
{
    if (!text) return 0;
    for (const char *name = SEND_NAMES[s]; *name; ++name, ++text)
        if (*text != *name) return 0;
    return text[0] == ' ' && text[1] == '(' && text[2] == (char)('1' + s) && text[3] == '/' && text[4] == '3' &&
           text[5] == ')' && !text[6];
}

/* Stock put up a message since the last look: another text, the same text again (its count started over), or new
 * words in the same place. Such a message other than the page's title ends a value the base shows in the header, so
 * stock's (VOL's Name=value, a routing's, any other) shows for as long as stock shows it. */
static void follow_stock_message(void)
{
    uint8_t *const group = send_group();
    if (!group || open) return;
    int32_t left;
    const char *const text = stock_message(group, &left);
    int changed = text != seen_text || left > seen_left;
    unsigned int k = 0;
    for (; text && k + 1u < sizeof seen_copy && text[k]; ++k) {
        changed |= seen_copy[k] != text[k];
        seen_copy[k] = text[k];
    }
    changed |= seen_copy[k] != 0;
    seen_copy[k] = 0;
    seen_text = text, seen_left = left;
    const uint32_t index = *(const volatile uint32_t *)(group + GROUP_INDEX);
    if (changed && turned_ticks && !(index < SENDS && is_title(text, index))) turned_ticks = 0, dirty = 1;
}

/* Keys the FX page keeps: it stays while they are pressed, with the setup page or a send's list open or not. */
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

/* The kit and wire keep stable slot numbers. Only the displayed rows are compact. */
#ifdef MODWERK_FX_PACKAGES
static unsigned int list_slot(unsigned int row)
{
    if (!row) return 0;
    for (unsigned i = 1; i < effect_count(); ++i) {
        const struct dt2_fx *fx = effect(i);
        if (fx && !(fx->flags & (sends ? DT2_FX_TRACK_ONLY : DT2_FX_SEND_ONLY)) && !--row) return i;
    }
    return effect_count();
}
static unsigned int list_count(void)
{
    unsigned n = 1;
    while (list_slot(n) < effect_count()) ++n;
    return n;
}
static unsigned int list_row(unsigned int number)
{
    for (unsigned r = 1; number && r < list_count(); ++r) if (list_slot(r) == number) return r;
    return 0;
}
#else
#define list_slot(n) (n)
#define list_row(n) (n)
#define list_count() effect_count()
#endif

/* UP, DOWN or LEVEL in a list: the cursor moves; nothing is loaded. */
static void move_cursor(int step)
{
    const int count = (int)list_count(), at = (int)cursor;
    int next = at + step;
    next = next < 0 ? 0 : next >= count ? count - 1 : next;
    if (next == at) return;
    cursor = (uint8_t)next;
    keep_in_view(cursor);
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
    uint32_t floor_cost = now;
#ifdef MODWERK_FX_PACKAGES
    const uint32_t before = reverb_mask(core_fx_choice, core_fx_send) & ~braked_now();
    const uint32_t after = reverb_mask(choice, send) & ~braked;
    /* Only a running first instance with eight complete, consecutive playing windows can
     * replace its provisional price with the observed peak. Charge the full second price. */
    if (before && !(before & (before - 1u)) && (after & before) && after != before &&
        played_windows >= 9u && !pending && !modwerk_machine_stopped() && seen_windows == mw_load_windows) {
        const struct dt2_fx *fx = effect(DT2_FX_MVRB);
        if (fx && floor_cost >= fx->first) floor_cost -= fx->first;
    }
#endif
    if (judged < FLOOR + floor_cost) judged = FLOOR + floor_cost;
    judged += next - now;
    return judged > LINE ? judged - LINE : 0;
}

/* Each load window (0.5 s): keep its dearest block, let measured picks go, and brake. */
static void watch(void)
{
    const uint32_t w = mw_load_windows, dearest = mw_dsp_wmax;
    if (w == seen_windows) return;
#ifdef MODWERK_FX_PACKAGES
    if (w != seen_windows + 1u || !dearest || dearest >= LINE || modwerk_machine_stopped()) played_windows = 0;
    else if (played_windows < 9u) ++played_windows;
#endif
    seen_windows = w;
    recent[w & 7u] = dearest;
    if (pending && w - pending_at >= 8u) pending = 0;
    const uint8_t stopped = (uint8_t)modwerk_machine_stopped();
    if (stopped && !was_stopped && braked_now()) {     /* at STOP, not while stopped */
        core_fx_braked = 0, core_fx_send_braked = 0, dirty = 1;
#ifdef MODWERK_FX_PACKAGES
        hold_second();
#endif
    }
#ifdef MODWERK_FX_PACKAGES
    if (held_voice && !over_line(core_fx_choice, core_fx_send, braked_now() & ~held_voice)) {
        core_fx_braked &= (uint16_t)~held_voice;
        core_fx_send_braked &= (uint8_t)~(held_voice >> SEND_BRAKED);
        held_voice = 0;
        played_windows = 0;
        pending += effect(DT2_FX_MVRB)->first;
        pending_at = w;
        dirty = 1;
    }
#endif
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
#ifdef MODWERK_FX_PACKAGES
    played_windows = 0;
#endif
    if (pick < TRACKS) core_fx_braked |= (uint16_t)(1u << pick);
    else core_fx_send_braked |= (uint8_t)(1u << (pick - TRACKS));
    braked_track = (uint8_t)pick, brake_ticks = 2 * TURN_TICKS, braked_at = w, hot = 0, dirty = 1;
}

static void refuse(uint8_t why)
{
    refusal = why, refused_ticks = 2 * TURN_TICKS, turned_ticks = 0;
}

/* Why pack turned these choices down: 6 a fifth effect, 7 a ninth record, 0 both. A missing effect counts too. */
static uint8_t full_kit(const uint8_t *choice, const uint8_t *send)
{
    uint32_t kinds = 0;
    unsigned int records = 0;
    for (unsigned int s = 0; s < TRACKS + SENDS; ++s) {
        unsigned int n = s < TRACKS ? choice[s] : send[s - TRACKS];
        n = n ? (effect(n) ? n : 0) : core_fx_absent[s];
        if (n) kinds |= 1u << n, records += records_of(s);
    }
    for (unsigned int k = 0; k < KIT_EFFECTS; ++k) kinds &= kinds - 1u;   /* what is left is past the four */
    return !kinds ? 7 : records > KIT_RECORDS ? 0 : 6;
}

/* YES: the effect under the cursor becomes the track's, with its initial setup values. */
static void choose(unsigned int track, unsigned int next)
{
    if (!next && core_fx_absent[track]) {
        core_fx_load_main(track, 0);
        core_fx_absent[track] = 0;
        save_edit(track);
        dirty = 1;
        return;
    }
    if (next >= effect_count() || next == core_fx_choice[track] || (next && !effect(next))) return;
    if (next && effect(next)->flags & DT2_FX_SEND_ONLY) { /* a send effect: a send's list offers it */
        refuse(2);
        return;
    }
    uint8_t choice[TRACKS];
    for (unsigned int t = 0; t < TRACKS; ++t) choice[t] = core_fx_choice[t];
    choice[track] = (uint8_t)next;
#ifdef MODWERK_FX_PACKAGES
    if (next == DT2_FX_MVRB) {
        uint32_t mask = reverb_mask(choice, core_fx_send);
        mask &= mask - 1u;
        if (mask & (mask - 1u)) { refuse(4); return; }
        if (mask && played_windows < 9u) { refuse(5); return; }
    }
#endif
    if (!pack(live_kit, choice, core_fx_send, 1)) {   /* the kit's block is full: the track keeps its effect */
        refuse(full_kit(choice, core_fx_send));        /* the header says why */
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
#ifdef MODWERK_FX_PACKAGES
    held_voice &= ~(1u << (track));
    played_windows = 0;
#endif
    core_fx_braked = (uint16_t)braked;
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        const struct dt2_fx_value *v = setup_value(next, i);
        core_fx_setup[track][i] = initial_of(v);
    }
    core_fx_choice[track] = (uint8_t)next;
    /* Keep the frame clearing this track until the stock values are safe. */
    if (next) core_fx_insert[track] = (uint8_t)next;
    core_fx_load_main(track, next);
    if (!next) core_fx_insert[track] = 0;
    core_fx_absent[track] = 0;
    save_edit(track);
    turned_ticks = 0;
    reset_encoders();
}

/* YES in a send's effect list: the send runs the effect with its defaults, or stock's own again. 1 when the send
 * holds it (now or already), 0 when it was refused. */
static int choose_send(unsigned int page, unsigned int next)
{
    if (next >= effect_count() || (next && !effect(next))) return 0;
    if (!next && core_fx_absent[TRACKS + page]) { core_fx_absent[TRACKS + page] = 0; save(); return 1; }
    if (next && (effect(next)->flags & DT2_FX_TRACK_ONLY)) return 0;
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
#ifdef MODWERK_FX_PACKAGES
    if (next == DT2_FX_MVRB) {
        uint32_t mask = reverb_mask(core_fx_choice, send);
        mask &= mask - 1u;
        if (mask & (mask - 1u)) { refuse(4); return 0; }
        if (mask && played_windows < 9u) { refuse(5); return 0; }
    }
#endif
    if (!pack(live_kit, core_fx_choice, send, 1)) {
        refuse(full_kit(core_fx_choice, send));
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
#ifdef MODWERK_FX_PACKAGES
    held_voice &= ~(1u << (SEND_BRAKED + page));
    played_windows = 0;
#endif
    core_fx_send_braked = (uint8_t)(braked >> SEND_BRAKED);
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        core_fx_send_values[page][i] = is_mix(main_value(next, i)) ? 127u : initial_of(main_value(next, i));
        core_fx_send_values[page][SETUP_VALUES + i] = initial_of(setup_value(next, i));
    }
    core_fx_absent[TRACKS + page] = 0;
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

/* YES on a send page: the send's effect list, the cursor on its effect, its setup values on the knobs. */
static void open_list(unsigned int s)
{
    open = 1, sends = 1, slot = (uint8_t)s, dirty = 1, turned_ticks = 0, refused_ticks = 0;
    cursor = list_row(core_fx_send[s]), top_row = 0;
    keep_in_view(cursor);
    reset_encoders();
}

static void close_page(void)
{
    open = 0, sends = 0, dirty = 1;
}

/* A send's list's keys; 1 takes the key. YES loads and goes back to the send page, NO goes back; the FX page's own
 * keys (FUNC, TRK, PLAY, STOP, the trigs) stay stock's and the list stays; any other key (FX, FUNC+FX, a page key, a
 * menu) closes it and goes on to stock. */
static int list_key(uint32_t key, int func, int repeat)
{
    if (func && key != FXK_FUNC) {
        close_page();
        return 0;
    }
    switch (key) {
    case FXK_UP: case FXK_DOWN:
        move_cursor(key == FXK_UP ? -1 : 1);
        return 1;
    case FXK_YES:
        if (repeat) return 1;                          /* YES held: one load, as the press that opened the list */
        if (choose_send(slot, list_slot(cursor))) close_page();
        else dirty = 1;                                /* refused: the header says why */
        return 1;
    case FXK_NO:
        close_page();
        return 1;
    default:
        if (fx_page_key(key)) return 0;
        close_page();
        return 0;
    }
}

/* Stock's send page: YES opens the send's list (taken: stock does nothing with it there); UP on Delay and DOWN on
 * Chorus, pressed fresh, wrap round, as FUNC+FX does, where stock's stop, and go on to stock. Everything else is
 * stock's alone: FUNC+FX (it cycles the pages), UP and DOWN in between, and the repeats of a held arrow, which stock
 * stops at the end. */
static int send_page_key(unsigned int page, uint32_t key, int func, int repeat)
{
    if (func || repeat) return 0;
    if (key == FXK_YES) {
        open_list(page - 1u);
        return 1;
    }
    if (key == FXK_UP && page == 1u) wrap_index(SENDS);
    if (key == FXK_DOWN && page == SENDS) wrap_index(UINT32_MAX);
    return 0;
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
    const int repeat = (flags & FXK_REPEAT) != 0;     /* stock's key scan repeating a held key */
    if (open && sends) {
        const int took = list_key(key, func, repeat);
        if (took) taken |= bit;
        return took;
    }
    if (!open) {
        const unsigned int page = send_page(brain);
        if (page && send_page_key(page, key, func, repeat)) {
            taken |= bit;
            return 1;
        }
        if (key != FXK_FX) {
            if (page_key(key)) on_fx = 0;
            closed_by_fx = 0;
            return 0;
        }
        if (func) {                                    /* FUNC+FX: stock's send pages */
            closed_by_fx = 0, on_fx = 0;
            return 0;
        }
        if (repeat) return 0;                          /* FX held: no second press of a double tap */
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
    const unsigned int track = active_track();
    if (repeat && (key == FXK_FX || key == FXK_NO || key == FXK_YES)) {   /* held: the one press it was */
        taken |= bit;
        return 1;
    }
    switch (key) {
    case FXK_FX: case FXK_NO:
        if (key == FXK_FX && func) {                   /* FUNC+FX: on to stock's send pages */
            close_page();
            on_fx = 0;
            return 0;
        }
        open = 0, dirty = 1;
        closed_by_fx = key == FXK_FX;
        break;
    case FXK_UP: case FXK_DOWN:
        move_cursor(key == FXK_UP ? -1 : 1);
        break;
    case FXK_YES:
        choose(track, list_slot(cursor));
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

/* A send page's knob places, A to H (0-7), for an effect's six main values: A, B, C over E, F, G; on Chorus, whose G
 * is stock's DEL routing, the sixth on D. TAKEN: the places the effect's page takes from stock (the rest, stock's
 * routings, stays stock's), D among them where it is a stock effect's own value. */
static const uint8_t MAIN_PLACE[SENDS][SETUP_VALUES] = { { 0, 1, 2, 4, 5, 6 }, { 0, 1, 2, 4, 5, 6 }, { 0, 1, 2, 4, 5, 3 } };
static const uint8_t TAKEN[SENDS] = { 0x7f, 0x7f, 0x3f };
static int main_at(unsigned int s, unsigned int place)
{
    for (unsigned int i = 0; i < SETUP_VALUES; ++i)
        if (MAIN_PLACE[s][i] == place) return (int)i;
    return -1;
}

/* A list of three to SHORT_LIST choices takes SHORT_LIST_DETENTS detents a choice, so a small turn cannot pass over one.
 * The value itself keeps the place inside its choice: each choice's zone is cut into that many equal places, and the
 * page, the kit and the engine go on reading the zone. The stops are the middles of the first and last zones. */
#define SHORT_LIST 9
#define SHORT_LIST_DETENTS 3
_Static_assert(SHORT_LIST * SHORT_LIST_DETENTS <= 64, "each place needs a value of its own");

/* Otherwise each detent advances a choice. On a send, spread the three BANK positions
 * across the dial so a quick turn can stop in the middle. Store the position
 * in that slot's own seven-bit value. The display and engine use the same zones. */
static void turn_value(uint8_t *values, int i, const struct dt2_fx_value *value, int32_t *event)
{
    const int detents = event[4] < -128 ? -128 : event[4] > 128 ? 128 : (int)event[4];
    const int delta = fw_enc_list(&encoders, event, fw_enc_param) / 256;
    const int steps = (int)words_in(value);
    int v;
    if (steps == 3 && value->label && same_tag(value->label, "BANK")) {
        v = values[i] + 4 * detents;
        v = v < 21 ? 21 : v > 106 ? 106 : v;          /* centre to centre, ten or eleven detents across MV2 */
    } else if (steps >= 3 && steps <= SHORT_LIST) {
        const int places = steps * SHORT_LIST_DETENTS, first = SHORT_LIST_DETENTS / 2, last = places - 1 - first;
        int place = (int)values[i] * places / 128;
        place = (place < first ? first : place > last ? last : place) + detents;
        place = place < first ? first : place > last ? last : place;
        v = (int)fx_step_word((unsigned)place, (unsigned)places);
    } else if (steps) {
        int zone = (int)values[i] * steps / 128 + detents;
        zone = zone < 0 ? 0 : zone >= steps ? steps - 1 : zone;
        v = (int)fx_step_word((unsigned)zone, (unsigned)steps);
    } else {
        v = (int)values[i] + delta;
    }
    v = v < 0 ? 0 : v > 127 ? 127 : v;
    if (values[i] != (uint8_t)v) {
        values[i] = (uint8_t)v;
        save();
    }
    turned = (uint8_t)i, turned_ticks = TURN_TICKS, refused_ticks = 0, dirty = 1;
}

/* ev_enc. In a list, knobs B, C, D, F, G and H set the values drawn in their places (the list takes A's column): on FX
 * Setup the track's setup values, in a send's list its setup values; A and E do nothing; LEVEL moves the cursor, as on
 * the Octatrack. On a send page with a module effect, the knobs in the effect's places set its main values; the rest
 * (LEVEL for VOL, the routings) stay stock's, and so does the header message stock shows for them
 * (follow_stock_message). */
int core_fx_setup_enc(const uint8_t *brain, int32_t *event)
{
    static const int8_t SETUP_OF[9] = { -1, -1, 0, 1, 2, -1, 3, 4, 5 };
    const int32_t encoder = event[3];
    if (!open) {
        const unsigned int page = send_page(brain);
        const unsigned int s = page - 1u;
#ifdef MODWERK_FX_PACKAGES
        /* The six insert positions still hold the missing engine's settings.
         * Leave the two normal send controls and every other page available. */
        if (!page && on_fx && encoder >= 1 && encoder <= 8 && SETUP_OF[encoder] >= 0 &&
            core_fx_absent[active_track()] && main_view_on_top(brain))
            return 1;
#endif
        if (!page || !effect(core_fx_send[s]) || encoder < 1 || encoder > 8 || !(TAKEN[s] >> (encoder - 1) & 1u))
            return 0;
        const int i = main_at(s, (unsigned int)encoder - 1u);
        const struct dt2_fx_value *value = i < 0 ? 0 : send_value(core_fx_send[s], (unsigned int)i);
        if (value) {
            turn_value(core_fx_send_values[s], i, value, event);
            turned_send = (uint8_t)s;
        }
        return 1;
    }
    if (encoder == FXK_LEVEL) {                        /* one row a detent: the raw count */
        const int32_t detents = event[4];
        const int32_t most = (int32_t)effect_count();
        move_cursor(detents < -most ? -(int)most : detents > most ? (int)most : (int)detents);
        return 1;
    }
    if (encoder < 1 || encoder > 8) return 0;
    const unsigned int track = active_track();
    const int i = SETUP_OF[encoder];
    uint8_t *values = sends ? core_fx_send_values[slot] + SETUP_VALUES : core_fx_setup[track];
    const struct dt2_fx_value *value = i < 0 ? 0 : setup_value(sends ? core_fx_send[slot] : core_fx_choice[track], (unsigned int)i);
    if (value) turn_value(values, i, value, event);
    return 1;
}

/* ev_tick: redraw when something changed or the active track did. */
void core_fx_setup_tick(uint8_t *ctrl)
{
    ++ticks;
#ifdef MODWERK_FX_PACKAGES
    const uint32_t ready = dt2_fx_ready;
    if (ready != available) {
        available = ready;
        reload = 1;
        close_page(); /* never interpret a stale cursor as a different choice */
    }
#endif
    follow_kit();
    watch();
    follow_send_names();
    if (brake_ticks && !--brake_ticks) dirty = 1;
    const uint32_t asked = core_fx_asked;
    if (asked != asked_seen) on_fx = core_fx_asked_page == FX_PAGE;   /* the page that asks shows */
    asked_seen = asked;
    /* Not the main view on top: holding TRK puts stock's track chooser there, and the page stays open over it.
     * Menus close the page through their keys. */
    if (open && !sends && !on_fx) open = 0, dirty = 1;
    /* A send's list stays while its send page is in sight under it; a menu or prompt on top closes it. */
    if (open && sends && send_page((const uint8_t *)fw_brain()) != slot + 1u) close_page();
    if (open && !sends) {
        const unsigned int track = active_track();
        if (track != shown_track) {
            shown_track = (uint8_t)track;
            cursor = list_row(core_fx_choice[track]);
            keep_in_view(cursor);
            reset_encoders();
            turned_ticks = 0;
            dirty = 1;
        }
    }
    keep_index();
    follow_stock_message();
    if (turned_ticks && !--turned_ticks) dirty = 1;
    if (refused_ticks && !--refused_ticks) dirty = 1;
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

/* A value in a knob's place: a choice as its word where the knob would be (as stock draws its routings and modes),
 * the label below; an amount as stock's knob, its value in the label's place while turned; none as stock's empty
 * slot. */
static void draw_value(void *bmp, int cx, int cy, const struct dt2_fx_value *v, unsigned int value, int show)
{
    if (!v) {
        empty_slot(bmp, cx, cy);
        return;
    }
    if (words_in(v)) {
        fw_textf(bmp, fw_font, cx, cy - 3, TEXT_CENTER, "%s", v->words[value * words_in(v) / 128u]);
        fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%s", v->label);
        return;
    }
    char text[8];
    knob(bmp, cx, cy, value);
    if (show) shown_value(text, v, value);
    fw_textf(bmp, fw_font, cx, cy - 15, TEXT_CENTER, "%s", show ? text : v->label);
}

/* The list column, six rows of 8 from the top: entry `loaded` a solid bar, as the Octatrack's, the cursor elsewhere
 * an outline, marks for more above and below. */
static void draw_list(void *bmp, unsigned int count, unsigned int top, unsigned int at, unsigned int loaded,
                      const char *(*name)(unsigned int))
{
    for (unsigned int r = 0; r < LIST_ROWS && top + r < count; ++r) {
        const unsigned int i = top + r;
        const int y = 46 - 9 * (int)r;                 /* rows from 46 down to 1: an outline fits from 53 to 0 */
        /* the name's five rows are y + 1 to y + 5, its columns from 2 */
        fw_textf(bmp, fw_font_narrow, 2, y + 1, TEXT_LEFT, "%s", name(list_slot(i)));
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

/* The knob grid of a list: the six values value_of gives for choice, in B, C, D and F, G, H's places. */
static void draw_values(void *bmp, unsigned int choice, const uint8_t *values,
                        const struct dt2_fx_value *(*value_of)(unsigned int, unsigned int))
{
    for (unsigned int i = 0; i < SETUP_VALUES; ++i)
        draw_value(bmp, 59 + 26 * (int)(i % 3u), i < 3u ? 42 : 15, value_of(choice, i), values[i],
                   turned_ticks && turned == i);
}

/* A track's list names its entries; a send's names entry 0 after the send's stock effect. */
static const char *send_effect_name(unsigned int i) { return i ? effect_name(i) : SEND_EFFECTS[slot]; }

/* The slot selector, in the place of stock's icon box (measured on its send pages: x 0-14, y 27-50, the corners
 * open), four columns wider: a row a send, the send showing inverted. A row names stock's effect as its icon does, a
 * module effect by its tag, in the list's font. */
#define BOX_RIGHT 18
#define BOX_BOTTOM 27
#define BOX_TOP 50
/* A row's name's lowest line; its bar a line past each side: the first and last bars meet the frame, as a tab. */
static const int8_t SELECTOR_Y[SENDS] = { 44, 37, 29 };
static void draw_selector(void *bmp, unsigned int showing)
{
    fw_fillrect(bmp, 0, BOX_BOTTOM, BOX_RIGHT, BOX_TOP, CLEAR);
    fw_fillrect(bmp, 1, BOX_TOP, BOX_RIGHT - 1, BOX_TOP, SET);
    fw_fillrect(bmp, 1, BOX_BOTTOM, BOX_RIGHT - 1, BOX_BOTTOM, SET);
    fw_fillrect(bmp, 0, BOX_BOTTOM + 1, 0, BOX_TOP - 1, SET);
    fw_fillrect(bmp, BOX_RIGHT, BOX_BOTTOM + 1, BOX_RIGHT, BOX_TOP - 1, SET);
    for (unsigned int k = 0; k < SENDS; ++k) {
        const struct dt2_fx *fx = effect(core_fx_send[k]);
        char name[5];
        unsigned int n = 0;
        const char *from = fx ? fx->tag : SEND_ICONS[k];
        while (n < 4u && from[n] > ' ' && from[n] < 127) name[n] = from[n], ++n;
        name[n] = 0;
        if (fx && repeated_send(k)) {
            number_slot(name, n, 4, k);
            if (n < 4u) ++n;
        }
        const int y = SELECTOR_Y[k];
        const int width = n ? 4 * (int)n - 1 : 0;      /* three columns a glyph and one between */
        fw_textf(bmp, fw_font_narrow, 1 + (BOX_RIGHT - 1 - width + 1) / 2, y, TEXT_LEFT, "%s", name);
        if (k == showing) fw_fillrect(bmp, 1, y - 1, BOX_RIGHT - 1, y + 5, INVERT);
    }
}

/* The composed frame (OS 1.17's bitmap, read from its fill routine): its width, height, words a column and the words,
 * a column of 64 pixels in two words, the lowest y the top bit of the first. */
struct fw_bitmap { uint32_t head, width, height, stride; const uint32_t *data; };
static int pixel(const void *bmp, int x, int y)
{
    const struct fw_bitmap *b = bmp;
    if (x < 0 || y < 0 || (uint32_t)x >= b->width || (uint32_t)y >= b->height) return 0;
    return (int)(b->data[(uint32_t)x * b->stride + ((uint32_t)y >> 5)] >> (31u - ((uint32_t)y & 31u)) & 1u);
}
/* Where stock's message bar is: a solid bar whose lowest line is unbroken from x 19 to 126, at y 54 once in place and
 * higher while it slides in or out over the pattern's name. The line's y, or -1 for none: the pattern's name, which
 * stock shows otherwise, has no unbroken line. Which message the bar holds is read from stock's header object
 * (stock_message), not from the pixels. */
static int title_bottom(const void *bmp)
{
    for (int y = 54; y <= 63; ++y) {
        int x = 19;
        while (x <= 126 && pixel(bmp, x, y)) ++x;
        if (x > 126) return y;
    }
    return -1;
}

/* The base's line in stock's bar, which slides: the bar's lowest line at `bottom`, 54 in place and up to 63 while it
 * slides in or out, the line 2 lines over it. Stock's own line slides with its bar from the first frame, its rows past
 * the top of the screen cut off, so the base's does the same: header_begin keeps the frame's header rows (54-63, a
 * column's second word, bits 9-0) and clears them, the text is drawn where it sits in place (y 56), and header_end
 * moves its rows up by the bar's offset, drops what passes row 63, and puts back stock's rows under the bar with the
 * bar and the text inverted over them. No text is drawn past the frame. 0 when the frame is not OS 1.17's 128 x 64.
 * Over stock's own bar the last column (x 127) stays stock's: its corners are rounded there, at every slide position. */
#define HEADER_LEFT 18
static uint32_t header_kept[128];
static int header_begin(void *bmp, int right)
{
    const struct fw_bitmap *b = bmp;
    if (b->width != 128u || b->height != 64u || b->stride != 2u) return 0;
    for (int x = HEADER_LEFT; x <= right; ++x) header_kept[x] = b->data[x * 2 + 1];
    fw_fillrect(bmp, HEADER_LEFT, 54, right, 63, CLEAR);
    return 1;
}
static void header_end(void *bmp, int bottom, int right)
{
    const struct fw_bitmap *b = bmp;
    uint32_t *const data = (uint32_t *)(uintptr_t)b->data;
    const uint32_t bar = (UINT32_C(1) << (64 - bottom)) - 1u;   /* rows bottom-63 */
    for (int x = HEADER_LEFT; x <= right; ++x) {
        const uint32_t text = (data[x * 2 + 1] & 0x3ffu) >> (bottom - 54);
        data[x * 2 + 1] = (header_kept[x] & ~bar) | (bar & ~text);
    }
}

/* Stock's send page for send s: the selector; with a module effect, its main values in their places over stock's
 * knobs, and its name and slot in the header. */
static void draw_send_page(void *bmp, unsigned int s)
{
    draw_selector(bmp, s);
    const unsigned int choice = core_fx_send[s];
    const struct dt2_fx *fx = effect(choice);
    if (!fx) return;                                   /* stock's effect: the rest is stock's page */
    for (unsigned int place = 0; place < 8u; ++place) {
        if (!(TAKEN[s] >> place & 1u)) continue;
        const int x0 = 20 + 26 * (int)(place % 4u), y0 = place < 4u ? 27 : 0;
        fw_fillrect(bmp, x0, y0, x0 + 25, y0 + 26, CLEAR);
        const int i = main_at(s, place);
        draw_value(bmp, 33 + 26 * (int)(place % 4u), place < 4u ? 42 : 15,
                   i < 0 ? 0 : send_value(choice, (unsigned int)i), i < 0 ? 0u : core_fx_send_values[s][i],
                   i >= 0 && turned_ticks && turned_send == s && turned == (unsigned int)i);
    }
    /* The header: a value turned here, as stock names a turned value, until stock puts up a message of its own; else,
     * while stock's message is this page's title, the effect's list name and the slot (FLANGER (1/3)), in stock's bar
     * wherever it has slid to. Any other message of stock's (a Name=value of VOL or a routing, any other) is left as
     * stock draws it, for as long as stock shows it. */
    follow_stock_message();
    const struct dt2_fx_value *v = turned_ticks && turned_send == s ? send_value(choice, turned) : 0;
    int32_t left;
    if (brake_ticks || (!v && !is_title(stock_message(send_group(), &left), s))) return;
    const int bottom = v ? 54 : title_bottom(bmp);     /* the bar's lowest line: its text 2 lines up */
    if (bottom < 0) return;
    const int right = title_bottom(bmp) == bottom ? 126 : 127;   /* over stock's bar, or a bar of the base's own */
    const int kept = header_begin(bmp, right);         /* else not OS 1.17's frame: the line once all of it shows */
    if (!kept) fw_fillrect(bmp, HEADER_LEFT, bottom, 127, 63, CLEAR);
    if (v) {
        char text[8];
        shown_value(text, v, core_fx_send_values[s][turned]);
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s=%s", v->name, text);
    } else if (kept || bottom <= 56) {                 /* in place; header_end slides it with the bar */
        fw_textf(bmp, FONT_HEADER, 19, kept ? 56 : bottom + 2, TEXT_LEFT, "%s (%u/3)", effect_name(choice), s + 1u);
    }
    if (kept) header_end(bmp, bottom, right);
    else fw_fillrect(bmp, HEADER_LEFT, bottom, 127, 63, INVERT);
}

static void brake_header(void *bmp)
{
    if (braked_track < TRACKS)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "BUSY: %s T%u OFF", effect_name(core_fx_choice[braked_track]),
                 braked_track + 1u);
    else
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "BUSY: %s %s OFF",
                 effect_name(core_fx_send[braked_track - TRACKS]), send_label(braked_track - TRACKS));
}

#ifdef MODWERK_FX_PACKAGES
const char *core_fx_step_label(unsigned int track, unsigned int i);
static void draw_insert_steps(void *bmp, unsigned int track)
{
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) {
        const char *label = core_fx_step_label(track, i);
        if (!label) continue;
        const int x = 59 + 26 * (int)(i % 3u), y = i < 3u ? 42 : 15;
        fw_fillrect(bmp, x - 12, y - 9, x + 12, y + 9, CLEAR);
        fw_textf(bmp, fw_font, x, y - 3, TEXT_CENTER, "%s", label);
    }
}
#endif

/* ev_draw: (bitmap, controller), y counted from the bottom. Stock's geometry, measured on its FX page: knob columns
 * centred at x 33, 59, 85 and 111 (A to D; in a list B, C and D's places, the list taking the left column and A's),
 * rings centred at y 42 and 15, labels in fw_font with their last row at y 27 and 0. */
void core_fx_setup_draw(void *bmp, const uint8_t *ctrl)
{
    (void)ctrl;
    const unsigned int track = active_track();
    if (!open) {
        const uint8_t *const brain = (const uint8_t *)fw_brain();
        const unsigned int page = send_page(brain);
        if (page) {
            draw_send_page(bmp, page - 1u);
        } else if (on_fx && (core_fx_insert[track] || core_fx_absent[track]) && main_view_on_top(brain)) {
#ifdef MODWERK_FX_PACKAGES
            if (core_fx_absent[track]) {
                const char *tag = core_fx[core_fx_absent[track] - 1u]->tag;
                char short_name[5] = {tag[0], tag[1], tag[2], tag[3], 0};
                fw_fillrect(bmp, DIVIDER_X, 0, 127, 52, CLEAR);
                fw_textf(bmp, fw_font, 86, 35, TEXT_CENTER, "%s MISSING", short_name);
                fw_textf(bmp, fw_font, 86, 17, TEXT_CENTER, "DOUBLE TAP FX");
                fw_textf(bmp, fw_font, 86, 6, TEXT_CENTER, "TO REPLACE");
            } else draw_insert_steps(bmp, track);
#endif
            /* the FX page of an insert track: a dotted rule between the two sends and the insert's knobs */
            for (int y = 5; y <= 45; y += 4) dot(bmp, DIVIDER_X, y); /* light, clear of the header and labels */
        }
        if (brake_ticks && (page || main_view_on_top(brain))) {   /* the brake names what went, on any page */
            fw_fillrect(bmp, 18, 54, 127, 63, CLEAR);
            brake_header(bmp);
            fw_fillrect(bmp, 18, 54, 127, 63, INVERT);
        }
        return;
    }
    /* FX Setup: the track's list and setup values; a send's list: its setup values */
    const unsigned int choice = sends ? core_fx_send[slot] : core_fx_choice[track];
    const uint8_t *values = sends ? core_fx_send_values[slot] + SETUP_VALUES : core_fx_setup[track];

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
#ifdef MODWERK_FX_PACKAGES
    else if (refused_ticks && refusal == 4)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 2 Midiverbs");
    else if (refused_ticks && refusal == 5)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Play 5s to measure");
#endif
    else if (refused_ticks && refusal == 6)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 4 FX types");
    else if (refused_ticks && refusal == 7)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 8 FX slots");
    else if (refused_ticks)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "Max 4 FX, 8 slots");
    else if (turned_ticks && setup_value(choice, turned)) {
        const struct dt2_fx_value *v = setup_value(choice, turned);
        char text[8];
        shown_value(text, v, values[turned]);
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s=%s", v->name, text);
    }
    else if (sends)
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "%s Setup (%u/3)", SEND_NAMES[slot], slot + 1u);
    else
        fw_textf(bmp, FONT_HEADER, 19, 56, TEXT_LEFT, "FX Setup");
    fw_fillrect(bmp, 18, 54, 127, 63, INVERT);

    draw_list(bmp, list_count(), top_row, cursor, list_row(choice), sends ? send_effect_name : effect_name);
    draw_values(bmp, choice, values, setup_value);
}
