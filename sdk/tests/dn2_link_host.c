// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitone II link (base/link.c) on the host, with stock's sysex_send, queue, key tables, upload buffer and frame
// pointers stubbed: run by test_dn2_link.py. Exit 0 and "ok" when every check holds; a failed check prints its line.
#include <setjmp.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

// The reboot's order, as it happened: A its answer sent (status ok), W stock's working-state write, R the reset.
static char events[16];
static void note(char e)
{
    size_t n = strlen(events);
    if (n + 1 < sizeof events)
        events[n] = e;
}
#define REBOOT_REPLY (0x15 | 0x40)      // CMD_REBOOT's reply (checked against link.c below)

static uint8_t last_reply[512];
static int last_len, sent_count, sent_bytes, send_result;   // send_result: what stock's send returns (refused: -1)
static int stub_sysex_send(const uint8_t *m, int n, const uint8_t *b, int s)
{
    (void)b; (void)s;
    if (n > 8 && m[7] == REBOOT_REPLY && m[8] == 0)     // taken: a refusal is not the answer that leads to the write
        note('A');
    sent_bytes += n;
    if (n > (int)sizeof last_reply)
        n = (int)sizeof last_reply;
    memcpy(last_reply, m, (size_t)n);
    last_len = n;
    sent_count++;
    return send_result;
}
static int queue_obj;
static void *stub_ui_queue(void) { return &queue_obj; }
struct posted { int32_t kind, id, value; };
static struct posted posted[256];
static int posted_count_host;
static void stub_queue_post(void *q, const void *msg)
{
    const int32_t *m = msg;
    (void)q;
    posted[posted_count_host++ % 256] = (struct posted){ m[0] >> 24, m[1], m[2] };
}
static int32_t key_index[111];
static uint8_t key_bits[16];
static uint8_t usb_state;
static uint32_t upload_words[8 + 2 + 64];       // stock's header, the struct (length, then a 256-byte container)
#define upload_buf ((uint8_t *)upload_words)

#define SYSEX_SEND_AT ((uintptr_t)stub_sysex_send)
#define USB_SYSEX_STATE_AT ((uintptr_t)&usb_state)
#define UI_QUEUE_AT ((uintptr_t)stub_ui_queue)
#define QUEUE_POST_AT ((uintptr_t)stub_queue_post)
#define KEY_INDEX_AT ((uintptr_t)key_index)
#define KEY_BITS_AT ((uintptr_t)key_bits)
#define UPLOAD_AT ((uintptr_t)upload_buf)
// "DDR" for the test: the frame on the screen and, around it, bytes no reply may carry.
static uint8_t ddr[8192];
static uint8_t outside[64];
static uint8_t *frame_pointers[2];
#define FRAME_POINTERS_AT ((uintptr_t)frame_pointers)
#define DDR_START ((uintptr_t)ddr)
#define DDR_END ((uintptr_t)ddr + sizeof ddr)
#define MASK_INTERRUPTS() ((void)0)
static uint32_t pit0;
#define PIT0_COUNT pit0
// The RAM boot's addresses (where base.json has them): host buffers, never reached by these checks.
static uint8_t ramboot_copy[64];
static uint32_t ramboot_diag[32];
static uint32_t boot_arg;
static void stub_delay(int t) { (void)t; }
static void stub_drain(void) {}
#define RAMBOOT_COPY_AT ((uintptr_t)ramboot_copy)
// The runtime loader's staging and pool (where base.json has them): host buffers the key checks never reach.
static uint8_t staging[64], pool[64];
#define STAGING_AT ((uintptr_t)staging)
#define RUNTIME_POOL_AT ((uintptr_t)pool)
#define RAMBOOT_DIAG_AT ((uintptr_t)ramboot_diag)
#define BOOT_ARG_AT ((uintptr_t)&boot_arg)
#define STOCK_DELAY_AT ((uintptr_t)stub_delay)
#define STOCK_DRAIN_AT ((uintptr_t)stub_drain)
// The reboot's: stock's working-state block header, its bank and its write (0x400f1f8a), the reset status register.
static uint32_t state_magic = 0x434f4b69;      // 'COKi'
static int32_t state_bank = 1;
static int state_writes;
static void stub_state_write(void) { state_writes++; note('W'); }
static uint8_t rsr;
static int playing;
int modwerk_machine_stopped(void) { return !playing; }   // runtime.c's: the sequencer's playing word
#define STATE_AT ((uintptr_t)&state_magic)
#define STATE_BANK_AT ((uintptr_t)&state_bank)
#define STATE_WRITE_AT ((uintptr_t)stub_state_write)
#define RSR_AT ((uintptr_t)&rsr)
#include "../machines/digitone-ii/elekloader/base/link.c"
_Static_assert(CMD_REBOOT == 0x15, "the stub's REBOOT_REPLY is CMD_REBOOT's reply");

