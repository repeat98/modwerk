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
#include "fx-steps.h"
#ifdef MODWERK_FX_PACKAGES
#include "fx-packages.h"
static unsigned int installed(unsigned int n) { return n && (dt2_fx_ready & (1u << (n - 1u))) ? n : 0; }
#else
#define installed(n) (n)
#endif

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
static const uint16_t KIND_DONOR[3] = { 37, 49, 37 };    /* Resonance, Env. Depth, plain knob under a choice */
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
static int owns_main(unsigned track)
{
#ifdef MODWERK_FX_PACKAGES
    extern uint8_t core_fx_absent[];
    if (core_fx_absent[track]) return 1;
#endif
    return core_fx_insert[track] != 0;
}
extern uint16_t core_fx_braked;                 /* insert-fx-setup.c: the guard's braked tracks */

static uint32_t page[PAGE_WORDS];
static struct { uint32_t max, name, shortname, formatter, look[LOOK_WORDS]; } stock[MAIN_VALUES];
static const struct dt2_fx *shown;

/* A choice (STEPPED) on the FX page: a value 0 to steps - 1, shown
 * as its word by the formatter of its knob position. The frame handler gives the effect the representative word of the value's zone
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
            row[ROW_NAME] = (uint32_t)(uintptr_t)v->name;
            row[ROW_SHORT] = (uint32_t)(uintptr_t)v->label;
            row[ROW_FORMATTER] = steps ? (uint32_t)(uintptr_t)WORD_FORMATTERS[i] : PARAMS[donor * ROW_WORDS + ROW_FORMATTER];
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

/* Some stock widgets paint their own icons regardless of the formatter, e.g.
 * Trig Mode draws a waveform. The insert overlay reads the same per-sound
 * choice the native parameter editor saves, never the transient DSP mailbox. */
#ifdef MODWERK_FX_PACKAGES
#include "fx-startup.h"
extern const uintptr_t core_startup_kitdata_layout[4];
void core_fx_startup_save(int kit, unsigned track)
{
    const uint8_t *live = (const uint8_t *)(uintptr_t)TRACK_SOUNDS;
    if (live && kit == core_kit_on())
        fx_startup_edit(kit, track, live, core_startup_kitdata_layout, PARAMS, (const uint32_t *)0x40213a50u);
}

const char *core_fx_step_label(unsigned int track, unsigned int i)
{
    const uint32_t sounds = TRACK_SOUNDS;
    if (!sounds || track >= TRACKS || i >= MAIN_VALUES) return 0;
    const struct dt2_fx *fx = effect_of(core_fx_insert[track]);
    const struct dt2_fx_value *v = fx && fx->main[i].name ? &fx->main[i] : 0;
    const uint32_t count = steps_of(v);
    if (!count) return 0;
    const uint32_t slot = PARAMS[MAIN_CODE[i] * ROW_WORDS + ROW_SLOT];
    if (slot >= TARGET_COUNT) return 0;
    const volatile uint16_t *sound = (const volatile uint16_t *)(uintptr_t)(sounds + 0x34u + SOUND_STRIDE * track + 0x14u);
    const uint32_t k = sound[slot] >> 8;
    return v->words[k < count ? k : count - 1u];
}
#endif

/* A new choice on a track: its six main values start at the effect's initial values (a knob it leaves unused, and
 * Default, at stock's defaults), in the kit's sound, which the page shows and a save keeps, and in the targets. */
