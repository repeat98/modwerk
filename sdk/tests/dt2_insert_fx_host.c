// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II insert effects' frame handler (base/insert-fx.c) on the host: the mailbox it writes into the frame
// tail, the six main values it clears until the sound chip's echo shows the track's choice held, and the pairs; and the
// timing record's words 14 and 15 (base/insert-fx-time.c): the note-ons the note loop saw, the tempo, playing and the
// PLAY count. Run by test_dt2_link.py. Exit 0 and "ok" when every check holds; a failed check prints its line.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint16_t queue[0x402 * 2 + 4 * 16 + 8];  // the transfer's halfword queue, as far as the mailbox
static uint8_t *dsp_queue = (uint8_t *)queue;
#define DSP_QUEUE ((uintptr_t)&dsp_queue)

// The stock words insert-fx-time.c reads, as host variables.
static uint32_t mutes_word, mutes_override_word, seq_source_word, playing_word;
static uint32_t pattern_words[0x1db80 / 4];
static uintptr_t current_pattern;
#define MUTES_AT ((uintptr_t)&mutes_word)
#define MUTES_OVERRIDE_AT ((uintptr_t)&mutes_override_word)
#define SEQ_SOURCE_AT ((uintptr_t)&seq_source_word)
#define PATTERN_SOURCE 0x402a1bf8u
#define PLAYING_AT ((uintptr_t)&playing_word)
#define CURRENT_PATTERN() current_pattern

#include "../machines/digitakt-ii/elekloader/base/insert-fx.c"
#include "../machines/digitakt-ii/elekloader/base/insert-fx-time.c"

// The effect list (core_fx, filled by the linker on a unit): the frame handler reads only choices, not records.
const struct dt2_fx *const core_fx[DT2_FX_COUNT];

const void *volatile fw_pattern_ui;
unsigned int fw_track_at(const void *view) { (void)view; return 0; }
const void *core_mixer_pages_descriptor(uint32_t page) { (void)page; return 0; }
uint8_t core_fx_setup[TRACKS][SETUP_VALUES];
uint16_t core_fx_braked;                        // insert-fx-setup.c's guard
uint8_t core_fx_send[3], core_fx_send_values[3][12], core_fx_send_braked; // insert-fx-setup.c's sends
void core_fx_send_rows_capture(void) {}         // insert-fx-setup.c's send names (its own host test)
void core_fx_send_row_words(uint32_t code, uint32_t *name, uint32_t *label) { (void)code; (void)name; (void)label; }
uint32_t core_seq_transport_epoch;              // seq-phrase.c's PLAY count
// voices.c's core_voice_event under its development name: here it moves a note for track 10 to track 11, as a linked
// voice would.
static unsigned int linked_calls;
void core_voice_event_linked(uint8_t *record)
{
    linked_calls++;
    if (*(uint32_t *)(record + 0x10) == 10u) *(uint32_t *)(record + 0x10) = 11u;
}

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

static uint16_t frame_data[FRAME_DATA_BYTES / 2];
static uint16_t reply[2 * 700];

static uint16_t *block(unsigned int track) { return (uint16_t *)((uint8_t *)frame_data + FRAME_TRACKS + FRAME_TRACK_BYTES * track); }
static void set_main(unsigned int track, uint16_t first)
{
    for (unsigned int i = 0; i < MAIN_VALUES; ++i) block(track)[MAIN_HALF[i]] = (uint16_t)(first + i);
}
static int main_cleared(unsigned int track)
{
    for (unsigned int i = 0; i < MAIN_VALUES; ++i) if (block(track)[MAIN_HALF[i]]) return 0;
    return 1;
}
static uint32_t word(unsigned int k)
{
    const uint16_t *halves = (const uint16_t *)((uint8_t *)queue + 4 * FIRST_TAIL_HALF + 2);
    return (uint32_t)halves[4 * k + 2] << 16 | halves[4 * k];
}
static uint32_t seq_sent(void) { return word(1) >> 24; }
static unsigned int pairs(void) { return word(1) >> 16 & 0xff; }
static uint16_t cleared_mask(void) { return (uint16_t)word(1); }
static int check_ok(void)
{
    uint32_t sum = 0;
    for (unsigned int k = 1; k < 16; ++k) sum += word(k);
    return word(0) >> 16 == MAILBOX && (word(0) & 0xffff) == (((sum >> 16) + (sum & 0xffff)) & 0xffff);
}
// The sound chip's echo: FXR1, its held choices, the seq of the last mailbox it took.
static void echo(uint32_t held0, uint32_t held1, uint32_t seq)
{
    const uint32_t w[4] = { ECHO_MAGIC, held0, held1, seq & 0xff };
    for (unsigned int k = 0; k < 4; ++k) { reply[2 * (ECHO_WORD + k)] = (uint16_t)w[k]; reply[2 * (ECHO_WORD + k) + 1] = (uint16_t)(w[k] >> 16); }
}
static void no_echo(void) { memset(reply, 0, sizeof reply); }
static void frame(void) { core_fx_insert_frame(FRAME_DATA_BYTES, frame_data, FRAME_BYTES, reply); }