void mw_link_row_label(void) {}
void core_additem(void *menu, const void *r) { (void)menu; (void)r; }
void fw_invalidate(void *view) { (void)view; }
static uint32_t diag_log_words[75];                   // 300 bytes: two whole parts and a short one
#define diag_log ((uint8_t *)diag_log_words)
const volatile void *mw_diag_log_at(void) { return diag_log; }
uint32_t mw_diag_log_bytes(void) { return sizeof diag_log_words; }
uint32_t mw_diag_frames(void) { return 0; }
volatile uint32_t mw_diag_test_freeze;
#ifdef CMD_UPLOAD
// The runtime loader as the upload controller sees it: a unit that is stopped, so an offer is judged on its identity.
static int be_yes(void *u) { (void)u; return 1; }
static int be_prepare(void *u, const uint8_t *p, uint32_t n) { (void)u; (void)p; (void)n; return 1; }
static enum mu_publication be_publish(void *u) { (void)u; return MU_APPLIED; }
const struct mu_backend modwerk_runtime_backend = { 0, be_yes, be_yes, be_yes, be_prepare, be_yes, be_publish, be_yes, be_yes };
struct modwerk_runtime_api modwerk_runtime_api;
unsigned modwerk_runtime_active(void) { return 0; }
#endif
#include <stdlib.h>
void mw_cache_push(void) {}
void mw_cache_off(void) {}
static jmp_buf reset_jmp;
static int expect_reset;
void mw_link_reset(void)                            // the reset: reached only where a reboot check expects it
{
    if (!expect_reset)
        abort();
    note('R');
    longjmp(reset_jmp, 1);
}
void mw_boot_enter(uint32_t arg) { (void)arg; abort(); }

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

#define PANEL_YES 10                                    // the YES key (the SDK guide's key codes)
static int presses_of(int key)
{
    int i, n = 0;
    for (i = 0; i < posted_count_host; i++)
        n += posted[i].kind == MSG_KEY && posted[i].id == key && posted[i].value == KEY_DOWN;
    return n;
}

static int releases_of(int key)
{
    int i, n = 0;
    for (i = 0; i < posted_count_host; i++)
        n += posted[i].kind == MSG_KEY && posted[i].id == key && posted[i].value == KEY_RELEASE;
    return n;
}

static int request(int cmd, uint32_t id, uint32_t v)   // the link's reply status
{
    uint8_t m[32] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 1, (uint8_t)cmd };
    uint8_t *p = m + HEADER;
    int i;
    for (i = 0; i < 5; i++)
        *p++ = (uint8_t)((id >> (7 * i)) & 0x7f);
    for (i = 0; i < 5; i++)
        *p++ = (uint8_t)((v >> (7 * i)) & 0x7f);
    *p++ = 0xF7;
    act(m, (int)(p - m));
    return last_reply[8];
}

// ---- what a client can read: the link's counters and the screen, nothing at an address it names ----
static int ask1(int cmd, int words, uint32_t a)    // a request with no value or one; -> its status
{
    uint8_t m[32] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 3, (uint8_t)cmd };
    uint8_t *p = m + HEADER;
    if (words > 0)
        p = put32(p, a);
    *p++ = 0xF7;
    act(m, (int)(p - m));
    return last_reply[8];
}

static void unpack_reply(const uint8_t *src, uint8_t *dst, int n)   // as dn2_link.py's unpack7
{
    int i, k, o = 0;
    for (i = 0; o < n; i += 8)
        for (k = 0; k < 7 && o < n; k++)
            dst[o++] = (uint8_t)(src[i + 1 + k] | (src[i] & (0x40 >> k) ? 0x80 : 0));
}

static int part_fits(uint32_t off, uint32_t *number, uint8_t *out)   // OFF, the copy's number, 128 packed bytes, F7
{
    int expected = HEADER + 1 + 5 + 5 + SCREEN_PART + (SCREEN_PART + 6) / 7 + 1;
    if (last_len != expected || last_reply[last_len - 1] != 0xF7 || get32(last_reply + 9) != off)
        return 0;
    *number = get32(last_reply + 14);
    unpack_reply(last_reply + 19, out, SCREEN_PART);
    return 1;
}

static int request4(int cmd, const uint32_t v[4])     // ramboot's four values
{
    uint8_t m[40] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 1, (uint8_t)cmd };
    uint8_t *p = m + HEADER;
    int i, k;
    for (k = 0; k < 4; k++)
        for (i = 0; i < 5; i++)
            *p++ = (uint8_t)((v[k] >> (7 * i)) & 0x7f);
    *p++ = 0xF7;
    act(m, (int)(p - m));
    return last_reply[8];
}

