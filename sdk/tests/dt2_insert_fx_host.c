// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II insert effects' frame handler (base/insert-fx.c) on the host: the mailbox it writes into the frame
// tail, the six main values it clears until the sound chip's echo shows the track's choice held, and the pairs.
// Run by test_dt2_link.py. Exit 0 and "ok" when every check holds; a failed check prints its line.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint16_t queue[0x402 * 2 + 4 * 16 + 8];  // the transfer's halfword queue, as far as the mailbox
static uint8_t *dsp_queue = (uint8_t *)queue;
#define DSP_QUEUE ((uintptr_t)&dsp_queue)

#include "../machines/digitakt-ii/elekloader/base/insert-fx.c"

// The effect list (core_fx, filled by the linker on a unit): the frame handler reads only choices, not records.
const struct dt2_fx *const core_fx[DT2_FX_COUNT];

const void *volatile fw_pattern_ui;
unsigned int fw_track_at(const void *view) { (void)view; return 0; }
const void *core_mixer_pages_descriptor(uint32_t page) { (void)page; return 0; }
uint8_t core_fx_setup[TRACKS][SETUP_VALUES];
volatile uint32_t core_project_generation;      // modwerk/project-generation.s
uint16_t core_fx_braked;                        // insert-fx-setup.c's guard
uint8_t core_fx_send[3], core_fx_send_values[3][12], core_fx_send_braked; // insert-fx-setup.c's sends
void core_fx_send_rows_capture(void) {}         // insert-fx-setup.c's send names (its own host test)
void core_fx_send_row_words(uint32_t code, uint32_t *name, uint32_t *label) { (void)code; (void)name; (void)label; }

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
static unsigned int pairs(void) { return word(1) >> 16 & 7; }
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