void core_fx_load_main(unsigned int track, unsigned int number)
{
    const struct dt2_fx *fx = effect_of(number);
    if (track >= TRACKS || !TRACK_SOUNDS) return;
    volatile uint16_t *const sound = (volatile uint16_t *)(uintptr_t)(TRACK_SOUNDS + 0x34u + SOUND_STRIDE * track + 0x14u);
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

/* The sound chip's insert mailbox (dt2-sharc.ts, planDt2Inserts with its timing option; insert part version 2), the
 * frame tail's words 0-15, written every frame: word 0 the magic ("FY") << 16 | a check (the sum of words 1-15),
 * word 1 seq << 24 | pairs used << 16 | the tracks cleared here, words 2 and 3 each track's choice (four bits a track,
 * track 1 lowest), words 4-13 five pairs {track << 8 | slot, value << 8}, words 14 and 15 the timing record's NOTE and
 * CLOCK (insert-fx-time.c), which the sound chip writes into every effect's row. A track's slots: 0-5 its main values,
 * 6-11 its setup values. The tail's words travel as machine-frame.c's do. The first mailbox ("FX", six pairs, no
 * timing) is what part version 1 wrote; a sound chip expecting one refuses the other, so a website and a base of
 * different versions run every track on Default rather than misread the layout.
 *
 * The sound chip clears the six main values of every track it holds an insert for, and keeps them for the effect. So
 * that stock's tone stage never hears them before it holds the choice (a new choice, a sound chip without the
 * receiver, a lost reply), this side clears a track too until the sound chip's echo shows it holding that track's
 * choice: an echo less than ECHO_FRESH frames old that took a mailbox carrying the choice. While it clears a track it
 * sets the track's bit, so the sound chip keeps its last values rather than the zeros, and one such track, in turn,
 * sends its six as pairs over two frames, three a frame. The other pairs carry setup values: changed ones first, then
 * each live one in turn, so a lost frame heals within a few dozen frames. */
#ifndef DSP_QUEUE
#define DSP_QUEUE 0x400cd48cu                  /* where stock keeps the transfer's halfword queue */
#endif
#define FIRST_TAIL_HALF 0x402u
#define MAILBOX 0x4659u                        /* "FY": with the timing record */
#define PAIRS 5u
#define MAIN_HALF_VALUES 3u                     /* a cleared track's main values a frame */
#define SETUP_VALUES 6u
#define SETUP_SLOT 6u
#define ECHO_WORD 632u                          /* the reply words where the sound chip echoes what it holds */
#define ECHO_MAGIC 0x46585231u                  /* "FXR1" */
#define ECHO_FRESH 16u

extern uint8_t core_fx_setup[TRACKS][SETUP_VALUES]; /* insert-fx-setup.c: 0-127 */
void core_fx_time_words(uint32_t *note_word, uint32_t *clock_word); /* insert-fx-time.c */

static uint32_t frames;                         /* frames sent; a mailbox's seq is its low byte */
static uint32_t chosen_at[TRACKS];              /* the frame that first carried a track's current choice */
static uint8_t sent_choice[TRACKS];
static uint16_t confirmed;                      /* tracks whose current choice an echo has shown held */
static uint32_t echo_frame;                     /* the frame the last good echo's seq stands for */
static uint32_t echo_held[2];
static int echo_seen;
static uint8_t sent_setup[TRACKS][SETUP_VALUES];
static uint8_t setup_went[TRACKS];              /* bit i: sent_setup[track][i] holds what went since the choice */
static uint8_t main_turn, main_half, refresh_track, refresh_slot;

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
static uint8_t send_number(unsigned int s) { return core_fx_send_braked >> s & 1u ? 0u : installed(core_fx_send[s] & 15u); }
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
    /* Index rows directly. The usual unchanged frame needs no division per slot. */
    for (unsigned int s = 0; s < 3u && n < end; ++s) {
        for (unsigned int i = 0; i < 12u && n < end; ++i) {
            if (core_fx_send_values[s][i] != send_sent[s][i])
                n = send_pair(pair, n, s * SEND_SLOTS + i);
        }
        if (n < end && send_number(s) != send_sent[s][12])
            n = send_pair(pair, n, s * SEND_SLOTS + 12u);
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
#ifdef MODWERK_FX_PACKAGES
    uint32_t packet[16];
    if (dt2_fx_packet(reply ? (const volatile uint16_t *)reply + 2 * ECHO_WORD : 0, packet)) {
        echo_seen = confirmed = 0;
        for (unsigned int t = 0; t < TRACKS; ++t) {
            sent_choice[t] = 0;
            if (!owns_main(t)) continue;
            uint16_t *block = (uint16_t *)((uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * t);
            for (unsigned int i = 0; i < MAIN_VALUES; ++i) block[MAIN_HALF[i]] = 0;
        }
        for (unsigned int k = 0; k < 16; ++k) put_tail(k, packet[k]);
        return;
    }
#endif
    read_echo(reply);
    const uint32_t now = ++frames;
    const int fresh = echo_seen && now - echo_frame <= ECHO_FRESH;
    uint32_t wire[2] = { 0, 0 }, pair[2 * PAIRS] = { 0 };
    uint16_t cleared = 0;
    unsigned int n = 0;
    for (unsigned int track = 0; track < TRACKS; ++track) {
        const unsigned int bit = 1u << track, choice = core_fx_braked & bit ? 0u : installed(core_fx_insert[track] & 15u);
        if (choice != sent_choice[track]) {
            sent_choice[track] = (uint8_t)choice;
            chosen_at[track] = now;
            confirmed &= (uint16_t)~bit;
            setup_went[track] = 0;
        }
        if (!choice) {
            if ((core_fx_braked & bit) || owns_main(track)) { /* braked or unavailable: Default on the sound chip, its knobs still kept from stock */
                cleared |= (uint16_t)bit;
            }
            continue;
        }
        wire[track >> 3] |= (uint32_t)choice << (4 * (track & 7u));
        const struct dt2_fx *fx = effect_of(choice);
        uint16_t *values = (uint16_t *)((uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
        for (unsigned int i = 0; fx && i < MAIN_VALUES; ++i) {   /* a choice's step to its zone */
            const uint32_t steps = steps_of(fx->main[i].name ? &fx->main[i] : 0);
            if (steps) {
                uint32_t k = values[MAIN_HALF[i]] >> 8;
                k = k >= steps ? steps - 1u : k;
                values[MAIN_HALF[i]] = (uint16_t)(fx_step_word(k, steps) << 8);
            }
        }
        if (fresh && choice_in(echo_held, track) == choice && (int32_t)(echo_frame - chosen_at[track]) >= 0) {
            confirmed |= (uint16_t)bit;
        }
        if (!fresh || !(confirmed & bit) || choice_in(echo_held, track) != choice) {
            cleared |= (uint16_t)bit;
        }
    }
    /* The next track cleared here sends its six as they are, before they are cleared: three a frame, its first three,
     * then its last three, then the next such track. */
    if (cleared) {
        unsigned int track = main_turn;
        while (!(cleared >> track & 1u)) {
            track = (track + 1u) & 15u;
        }
        const uint16_t *block = (const uint16_t *)((const uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
        for (unsigned int i = main_half * MAIN_HALF_VALUES; i < (main_half + 1u) * MAIN_HALF_VALUES; ++i, ++n) {
            pair[2 * n] = track << 8 | i;
            pair[2 * n + 1] = block[MAIN_HALF[i]];
        }
        main_turn = (uint8_t)(main_half ? (track + 1u) & 15u : track);
        main_half ^= 1u;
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
    const int inserts = (wire[0] | wire[1]) != 0;
    for (unsigned int track = 0; inserts && track < TRACKS && n < PAIRS; ++track) {
        if (!sent_choice[track]) {
            continue;
        }
        for (unsigned int i = 0; i < SETUP_VALUES && n < PAIRS; ++i) {
            const uint8_t value = core_fx_setup[track][i];
            if (setup_went[track] >> i & 1u && sent_setup[track][i] == value) {
                continue;
            }
            sent_setup[track][i] = value;
            setup_went[track] |= (uint8_t)(1u << i);
            pair[2 * n] = track << 8 | (SETUP_SLOT + i);
            pair[2 * n + 1] = (uint32_t)value << 8;
            ++n;
        }
    }
    /* The sends, before the setup values' turn; while a track's main values take three pairs, every other frame, so
     * the setup values' turn still comes. */
    if (n + SEND_PAIRS <= PAIRS && (!cleared || (now & 1u))) {
        n = send_pairs(pair, n);
    }
    /* No inserts used to scan all 96 slots and return to the same cursor.
     * Skip whole idle rows. A single active row has enough slots to fill the
     * frame, even when we wrap back to its first value after 16 tracks. */
    for (unsigned int rows = 0; inserts && n < PAIRS && rows <= TRACKS; ++rows) {
        const unsigned int track = refresh_track;
        if (sent_choice[track]) {
            while (n < PAIRS && refresh_slot < SETUP_VALUES) {
                const unsigned int i = refresh_slot++;
                pair[2 * n] = track << 8 | (SETUP_SLOT + i);
                pair[2 * n + 1] = (uint32_t)core_fx_setup[track][i] << 8;
                ++n;
            }
            if (refresh_slot < SETUP_VALUES) break;
        }
        refresh_slot = 0;
        refresh_track = (uint8_t)((track + 1u) & 15u);
    }
    const uint32_t header = (now & 0xffu) << 24 | (uint32_t)n << 16 | cleared;
    uint32_t note = 0, clock = 0;
    core_fx_time_words(&note, &clock);
    uint32_t sum = header + wire[0] + wire[1] + note + clock;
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
    put_tail(4 + 2 * PAIRS, note);
    put_tail(5 + 2 * PAIRS, clock);
}