// The diagnostics log in parts the unit chooses: the bytes of diag.c's log and nothing past it, with its seq.
static void log_checks(void)
{
    uint8_t part[LOG_PART];
    uint32_t off, n, size = mw_diag_log_bytes();
    int i;
    for (i = 0; i < (int)size; i++)
        diag_log[i] = (uint8_t)(i * 3 + 7);
    ((uint32_t *)diag_log)[4] = 0x1234;               // struct diag_log's seq
    for (off = 0; off < size; off += LOG_PART) {
        n = size - off < LOG_PART ? size - off : LOG_PART;
        CHECK(ask1(CMD_LOG, 1, off) == ST_OK);
        CHECK(last_len == (int)(HEADER + 1 + 5 + 5 + n + (n + 6) / 7 + 1) && get32(last_reply + 9) == off);
        CHECK(get32(last_reply + 14) == 0x1234);
        unpack_reply(last_reply + 19, part, (int)n);
        CHECK(memcmp(part, diag_log + off, n) == 0);
    }
    {
        uint32_t bad[] = { size, size + LOG_PART, 1, 64, LOG_PART + 1, 0x7FFFFFFF, 0xFFFFFF80 };
        for (i = 0; i < (int)(sizeof bad / sizeof bad[0]); i++)
            CHECK(ask1(CMD_LOG, 1, bad[i]) == ST_RANGE && last_len == HEADER + 2);
    }
    CHECK(ask1(CMD_LOG, 0, 0) == ST_BAD && last_len == HEADER + 2);
}

// ---- a host that keeps asking and never reads: what the link sends stays bounded ----
// The host's half of the TX contract: whatever a host sends, the link answers at most PER_TICK requests a tick,
// queues no more than its ring, drops the rest, never retries a send stock refused, sends nothing while stock is
// mid-SysEx on USB, and answers again once the host stops. Stock's own waits below sysex_send are not modelled here:
// they need the unit (the shared design's bounded native send).
static void backpressure_checks(void)
{
    static const uint8_t ident[] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 5, CMD_IDENT, 0xF7 };
    uint8_t screen[HEADER + 6] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 6, CMD_SCREEN };
    uint32_t drops0 = ring_drops, head0 = ring_head, tail0 = ring_tail, ticks0 = ticks;
    int t, k, sends0 = sent_count, most = 0, most_bytes = 0, quiet = 0;
    put32(screen + HEADER, 0)[0] = 0xF7;

    for (t = 0; t < 300; t++) {                         // ten seconds of 30 requests a tick, never read
        int s0 = sent_count, b0 = sent_bytes;
        send_result = t & 1 ? -1 : 0;                   // every other tick stock refuses the send
        for (k = 0; k < 30; k++) {
            if (k & 1)
                mw_link_rx(screen, sizeof screen, USB);
            else
                mw_link_rx(ident, sizeof ident, AUTO_USB);
            CHECK(ring_head - ring_tail <= RING);
        }
        mw_link_tick();
        if (sent_count - s0 > most)
            most = sent_count - s0;
        if (sent_bytes - b0 > most_bytes)
            most_bytes = sent_bytes - b0;
    }
    send_result = 0;
    CHECK(most == PER_TICK);
    CHECK(most_bytes <= PER_TICK * (int)sizeof reply);
    CHECK(sent_count - sends0 == (int)(ring_tail - tail0));    // one send per request taken: nothing retried
    CHECK(ring_drops - drops0 == 300 * 30 - (ring_head - head0));
    CHECK(ticks - ticks0 == 300);

    usb_state = 0xF0;                                   // stock mid-SysEx on USB: the link waits, the ring holds
    for (k = 0; k < 2 * RING; k++)
        mw_link_rx(ident, sizeof ident, USB);
    {
        int s0 = sent_count;
        for (t = 0; t < 30; t++)
            mw_link_tick();
        CHECK(sent_count == s0 && ring_head - ring_tail == RING);
    }
    usb_state = 0;
    while (ring_head != ring_tail && quiet++ < RING)    // the host has stopped: the backlog drains in a few ticks
        mw_link_tick();
    CHECK(ring_head == ring_tail && quiet <= RING / PER_TICK);
    CHECK(ask1(CMD_IDENT, 0, 0) == ST_OK);              // and the link answers as before
#ifdef CMD_UPLOAD
    {
        uint8_t frame[HEADER + 2] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION, 7, CMD_UPLOAD, 0, 0xF7 };
        uint32_t d0 = ring_drops;
        int s0 = sent_count;
        for (k = 0; k < 10; k++)
            mw_link_rx(frame, sizeof frame, USB);       // one upload slot: the other nine are dropped
        CHECK(ring_drops - d0 == 9);
        mw_link_tick();
        CHECK(sent_count - s0 <= 1 && upload_len == 0);
    }
