/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Insert effects on the FX page (OS 1.17): the page and the frame. Development bases only until the proofs in
 * docs/verification/2026-12-10-digitakt-ii-insert-fx.md have passed.
 *
 * A track with an insert shows it on the FX page: the delay send on A and the reverb send on E, the insert's six main
 * values on knobs B, C, D and F, G, H. A ported effect keeps its Octatrack knob places: the Octatrack's top row A, B, C
 * on B, C, D and its bottom row D, E, F on F, G, H; a knob the effect does not use shows stock's empty slot. Each value
 * draws as the stock parameter of its kind draws: a plain amount as Resonance (a knob and its number), a value centred
 * on 64 as Env. Depth (a centred knob, -64 to +63), never as Overdrive, whose picture changes with its value. The main values are the track's own stock FX parameters under the
 * insert's names (bit reduction, overdrive, sample rate reduction, the two routings and the chorus send), so trig
 * locks, LFOs, MIDI and saved kits treat them as stock's. A track on Default keeps the stock page.
 *
 * The page descriptor lookup (mixer-entry.s) asks here for every page a view opens or draws. The parameter rows are
 * one table for all tracks, so they carry the names and ranges of the active track's choice, the way machine-knobs.c
 * names an added machine's knobs: an insert's names while a track with an insert is active, stock's otherwise.
 *
 * The frame: stock sends the sound chip 0x802 bytes every audio frame, with a 0x60-byte block of 48 halfwords for
 * each track from +0xdc. A block carries the track's values as they sound now, trig locks and LFOs applied (the
 * ColdFire computes both). For a track with an insert the sound chip's receiver takes the six main values from the
 * block for the effect and clears them before stock reads them, so stock's bit reduction, overdrive, sample rate
 * reduction and chorus send do nothing on that track; until its echo shows it holding the track's choice, this side
 * clears them itself (the mailbox, below).
 *
 * How it joins the lookup, while it is a development part: a development base builds every C file with
 * -Dcore_mixer_descriptor=core_mixer_pages_descriptor (base.json), so mixer.c's answer has that name there and the
 * lookup's entry, which is assembly and keeps the name core_mixer_descriptor, reaches this file's function first.
 * The release base's sources and bytes stay as pinned. When this ships, the file moves to modwerk/, mixer.c calls
 * it and the flag goes.
 */
#include <stdint.h>
#include "mk2/core.h"
#include "mk2/fx.h"

#undef core_mixer_descriptor
extern const void *core_mixer_pages_descriptor(uint32_t page); /* mixer.c's, under its development name */
const void *core_mixer_descriptor(uint32_t page);

#define PARAMS ((uint32_t *)0x4020f59cu)        /* 275 rows of 0x3c bytes (machine-knobs.c) */
#define ROW_WORDS 15u
#define ROW_MAX 3u                              /* +0x0c, the value << 8 */
#define ROW_NAME 10u                            /* +0x28 */
#define ROW_SHORT 12u                           /* +0x30 */
#define ROW_FORMATTER 13u                       /* +0x34 */
/* A parameter's widget (the per-code objects of machine-knobs.c's note, 0x44 bytes each, built at start-up): words 0,
 * 2 and 4 are its kind (a knob or a two-way switch) and the function pairs at +0x1c and +0x3c draw its picture and
 * its value. A page reads them when it opens or the active track changes. An insert's values take their kind's
 * donor's (below). */
#define WIDGETS ((uint32_t *)0x4293c040u)
#define WIDGET_WORDS 17u
static const uint8_t WIDGET_LOOK[] = { 0, 2, 4, 7, 8, 15, 16 };
/* The stock parameters each kind of value borrows its widget and formatter from (OS 1.17's parameter table). */
static const uint16_t KIND_DONOR[3] = { 37, 49, 82 };    /* Filter Resonance, Filter Env. Depth, LFO 1 Trig Mode */
#define LOOK_WORDS (sizeof WIDGET_LOOK)
#define PAGES ((const uint32_t *)0x4293ba94u)   /* 44-byte page descriptors, ids up to 32: eight codes from +8 */
#define PAGE_WORDS 11u
#define FX_PAGE 12u
#define TRACKS 16u
#define PATTERN_TRACK_VIEW 0x30u
#define MAIN_VALUES 6u

