/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Insert effects on the FX page (OS 1.17): the page and the frame. Development bases only until the proofs in
 * docs/verification/2026-12-10-digitakt-ii-insert-fx.md have passed.
 *
 * A track with an insert shows it on the FX page: the insert's six main values on knobs A, B, C, E, F and G, the
 * delay send on D and the reverb send on H. The main values are the track's own stock FX parameters under the
 * insert's names (bit reduction, overdrive, sample rate reduction, the two routings and the chorus send), so trig
 * locks, LFOs, MIDI and saved kits treat them as stock's. A track on Default keeps the stock page.
 *
 * The page descriptor lookup (mixer-entry.s) asks here for every page a view opens or draws. The parameter rows are
 * one table for all tracks, so they carry the names and ranges of the active track's choice, the way machine-knobs.c
 * names an added machine's knobs: an insert's names while a track with an insert is active, stock's otherwise.
 *
 * The frame: stock sends the sound chip 0x802 bytes every audio frame, with a 0x60-byte block of 48 halfwords for
 * each track from +0xdc. A block carries the track's values as they sound now, trig locks and LFOs applied (the
 * ColdFire computes both). For a track with an insert the base keeps the six main values from the block and clears
 * them there before the frame goes, so stock's bit reduction, overdrive, sample rate reduction and chorus send do
 * nothing on that track. The kept values are what the insert's sound code will be given.
 *
 * How it joins the lookup, while it is a development part: a development base builds every C file with
 * -Dcore_mixer_descriptor=core_mixer_pages_descriptor (base.json), so mixer.c's answer has that name there and the
 * lookup's entry, which is assembly and keeps the name core_mixer_descriptor, reaches this file's function first.
 * The release base's sources and bytes stay as pinned. When this ships, the file moves to modwerk/, mixer.c calls
 * it and the flag goes.
 */
#include <stdint.h>
#include "mk2/core.h"

#undef core_mixer_descriptor
extern const void *core_mixer_pages_descriptor(uint32_t page); /* mixer.c's, under its development name */
const void *core_mixer_descriptor(uint32_t page);

#define PARAMS ((uint32_t *)0x4020f59cu)        /* 275 rows of 0x3c bytes (machine-knobs.c) */
#define ROW_WORDS 15u
#define ROW_MAX 3u                              /* +0x0c, the value << 8 */
#define ROW_NAME 10u                            /* +0x28 */
#define ROW_SHORT 12u                           /* +0x30 */
#define ROW_FORMATTER 13u                       /* +0x34 */
#define NUMBER_FORMATTER 0x400e1588u            /* the plain 0-127 rows' (Overdrive's) */
/* A parameter's widget (the per-code objects of machine-knobs.c's note, 0x44 bytes each, built at start-up): words 0,
 * 2 and 4 are its kind (a knob or a two-way switch) and the function pairs at +0x1c and +0x3c draw its picture and
 * its value. A page reads them when it opens or the active track changes. An insert's values take Overdrive's: a
 * plain knob with a number. */
#define WIDGETS ((uint32_t *)0x4293c040u)
#define WIDGET_WORDS 17u
static const uint8_t WIDGET_LOOK[] = { 0, 2, 4, 7, 8, 15, 16 };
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

/* The main values' parameter codes, in knob order A, B, C, E, F, G, and their places among a descriptor's eight. */
static const uint16_t MAIN_CODE[MAIN_VALUES] = {
    BIT_REDUCTION, OVERDRIVE, SAMPLE_RATE, SAMPLE_RATE_ROUTING, CHORUS_SEND, OVERDRIVE_ROUTING,
};
static const uint8_t MAIN_KNOB[MAIN_VALUES] = { 0, 1, 2, 4, 5, 6 };
/* And their halfwords in a track's block of the frame. The sends beside them: delay 35, reverb 36. */
static const uint8_t MAIN_HALF[MAIN_VALUES] = { 42, 45, 43, 44, 37, 46 };
#define FRAME_DATA_BYTES 0x802u
#define FRAME_BYTES 0xabcu
#define FRAME_TRACKS 0xdcu
#define FRAME_TRACK_BYTES 0x60u

struct fx_insert {
    struct { const char *name, *label; } values[MAIN_VALUES];
};

/* The test insert: names only, no sound. */
static const struct fx_insert TEST_INSERT = {
    .values = {
        { "Test Drive", "TDRV" }, { "Test Tone", "TTON" }, { "Test Mix", "TMIX" },
        { "Test Rate", "TRAT" }, { "Test Depth", "TDEP" }, { "Test Width", "TWID" },
    },
};