#endif
}

static void screen_checks(void)
{
    uint8_t got[FRAME_BYTES], part[SCREEN_PART];
    uint32_t number = 0, n2 = 0, off;
    int i;
    for (i = 0; i < (int)sizeof ddr; i++)
        ddr[i] = (uint8_t)(0xA5 ^ i);
    memset(outside, 0x5A, sizeof outside);
    frame_pointers[0] = ddr;                         // the frame stock draws next
    frame_pointers[1] = ddr + 2048;                  // the frame on the screen
    for (i = 0; i < FRAME_BYTES; i++)
        frame_pointers[1][i] = (uint8_t)(i * 7 + 1);

    CHECK(ask1(CMD_SCREEN, 1, 128) == ST_RANGE && last_len == HEADER + 2);   // no copy yet
    CHECK(ask1(CMD_SCREEN, 1, 0) == ST_OK && part_fits(0, &number, got) && number == 1);
    for (i = 0; i < FRAME_BYTES; i++)
        frame_pointers[1][i] ^= 0xFF;                // stock draws between the parts
    for (off = SCREEN_PART; off < FRAME_BYTES; off += SCREEN_PART)
        CHECK(ask1(CMD_SCREEN, 1, off) == ST_OK && part_fits(off, &n2, got + off) && n2 == number);
    for (i = 0; i < FRAME_BYTES; i++)
        CHECK(got[i] == (uint8_t)(i * 7 + 1));       // one frame, not torn
    CHECK(ask1(CMD_SCREEN, 1, 0) == ST_OK && part_fits(0, &n2, part) && n2 == 2 && part[0] == (uint8_t)(1 ^ 0xFF));
    {
        uint32_t bad[] = { 1, 64, 127, 129, FRAME_BYTES, FRAME_BYTES + SCREEN_PART, 0x7FFFFFFF, 0xFFFFFF80 };
        for (i = 0; i < (int)(sizeof bad / sizeof bad[0]); i++)
            CHECK(ask1(CMD_SCREEN, 1, bad[i]) == ST_RANGE && last_len == HEADER + 2);
    }
    CHECK(ask1(CMD_SCREEN, 0, 0) == ST_BAD);
    frame_pointers[1] = outside;                     // a pointer not wholly in DDR is never read
    CHECK(ask1(CMD_SCREEN, 1, 0) == ST_RANGE);
    frame_pointers[1] = ddr + sizeof ddr - FRAME_BYTES + 1;
    CHECK(ask1(CMD_SCREEN, 1, 0) == ST_RANGE);
    frame_pointers[1] = 0;
    CHECK(ask1(CMD_SCREEN, 1, 0) == ST_RANGE);
    CHECK(ask1(CMD_SCREEN, 1, SCREEN_PART) == ST_OK && part_fits(SCREEN_PART, &n2, part) && n2 == 2);

    // The old mem, and every command the link does not have: refused with nothing but the status.
    {
        uint32_t addrs[] = { (uint32_t)(uintptr_t)ddr, 0x40000000, 0x47f00000, 0x80000000, 0x402a10c8, 0 };
        for (i = 0; i < (int)(sizeof addrs / sizeof addrs[0]); i++)
            CHECK(request(0x21, addrs[i], 16) == ST_BAD && last_len == HEADER + 2);
        for (i = 0; i < 0x40; i++)
            if (i != CMD_IDENT && i != CMD_SCREEN && i != CMD_DISARM && i != CMD_KEY && i != CMD_ENC && i != CMD_RELEASE_ALL
                && i != CMD_DIAG && i != CMD_FREEZE_TEST && i != CMD_LOG && i != CMD_RAMBOOT && i != CMD_BOOTDIAG
                && i != CMD_REBOOT
#ifdef CMD_UPLOAD
                && i != CMD_UPLOAD
#endif
                )
                CHECK(request(i, 0x40000000, 128) == ST_BAD && last_len == HEADER + 2);
    }
    {
        uint8_t m[] = { 0xF0, 0x7D, 'M', 'W', 'L', LINK_VERSION + 1, 4, CMD_SCREEN, 0, 0, 0, 0, 0, 0xF7 };
        act(m, (int)sizeof m);
        CHECK(last_reply[8] == ST_BAD && last_len == HEADER + 2);
    }
}