enum {
    CHORUS_SEND = 67, DELAY_SEND = 68, REVERB_SEND = 69,
    BIT_REDUCTION = 255, SAMPLE_RATE = 256, SAMPLE_RATE_ROUTING = 257, OVERDRIVE = 258, OVERDRIVE_ROUTING = 259,
};

/* The main values' parameter codes, in the effect's knob order (the Octatrack's A-F), and their places among a
 * descriptor's eight: B, C, D, F, G, H. */
static const uint16_t MAIN_CODE[MAIN_VALUES] = {
    BIT_REDUCTION, OVERDRIVE, SAMPLE_RATE, SAMPLE_RATE_ROUTING, CHORUS_SEND, OVERDRIVE_ROUTING,
};
static const uint8_t MAIN_KNOB[MAIN_VALUES] = { 1, 2, 3, 5, 6, 7 };
/* And their halfwords in a track's block of the frame. The sends beside them: delay 35, reverb 36. */
static const uint8_t MAIN_HALF[MAIN_VALUES] = { 42, 45, 43, 44, 37, 46 };
#define FRAME_DATA_BYTES 0x802u
#define FRAME_BYTES 0xabcu
#define FRAME_TRACKS 0xdcu
#define FRAME_TRACK_BYTES 0x60u

/* The effects: core_fx (digitakt-ii/tables/6), a track's choice its place in it plus one (insert-fx-setup.c). */
extern const struct dt2_fx *const core_fx[DT2_FX_COUNT];
static const struct dt2_fx *effect_of(unsigned int number)
{
    unsigned int n = 0;
    while (n < DT2_FX_COUNT && core_fx[n]) ++n;
    const struct dt2_fx *fx = number && number <= n ? core_fx[number - 1u] : 0;
    return fx && fx->magic == DT2_FX_MAGIC ? fx : 0;
}

/* Each track's choice: 0 Default, else its insert (insert-fx-setup.c sets it from the kit on's saved block). */
uint8_t core_fx_insert[TRACKS];
extern uint16_t core_fx_braked;                 /* insert-fx-setup.c: the guard's braked tracks */

static uint32_t page[PAGE_WORDS];
static struct { uint32_t max, name, shortname, formatter, look[LOOK_WORDS]; } stock[MAIN_VALUES];
static const struct dt2_fx *shown;

/* A choice (STEPPED) on the FX page: stock's text widget (LFO Trig Mode's), a value 0 to steps - 1, one a detent, shown
 * as its word by the formatter of its knob position. The frame handler gives the effect the middle of the value's zone
 * of 0-127, as the setup values carry it. A formatter is (value << 8, text out); stock's end by copying their text
 * with 0x40000e82 (out, text), as machine-knobs.c's do. */
#define COPY_TEXT ((void (*)(char *, const char *))0x40000e82u)
static uint32_t steps_of(const struct dt2_fx_value *v)
{
    uint32_t n = 0;
    while (v && v->kind == DT2_FX_STEPPED && v->words && n < 128u && v->words[n]) ++n;
    return n >= 2u ? n : 0u;
}
static const char *const *main_words[MAIN_VALUES];
static uint32_t main_steps[MAIN_VALUES];
typedef void formatter_fn(int32_t value, char *out);
static void format_word(uint32_t i, int32_t value, char *out)
{
    int32_t k = value >> 8;
    k = k < 0 ? 0 : k >= (int32_t)main_steps[i] ? (int32_t)main_steps[i] - 1 : k;
    COPY_TEXT(out, main_words[i][k]);
}
static void format_0(int32_t value, char *out) { format_word(0, value, out); }
static void format_1(int32_t value, char *out) { format_word(1, value, out); }
static void format_2(int32_t value, char *out) { format_word(2, value, out); }
static void format_3(int32_t value, char *out) { format_word(3, value, out); }
static void format_4(int32_t value, char *out) { format_word(4, value, out); }
static void format_5(int32_t value, char *out) { format_word(5, value, out); }
static formatter_fn *const WORD_FORMATTERS[MAIN_VALUES] = { format_0, format_1, format_2, format_3, format_4, format_5 };