/* Each track's choice: 0 Default, 1 the test insert (insert-fx-setup.c sets it from the kit on's saved block). */
uint8_t core_fx_insert[TRACKS];

static uint32_t page[PAGE_WORDS];
static struct { uint32_t max, name, shortname, formatter, look[LOOK_WORDS]; } stock[MAIN_VALUES];
static const struct fx_insert *shown;

static void show(const struct fx_insert *insert)
{
    uint32_t knob[LOOK_WORDS];                  /* Overdrive's look: stock's, as nothing else is ever written there */
    for (uint32_t w = 0; w < LOOK_WORDS; ++w) {
        knob[w] = WIDGETS[OVERDRIVE * WIDGET_WORDS + WIDGET_LOOK[w]];
    }
    for (uint32_t i = 0; i < MAIN_VALUES; ++i) {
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
            widget[WIDGET_LOOK[w]] = insert ? knob[w] : stock[i].look[w];
        }
        if (insert) {
            row[ROW_MAX] = 127u << 8;
            row[ROW_NAME] = (uint32_t)insert->values[i].name;
            row[ROW_SHORT] = (uint32_t)insert->values[i].label;
            row[ROW_FORMATTER] = NUMBER_FORMATTER;
        } else {
            row[ROW_MAX] = stock[i].max;
            row[ROW_NAME] = stock[i].name;
            row[ROW_SHORT] = stock[i].shortname;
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
    const struct fx_insert *insert = track < TRACKS && core_fx_insert[track] ? &TEST_INSERT : 0;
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
        page[2u + MAIN_KNOB[i]] = MAIN_CODE[i];
    }
    page[2u + 3u] = DELAY_SEND;
    page[2u + 7u] = REVERB_SEND;
    return page;
}

/* The lookup's last question and how many there were: insert-fx-setup.c tells from them whether the FX page shows. */
volatile uint32_t core_fx_asked_page, core_fx_asked;
const void *core_mixer_descriptor(uint32_t id)
{
    core_fx_asked_page = id, core_fx_asked++;
    const void *insert = insert_descriptor(id);
    return insert ? insert : core_mixer_pages_descriptor(id);
}

/* Each insert track's six main values as the last frame carried them: the value << 8, with fractions under an LFO. */
volatile uint16_t core_fx_insert_values[TRACKS][MAIN_VALUES];

/* The sound chip's insert wire (dt2-sharc.ts, planDt2Inserts): the frame tail's word 13 the magic, words 14 and 15 each
 * track's insert number, four bits a track, track 1 lowest. The tail's words travel as machine-frame.c's do. */
#define DSP_QUEUE 0x400cd48cu                  /* the transfer's halfword queue */
#define FIRST_TAIL_HALF 0x402u
#define INSERT_WIRE 13u
#define INSERT_MAGIC 0x46584931u               /* "FXI1" */

static void put_tail(unsigned int word, uint32_t value)
{
    volatile uint16_t *const halves =
        (volatile uint16_t *)(*(const volatile uint32_t *)DSP_QUEUE + 4 * FIRST_TAIL_HALF + 2);
    halves[4 * word] = (uint16_t)value;        /* low half first; the command halfwords stay stock's */
    halves[4 * word + 2] = (uint16_t)(value >> 16);
}

/* An ev_audio_frame handler: it runs in the frame interrupt after stock has filled the frame and before it goes. */
void core_fx_insert_frame(unsigned int data_bytes, void *data, unsigned int frame_bytes, const void *reply)
{
    (void)reply;
    if (data_bytes != FRAME_DATA_BYTES || frame_bytes != FRAME_BYTES) {
        return;
    }
    uint32_t wire[2] = { 0, 0 };
    for (uint32_t track = 0; track < TRACKS; ++track) {
        if (!core_fx_insert[track]) {
            continue;
        }
        wire[track / 8] |= (uint32_t)(core_fx_insert[track] & 15u) << (4 * (track % 8));
        uint16_t *block = (uint16_t *)((uint8_t *)data + FRAME_TRACKS + FRAME_TRACK_BYTES * track);
        for (uint32_t i = 0; i < MAIN_VALUES; ++i) {
            core_fx_insert_values[track][i] = block[MAIN_HALF[i]];
            block[MAIN_HALF[i]] = 0;
        }
    }
    put_tail(INSERT_WIRE, INSERT_MAGIC);
    put_tail(INSERT_WIRE + 1, wire[0]);
    put_tail(INSERT_WIRE + 2, wire[1]);
}