// The UI ticks up to the reboot's write: 1 when the reset came (mw_link_reset returned here), 0 when n ticks passed.
static int ticks_until_reset(int n)
{
    volatile int i = 0;
    if (setjmp(reset_jmp)) {
        expect_reset = 0;
        return 1;
    }
    expect_reset = 1;
    for (i = 0; i < n; i++)
        mw_link_tick();
    expect_reset = 0;
    return 0;
}

static int ui_sees_key(int key, int flags)             // stock's loop passes a posted key to ev_key; 1: taken, stock never sees it
{
    char event[20] = { 0 };
    memcpy(event + 12, &key, 4);
    memcpy(event + 16, &flags, 4);
    return mw_link_key(0, event);
}

static int ui_sees_enc(int enc)
{
    char event[20] = { 0 };
    memcpy(event + 12, &enc, 4);
    return mw_link_enc(0, event);
}

int main(void)
{
    int i;
    for (i = 0; i < 111; i++)
        key_index[i] = i < 100 ? i : -1;

    screen_checks();
    log_checks();
    backpressure_checks();

    // Disarm with a held key and a full queue: the release waits, then arrives once when there is room.
    CHECK(request(CMD_KEY, 5, KEY_DOWN) == ST_OK);
    ui_sees_key(5, KEY_DOWN);
    while (post(MSG_ENC, 1, 1))
        ;                                               // the UI loop is behind: the queue is full
    disarm();
    CHECK(releases_of(5) == 0);
    CHECK(mw_link_held(5));                            // stock still sees the key the link pressed
    CHECK(request(CMD_KEY, 6, KEY_DOWN) == ST_NOT_ARMED);  // and no new press is taken
    mw_link_tick();
    CHECK(releases_of(5) == 0);                        // still no room
    for (i = 0; i < PENDING; i++)
        ui_sees_enc(1);                                 // the loop catches up
    mw_link_tick();
    CHECK(releases_of(5) == 1);
    CHECK(!mw_link_held(5));
    mw_link_tick();
    mw_link_tick();
    CHECK(releases_of(5) == 1);                        // once

    // Disarm with room: the release goes at once, as before.
    set_armed((void **)&(void *){ upload_buf }, 1);
    CHECK(request(CMD_KEY, 7, KEY_DOWN) == ST_OK);
    ui_sees_key(7, KEY_DOWN);
    disarm();
    CHECK(releases_of(7) == 1 && !mw_link_held(7));

    // An OS upload waits at UPGRADE OS NOW?: no remote key, encoder or hold until a person confirms.
    set_armed((void **)&(void *){ upload_buf }, 1);
    CHECK(request(CMD_KEY, 9, KEY_DOWN) == ST_OK);    // held before the upload completes
    ui_sees_key(9, KEY_DOWN);
    upload_buf[0] = 3;
    CHECK(!mw_link_held(9));                           // stock's is_key_held no longer sees it
    CHECK(request(CMD_KEY, KEY_INDEX[10] >= 0 ? 10 : 9, KEY_DOWN) == ST_FLASH);
    CHECK(request(CMD_ENC, 1, 1) == ST_FLASH);
    CHECK(request(CMD_RELEASE_ALL, 0, 0) == ST_OK);    // letting go stays allowed
    CHECK(releases_of(9) == 1);
    CHECK(ui_sees_key(9, KEY_RELEASE) == 1);           // taken: stock would answer the prompt with it
    upload_buf[0] = 0;
    CHECK(request(CMD_KEY, 10, KEY_DOWN) == ST_OK);
    CHECK(ui_sees_key(10, KEY_DOWN) == 0);
    CHECK(request(CMD_KEY, 10, KEY_RELEASE) == ST_OK);
    CHECK(ui_sees_key(10, KEY_RELEASE) == 0);

    // The upload completes while a press and a turn the link posted are still in stock's queue: they were accepted
    // before the prompt, so the request's check cannot stop them. At dispatch the link takes them before stock sees
    // them, a release the link posted too (stock takes a YES key-up as the answer), and a person's YES and NO always
    // reach stock.
    for (i = 0; i <= HUMAN_TICKS; i++)
        mw_link_tick();                                // past the person's interval
    {
        uint32_t refused = refused_count;
        int yes = presses_of(PANEL_YES), key = KEY_INDEX[12] >= 0 ? 12 : 10;
        CHECK(request(CMD_KEY, PANEL_YES, KEY_DOWN) == ST_OK);    // queued, not yet dispatched
        CHECK(request(CMD_ENC, 2, 1) == ST_OK);
        CHECK(presses_of(PANEL_YES) == yes + 1);
        upload_buf[0] = 3;                                 // UPGRADE OS NOW? opens
        CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 1);    // taken: stock never sees the link's YES
        CHECK(ui_sees_enc(2) == 1);
        CHECK(refused_count == refused + 2);
        CHECK(pend_head == pend_tail);                 // both popped: the next event is not mistaken for the link's
        CHECK(request(CMD_RELEASE_ALL, 0, 0) == ST_OK);
        CHECK(ui_sees_key(PANEL_YES, KEY_RELEASE) == 1); // the link's release is taken too
        CHECK(refused_count == refused + 3);
        CHECK(!mw_link_held(PANEL_YES));
        CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 0);    // a person's YES: stock gets it
        CHECK(ui_sees_key(PANEL_YES, KEY_RELEASE) == 0);
        CHECK(request(CMD_KEY, key, KEY_DOWN) != ST_OK);  // the link presses nothing at the prompt
        CHECK(ui_sees_key(key, KEY_DOWN) == 0);        // a person's NO (any key): stock gets it
        upload_buf[0] = 0;
    }

    // Late: stock dispatches the link's YES long after it was posted. Whether the prompt opened before the lag (pend
    // keeps it while UPGRADE OS NOW? waits) or during it (pend gave it up into lost), it never reaches the prompt,
    // and a person's YES still does. Timing is not what decides.
    {
        uint32_t refused;
        int lag;
        for (lag = 0; lag < 2; lag++) {
            for (i = 0; i <= HUMAN_TICKS; i++)
                mw_link_tick();                        // past the person's interval
            refused = refused_count;
            CHECK(request(CMD_KEY, PANEL_YES, KEY_DOWN) == ST_OK);    // queued, not yet dispatched
            if (lag)
                for (i = 0; i < 10 * PEND_TICKS; i++)
                    mw_link_tick();                    // given up before the prompt opens
            upload_buf[0] = 3;                             // UPGRADE OS NOW? opens
            for (i = 0; i < 10 * PEND_TICKS; i++)
                mw_link_tick();                        // and stock still lags
            CHECK(request(CMD_RELEASE_ALL, 0, 0) == ST_OK);
            CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 1);      // the link's YES: held back
            CHECK(ui_sees_key(PANEL_YES, KEY_RELEASE) == 1);   // and its release
            CHECK(refused_count == refused + 2);
            CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 0);      // a person's YES: stock gets it
            CHECK(ui_sees_key(PANEL_YES, KEY_RELEASE) == 0);
            upload_buf[0] = 0;
        }
        // A turn the link gave up, dispatched at the prompt: held back too.
        for (i = 0; i <= HUMAN_TICKS; i++)
            mw_link_tick();
        refused = refused_count;
        CHECK(request(CMD_ENC, 3, 1) == ST_OK);
        for (i = 0; i < 10 * PEND_TICKS; i++)
            mw_link_tick();
        upload_buf[0] = 3;
        CHECK(ui_sees_enc(3) == 1 && refused_count == refused + 1);
        CHECK(ui_sees_enc(3) == 0);                    // a person's turn reaches stock
        upload_buf[0] = 0;
    }

    // A person's press while the link holds a key: taken (it lets the link's keys go) outside the prompt, passed
    // through at the prompt, where it is the person's answer.
    for (i = 0; i <= HUMAN_TICKS; i++)
        mw_link_tick();
    CHECK(request(CMD_KEY, 9, KEY_DOWN) == ST_OK);
    CHECK(ui_sees_key(9, KEY_DOWN) == 0);
    upload_buf[0] = 3;
    CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 0);
    CHECK(!mw_link_held(9));
    upload_buf[0] = 0;

    // The FREEZE test waits for the musician as keys do: refused while a person was just at the panel, then taken.
    ui_sees_key(20, KEY_DOWN);                          // a press the link did not post: a person
    CHECK(request(CMD_FREEZE_TEST, 1500, 0) == ST_HUMAN && mw_diag_test_freeze == 0);
    for (i = 0; i < HUMAN_TICKS - 1; i++)
        mw_link_tick();
    CHECK(request(CMD_FREEZE_TEST, 1500, 0) == ST_HUMAN && mw_diag_test_freeze == 0);
    mw_link_tick();
    CHECK(request(CMD_FREEZE_TEST, 1500, 0) == ST_OK && mw_diag_test_freeze == 1500);
    CHECK(request(CMD_FREEZE_TEST, 15u * 1500u + 1, 0) == ST_BAD);

    for (i = 0; i <= HUMAN_TICKS; i++)
        mw_link_tick();                                // past the person's interval