/* insert-fx-setup.c names the sends after the effects they run, row 67 (the chorus send, G here) among them: it keeps
 * stock's words from before any change, and gives the words that row shows now when an insert gives it back. */
void core_fx_send_rows_capture(void);
void core_fx_send_row_words(uint32_t code, uint32_t *name, uint32_t *label);
int core_fx_insert_showing(void) { return shown != 0; }

static void show(const struct dt2_fx *insert)
{
    core_fx_send_rows_capture();
    for (uint32_t i = 0; i < MAIN_VALUES; ++i) {
        /* the donor's look and formatter: stock's, as nothing is ever written to the donors */
        const struct dt2_fx_value *v = insert && insert->main[i].name ? &insert->main[i] : 0;
        const uint32_t donor = v ? KIND_DONOR[steps_of(v) ? DT2_FX_STEPPED : v->kind == DT2_FX_BIPOLAR ? DT2_FX_BIPOLAR : DT2_FX_PLAIN] : 0u;
        uint32_t *row = &PARAMS[MAIN_CODE[i] * ROW_WORDS];
        uint32_t *widget = &WIDGETS[MAIN_CODE[i] * WIDGET_WORDS];
        if (!shown) {
            for (uint32_t w = 0; w < LOOK_WORDS; ++w) {
                stock[i].look[w] = widget[WIDGET_LOOK[w]];
            }
            stock[i].max = row[ROW_MAX];
            stock[i].name = row[ROW_NAME];
            stock[i].shortname = row[ROW_SHORT];
            stock[i].formatter = row[ROW_FORMATTER];
        }
        for (uint32_t w = 0; w < LOOK_WORDS; ++w) {
            widget[WIDGET_LOOK[w]] = v ? WIDGETS[donor * WIDGET_WORDS + WIDGET_LOOK[w]] : stock[i].look[w];
        }
        const uint32_t steps = steps_of(v);
        if (steps) {
            main_words[i] = v->words, main_steps[i] = steps;
        }
        if (v) {
            row[ROW_MAX] = (steps ? steps - 1u : 127u) << 8;
            row[ROW_NAME] = (uint32_t)v->name;
            row[ROW_SHORT] = (uint32_t)v->label;
            row[ROW_FORMATTER] = steps ? (uint32_t)WORD_FORMATTERS[i] : PARAMS[donor * ROW_WORDS + ROW_FORMATTER];
        } else {
            row[ROW_MAX] = stock[i].max;
            row[ROW_NAME] = stock[i].name;
            row[ROW_SHORT] = stock[i].shortname;
            if (MAIN_CODE[i] == CHORUS_SEND)            /* the chorus send's words: stock's, or its effect's */
                core_fx_send_row_words(CHORUS_SEND, &row[ROW_NAME], &row[ROW_SHORT]);
            row[ROW_FORMATTER] = stock[i].formatter;
        }
    }
    shown = insert;
}

/* The FX page's descriptor for the active track when it has an insert, 0 for stock's. */
static const void *insert_descriptor(uint32_t id)
{
    const uint8_t *const ui = fw_pattern_ui;
    const unsigned int track = ui ? fw_track_at(ui + PATTERN_TRACK_VIEW) : TRACKS;
    const unsigned int number = track < TRACKS ? core_fx_insert[track] : 0;
    const struct dt2_fx *insert = effect_of(number);
    if (insert != shown) {
        show(insert);
    }
    if (id != FX_PAGE || !insert) {
        return 0;
    }
    const uint32_t *const fx = PAGES + FX_PAGE * PAGE_WORDS;
    for (uint32_t w = 0; w < PAGE_WORDS; ++w) {
        page[w] = fx[w];
    }
    for (uint32_t i = 0; i < MAIN_VALUES; ++i) {
        page[2u + MAIN_KNOB[i]] = insert->main[i].name ? MAIN_CODE[i] : 0u; /* 0: an empty slot */
    }
    page[2u + 0u] = DELAY_SEND;
    page[2u + 4u] = REVERB_SEND;
    return page;
}