// A note record as the frame's note loop passes it (modwerk/VOICES.md): kind, note-on, track, source.
static void note(uint32_t kind, uint32_t on, uint32_t track, uint32_t source)
{
    uint32_t record[0x6c / 4];
    memset(record, 0, sizeof record);
    record[0] = kind, record[1] = on, record[4] = track, record[5] = source;
    core_voice_event((uint8_t *)record);
}

int main(void)
{
    // The mailbox with the timing record: "FY", five pairs, NOTE and CLOCK in words 14 and 15.
    CHECK(MAILBOX == 0x4659u && PAIRS == 5u);

    // A frame of another size: nothing is written.
    core_fx_insert[3] = 1;
    set_main(3, 0x1000);
    core_fx_insert_frame(FRAME_DATA_BYTES - 2, frame_data, FRAME_BYTES, reply);
    CHECK(word(0) == 0 && !main_cleared(3));

    // No echo (a sound chip without the receiver): the track is cleared here every frame and marked so, and its six go
    // as pairs, three a frame, read before the clearing; the other two pairs carry its setup values, changed ones first.
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[3][i] = (uint8_t)(10 + i);
    frame();                                    // frame 1
    CHECK(check_ok() && seq_sent() == 1 && word(2) == 1u << 12 && word(3) == 0);
    CHECK(main_cleared(3) && cleared_mask() == 1u << 3 && pairs() == 5);
    for (unsigned int i = 0; i < 3; ++i) CHECK(word(4 + 2 * i) == (3u << 8 | i) && word(5 + 2 * i) == 0x1000u + i);
    for (unsigned int i = 0; i < 2; ++i) CHECK(word(10 + 2 * i) == (3u << 8 | (6 + i)) && word(11 + 2 * i) == (10u + i) << 8);
    set_main(3, 0x2000);
    frame();                                    // frame 2: the last three, the next two setup values
    CHECK(check_ok() && main_cleared(3) && cleared_mask() == 1u << 3 && pairs() == 5);
    for (unsigned int i = 3; i < 6; ++i) CHECK(word(4 + 2 * (i - 3)) == (3u << 8 | i) && word(5 + 2 * (i - 3)) == 0x2000u + i);
    for (unsigned int i = 2; i < 4; ++i) CHECK(word(10 + 2 * (i - 2)) == (3u << 8 | (6 + i)) && word(11 + 2 * (i - 2)) == (10u + i) << 8);
    set_main(3, 0x2800);
    frame();                                    // frame 3: the first three again, the last two setup values
    CHECK(word(4) == (3u << 8 | 0) && word(5) == 0x2800u);
    for (unsigned int i = 4; i < 6; ++i) CHECK(word(10 + 2 * (i - 4)) == (3u << 8 | (6 + i)) && word(11 + 2 * (i - 4)) == (10u + i) << 8);
    for (int k = 0; k < 20; ++k) { set_main(3, 0x3000); frame(); CHECK(main_cleared(3) && cleared_mask() == 1u << 3 && pairs() == 5); }

    // An echo that shows the choice held, from a mailbox that carried it: the track's values now go in the frame.
    echo(1u << 12, 0, seq_sent());
    set_main(3, 0x4000);
    frame();
    CHECK(check_ok() && cleared_mask() == 0 && !main_cleared(3));
    // The pairs now carry setup values and sends only: a changed one first.
    core_fx_setup[3][2] = 99;
    echo(1u << 12, 0, seq_sent());
    frame();
    CHECK(pairs() == 5 && word(4) == (3u << 8 | 8) && word(5) == 99u << 8);

    // The echo goes stale (16 frames without one): clearing resumes.
    no_echo();
    for (int k = 0; k < (int)ECHO_FRESH - 1; ++k) { set_main(3, 0x5000); frame(); CHECK(!main_cleared(3)); }
    set_main(3, 0x5000);
    frame();
    frame();
    CHECK(main_cleared(3) && cleared_mask() == 1u << 3);

    // A choice the echo shows, but from before the choice was made again (1, Default, 1 within the echo's delay):
    // the old echo proves nothing, so the track is cleared until a newer one.
    echo(1u << 12, 0, seq_sent());
    frame();
    CHECK(cleared_mask() == 0);
    const uint32_t before = seq_sent();
    core_fx_insert[3] = 0;
    frame();
    CHECK(word(2) == 0 && cleared_mask() == 0);
    core_fx_insert[3] = 1;
    set_main(3, 0x6000);
    frame();                                    // the echo still says seq `before`, choice 1
    CHECK(main_cleared(3) && cleared_mask() == 1u << 3);
    echo(1u << 12, 0, before + 1);              // the sound chip took the Default frame: still not this choice's
    set_main(3, 0x6000);
    frame();
    CHECK(main_cleared(3));
    echo(1u << 12, 0, seq_sent());
    set_main(3, 0x6000);
    frame();
    CHECK(!main_cleared(3) && cleared_mask() == 0);
    // An echo holding another choice than this side's: cleared.
    echo(2u << 12, 0, seq_sent());
    set_main(3, 0x6000);
    frame();
    CHECK(main_cleared(3));

    // A braked track: Default on the wire, its knobs still cleared, though the echo holds its choice; then back.
    echo(1u << 12, 0, seq_sent());
    set_main(3, 0x6000);
    frame();
    CHECK(!main_cleared(3) && word(2) == 1u << 12);
    core_fx_braked = 1u << 3;
    set_main(3, 0x6000);
    frame();
    CHECK(word(2) == 0 && main_cleared(3) && cleared_mask() == 1u << 3);
    core_fx_braked = 0;
    set_main(3, 0x6000);
    frame();
    CHECK(word(2) == 1u << 12 && main_cleared(3));   // back on: cleared until an echo of the new choice

    // Two tracks cleared here: each sends its six over two frames (0-2, then 3-5), then the other's turn.
    no_echo();
    core_fx_insert[12] = 2;
    uint32_t turn[12];
    for (int k = 0; k < 12; ++k) {
        set_main(3, 0x7000);
        set_main(12, 0x7100);
        frame();
        CHECK(cleared_mask() == (1u << 3 | 1u << 12) && word(3) == 2u << 16);
        turn[k] = word(4);
        CHECK((turn[k] >> 8 == 3 || turn[k] >> 8 == 12) && ((turn[k] & 0xff) == 0 || (turn[k] & 0xff) == 3));
        CHECK(word(5) == ((turn[k] >> 8 == 3 ? 0x7000u : 0x7100u) + (turn[k] & 0xff)));
    }
    unsigned int switches = 0;
    for (int k = 1; k < 12; ++k) {
        if ((turn[k] & 0xff) == 3) CHECK(turn[k - 1] == (turn[k] & ~0xffu));  // the second half follows its first
        if ((turn[k] & 0xff) == 0 && (turn[k - 1] & 0xff) == 3) switches += turn[k] >> 8 != turn[k - 1] >> 8;
    }
    CHECK(switches >= 4);                       // and the tracks take turns

    // A kit load with eight tracks' setup values, all eight cleared here: every value goes within 24 frames (two a frame
    // beside the main values), and no track starves.
    for (unsigned int k = 0; k < TRACKS; ++k) core_fx_insert[k] = k < 8 ? (uint8_t)(1 + k % 3) : 0;
    for (unsigned int k = 0; k < 8; ++k) for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[k][i] = (uint8_t)(k * 8 + i);
    uint8_t got[8][SETUP_VALUES];
    memset(got, 0, sizeof got);
    for (int k = 0; k < 24; ++k) {
        frame();
        CHECK(check_ok() && pairs() == 5);
        for (unsigned int p = 0; p < pairs(); ++p) {
            const uint32_t key = word(4 + 2 * p), track = key >> 8, slot = key & 0xff;
            if (track >= 16) continue;                  // a send's pair
            CHECK(track < 8);
            if (slot >= SETUP_SLOT && track < 8) { CHECK(word(5 + 2 * p) == (uint32_t)core_fx_setup[track][slot - SETUP_SLOT] << 8); got[track][slot - SETUP_SLOT] = 1; }
        }
    }
    for (unsigned int k = 0; k < 8; ++k) for (unsigned int i = 0; i < SETUP_VALUES; ++i) CHECK(got[k][i]);
    // Once every value went, the cleared tracks' frames carry the sends every other frame and the setup refresh the
    // others, so a lost value still heals.
    unsigned int refreshed = 0, sends = 0;
    for (int k = 0; k < 8; ++k) {
        frame();
        for (unsigned int p = 3; p < pairs(); ++p) { refreshed += word(4 + 2 * p) >> 8 < 16; sends += word(4 + 2 * p) >> 8 >= 16; }
    }
    CHECK(refreshed == 8 && sends == 8);

    // The sends: the reverb (stock's second page) on effect 2 goes as channel 18, its number in slot 15 and its twelve
    // values in 0-11, changed ones first; every send's number goes within a cycle even unchanged.
    core_fx_send[1] = 2;
    for (unsigned int i = 0; i < 12; ++i) core_fx_send_values[1][i] = (uint8_t)(40 + i);
    uint32_t seen = 0, numbers = 0;
    for (int k = 0; k < 60; ++k) {
        frame();
        CHECK(check_ok() && pairs() <= 5);
        for (unsigned int p = 0; p < pairs(); ++p) {
            const uint32_t key = word(4 + 2 * p), channel = key >> 8, slot = key & 0xff, value = word(5 + 2 * p);
            if (channel < 16) continue;
            CHECK(channel <= 18 && (slot < 12 || slot == 15));
            if (channel == 18 && slot < 12) { CHECK(value == (40u + slot) << 8); seen |= 1u << slot; }
            if (channel == 18 && slot == 15) { CHECK(value == 2u << 8); seen |= 1u << 15; }
            if (slot == 15) numbers |= 1u << (channel - 16);
        }
        if (k == 30) CHECK(seen == (0xfffu | 1u << 15));  // changed ones first: within 20 ms even beside main values
    }
    CHECK(numbers == 7u);

    // The brake took the reverb's effect off: its number goes as 0 (stock's own effect) at once, its values as before;
    // let go, the effect's number again.
    core_fx_send_braked = 1u << 1;
    uint32_t zero = 0, two = 0;
    for (int k = 0; k < 60; ++k) {
        frame();
        for (unsigned int p = 0; p < pairs(); ++p) {
            const uint32_t key = word(4 + 2 * p);
            if (key == (18u << 8 | 15u)) { zero += word(5 + 2 * p) == 0; two += word(5 + 2 * p) == 2u << 8; }
        }
        if (k == 2) CHECK(zero >= 1 && !two);       // a changed value: first
    }
    CHECK(zero >= 2 && !two);
    core_fx_send_braked = 0;
    zero = two = 0;
    for (int k = 0; k < 3; ++k) {
        frame();
        for (unsigned int p = 0; p < pairs(); ++p)
            if (word(4 + 2 * p) == (18u << 8 | 15u)) { zero += word(5 + 2 * p) == 0; two += word(5 + 2 * p) == 2u << 8; }
    }
    CHECK(two >= 1 && !zero);

    // The timing record. NOTE (word 14): bit t for a note-on that reached track t + 1 since the last frame, whatever
    // its source, where voices.c sent it, never for a note-off, another kind, no track or a muted track.
    frame();
    CHECK(word(14) == 0);
    linked_calls = 0;
    note(1, 1, 2, 1);                           // a sequencer note-on on track 3
    note(0, 1, 5, 0);                           // a trig key's on track 6
    note(1, 0, 6, 1);                           // a note-off
    note(2, 1, 7, 1);                           // a transport event
    note(1, 1, 16, 0);                          // a key note voices.c sent nowhere
    note(1, 1, 10, 0);                          // a lead's note voices.c moves to its voice track 12
    mutes_word = 1u << 8;
    note(1, 1, 8, 1);                           // a muted track: stock drops it
    mutes_override_word = ~(1u << 9);           // the override's inverse: only track 10 muted now, 9 plays
    note(1, 1, 8, 1);
    note(1, 1, 9, 1);
    mutes_word = mutes_override_word = 0;
    CHECK(linked_calls == 9);                   // voices.c sees every record first
    frame();
    CHECK(check_ok() && word(14) == (1u << 2 | 1u << 5 | 1u << 11 | 1u << 8));
    frame();
    CHECK(check_ok() && word(14) == 0);         // the bits start afresh every frame

    // CLOCK (word 15): the pattern's tempo while the sequencer plays patterns, playing, the PLAY count mod 128.
    current_pattern = (uintptr_t)pattern_words;
    seq_source_word = PATTERN_SOURCE;
    pattern_words[0x1db70 / 4] = 145u * 120u;
    playing_word = 0;
    core_seq_transport_epoch = 130;
    frame();
    CHECK(check_ok() && word(15) == (145u * 120u | 0u << 16 | 2u << 17));
    playing_word = 1;
    frame();
    CHECK(word(15) == (145u * 120u | 1u << 16 | 2u << 17));
    pattern_words[0x1db70 / 4] = 90u * 120u + 60u;     // 90.5 BPM
    core_seq_transport_epoch = 131;
    frame();
    CHECK(word(15) == ((90u * 120u + 60u) | 1u << 16 | 3u << 17));
    pattern_words[0x1db70 / 4] = 400u * 120u;   // out of range: the last tempo stays
    frame();
    CHECK((word(15) & 0xffff) == 90u * 120u + 60u);
    pattern_words[0x1db70 / 4] = 100u * 120u;
    seq_source_word = 0;                        // another source (song mode): the last tempo stays
    frame();
    CHECK((word(15) & 0xffff) == 90u * 120u + 60u && (word(15) >> 24) == 0);
    current_pattern = 0;
    seq_source_word = PATTERN_SOURCE;           // no pattern: the last tempo stays
    frame();
    CHECK((word(15) & 0xffff) == 90u * 120u + 60u);

    if (!failed) printf("ok\n");
    return failed;
}