#ifdef CMD_RAMBOOT
    // RAM boot: YES only while UPGRADE OS NOW? waits for the upload the host describes; otherwise the panel is left alone.
    {
        uint8_t *container = (uint8_t *)(upload_words + 10);
        uint32_t args[4] = { 0x200000, 0x2f2c3b6e, 256, 0 };
        int yes = presses_of(PANEL_YES), posts = posted_count_host, i;
        for (i = 0; i < 256; i++)
            container[i] = (uint8_t)(i * 13 + 5);
        args[3] = crc32(container, 256);                // the host's CRC of the container it sent (zlib's)
        CHECK(crc32_nibble(container, 256) == args[3]);
        CHECK(crc32_nibble((const uint8_t *)"123456789", 9) == 0xcbf43926);   // zlib's check value
        upload_words[8] = 256;
        upload_buf[0] = 0;
        CHECK(request4(CMD_RAMBOOT, args) == ST_NO_PROMPT && presses_of(PANEL_YES) == yes && !mw_link_ramboot_due);
        upload_buf[0] = 3;
        upload_words[8] = 260;                          // another upload's length
        CHECK(request4(CMD_RAMBOOT, args) == ST_NO_PROMPT && presses_of(PANEL_YES) == yes && !mw_link_ramboot_due);
        upload_words[8] = 256;
        container[100] ^= 0x01;                         // another container of the same size: one bit apart
        CHECK(request4(CMD_RAMBOOT, args) == ST_NO_PROMPT && !mw_link_ramboot_due);
        CHECK(posted_count_host == posts);              // the panel is left alone: nothing posted, no YES
        container[100] ^= 0x01;
        args[2] = CONTAINER_MAX + 1;                    // a length past the copy's room is never read
        upload_words[8] = CONTAINER_MAX + 1;
        CHECK(request4(CMD_RAMBOOT, args) == ST_NO_PROMPT && posted_count_host == posts);
        args[2] = 256;
        upload_words[8] = 256;
        CHECK(request4(CMD_RAMBOOT, args) == ST_OK && presses_of(PANEL_YES) == yes + 1 && mw_link_ramboot_due == 1);
        CHECK(ui_sees_key(PANEL_YES, KEY_DOWN) == 0);     // ramboot's own YES answers the prompt: stock gets both
        CHECK(ui_sees_key(PANEL_YES, KEY_RELEASE) == 0);
        CHECK(pend_head == pend_tail);
        upload_buf[0] = 0;
    }