/* A track's stored values: the kit's track sound at TRACK_SOUNDS + 0x34 + 0x450 * t (voices.c) holds one halfword a
 * sound slot from +0x14, which stock's sound load (0x4002d47e) copies to the targets the sound chip follows. */
#define TRACK_SOUNDS (*(const volatile uint32_t *)0x80004704u)
#define SOUND_STRIDE 0x450u
#define TARGETS ((volatile uint16_t *)0x80003362u)
#define TARGET_COUNT 71u
#define ROW_SLOT 1u                             /* +0x04, the sound slot */
#define ROW_DEFAULT 4u                          /* +0x10, the value << 8 */

/* A new choice on a track: its six main values start at the effect's initial values (a knob it leaves unused, and
 * Default, at stock's defaults), in the kit's sound, which the page shows and a save keeps, and in the targets. */
void core_fx_load_main(unsigned int track, unsigned int number)
{
    const struct dt2_fx *fx = effect_of(number);
    if (track >= TRACKS || !TRACK_SOUNDS) return;
    volatile uint16_t *const sound = (volatile uint16_t *)(TRACK_SOUNDS + 0x34u + SOUND_STRIDE * track + 0x14u);
    for (uint32_t i = 0; i < MAIN_VALUES; ++i) {
        const uint32_t *row = &PARAMS[MAIN_CODE[i] * ROW_WORDS];
        const uint32_t slot = row[ROW_SLOT];
        if (slot >= TARGET_COUNT) continue;
        const struct dt2_fx_value *v = fx && fx->main[i].name ? &fx->main[i] : 0;
        const uint32_t steps = steps_of(v), initial = v ? v->initial & 127u : 0u;
        const uint16_t value = v ? (uint16_t)((steps ? initial * steps / 128u : initial) << 8) : (uint16_t)row[ROW_DEFAULT];
        sound[slot] = value;
        TARGETS[TARGET_COUNT * track + slot] = value;
    }
}

/* The lookup's last question and how many there were: insert-fx-setup.c tells from them whether the FX page shows. */
volatile uint32_t core_fx_asked_page, core_fx_asked;
const void *core_mixer_descriptor(uint32_t id)
{
    core_fx_asked_page = id, core_fx_asked++;
    const void *insert = insert_descriptor(id);
    const void *page = insert ? insert : core_mixer_pages_descriptor(id);
    return page;
}

/* The sound chip's insert mailbox (dt2-sharc.ts, planDt2Inserts), the frame tail's words 0-15, written every frame:
 * word 0 the magic << 16 | a check, word 1 seq << 24 | the project generation (low four bits) << 19 | pairs used << 16
 * | the tracks cleared here, words 2 and 3 each
 * track's choice (four bits a track, track 1 lowest), words 4-15 six pairs {track << 8 | slot, value << 8}. A track's
 * slots: 0-5 its main values, 6-11 its setup values. The tail's words travel as machine-frame.c's do.
 *
 * The sound chip clears the six main values of every track it holds an insert for, and keeps them for the effect. So
 * that stock's tone stage never hears them before it holds the choice (a new choice, a sound chip without the
 * receiver, a lost reply), this side clears a track too until the sound chip's echo shows it holding that track's
 * choice: an echo less than ECHO_FRESH frames old that took a mailbox carrying the choice. While it clears a track it
 * sets the track's bit, so the sound chip keeps its last values rather than the zeros, and every other frame one such
 * track, in turn, sends its six as pairs. The other frames' pairs carry setup values: changed ones first, then each
 * live one in turn, so a lost frame heals within eight frames. */
