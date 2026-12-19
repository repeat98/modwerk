// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the real sender with the extended identity used by the USB machine build.
#define main general_link_checks
#include "dt2_link_host.c"
#undef main

static void check_reply(int cmd, int status, int words, int flight, int calls)
{
    uint8_t expected[128];
    usb_in_flight = flight;
    for (unsigned seq = 0; seq < 128; ++seq) {
        uint8_t *end = begin(seq, cmd, status);
        for (int i = 0; i < words; ++i)
            end = put32(end, (seq + i) * 0x810205u);
        int n = (int)(end - reply) + 1;
        memcpy(expected, reply, n - 1);
        expected[n - 1] = 0xF7;
        int before = sent_count, bytes = sent_bytes;
        uint32_t drops = reply_drops;
        send(end);
        CHECK(sent_count - before == calls);
        CHECK(sent_bytes - bytes == (calls ? n : 0));
        CHECK(reply_drops - drops == (calls == 0));
        if (calls) {
            int prefix = calls == 2 ? 63 : 0;
            CHECK(last_len == n - prefix);
            CHECK(memcmp(last_reply, expected + prefix, n - prefix) == 0);
            CHECK(memcmp(reply, expected, n) == 0);
        }
        if (failed) return;
    }
}

int main(void)
{
#ifdef MODWERK_MACHINE_PACKAGES
    check_reply(CMD_IDENT, ST_OK, 23, 0, 2);
#else
    check_reply(CMD_IDENT, ST_OK, 23, 0, 1);
#endif
    check_reply(CMD_IDENT, ST_OK, 20, 0, 1);
    check_reply(CMD_IDENT, ST_BAD, 0, 0, 1);
    check_reply(CMD_LOAD, ST_OK, 10, 0, 1);
    check_reply(CMD_LOAD, ST_OK, 23, 0, 1);
    check_reply(CMD_IDENT, ST_OK, 23, 4, 1);
    check_reply(CMD_IDENT, ST_OK, 23, 256, 1);
    check_reply(CMD_IDENT, ST_OK, 23, 257, 0);
    check_reply(CMD_IDENT, ST_OK, 23, -1, 0);
    return failed;
}
