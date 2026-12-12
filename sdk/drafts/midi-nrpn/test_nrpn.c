/* SPDX-License-Identifier: MIT */
#include "nrpn.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static void scaling(void) {
    NrpnConfig c = {0, 0, 0, 0, 34, 164, 14};
    uint16_t value;
    uint8_t knob;
    unsigned seen[165] = {0};
    for (unsigned i = 0; i < 128; ++i) {
        assert(nrpn_scale_out(&c, i, &value) == NRPN_OK && value <= 164);
        ++seen[value];
        assert(nrpn_scale_in(&c, value, &knob) == NRPN_OK && knob == i);
    }
    unsigned count = 0;
    for (unsigned i = 0; i <= 164; ++i) count += seen[i] != 0;
    assert(count == 128 && seen[0] && seen[164]);
    assert(nrpn_scale_in(&c, 165, &knob) == NRPN_OK && knob == 127);
    c.maximum = 16383;
    for (unsigned i = 0; i < 128; ++i) {
        assert(nrpn_scale_out(&c, i, &value) == NRPN_OK && value == i * 129);
        assert(nrpn_scale_in(&c, value, &knob) == NRPN_OK && knob == i);
    }
    c.maximum = 4;
    assert(nrpn_scale_out(&c, 0, &value) == NRPN_OK && value == 0);
    assert(nrpn_scale_out(&c, 127, &value) == NRPN_OK && value == 4);
    c.maximum = 0;
    assert(nrpn_scale_out(&c, 127, &value) == NRPN_OK && value == 0);
    assert(nrpn_scale_in(&c, 100, &knob) == NRPN_OK && knob == 0);
    assert(nrpn_scale_out(&c, 128, &value) == NRPN_INVALID);
    for (unsigned maximum = 127; maximum <= NRPN_MAX_VALUE; ++maximum) {
        c.maximum = (uint16_t)maximum;
        for (unsigned i = 0; i < 128; ++i) {
            assert(nrpn_scale_out(&c, i, &value) == NRPN_OK);
            assert(nrpn_scale_in(&c, value, &knob) == NRPN_OK && knob == i);
        }
    }
    c.bits = 7; c.maximum = 128;
    assert(!nrpn_config_valid(&c));
}

static void sending(void) {
    NrpnTx tx;
    NrpnPacket p;
    NrpnConfig c = {0, 0, 0, 0, 34, 164, 14};
    nrpn_tx_reset(&tx);
    assert(nrpn_tx_prepare(&tx, 2, &c, 127, &p) == NRPN_OK);
    assert(p.count == 4 && p.cc[0].controller == 99 && p.cc[0].value == 0 &&
           p.cc[1].controller == 98 && p.cc[1].value == 34 &&
           p.cc[2].controller == 6 && p.cc[2].value == 1 &&
           p.cc[3].controller == 38 && p.cc[3].value == 36);
    assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 2);
    assert(p.cc[0].controller == 6 && p.cc[0].value == 0 &&
           p.cc[1].controller == 38 && p.cc[1].value == 0);
    assert(nrpn_tx_prepare(&tx, 3, &c, 0, &p) == NRPN_OK && p.count == 4);
    c.number = 156;
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 4 &&
           p.cc[0].value == 1 && p.cc[1].value == 28);
    assert(nrpn_tx_finish(&tx, &p, 0) == NRPN_OK);
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 4);
    assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
    assert(nrpn_tx_observe(&tx, 2, 6) == NRPN_OK);
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 2);
    assert(nrpn_tx_observe(&tx, 2, 98) == NRPN_OK);
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 4);
    assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
    assert(nrpn_tx_observe(&tx, 2, 101) == NRPN_OK);
    assert(nrpn_tx_prepare(&tx, 2, &c, 0, &p) == NRPN_OK && p.count == 4);
    c.bits = 7; c.maximum = 127;
    assert(nrpn_tx_prepare(&tx, 4, &c, 100, &p) == NRPN_OK && p.count == 3 &&
           p.cc[2].controller == 6 && p.cc[2].value == 100);
    assert(nrpn_tx_prepare(&tx, 16, &c, 0, &p) == NRPN_INVALID);
    c.bits = 14; c.maximum = 127; c.number = 128;
    assert(nrpn_tx_prepare(&tx, 4, &c, 127, &p) == NRPN_OK && p.count == 4 &&
           p.cc[0].value == 1 && p.cc[1].value == 0 &&
           p.cc[2].value == 0 && p.cc[3].value == 127);
    c.number = 16382;
    assert(nrpn_tx_prepare(&tx, 4, &c, 0, &p) == NRPN_OK &&
           p.cc[0].value == 127 && p.cc[1].value == 126);
    c.number = 16383;
    assert(nrpn_tx_prepare(&tx, 0, &c, 0, &p) == NRPN_INVALID);
}

static void sending_lifecycle(void) {
    void (*events[])(NrpnTx *) = {nrpn_tx_playback_start, nrpn_tx_project_load};
    for (unsigned event = 0; event < sizeof(events) / sizeof(events[0]); ++event) {
        for (unsigned bits = 7; bits <= 14; bits += 7) {
            NrpnTx tx;
            NrpnPacket p;
            NrpnConfig c = {0, 0, 0, 0, 156, 127, (uint8_t)bits};
            nrpn_tx_reset(&tx);
            for (unsigned channel = 0; channel < NRPN_CHANNELS; ++channel) {
                assert(nrpn_tx_prepare(&tx, channel, &c, 127, &p) == NRPN_OK);
                assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
                assert(nrpn_tx_prepare(&tx, channel, &c, 127, &p) == NRPN_OK &&
                       p.count == (bits == 7 ? 1 : 2));
            }
            events[event](&tx);
            for (unsigned channel = 0; channel < NRPN_CHANNELS; ++channel) {
                assert(nrpn_tx_prepare(&tx, channel, &c, 127, &p) == NRPN_OK &&
                       p.count == (bits == 7 ? 3 : 4) &&
                       p.cc[0].controller == 99 && p.cc[0].value == 1 &&
                       p.cc[1].controller == 98 && p.cc[1].value == 28);
                assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
                assert(nrpn_tx_prepare(&tx, channel, &c, 127, &p) == NRPN_OK &&
                       p.count == (bits == 7 ? 1 : 2));
            }
        }
    }
}