#ifndef DSP_QUEUE
#define DSP_QUEUE 0x400cd48cu                  /* where stock keeps the transfer's halfword queue */
#endif
#define FIRST_TAIL_HALF 0x402u
#define MAILBOX 0x4658u                        /* "FX" */
#define PAIRS 6u
#define SETUP_VALUES 6u
#define SETUP_SLOT 6u
#define ECHO_WORD 632u                          /* the reply words where the sound chip echoes what it holds */
#define ECHO_MAGIC 0x46585231u                  /* "FXR1" */
#define ECHO_FRESH 16u
/* Effect buffers (sdk/effects/README.md, "Large buffers"; dt2-sharc.ts): word 1's bits 19-22 carry the project
 * generation's low four bits, so the sound chip starts the effects with buffers afresh when a project is loaded or made.
 * The echo's fifth word names a guard line the sound chip found spoilt (0 while all are good): it then runs no effect
 * with buffers on a track and silences a send that runs one, and insert-fx-setup.c says so. */
#define GENERATION_SHIFT 19u
#define GUARD_WORD (ECHO_WORD + 4u)
/* The unit memory test (a development base built with MODWERK_DT2_MEMORY_TEST=1): its report in reply words
 * 640-657 of both records, kept here for link.c's CMD_DDR. */
#define DDR_WORD 640u
#define DDR_WORDS 18u
#define DDR_MAGIC 0x44445243u                   /* "DDRC" */

extern volatile uint32_t core_project_generation; /* modwerk/project-generation.s, read only here */
uint32_t core_fx_memory_fault;                  /* the spoilt guard line's address, 0 while all are good */
uint32_t core_fx_ddr_report[DDR_WORDS];         /* the memory test's last report, all 0 until one came */

extern uint8_t core_fx_setup[TRACKS][SETUP_VALUES]; /* insert-fx-setup.c: 0-127 */

static uint32_t frames;                         /* frames sent; a mailbox's seq is its low byte */
static uint32_t chosen_at[TRACKS];              /* the frame that first carried a track's current choice */
static uint8_t sent_choice[TRACKS];
static uint16_t confirmed;                      /* tracks whose current choice an echo has shown held */
static uint32_t echo_frame;                     /* the frame the last good echo's seq stands for */
static uint32_t echo_held[2];
static int echo_seen;
static uint8_t sent_setup[TRACKS][SETUP_VALUES];
static uint16_t setup_sent;                     /* tracks whose sent_setup holds what went since the choice */
static uint8_t main_turn, refresh_turn;

static void put_tail(unsigned int word, uint32_t value)
{
    volatile uint16_t *const halves =
        (volatile uint16_t *)(*(uint8_t *const volatile *)DSP_QUEUE + 4 * FIRST_TAIL_HALF + 2);
    halves[4 * word] = (uint16_t)value;        /* low half first; the command halfwords stay stock's */
    halves[4 * word + 2] = (uint16_t)(value >> 16);
}

static unsigned int choice_in(const uint32_t *words, unsigned int track)
{
    return words[track >> 3] >> (4 * (track & 7u)) & 15u;
}

/* The echo in the last reply: the sound chip's held choices and the seq of the last mailbox it took. */
static void read_echo(const void *reply)
{
    if (!reply) {
        return;
    }
    const volatile uint16_t *d = (const volatile uint16_t *)reply + 2 * DDR_WORD;
    if (((uint32_t)d[1] << 16 | d[0]) == DDR_MAGIC) {
        for (unsigned int k = 0; k < DDR_WORDS; ++k) {
            core_fx_ddr_report[k] = (uint32_t)d[2 * k + 1] << 16 | d[2 * k];
        }
    }
    const volatile uint16_t *h = (const volatile uint16_t *)reply + 2 * ECHO_WORD;
    if (((uint32_t)h[1] << 16 | h[0]) != ECHO_MAGIC) {
        return;
    }
    const uint32_t behind = (uint8_t)((uint8_t)frames - (uint8_t)h[6]);
    if (behind < ECHO_FRESH) {
        echo_frame = frames - behind;
        echo_held[0] = (uint32_t)h[3] << 16 | h[2];
        echo_held[1] = (uint32_t)h[5] << 16 | h[4];
        echo_seen = 1;
        /* A guard line is a 64-byte line in the buffer arenas (DT2_FX_MEMORY): anything else is not a dispatcher's
         * guard word (one built without buffers leaves the word to whatever is there). The fault stays until restart,
         * as the sound chip's does. */
        const uint32_t guard = (uint32_t)h[2 * (GUARD_WORD - ECHO_WORD) + 1] << 16 | h[2 * (GUARD_WORD - ECHO_WORD)];
        if (!(guard & 63u) && ((guard >= 0x9d500000u && guard < 0x9f000000u) || (guard >= 0x300000u && guard < 0x31c000u))) {
            core_fx_memory_fault = guard;
        }
    }
}

