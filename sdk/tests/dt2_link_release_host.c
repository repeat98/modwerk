// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II link (base/link.c) as every base builds it, without MODWERK_DEV: run by test_dt2_link.py. It answers
// ident (with the set identity the boot gate takes), diag, load, log, mods and the runtime loader's upload, and refuses
// the developer's commands (keys, turns, screen, RAM boot, the freeze test) as unknown. Exit 0 and "ok" when every check holds; a failed check prints its line.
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
static uint8_t staging[64];
static uint32_t pit0;
#define PIT0_COUNT pit0
#define STAGING_AT ((uintptr_t)staging)
#include "../machines/digitakt-ii/elekloader/base/link.c"

/* setstore.c's side (its own host test is dt2_setstore_host.c): a Keep is seen, the state is reported. */
static int set_kept_calls, set_restoring;
static uint32_t set_kept_bytes;
void mw_set_kept(const uint8_t *staged, uint32_t bytes) { (void)staged; set_kept_bytes = bytes; ++set_kept_calls; }
int mw_set_restoring(void) { return set_restoring; }
void mw_set_tick(void) {}
uint32_t mw_set_state(void) { return 0x00070102u; }
const uint32_t mw_base_version_word = 0x00000200u;    // version.c's 0.2.0: minor << 8
unsigned mw_set_modules(struct mw_set_module *out, unsigned room)   // four modules, the third off, the last on trial
{
    unsigned n = 0;
    for (; n < 4 && n < room; ++n) {
        memset(&out[n], 0, sizeof out[n]);
        out[n].id = 0xa0u + n, out[n].on = n != 2, out[n].live = n != 2;
        if (n < 3)
            for (int b = 0; b < 16; ++b) out[n].sha[b] = (uint8_t)(16 * n + b);
    }
    return n;
}
#ifdef MODWERK_DEV
int mw_set_store_test(uint8_t *out, unsigned room) { (void)room; for (int i = 0; i < 8; i++) out[i] = (uint8_t)i; return 8; }
#endif

// The runtime loader as the upload controller sees it (dt2_link_host.c's).
static int be_yes(void *u) { (void)u; return 1; }
static int be_prepare(void *u, const uint8_t *p, uint32_t n) { (void)u; (void)p; (void)n; return 1; }
static enum mu_publication be_publish(void *u) { (void)u; return MU_APPLIED; }
const struct mu_backend modwerk_runtime_backend = { 0, be_yes, be_yes, be_yes, be_prepare, be_yes, be_publish, be_yes, be_yes };
struct modwerk_runtime_api modwerk_runtime_api;
unsigned modwerk_runtime_active(void) { return 2; }
enum runtime_refusal modwerk_runtime_refusal(void) { return RUNTIME_OK; }
uint32_t modwerk_runtime_free(uint32_t *largest) { *largest = 0x9000; return 0xa0000; }
unsigned modwerk_runtime_list(uint8_t *out, unsigned first, unsigned most)
{
    (void)first; (void)most;
    out[0] = 'M', out[1] = 'W', out[2] = 'I', out[3] = 0;
    return 4;
}
uint8_t __run_start[4], __run_words[1];           // the linker's (a count as an address: the gate never runs here)

static uint32_t log_words[75];
const volatile void *mw_diag_log_at(void) { return log_words; }
uint32_t mw_diag_log_bytes(void) { return sizeof log_words; }
uint32_t mw_diag_frames(void) { return 42; }
volatile uint32_t mw_diag_test_freeze;
uint32_t mw_load_avg = 123, mw_load_wmax = 456, mw_load_peak = 789, mw_load_windows = 7, mw_load_blocks = 5250;
uint32_t mw_dsp_avg = 208422, mw_dsp_wmax = 233100, mw_dsp_peak = 251000, mw_dsp_measured = 750, mw_load_dsp = 210001;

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
    void (*volatile gate)(void) = mw_boot_gate;          // every base has the boot gate; it hands mw_link_identity:
    CHECK(gate != 0);
    mw_link_identity(0x12345678u, 0x9000u);
    CHECK(ask(CMD_IDENT, 0, 0) == ST_OK);
    CHECK(get32(last + 9) == LINK_VERSION);
    for (int i = 4; i < 12; i++)
        CHECK(get32(last + 9 + 5 * i) == 0);           // armed .. the boot record: none in a release base
    CHECK(get32(last + 9 + 5 * 12) == 2);               // the loader's live modules
    CHECK(get32(last + 9 + 5 * 16) == 0x12345678u && get32(last + 9 + 5 * 17) == 0x9000u);
    CHECK(get32(last + 9 + 5 * 19) == 0x00000200u);    // the base's version: every base sends it
    CHECK(ask(CMD_MODS, 0, 0) == ST_OK);
    CHECK(ask(CMD_SET, 0, 0) == ST_OK);                 // the kept packages' hashes: every base, for updates
    CHECK(!controller_started);
    CHECK(ask(CMD_UPLOAD, 0, 0) == ST_OK && controller_started);    // no arm: the controller answered the frame
    CHECK(ask(CMD_LOAD, 0, 0) == ST_OK);
    CHECK(get32(last + 9) == 123 && get32(last + 14) == 456 && get32(last + 19) == 789);
    CHECK(get32(last + 24) == 7 && get32(last + 29) == 5250);
    CHECK(ask(CMD_DIAG, 0, 0) == ST_OK && get32(last + 19) == 42);
    CHECK(ask(CMD_LOG, 1, 0) == ST_OK);
    CHECK(ask(CMD_LOG, 1, 7) == ST_RANGE);
    static const int changes[] = { 0x02 /* disarm */, 0x10 /* key */, 0x11 /* enc */, 0x12 /* release */,
                                   0x14 /* ramboot */, 0x20 /* screen */, 0x25 /* bootdiag */, 0x26 /* freeze */,
                                   0x21 /* the old mem */ };
    for (unsigned i = 0; i < sizeof changes / sizeof changes[0]; i++)
        CHECK(ask(changes[i], 2, 1) == ST_BAD);
    printf(failed ? "failed\n" : "ok\n");
    return failed;
}
