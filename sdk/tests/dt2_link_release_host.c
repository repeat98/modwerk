// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II link (base/link.c) as every base builds it, without MODWERK_DEV: run by test_dt2_link.py. It answers
// ident, diag, load and log, and refuses everything that would change the unit (keys, turns, RAM boot, the freeze test,
// the loader's upload) as an unknown command. Exit 0 and "ok" when every check holds; a failed check prints its line.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint8_t last[256];
static int sent;
static int stub_send(const uint8_t *m, int n, const uint8_t *b, int s)
{
    (void)b; (void)s;
    memcpy(last, m, (size_t)(n < (int)sizeof last ? n : (int)sizeof last));
    sent++;
    return 0;
}
static uint8_t usb_state;
static int32_t usb_in_flight;
#define SYSEX_SEND_AT ((uintptr_t)stub_send)
#define USB_SYSEX_STATE_AT ((uintptr_t)&usb_state)
#define USB_IN_FLIGHT_AT ((uintptr_t)&usb_in_flight)
#include "../machines/digitakt-ii/elekloader/base/link.c"

static uint32_t log_words[75];
const volatile void *mw_diag_log_at(void) { return log_words; }
uint32_t mw_diag_log_bytes(void) { return sizeof log_words; }
uint32_t mw_diag_frames(void) { return 42; }
volatile uint32_t mw_diag_test_freeze;
uint32_t mw_load_avg = 123, mw_load_wmax = 456, mw_load_peak = 789, mw_load_windows = 7, mw_load_blocks = 5250;

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

static int ask(int cmd, int words, uint32_t a)      // one request through the ring and the tick; -> its status
{
    uint8_t m[40] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 9, (uint8_t)cmd };
    uint8_t *p = m + HEADER;
    for (int i = 0; i < words; i++)
        p = put32(p, a);
    *p++ = 0xF7;
    int before = sent;
    mw_link_rx(m, (uint32_t)(p - m), USB);
    mw_link_tick();
    CHECK(sent == before + 1);
    CHECK(last[7] == (cmd | 0x40));
    return last[8];
}

int main(void)
{
    CHECK(ask(CMD_IDENT, 0, 0) == ST_OK);
    CHECK(get32(last + 9) == LINK_VERSION);
    for (int i = 4; i < 15; i++)
        CHECK(get32(last + 9 + 5 * i) == 0);           // armed .. the loader's refusal: none in a release base
    CHECK(ask(CMD_LOAD, 0, 0) == ST_OK);
    CHECK(get32(last + 9) == 123 && get32(last + 14) == 456 && get32(last + 19) == 789);
    CHECK(get32(last + 24) == 7 && get32(last + 29) == 5250);
    CHECK(ask(CMD_DIAG, 0, 0) == ST_OK && get32(last + 19) == 42);
    CHECK(ask(CMD_LOG, 1, 0) == ST_OK);
    CHECK(ask(CMD_LOG, 1, 7) == ST_RANGE);
    static const int changes[] = { 0x02 /* disarm */, 0x10 /* key */, 0x11 /* enc */, 0x12 /* release */,
                                   0x14 /* ramboot */, 0x20 /* screen */, 0x25 /* bootdiag */, 0x26 /* freeze */,
                                   0x30 /* upload */, 0x21 /* the old mem */ };
    for (unsigned i = 0; i < sizeof changes / sizeof changes[0]; i++)
        CHECK(ask(changes[i], 2, 1) == ST_BAD);
    printf(failed ? "failed\n" : "ok\n");
    return failed;
}