/* The sends (insert-fx-setup.c): pairs on channels 16-18 (the chorus, delay and reverb), slots 0-11 the effect's twelve
 * values and slot 15 its number (0: stock's own effect). Two pairs a frame with room after the tracks' changed values,
 * changed ones first, then each in turn, so a lost mailbox is made good within a few dozen frames. A send the guard's
 * brake took off (core_fx_send_braked) goes as 0, stock's own effect, until the brake lets go. */
extern uint8_t core_fx_send[3], core_fx_send_values[3][12], core_fx_send_braked;
#define SEND_PAIRS 2u
#define SEND_SLOTS 13u
static const uint8_t SEND_CHANNEL[3] = { 17u, 18u, 16u }; /* stock's page order (delay, reverb, chorus) to the chip's */
static uint8_t send_sent[3][SEND_SLOTS], send_turn;
static uint8_t send_number(unsigned int s) { return core_fx_send_braked >> s & 1u ? 0u : (uint8_t)(core_fx_send[s] & 15u); }
static unsigned int send_pair(uint32_t *pair, unsigned int n, unsigned int k)
{
    const unsigned int s = k / SEND_SLOTS, i = k % SEND_SLOTS;
    const uint8_t v = i < 12u ? core_fx_send_values[s][i] : send_number(s);
    send_sent[s][i] = v;
    pair[2 * n] = (uint32_t)SEND_CHANNEL[s] << 8 | (i < 12u ? i : 15u);
    pair[2 * n + 1] = (uint32_t)v << 8;
    return n + 1u;
}
static unsigned int send_pairs(uint32_t *pair, unsigned int n)
{
    const unsigned int end = n + SEND_PAIRS;
    for (unsigned int k = 0; k < 3u * SEND_SLOTS && n < end; ++k) {
        const unsigned int s = k / SEND_SLOTS, i = k % SEND_SLOTS;
        if ((i < 12u ? core_fx_send_values[s][i] : send_number(s)) != send_sent[s][i]) n = send_pair(pair, n, k);
    }
    while (n < end) {
        n = send_pair(pair, n, send_turn);
        send_turn = (uint8_t)((send_turn + 1u) % (3u * SEND_SLOTS));
    }
    return n;
}