static void receiving(void) {
    NrpnRx rx;
    NrpnValue v = {0};
    NrpnConfig c = {0, 0, 0, 0, 34, 164, 14};
    uint8_t knob = 42;
    nrpn_rx_reset(&rx);
    assert(nrpn_rx_cc(&rx, 0, 38, 36, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 99, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 98, 34, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 1, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_OK &&
           v.number == 34 && v.bits == 7 && v.value == 1);
    assert(nrpn_rx_value(&c, &v, &knob) == NRPN_IGNORED && knob == 42);
    assert(nrpn_rx_cc(&rx, 0, 38, 36, &v) == NRPN_OK &&
           v.number == 34 && v.bits == 14 && v.value == 164);
    assert(nrpn_rx_value(&c, &v, &knob) == NRPN_OK && knob == 127);
    c.number = 35;
    assert(nrpn_rx_value(&c, &v, &knob) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 38, 37, &v) == NRPN_OK && v.value == 165);
    assert(nrpn_rx_cc(&rx, 0, 98, 35, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 38, 37, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 101, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 98, 34, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 99, 127, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 98, 127, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 99, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 98, 34, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 121, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 0, 6, 1, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 1, 99, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 1, 98, 34, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 1, 6, 1, &v) == NRPN_OK);
    assert(nrpn_rx_cc(&rx, 0, 101, 0, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 1, 38, 36, &v) == NRPN_OK && v.value == 164);
    nrpn_rx_reset(&rx);
    assert(nrpn_rx_cc(&rx, 1, 38, 36, &v) == NRPN_IGNORED);
    assert(nrpn_rx_cc(&rx, 16, 6, 1, &v) == NRPN_INVALID);
    assert(nrpn_rx_cc(&rx, 0, 6, 128, &v) == NRPN_INVALID);
}

static void storage(void) {
    NrpnConfig c = {15, 3, 7, 9, 156, 463, 14}, parsed = {0};
    NrpnConfig list[2];
    char line[NRPN_LINE_SIZE];
    size_t length = 0, count = 0;
    assert(nrpn_line_format(&c, line, sizeof(line), &length) == NRPN_OK);
    assert(!strcmp(line, "#MODWERK_NRPN=1:15:3:7:9:156:14:463\r\n"));
    assert(nrpn_line_parse(line, length, &parsed) == NRPN_OK);
    assert(parsed.bank == c.bank && parsed.part == c.part && parsed.track == c.track &&
           parsed.slot == c.slot && parsed.number == c.number &&
           parsed.maximum == c.maximum && parsed.bits == c.bits);
    assert(nrpn_list_add(list, &count, 2, &parsed) == NRPN_OK && count == 1);
    assert(nrpn_list_add(list, &count, 2, &parsed) == NRPN_INVALID && count == 1);
    parsed.slot = 8;
    assert(nrpn_list_add(list, &count, 2, &parsed) == NRPN_OK && count == 2);
    parsed.slot = 7;
    assert(nrpn_list_add(list, &count, 2, &parsed) == NRPN_INVALID && count == 2);
    assert(nrpn_line_parse("#OTHER=1", 8, &parsed) == NRPN_IGNORED);
    const char *bad[] = {
        "#MODWERK_NRPN",
        "#MODWERK_NRPN:1:0:0:0:0:34:14:164",
        "#MODWERK_NRPN=2:0:0:0:0:34:14:164",
        "#MODWERK_NRPN=1:16:0:0:0:34:14:164",
        "#MODWERK_NRPN=1:0:0:0:0:16383:14:1",
        "#MODWERK_NRPN=1:0:0:0:0:34:7:164",
        "#MODWERK_NRPN=1:0:0:0:0:34:14:999999999999",
        "#MODWERK_NRPN=1:0:0:0:0:34:14:",
        "#MODWERK_NRPN=1:0:0:0:0:34:14:164:1",
    };
    for (unsigned i = 0; i < sizeof(bad) / sizeof(bad[0]); ++i)
        assert(nrpn_line_parse(bad[i], strlen(bad[i]), &parsed) == NRPN_INVALID);
    memset(line, 'x', sizeof(line));
    length = 99;
    assert(nrpn_line_format(&c, line, 3, &length) == NRPN_INVALID);
    assert(line[0] == 'x' && length == 99);

    static NrpnConfig full[NRPN_MAX_ENTRIES];
    count = 0;
    for (unsigned bank = 0; bank < 16; ++bank)
        for (unsigned part = 0; part < 4; ++part)
            for (unsigned track = 0; track < 8; ++track)
                for (unsigned slot = 0; slot < 10; ++slot) {
                    NrpnConfig entry = {(uint8_t)bank, (uint8_t)part, (uint8_t)track,
                                        (uint8_t)slot, 34, 164, 14};
                    assert(nrpn_list_add(full, &count, NRPN_MAX_ENTRIES, &entry) == NRPN_OK);
                }
    assert(count == NRPN_MAX_ENTRIES);
}

int main(void) {
    scaling(); sending(); sending_lifecycle(); receiving(); storage();
    puts("NRPN core host checks passed");
    return 0;
}
