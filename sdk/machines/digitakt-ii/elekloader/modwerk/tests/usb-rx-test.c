/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host test of the receive binding (usb-rx.c) against a recording link entry. Run by run-usb-rx-test.sh. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../usb-rx.h"

#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); exit(1); } } while (0)

static int calls;
static const uint8_t *seen_msg;
static uint32_t seen_len, seen_source;

void mw_link_rx(const uint8_t *msg, uint32_t len, uint32_t source)
{
    calls++;
    seen_msg = msg, seen_len = len, seen_source = source;
}

static const uint8_t ident[] = {0xF0, 0x7D, 'M', 'W', 'L', 0x01, 0x05, 0x01, 0xF7};

static void expect_left(const uint8_t *m, int len, int source)
{
    int before = calls;
    CHECK(dt2_rx_admit(m, len, source) == 0);
    CHECK(calls == before);
}

int main(int argc, char **argv)
{
    const struct dt2_rx_counters *c = dt2_rx_counters();
    const char *s = argc > 1 ? argv[1] : "";
    if (!strcmp(s, "stock-passes")) {
        static const uint8_t elektron[] = {0xF0, 0x00, 0x20, 0x3C, 0x10, 0x00, 0x01, 0xF7};
        static const uint8_t near[] = {0xF0, 0x7D, 'M', 'W', 'X', 0x01, 0x05, 0x01, 0xF7};
        expect_left(elektron, sizeof elektron, DT2_RX_SOURCE_USB);
        expect_left(near, sizeof near, DT2_RX_SOURCE_USB);
        expect_left(ident, 4, DT2_RX_SOURCE_USB);   /* too short to be a link header: stock's */
        expect_left(NULL, 9, DT2_RX_SOURCE_USB);
        CHECK(c->taken == 0 && c->malformed == 0 && c->foreign_source == 0);
    } else if (!strcmp(s, "usb-taken")) {
        CHECK(dt2_rx_admit(ident, sizeof ident, DT2_RX_SOURCE_USB) == 1);
        CHECK(calls == 1 && seen_msg == ident && seen_len == sizeof ident && seen_source == DT2_RX_SOURCE_USB);
        CHECK(c->taken == 1);
    } else if (!strcmp(s, "other-sources-left")) {
        static const int sources[] = {0, 1, 4, 8, 0x10, 0x40, 0x80, -1};
        for (unsigned i = 0; i < sizeof sources / sizeof sources[0]; i++)
            expect_left(ident, sizeof ident, sources[i]);
        CHECK(c->foreign_source == 8 && c->taken == 0);
        CHECK((c->sources_refused & 0xddu) == 0xddu); /* 1, 4, 8, 0x10, 0x40, 0x80 */
    } else if (!strcmp(s, "malformed-left")) {
        static const uint8_t open_ended[] = {0xF0, 0x7D, 'M', 'W', 'L', 0x01, 0x05, 0x01, 0x00};
        expect_left(ident, 8, DT2_RX_SOURCE_USB);     /* the F7 missing */
        expect_left(ident, 5, DT2_RX_SOURCE_USB);     /* header only */
        expect_left(open_ended, sizeof open_ended, DT2_RX_SOURCE_USB);
        CHECK(c->malformed == 3 && c->taken == 0);
    } else if (!strcmp(s, "negative-length")) {
        expect_left(ident, -1, DT2_RX_SOURCE_USB);
        expect_left(ident, 0, DT2_RX_SOURCE_USB);
        CHECK(c->taken == 0);
    } else {
        fprintf(stderr, "unknown scenario %s\n", s);
        return 2;
    }
    return 0;
}
