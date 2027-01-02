/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Private ColdFire guest for the live emulator. The audio frame is read only.
 * A bounded mailbox in the idle USB staging area carries track 1 to the host. */
#include <mk2/core.h>
#include <mk2/machines.h>
#include "dt2-src.h"

const struct dt2_machine dt2_test_machine = {
    .type = 7,
    .stands_for = 0,
    .strings = {"Granello", "GRN", 0},
    .knobs = {
        [0] = {"Scan Speed", "SCAN", 0},
        [1] = {"Grain Size", "SIZE", 0},
        [2] = {"Position", "POS", 0},
    },
};

enum { MAILBOX_ROWS = 128, SRC_PAGE = 7 };
struct audio_frame {
    uint32_t sequence;
    uint32_t note;
    uint16_t size, anchor, modulated;
    int16_t scan;
    uint16_t active, play_mode;
};
struct mailbox {
    uint32_t sequence, encoder_page, scan_turns, page_index;
    struct audio_frame frames[MAILBOX_ROWS];
};
_Static_assert(sizeof(struct audio_frame) == 20, "live frame layout");
#define LIVE ((volatile struct mailbox *)0x47ef8000u)
#define WORD(address) (*(const volatile uint32_t *)(uintptr_t)(address))
#define PTR(object, offset) (*(const uint8_t *const volatile *)((object) + (offset)))

static volatile int16_t scans[GRANELLO_DT2_TRACKS];
static uint16_t size, anchor;
static uint32_t note;
static uint16_t active;

static const volatile uint8_t *sound(unsigned track)
{
    uintptr_t kit = WORD(0x80004704u);
    if (track >= GRANELLO_DT2_TRACKS || (kit & 1u) || kit < 0x40000000u ||
        kit > 0x48000000u - 0x34u - 0x450u * GRANELLO_DT2_TRACKS) return 0;
    return (const volatile uint8_t *)(kit + 0x34u + track * 0x450u);
}

static bool granello_track(unsigned track)
{
    const volatile uint8_t *current = sound(track);
    return current && current[0xa2] == dt2_test_machine.type;
}

static uint32_t current_page(const uint8_t *brain)
{
    const uint8_t *ctrl = brain + 0x40;
    const uint8_t *node = PTR(ctrl, 0x18);
    const uint8_t *view = node && node != ctrl + 0x14 ? PTR(node, 8) : 0;
    if (!view || PTR(view, 0) != (const uint8_t *)fw_vt_main) return UINT32_MAX;
    const uint8_t *pages = (const uint8_t *)(uintptr_t)WORD(PARAM_PAGES_AT);
    const uint8_t *group = pages ? PTR(pages, 0xbc) : 0;
    const uint8_t *list = group ? PTR(group, 0x7c) : 0;
    const uint8_t *end = group ? PTR(group, 0x80) : 0;
    if (!list || !end || (uintptr_t)end < (uintptr_t)list) return UINT32_MAX;
    uint32_t index = WORD((uintptr_t)group + 0x90);
    LIVE->page_index = index;
    if (index >= ((uintptr_t)end - (uintptr_t)list) / 4u) return UINT32_MAX;
    return WORD((uintptr_t)list + 4u * index);
}

int granello_live_encoder(const uint8_t *brain, const int32_t *event)
{
    if (event[3] != GRANELLO_DT2_SCAN_ENCODER || !event[4]) return 0;
    const uint32_t page = current_page(brain);
    LIVE->encoder_page = page;
    const uint8_t *ui = fw_pattern_ui;
    unsigned track = ui ? fw_track_at(ui + 0x30) : GRANELLO_DT2_TRACKS;
    if (page != SRC_PAGE || LIVE->page_index != 0 || !granello_track(track)) return 0;
    scans[track] = (int16_t)granello_dt2_scan_detents(scans[track], event[4]);
    LIVE->scan_turns += 1;
    return 1;
}

void granello_live_params(const int16_t *values, int stride)
{
    if (stride != GRANELLO_DT2_FRAME_STRIDE) return;
    size = (uint16_t)values[GRANELLO_DT2_SIZE_SLOT];
    anchor = (uint16_t)values[GRANELLO_DT2_POS_SLOT];
}

/* The existing note-loop hook calls this after routing the native note. */
void granello_live_note(const volatile uint32_t *record)
{
    if (record[0] > 1u || record[4] != 0u || !granello_track(0)) return;
    active = record[1] == 1u;
    if (active) note += 1;
}

/* This existing base event sees the packet after stock applies the LFO. */
void granello_live_frame(unsigned data_bytes, const uint8_t *data, unsigned frame_bytes, const void *reply)
{
    (void)reply;
    if (data_bytes != 0x802u || frame_bytes != 0xabcu || !granello_track(0)) return;
    /* The callback's first track row begins at SAMPLE's PLAY field.
     * POS is five halfwords later and already includes the stock LFO. */
    const uint16_t *src = (const uint16_t *)(data + 0xdc);
    uint32_t sequence = LIVE->sequence + 1;
    volatile struct audio_frame *frame = &LIVE->frames[sequence % MAILBOX_ROWS];
    frame->note = note;
    frame->size = size;
    frame->anchor = anchor;
    frame->modulated = src[5];
    frame->scan = scans[0];
    frame->active = active;
    frame->play_mode = src[0];
    frame->sequence = sequence;
    LIVE->sequence = sequence;
}