/* An ev_audio_frame handler: it runs in the frame interrupt after stock has filled the frame and before it goes. */
void core_fx_insert_frame(unsigned int data_bytes, void *data, unsigned int frame_bytes, const void *reply)
{
    if (data_bytes != FRAME_DATA_BYTES || frame_bytes != FRAME_BYTES) {
        return;
    }
    read_echo(reply);
    const uint32_t now = ++frames;
    const int fresh = echo_seen && now - echo_frame <= ECHO_FRESH;
    uint32_t wire[2] = { 0, 0 }, pair[2 * PAIRS] = { 0 };
    uint16_t cleared = 0;
    unsigned int n = 0;
    for (unsigned int track = 0; track < TRACKS; ++track) {
        const unsigned int bit = 1u << track, choice = core_fx_braked & bit ? 0u : core_fx_insert[track] & 15u;
        if (choice != sent_choice[track]) {
            sent_choice[track] = (uint8_t)choice;
            chosen_at[track] = now;
            confirmed &= (uint16_t)~bit;
            setup_sent &= (uint16_t)~bit;
        }
        if (!choice) {
            if (core_fx_braked & bit) {                /* braked: Default on the sound chip, its knobs still kept from stock */
                cleared |= (uint16_t)bit;
            }
            continue;
        }
        wire[track >> 3] |= (uint32_t)choice << (4 * (track & 7u));
        const struct dt2_fx *fx = effect_of(choice);
        uint16_t *values = (uint16_t *)((uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
        for (unsigned int i = 0; fx && i < MAIN_VALUES; ++i) {   /* a choice's step to the middle of its zone */
            const uint32_t steps = steps_of(fx->main[i].name ? &fx->main[i] : 0);
            if (steps) {
                uint32_t k = values[MAIN_HALF[i]] >> 8;
                k = k >= steps ? steps - 1u : k;
                values[MAIN_HALF[i]] = (uint16_t)(((k * 128u + 64u) / steps) << 8);
            }
        }
        if (fresh && choice_in(echo_held, track) == choice && (int32_t)(echo_frame - chosen_at[track]) >= 0) {
            confirmed |= (uint16_t)bit;
        }
        if (!fresh || !(confirmed & bit) || choice_in(echo_held, track) != choice) {
            cleared |= (uint16_t)bit;
        }
    }
    /* Every other frame, the next track cleared here sends its six as they are, before they are cleared. */
    if (cleared && (now & 1u)) {
        unsigned int track = main_turn;
        while (!(cleared >> track & 1u)) {
            track = (track + 1u) & 15u;
        }
        const uint16_t *block = (const uint16_t *)((const uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
        for (unsigned int i = 0; i < MAIN_VALUES; ++i, ++n) {
            pair[2 * n] = track << 8 | i;
            pair[2 * n + 1] = block[MAIN_HALF[i]];
        }
        main_turn = (uint8_t)((track + 1u) & 15u);
    }
    for (unsigned int track = 0; track < TRACKS; ++track) {
        if (cleared >> track & 1u) {
            uint16_t *block = (uint16_t *)((uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
            for (unsigned int i = 0; i < MAIN_VALUES; ++i) {
                block[MAIN_HALF[i]] = 0;
            }
        }
    }
    /* Setup values: those changed since they went (all of a track whose choice changed), then each in turn. */
    for (unsigned int track = 0; track < TRACKS && n < PAIRS; ++track) {
        if (!sent_choice[track]) {
            continue;
        }
        unsigned int i = 0;
        for (; i < SETUP_VALUES; ++i) {
            const uint8_t value = core_fx_setup[track][i];
            if (setup_sent >> track & 1u && sent_setup[track][i] == value) {
                continue;
            }
            if (n == PAIRS) {
                break;
            }
            sent_setup[track][i] = value;
            pair[2 * n] = track << 8 | (SETUP_SLOT + i);
            pair[2 * n + 1] = (uint32_t)value << 8;
            ++n;
        }
        if (i == SETUP_VALUES) {
            setup_sent |= (uint16_t)(1u << track); /* every value of the track went */
        }
    }
    if (n + SEND_PAIRS <= PAIRS) {                     /* the sends, before the setup values' turn */
        n = send_pairs(pair, n);
    }
    for (unsigned int tries = 0; n < PAIRS && tries < TRACKS * SETUP_VALUES; ++tries) {
        const unsigned int track = refresh_turn / SETUP_VALUES, i = refresh_turn % SETUP_VALUES;
        refresh_turn = (uint8_t)((refresh_turn + 1u) % (TRACKS * SETUP_VALUES));
        if (sent_choice[track]) {
            pair[2 * n] = track << 8 | (SETUP_SLOT + i);
            pair[2 * n + 1] = (uint32_t)core_fx_setup[track][i] << 8;
            ++n;
        }
    }
    const uint32_t header = (now & 0xffu) << 24 | (core_project_generation & 15u) << GENERATION_SHIFT | (uint32_t)n << 16 | cleared;
    uint32_t sum = header + wire[0] + wire[1];
    for (unsigned int k = 0; k < 2 * PAIRS; ++k) {
        sum += pair[k];
    }
    put_tail(0, (uint32_t)MAILBOX << 16 | (((sum >> 16) + (sum & 0xffffu)) & 0xffffu));
    put_tail(1, header);
    put_tail(2, wire[0]);
    put_tail(3, wire[1]);
    for (unsigned int k = 0; k < 2 * PAIRS; ++k) {
        put_tail(4 + k, pair[k]);
    }
}