#endif


    // bootdiag: the gate's 15 words and the two marks, nothing else.
    for (i = 0; i < 32; i++)
        ramboot_diag[i] = 0x11110000u + (uint32_t)i;
    CHECK(ask1(CMD_BOOTDIAG, 0, 0) == ST_OK && last_len == HEADER + 1 + 17 * 5 + 1);
    for (i = 0; i < 17; i++)
        CHECK(get32(last_reply + 9 + 5 * i) == 0x11110000u + (uint32_t)i);   // DIAG 0-14, then MARK at 0x3c: words 15, 16

    // Reboot: refused unless armed, stopped, with no prompt, no person, no RAM boot and no loader session open, and
    // with stock's working-state block whole; then the answer, stock's write and the reset, in that order.
    for (i = 0; i <= HUMAN_TICKS; i++)
        mw_link_tick();
    {
        uint32_t refused = refused_count;
        CHECK(mw_link_ramboot_due == 1);                // left asked for by the RAM boot checks
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_BUSY && last_len == HEADER + 2);
        mw_link_ramboot_due = 0;
        disarm();
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_NOT_ARMED);
        set_armed((void **)&(void *){ upload_buf }, 1);
        upload_buf[0] = 3;                              // UPGRADE OS NOW? waits
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_FLASH);
        upload_buf[0] = 0;
        ui_sees_key(20, KEY_DOWN);                      // a person at the panel
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_HUMAN);
        for (i = 0; i <= HUMAN_TICKS; i++)
            mw_link_tick();
        playing = 1;                                    // the sequencer plays
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_PLAYING && last_len == HEADER + 2);
        playing = 0;
        controller_started = 1;                         // an upload or trial open in the loader
        controller.phase = MU_TRIAL;
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_BUSY);
        controller.phase = MU_NORMAL;
        state_magic = 0;                                // stock is copying into the block
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_BUSY);
        state_magic = 0x434f4b69;
        CHECK(refused_count == refused + 7);
        CHECK(reboot_due == 0 && state_writes == 0 && events[0] == 0);   // nothing asked for, nothing written
        for (i = 0; i < 2 * REBOOT_WAIT; i++)
            mw_link_tick();
        CHECK(state_writes == 0);
    }
    {
        // Taken: the answer carries the bank stock writes; the write and the reset follow from the UI tick.
        memset(upload_words, 0, 16);
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_OK && last_len == HEADER + 2 + 5 && get32(last_reply + 9) == 1);
        CHECK(!strcmp(events, "A") && MARK[1] == (DIAG_REBOOT | 1));
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_BUSY);      // asked for already
        CHECK(ticks_until_reset(REBOOT_WAIT - 1) == 0 && state_writes == 0);   // the reply leaves first
        CHECK(ticks_until_reset(1) == 1);
        CHECK(!strcmp(events, "AWR") && state_writes == 1);
        CHECK(upload_words[0] == MB_REBOOT && upload_words[1] == 1 && MARK[1] == (DIAG_REBOOT | 4));
        // The gate after that reset: the flashed OS, and ident's boot field says it was the link's reboot.
        rsr = RSR_SOFT;
        mw_boot_gate();
        CHECK(boot_status == BOOT_REBOOT && upload_words[0] == 0);
        CHECK(ask1(CMD_IDENT, 0, 0) == ST_OK && get32(last_reply + 9 + 5 * 9) == BOOT_REBOOT);
        upload_words[0] = MB_REBOOT;                    // a mailbox DDR kept without a software reset says nothing
        rsr = 0;
        mw_boot_gate();
        CHECK(boot_status == BOOT_NOT_SOFT && upload_words[0] == 0);
        mw_boot_gate();                                 // one shot
        CHECK(boot_status == BOOT_NOT_SOFT);
        reboot_due = 0;
    }
    {
        // The state changes between the answer and the write: nothing written, nothing reset.
        int k;
        for (k = 0; k < 4; k++) {
            memset(events, 0, sizeof events);
            state_writes = 0;
            CHECK(ask1(CMD_REBOOT, 0, 0) == ST_OK);
            if (k == 0)
                playing = 1;
            else if (k == 1)
                upload_buf[0] = 3;
            else if (k == 2)
                ui_sees_key(21, KEY_DOWN);
            else
                disarm();
            CHECK(ticks_until_reset(3 * REBOOT_WAIT) == 0);
            CHECK(state_writes == 0 && !strcmp(events, "A") && MARK[1] == (DIAG_REBOOT | 8) && reboot_due == 0);
            playing = 0;
            upload_buf[0] = 0;
            set_armed((void **)&(void *){ upload_buf }, 1);
            for (i = 0; i <= HUMAN_TICKS; i++)
                mw_link_tick();
        }
        // The block mid-change at the write: retried each tick, written once it is whole again...
        memset(events, 0, sizeof events);
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_OK);
        state_magic = 0;
        CHECK(ticks_until_reset(REBOOT_WAIT + 5) == 0 && state_writes == 0);
        state_magic = 0x434f4b69;
        CHECK(ticks_until_reset(1) == 1 && !strcmp(events, "AWR") && state_writes == 1);
        // ...and given up after about a second when it never is.
        memset(events, 0, sizeof events);
        state_writes = 0;
        reboot_due = 0;
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_OK);
        state_magic = 0;
        CHECK(ticks_until_reset(REBOOT_WAIT + REBOOT_TRIES + 5) == 0);
        CHECK(state_writes == 0 && MARK[1] == (DIAG_REBOOT | 9) && reboot_due == 0);
        state_magic = 0x434f4b69;
        // A bank stock would not write (-1, after a write already): answered as it is, and the reboot still goes, as a
        // power cycle does.
        memset(events, 0, sizeof events);
        state_bank = -1;
        CHECK(ask1(CMD_REBOOT, 0, 0) == ST_OK && get32(last_reply + 9) == 0xFFFFFFFFu);
        CHECK(ticks_until_reset(REBOOT_WAIT) == 1 && !strcmp(events, "AWR") && upload_words[1] == 0xFFFFFFFFu);
        state_bank = 1;
        reboot_due = 0;
    }

#if defined(CMD_UPLOAD) && defined(OTHER_BUILD_DIGEST)
    // HELLO names this build: an offer bound to another development build (another layout) is refused, one bound to
    // this build is taken.
    {
        static const uint8_t mine[MU_DIGEST_BYTES] = MW_BUILD_DIGEST, other[MU_DIGEST_BYTES] = OTHER_BUILD_DIGEST;
        struct mu_offer o;
        CHECK(upload_start() && !memcmp(controller.base, mine, MU_DIGEST_BYTES));
        CHECK(mu_enter(&controller) == MU_OK);
        memset(&o, 0, sizeof o);
        memcpy(o.session, controller.session, MU_DIGEST_BYTES);
        o.transaction = 1;
        o.generation = controller.generation;
        o.length = 16;
        memcpy(o.base, other, MU_DIGEST_BYTES);
        CHECK(mu_begin(&controller, &o) == MU_IDENTITY);
        memcpy(o.base, mine, MU_DIGEST_BYTES);
        CHECK(mu_begin(&controller, &o) == MU_OK);
    }
#endif


    if (!failed)
        printf("ok\n");
    return failed;
}