int main(void)
{
    // A frame of another size: nothing is written.
    core_fx_insert[3] = 1;
    set_main(3, 0x1000);
    core_fx_insert_frame(FRAME_DATA_BYTES - 2, frame_data, FRAME_BYTES, reply);
    CHECK(word(0) == 0 && !main_cleared(3));

    // No echo (a sound chip without the receiver): the track is cleared here every frame and marked so, and on odd
    // frames its six go as pairs, read before the clearing.
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[3][i] = (uint8_t)(10 + i);
    frame();                                    // frame 1, odd
    CHECK(check_ok() && seq_sent() == 1 && word(2) == 1u << 12 && word(3) == 0);
    CHECK(main_cleared(3) && cleared_mask() == 1u << 3 && pairs() == 6);
    for (unsigned int i = 0; i < MAIN_VALUES; ++i) CHECK(word(4 + 2 * i) == (3u << 8 | i) && word(5 + 2 * i) == 0x1000u + i);
    set_main(3, 0x2000);
    frame();                                    // frame 2, even: the setup values, all new
    CHECK(check_ok() && main_cleared(3) && cleared_mask() == 1u << 3 && pairs() == 6);
    for (unsigned int i = 0; i < SETUP_VALUES; ++i) CHECK(word(4 + 2 * i) == (3u << 8 | (6 + i)) && word(5 + 2 * i) == (10u + i) << 8);
    for (int k = 0; k < 20; ++k) { set_main(3, 0x3000); frame(); CHECK(main_cleared(3) && cleared_mask() == 1u << 3); }

    // An echo that shows the choice held, from a mailbox that carried it: the track's values now go in the frame.
    echo(1u << 12, 0, seq_sent());
    set_main(3, 0x4000);
    frame();
    CHECK(check_ok() && cleared_mask() == 0 && !main_cleared(3));
    // Odd and even frames now carry setup values only: a changed one first.
    core_fx_setup[3][2] = 99;
    echo(1u << 12, 0, seq_sent());
    frame();
    CHECK(pairs() == 6 && word(4) == (3u << 8 | 8) && word(5) == 99u << 8);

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

    // Two tracks cleared here: their odd-frame turns alternate.
    no_echo();
    core_fx_insert[12] = 2;
    unsigned int turns[4], t = 0;
    for (int k = 0; k < 8 && t < 4; ++k) {
        set_main(3, 0x7000);
        set_main(12, 0x7100);
        frame();
        CHECK(cleared_mask() == (1u << 3 | 1u << 12) && word(3) == 2u << 16);
        if (word(4) >> 8 != 3 || (word(4) & 0xff) < 6) {     // a main-values frame
            if (word(4) == (3u << 8) || word(4) == (12u << 8)) turns[t++] = word(4) >> 8;
        }
    }
    CHECK(t == 4 && turns[0] != turns[1] && turns[1] != turns[2] && turns[2] != turns[3]);

    // A kit load with eight tracks' setup values: every value goes within eight frames, and no track starves.
    for (unsigned int k = 0; k < TRACKS; ++k) core_fx_insert[k] = k < 8 ? (uint8_t)(1 + k % 3) : 0;
    for (unsigned int k = 0; k < 8; ++k) for (unsigned int i = 0; i < SETUP_VALUES; ++i) core_fx_setup[k][i] = (uint8_t)(k * 8 + i);
    uint8_t got[8][SETUP_VALUES];
    memset(got, 0, sizeof got);
    for (int k = 0; k < 24; ++k) {
        frame();
        CHECK(check_ok());
        for (unsigned int p = 0; p < pairs(); ++p) {
            const uint32_t key = word(4 + 2 * p), track = key >> 8, slot = key & 0xff;
            if (track >= 16) continue;                  // a send's pair
            CHECK(track < 8);
            if (slot >= SETUP_SLOT && track < 8) { CHECK(word(5 + 2 * p) == (uint32_t)core_fx_setup[track][slot - SETUP_SLOT] << 8); got[track][slot - SETUP_SLOT] = 1; }
        }
    }
    for (unsigned int k = 0; k < 8; ++k) for (unsigned int i = 0; i < SETUP_VALUES; ++i) CHECK(got[k][i]);

    // The sends: the reverb (stock's second page) on effect 2 goes as channel 18, its number in slot 15 and its twelve
    // values in 0-11, changed ones first; every send's number goes within a cycle even unchanged.
    core_fx_send[1] = 2;
    for (unsigned int i = 0; i < 12; ++i) core_fx_send_values[1][i] = (uint8_t)(40 + i);
    uint32_t seen = 0, numbers = 0;
    for (int k = 0; k < 60; ++k) {
        frame();
        CHECK(check_ok() && pairs() <= 6);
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

    // Effect buffers: word 1 carries the project generation's low four bits at 19-22, beside the pairs and the seq.
    core_project_generation = 0x35;
    frame();
    CHECK(check_ok() && (word(1) >> 19 & 15) == 5 && pairs() <= 6 && (word(1) >> 16 & 0xff) >> 3 == 5);
    core_project_generation = 0;
    frame();
    CHECK((word(1) >> 19 & 15) == 0);

    // The echo's fifth word: a spoilt guard line in an arena is kept (until restart); anything else is not a guard.
    const uint32_t guards[] = { 0x12345678u, 0x9d500020u, 0x9f000000u, 0x80000000u, 0x9e000040u, 0 };
    for (unsigned int k = 0; k < sizeof guards / sizeof guards[0]; ++k) {
        echo(0, 0, seq_sent());
        reply[2 * GUARD_WORD] = (uint16_t)guards[k];
        reply[2 * GUARD_WORD + 1] = (uint16_t)(guards[k] >> 16);
        frame();
        CHECK(core_fx_memory_fault == (k < 4 ? 0u : 0x9e000040u));
    }
    reply[2 * GUARD_WORD] = 0x0040, reply[2 * GUARD_WORD + 1] = 0x0030;      // L1's arena, but a stale echo: not taken
    echo(0, 0, seq_sent() + 100);
    frame();
    CHECK(core_fx_memory_fault == 0x9e000040u);

    // The memory test's report: copied while its magic is there, kept when it goes.
    no_echo();
    for (unsigned int k = 0; k < DDR_WORDS; ++k) {
        const uint32_t v = k ? 0x1000u * k + 7u : DDR_MAGIC;
        reply[2 * (DDR_WORD + k)] = (uint16_t)v, reply[2 * (DDR_WORD + k) + 1] = (uint16_t)(v >> 16);
    }
    frame();
    CHECK(core_fx_ddr_report[0] == DDR_MAGIC && core_fx_ddr_report[1] == 0x1007u && core_fx_ddr_report[17] == 0x11007u);
    no_echo();
    frame();
    CHECK(core_fx_ddr_report[1] == 0x1007u);

    if (!failed) printf("ok\n");
    return failed;
}
