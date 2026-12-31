/* SPDX-License-Identifier: MIT */
#include "nrpn.h"
#include <assert.h>
#include <limits.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>

static pthread_mutex_t device_mutex = PTHREAD_MUTEX_INITIALIZER;

static int capture_text;
static struct {
    unsigned x, y;
    char text[24];
} text_calls[24];
static unsigned text_count;

unsigned nrpn_host_text_width(const char *text) {
    return (unsigned)strlen(text) * 4u;
}

void nrpn_host_text(unsigned char *frame, unsigned x, unsigned y, const char *text) {
    assert(y <= 59 && x + nrpn_host_text_width(text) <= 128);
    if (capture_text) {
        assert(text_count < sizeof text_calls / sizeof text_calls[0]);
        text_calls[text_count].x = x;
        text_calls[text_count].y = y;
        assert(strlen(text) < sizeof text_calls[text_count].text);
        strcpy(text_calls[text_count++].text, text);
    }
    for (unsigned i = 0; text[i]; ++i)
        frame[(x + 4u * i) * 8u + 7u - y / 8u] |= (unsigned char)text[i];
}

void module_draw(unsigned char *frame);
int module_key(int code, int pressed);
int module_enc(int encoder, int delta);
void nrpn_ev_banks_load(void);
unsigned nrpn_ev_banks_loaded(void);
void nrpn_ev_bank_load(unsigned banks, uint32_t caller);
void nrpn_ev_project_new(void);
unsigned nrpn_ev_modules_ready(void);
unsigned nrpn_ev_bank_written(void);
void nrpn_ev_project_store(void);
unsigned nrpn_ev_project_stored(void);
void nrpn_ev_project_reload(void);
unsigned nrpn_ev_project_reloaded(void);
void nrpn_ev_part_clear(unsigned part);
void nrpn_storage_tick(void);

uint16_t nrpn_device_lock(void) {
    assert(pthread_mutex_lock(&device_mutex) == 0);
    return 0;
}

void nrpn_device_unlock(uint16_t sr) {
    (void)sr;
    assert(pthread_mutex_unlock(&device_mutex) == 0);
}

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

static void sending_relative(void) {
    NrpnTx tx;
    NrpnPacket p = {0};
    NrpnConfig c = {0, 0, 0, 0, 225, 16383, 14};
    nrpn_tx_reset(&tx);
    assert(nrpn_tx_prepare_relative(&tx, 0, &c, 1, &p) == NRPN_OK);
    assert(p.count == 4 && p.cc[0].controller == 99 && p.cc[0].value == 1 &&
           p.cc[1].controller == 98 && p.cc[1].value == 97 &&
           p.cc[2].controller == 6 && p.cc[2].value == 64 &&
           p.cc[3].controller == 38 && p.cc[3].value == 1);
    assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
    for (int direction = -1; direction <= 1; direction += 2) {
        for (unsigned i = 0; i < 256; ++i) {
            assert(nrpn_tx_prepare_relative(&tx, 0, &c, direction, &p) == NRPN_OK);
            assert(p.count == 2 && p.cc[0].controller == 6 &&
                   p.cc[0].value == (direction > 0 ? 64 : 63) &&
                   p.cc[1].controller == 38 && p.cc[1].value == (direction > 0 ? 1 : 127));
            assert(nrpn_tx_finish(&tx, &p, 1) == NRPN_OK);
        }
    }
    assert(nrpn_tx_prepare_relative(&tx, 0, &c, 0, &p) == NRPN_IGNORED && p.count == 2);
    assert(nrpn_tx_prepare_relative(&tx, 0, &c, 1, &p) == NRPN_OK &&
           p.count == 2 && p.cc[0].value == 64 && p.cc[1].value == 1);
    assert(nrpn_tx_finish(&tx, &p, 0) == NRPN_OK);
    assert(nrpn_tx_prepare_relative(&tx, 0, &c, -1, &p) == NRPN_OK && p.count == 4);
    c.bits = 7; c.maximum = 127;
    assert(nrpn_tx_prepare_relative(&tx, 0, &c, 1, &p) == NRPN_INVALID);
    c.bits = 14;
    assert(nrpn_tx_prepare_relative(&tx, 16, &c, 1, &p) == NRPN_INVALID);
}

static void wire_packets(void) {
    NrpnMapping mapping;
    NrpnPacket packet;
    uint8_t bytes[12];
    size_t length = 99;
    const uint8_t expected[] = {0xb2, 99, 1, 0xb2, 98, 97, 0xb2, 6, 63, 0xb2, 38, 127};
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    mapping.config.number = 225;
    mapping.config.bits = 14;
    mapping.relative = 1;
    assert(nrpn_mapping_prepare(&mapping, 2, 0, -1, &packet) == NRPN_OK);
    assert(nrpn_packet_bytes(&packet, bytes, sizeof bytes, &length) == NRPN_OK);
    assert(length == sizeof expected && !memcmp(bytes, expected, sizeof expected));
    memset(bytes, 0xaa, sizeof bytes);
    length = 99;
    assert(nrpn_packet_bytes(&packet, bytes, sizeof bytes - 1, &length) == NRPN_INVALID);
    assert(bytes[0] == 0xaa && length == 99);
    packet.cc[3].value = 128;
    assert(nrpn_packet_bytes(&packet, bytes, sizeof bytes, &length) == NRPN_INVALID);
    assert(bytes[0] == 0xaa && length == 99);
    mapping.relative = 0;
    mapping.config.bits = 7;
    mapping.controllers[0] = 100;
    assert(nrpn_mapping_prepare(&mapping, 15, 127, 0, &packet) == NRPN_OK);
    assert(nrpn_packet_bytes(&packet, bytes, sizeof bytes, &length) == NRPN_OK);
    const uint8_t expected_abs[] = {0xbf, 100, 1, 0xbf, 98, 97, 0xbf, 6, 127};
    assert(length == sizeof expected_abs && !memcmp(bytes, expected_abs, sizeof expected_abs));
}

static void editing(void) {
    NrpnMapping mapping;
    NrpnEditor editor = {0};
    NrpnPacket packet;
    assert(nrpn_mapping_default(&mapping, 15, 3, 7, 9) == NRPN_OK);
    assert(nrpn_mapping_default(&mapping, 16, 0, 0, 0) == NRPN_INVALID);
    assert(nrpn_editor_begin(&editor, &mapping) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 1) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_RIGHT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 97) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_LEFT) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_DOWN) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 2) == NRPN_OK);
    assert(editor.work.config.number == 225 && editor.work.relative && editor.work.config.bits == 14);
    assert(nrpn_editor_move(&editor, NRPN_RIGHT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 1) == NRPN_IGNORED && editor.work.config.maximum == 127);
    assert(nrpn_editor_move(&editor, NRPN_LEFT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, -1) == NRPN_OK && !editor.work.relative);
    assert(nrpn_editor_move(&editor, NRPN_RIGHT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 2) == NRPN_OK && editor.work.config.maximum == 129);
    assert(nrpn_editor_move(&editor, NRPN_LEFT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 1) == NRPN_OK && editor.work.relative);
    assert(nrpn_editor_move(&editor, NRPN_RIGHT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, -1) == NRPN_IGNORED && editor.work.config.maximum == 129);
    assert(nrpn_editor_move(&editor, NRPN_LEFT) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_DOWN) == NRPN_OK);
    assert(nrpn_editor_change(&editor, -1) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_RIGHT) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 1) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_DOWN) == NRPN_OK);
    assert(nrpn_editor_change(&editor, 1) == NRPN_OK);
    assert(nrpn_editor_commit(&editor, &mapping) == NRPN_OK);
    assert(mapping.config.number == 225 && mapping.relative && mapping.controllers[0] == 98 &&
           mapping.controllers[1] == 99 && mapping.controllers[3] == 39);
    assert(nrpn_mapping_prepare(&mapping, 2, 0, 1, &packet) == NRPN_OK &&
           packet.count == 4 && packet.cc[0].controller == 98 && packet.cc[0].value == 1 &&
           packet.cc[1].controller == 99 && packet.cc[1].value == 97 &&
           packet.cc[2].controller == 6 && packet.cc[2].value == 64 &&
           packet.cc[3].controller == 39 && packet.cc[3].value == 1);
    assert(nrpn_mapping_prepare(&mapping, 2, 0, -1, &packet) == NRPN_OK &&
           packet.cc[2].value == 63 && packet.cc[3].value == 127);
    assert(nrpn_mapping_prepare(&mapping, 2, 0, 0, &packet) == NRPN_IGNORED);

    assert(nrpn_editor_begin(&editor, &mapping) == NRPN_OK);
    assert(nrpn_editor_change(&editor, INT_MAX) == NRPN_OK);
    assert(nrpn_editor_change(&editor, INT_MIN) == NRPN_OK);
    assert(nrpn_editor_cancel(&editor) == NRPN_OK);
    assert(mapping.config.number == 225);
    assert(nrpn_editor_change(&editor, 1) == NRPN_INVALID);
    assert(nrpn_editor_begin(&editor, &mapping) == NRPN_OK);
    assert(nrpn_editor_move(&editor, NRPN_DOWN) == NRPN_OK);
    assert(nrpn_editor_change(&editor, -2) == NRPN_OK);
    assert(editor.work.config.bits == 7 && !editor.work.relative && editor.work.config.maximum <= 127);
    assert(nrpn_editor_commit(&editor, &mapping) == NRPN_OK);
    assert(nrpn_mapping_prepare(&mapping, 2, 127, 0, &packet) == NRPN_OK &&
           packet.count == 3 && packet.cc[2].controller == 6 && packet.cc[2].value == 127);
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

static void mapping_storage(void) {
    NrpnMapping mapping, parsed;
    char line[NRPN_LINE_SIZE];
    size_t length = 0;
    assert(nrpn_mapping_default(&mapping, 15, 3, 7, 9) == NRPN_OK);
    mapping.config.number = 225;
    mapping.config.maximum = 16383;
    mapping.config.bits = 14;
    mapping.relative = 1;
    mapping.controllers[0] = 100;
    assert(nrpn_mapping_format(&mapping, line, sizeof(line), &length) == NRPN_OK);
    assert(!strcmp(line, "#MODWERK_NRPN=2:15:3:7:9:225:14:16383:1:100:98:6:38\r\n"));
    assert(nrpn_mapping_parse(line, length, &parsed) == NRPN_OK);
    assert(parsed.config.bank == 15 && parsed.config.part == 3 && parsed.config.track == 7 &&
           parsed.config.slot == 9 && parsed.config.number == 225 &&
           parsed.config.maximum == 16383 && parsed.config.bits == 14 && parsed.relative &&
           parsed.controllers[0] == 100 && parsed.controllers[3] == 38);
    assert(nrpn_line_parse(line, length, &parsed.config) == NRPN_INVALID);
    const char *legacy = "#MODWERK_NRPN=1:0:1:2:3:34:7:127";
    assert(nrpn_mapping_parse(legacy, strlen(legacy), &parsed) == NRPN_OK &&
           parsed.config.number == 34 && !parsed.relative &&
           parsed.controllers[0] == 99 && parsed.controllers[1] == 98 &&
           parsed.controllers[2] == 6 && parsed.controllers[3] == 38);
    const char *bad[] = {
        "#MODWERK_NRPN=3:0:1:2:3:34:14:127:1:99:98:6:38",
        "#MODWERK_NRPN=2:0:1:2:3:34:7:127:1:99:98:6:38",
        "#MODWERK_NRPN=2:0:1:2:3:34:14:127:0:128:98:6:38",
        "#MODWERK_NRPN=2:0:1:2:3:34:14:127:0:99:98:6",
        "#MODWERK_NRPN=2:0:1:2:3:34:14:127:0:99:98:6:38:1",
    };
    for (unsigned i = 0; i < sizeof(bad) / sizeof(bad[0]); ++i) {
        assert(nrpn_mapping_parse(bad[i], strlen(bad[i]), &parsed) == NRPN_INVALID);
        assert(parsed.config.number == 34 && !parsed.relative);
    }
    mapping.enabled = 0;
    assert(nrpn_mapping_format(&mapping, line, sizeof line, &length) == NRPN_OK);
    assert(!strcmp(line, "#MODWERK_NRPN=3:15:3:7:9:225:14:16383:1:100:98:6:38:0\r\n"));
    assert(nrpn_mapping_parse(line, length, &parsed) == NRPN_OK &&
           !parsed.enabled && parsed.config.number == 225 && parsed.relative);
    assert(nrpn_mapping_parse("#OTHER=1", 8, &parsed) == NRPN_IGNORED);
    length = 99;
    line[0] = 'x';
    assert(nrpn_mapping_format(&mapping, line, 3, &length) == NRPN_INVALID &&
           line[0] == 'x' && length == 99);
}

static void project_storage(void) {
    NrpnProject project;
    NrpnMapping mapping, out;
    size_t count = 99;
    char line[NRPN_LINE_SIZE];
    size_t length;
    nrpn_project_init(&project);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_size(&project, &count) == NRPN_INVALID && count == 99);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &out) == NRPN_INVALID);
    mapping.config.slot = 9;
    mapping.config.number = 225;
    mapping.config.bits = 14;
    mapping.relative = 1;
    assert(nrpn_mapping_format(&mapping, line, sizeof(line), &length) == NRPN_OK);
    assert(nrpn_project_line(&project, "#OTHER=1", 8) == NRPN_IGNORED);
    assert(nrpn_project_line(&project, line, length) == NRPN_OK);
    assert(nrpn_project_finish(&project) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &out) == NRPN_IGNORED);
    assert(nrpn_project_get(&project, 0, 0, 0, 9, &out) == NRPN_OK &&
           out.config.number == 225 && out.relative);
    assert(nrpn_project_size(&project, &count) == NRPN_OK && count == 1);
    assert(nrpn_project_at(&project, 0, &out) == NRPN_OK && out.config.slot == 9);
    assert(nrpn_project_at(&project, 1, &out) == NRPN_IGNORED);

    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_line(&project, line, length) == NRPN_OK);
    assert(nrpn_project_line(&project, line, length) == NRPN_INVALID);
    assert(nrpn_project_finish(&project) == NRPN_INVALID);
    assert(nrpn_project_size(&project, &count) == NRPN_INVALID);
    assert(nrpn_project_set(&project, &mapping) == NRPN_INVALID);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    const char *future = "#MODWERK_NRPN=3:0:0:0:0:34:14:127:0:99:98:6:38";
    assert(nrpn_project_line(&project, future, strlen(future)) == NRPN_INVALID);
    assert(nrpn_project_finish(&project) == NRPN_INVALID);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_cancel(&project) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 9, &out) == NRPN_INVALID);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_finish(&project) == NRPN_OK);
    assert(nrpn_project_size(&project, &count) == NRPN_OK && count == 0);

    for (unsigned i = 0; i < NRPN_PROJECT_CAPACITY; ++i) {
        assert(nrpn_mapping_default(&mapping, 0, 0, i / 10, i % 10) == NRPN_OK);
        assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    }
    assert(nrpn_mapping_default(&mapping, 1, 0, 0, 0) == NRPN_OK);
    assert(nrpn_project_set(&project, &mapping) == NRPN_FULL);
    assert(nrpn_project_remove(&project, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_project_remove(&project, 0, 0, 0, 0) == NRPN_IGNORED);
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_project_size(&project, &count) == NRPN_OK && count == NRPN_PROJECT_CAPACITY);
}

static void legacy_storage(void) {
    NrpnProject project, restored;
    NrpnMapping mapping;
    size_t count;
    uint8_t encoded[NRPN_LEGACY_SIZE + 2];
    uint8_t bytes[NRPN_LEGACY_SIZE] = {'N', 'R', 'P', 'N', 1, 2, 0x0e, 0xcd, 0x9e, 0x8d};
    const uint8_t first[] = {1, 2, 3, 4, 5, 0, 225, 0, 127, 7, 99, 98, 6, 38, 1};
    const uint8_t second[] = {1, 0, 0, 0, 1, 0, 34, 0, 127, 7, 99, 98, 6, 38, 0};
    memcpy(bytes + 10, first, sizeof(first));
    memcpy(bytes + 10 + 5 * 15, second, sizeof(second));
    nrpn_project_init(&project);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_legacy(&project, bytes, sizeof(bytes)) == NRPN_OK);
    assert(nrpn_project_finish(&project) == NRPN_OK);
    assert(nrpn_project_size(&project, &count) == NRPN_OK && count == 2);
    assert(nrpn_project_get(&project, 2, 3, 4, 5, &mapping) == NRPN_OK &&
           mapping.config.number == 225 && mapping.config.bits == 14 && mapping.relative);
    assert(nrpn_project_get(&project, 0, 0, 0, 1, &mapping) == NRPN_OK &&
           mapping.config.number == 34 && mapping.config.bits == 7 && !mapping.relative);
    memset(encoded, 0xa5, sizeof encoded);
    assert(nrpn_project_legacy_encode(&project, encoded + 1, NRPN_LEGACY_SIZE - 1) == NRPN_INVALID);
    assert(encoded[1] == 0xa5);
    assert(nrpn_project_legacy_encode(&project, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_OK);
    assert(encoded[0] == 0xa5 && encoded[NRPN_LEGACY_SIZE + 1] == 0xa5);
    nrpn_project_init(&restored);
    assert(nrpn_project_begin(&restored) == NRPN_OK);
    assert(nrpn_project_legacy(&restored, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_OK);
    assert(nrpn_project_finish(&restored) == NRPN_OK);
    assert(nrpn_project_get(&restored, 2, 3, 4, 5, &mapping) == NRPN_OK &&
           mapping.config.number == 225 && mapping.config.bits == 14 && mapping.relative &&
           mapping.controllers[0] == 99 && mapping.controllers[3] == 38);
    assert(nrpn_project_get(&restored, 0, 0, 0, 1, &mapping) == NRPN_OK &&
           mapping.config.number == 34 && mapping.config.bits == 7 && !mapping.relative);
    mapping.enabled = 0;
    assert(nrpn_project_set(&restored, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&restored, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_OK &&
           encoded[5] == 2);
    assert(nrpn_project_begin(&restored) == NRPN_OK);
    encoded[5] = 1;
    assert(nrpn_project_legacy(&restored, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_INVALID);
    assert(nrpn_project_finish(&restored) == NRPN_INVALID);
    encoded[5] = 2;
    assert(nrpn_project_begin(&restored) == NRPN_OK);
    assert(nrpn_project_legacy(&restored, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_OK);
    assert(nrpn_project_finish(&restored) == NRPN_OK);
    assert(nrpn_project_get(&restored, 0, 0, 0, 1, &mapping) == NRPN_OK &&
           !mapping.enabled && mapping.config.number == 34);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&project, encoded + 1, NRPN_LEGACY_SIZE) == NRPN_INVALID);
    bytes[10 + 6] ^= 1;
    assert(nrpn_project_legacy(&project, bytes, sizeof(bytes)) == NRPN_INVALID);
    assert(nrpn_project_finish(&project) == NRPN_INVALID);
    assert(nrpn_project_size(&project, &count) == NRPN_INVALID);
    bytes[10 + 6] ^= 1;
    assert(nrpn_project_begin(&project) == NRPN_OK);
    const char *line = "#MODWERK_NRPN=1:0:0:0:0:34:7:127";
    assert(nrpn_project_line(&project, line, strlen(line)) == NRPN_OK);
    assert(nrpn_project_legacy(&project, bytes, sizeof(bytes)) == NRPN_INVALID);
    assert(nrpn_project_finish(&project) == NRPN_INVALID);
}

static void panel(void) {
    NrpnProject project;
    NrpnPanel panel;
    NrpnMapping mapping;
    unsigned char frame[1026], original[1024];
    nrpn_project_init(&project);
    nrpn_panel_init(&panel);
    for (unsigned i = 0; i < sizeof frame; ++i) frame[i] = 0xa5;
    assert(!nrpn_panel_draw(&panel, frame + 1) && frame[1] == 0xa5);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_panel_open(&panel, &project, 0, 0, 0, 1) == NRPN_IGNORED);
    assert(nrpn_panel_open(&panel, &project, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_panel_draw(&panel, frame + 1) && frame[0] == 0xa5 && frame[1025] == 0xa5);
    for (unsigned i = 0; i < sizeof original; ++i) original[i] = frame[i + 1];
    assert(nrpn_panel_enc(&panel, 0, 20) == 1 && panel.editor.work.config.number == 0);
    assert(nrpn_panel_enc(&panel, NRPN_LEVEL, 1) == 1 && panel.editor.work.config.number == 128);
    assert(nrpn_panel_draw(&panel, frame + 1));
    unsigned changed = 0;
    for (unsigned i = 0; i < sizeof original; ++i) changed |= original[i] != frame[i + 1];
    assert(changed && frame[0] == 0xa5 && frame[1025] == 0xa5);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_RIGHT, 1) == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_RIGHT, 0) == 1 && panel.editor.cursor == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_YES, 1) == 1);
    assert(!panel.editor.open && panel.error == NRPN_OK);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_YES, 0) == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_YES, 1) == 0);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_OK && mapping.config.number == 128);
    assert(nrpn_panel_open(&panel, &project, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_panel_enc(&panel, NRPN_LEVEL, 1) == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_NO, 1) == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_NO, 0) == 1);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_OK && mapping.config.number == 128);
    assert(nrpn_panel_enc(&panel, NRPN_LEVEL, 1) == 0);

    assert(nrpn_panel_open(&panel, &project, 0, 0, 0, 0) == NRPN_OK);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_project_finish(&project) == NRPN_OK);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_YES, 1) == 1 &&
           panel.editor.open && panel.error == NRPN_INVALID);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_YES, 0) == 1);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_DOWN, 1) == 1 &&
           panel.error == NRPN_INVALID);
    assert(nrpn_panel_key(&panel, &project, NRPN_KEY_DOWN, 0) == 1);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_IGNORED);
    nrpn_panel_abort(&panel);
    assert(!panel.editor.open);
}

static void panel_mode_text(void) {
    NrpnProject project;
    NrpnPanel panel;
    NrpnMapping mapping;
    unsigned char frame[1024];
    nrpn_project_init(&project);
    nrpn_panel_init(&panel);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    mapping.config.number = 16382;
    mapping.config.maximum = 16383;
    mapping.config.bits = 14;
    mapping.relative = 1;
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_panel_open(&panel, &project, 0, 0, 0, 0) == NRPN_OK);
    capture_text = 1;
    text_count = 0;
    assert(nrpn_panel_draw(&panel, frame));
    int mode_found = 0, maximum_found = 0;
    for (unsigned i = 0; i < text_count; ++i) {
        if (text_calls[i].y == 25 && text_calls[i].x < 61 &&
            !strcmp(text_calls[i].text, "14 REL")) mode_found = 1;
        if (text_calls[i].y == 25 && text_calls[i].x >= 80 &&
            !strcmp(text_calls[i].text, "REL")) maximum_found = 1;
    }
    assert(mode_found && maximum_found);
    panel.editor.work.relative = 0;
    text_count = 0;
    assert(nrpn_panel_draw(&panel, frame));
    mode_found = maximum_found = 0;
    for (unsigned i = 0; i < text_count; ++i) {
        if (text_calls[i].y == 25 && text_calls[i].x < 61 &&
            !strcmp(text_calls[i].text, "14 ABS")) mode_found = 1;
        if (text_calls[i].y == 25 && text_calls[i].x >= 80 &&
            !strcmp(text_calls[i].text, "16383")) maximum_found = 1;
    }
    assert(mode_found && maximum_found);
    capture_text = 0;
}

static void setup_events(void) {
    NrpnProject project;
    NrpnPanel panel;
    NrpnMapping mapping;
    unsigned slot = 99;
    nrpn_project_init(&project);
    nrpn_panel_init(&panel);
    assert(nrpn_setup_slot(1, 0, &slot) == NRPN_IGNORED && slot == 99);
    assert(nrpn_setup_slot(1, 2, &slot) == NRPN_OK && slot == 0);
    assert(nrpn_setup_slot(1, 5, &slot) == NRPN_OK && slot == 3);
    assert(nrpn_setup_slot(2, 0, &slot) == NRPN_OK && slot == 4);
    assert(nrpn_setup_slot(2, 5, &slot) == NRPN_OK && slot == 9);
    assert(nrpn_setup_slot(3, 0, &slot) == NRPN_INVALID);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 126, 1) == NRPN_IGNORED);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, -1) == NRPN_IGNORED);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, 1) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 1, &mapping) == NRPN_IGNORED);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, -1) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_OK && !mapping.enabled);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 1, 58, 0, 0, 127) == NRPN_IGNORED);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, -1) == NRPN_IGNORED);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, 1) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 0, &mapping) == NRPN_OK && mapping.enabled);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 2, 5, 127, 1) == NRPN_OK);
    assert(nrpn_project_get(&project, 0, 0, 0, 9, &mapping) == NRPN_OK);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 2, 61, 1, 0, 127) == NRPN_IGNORED);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 2, 61, 0, 1, 127) == NRPN_IGNORED);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 2, 61, 0, 0, 126) == NRPN_IGNORED);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 2, 60, 0, 0, 127) == NRPN_IGNORED);
    assert(nrpn_setup_press(&panel, &project, 0, 0, 0, 2, 61, 0, 0, 127) == NRPN_OK);
    assert(panel.editor.open && panel.editor.work.config.slot == 9);
    nrpn_panel_abort(&panel);
    for (unsigned i = 0; i < NRPN_PROJECT_CAPACITY - 2; ++i) {
        assert(nrpn_mapping_default(&mapping, 1, 0, i / 10u, i % 10u) == NRPN_OK);
        assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    }
    assert(nrpn_setup_turn(&project, &panel, 2, 0, 0, 2, 5, 127, 1) == NRPN_FULL);
    assert(nrpn_project_get(&project, 2, 0, 0, 9, &mapping) == NRPN_IGNORED);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    assert(nrpn_setup_turn(&project, &panel, 0, 0, 0, 1, 2, 127, 1) == NRPN_INVALID);
}

static void output_routing(void) {
    NrpnProject project;
    NrpnMapping mapping;
    NrpnPacket packet;
    NrpnRoute route = NRPN_ROUTE_PACKET;
    nrpn_project_init(&project);
    assert(nrpn_mapping_default(&mapping, 1, 2, 3, 9) == NRPN_OK);
    mapping.config.number = 34;
    mapping.config.bits = 14;
    mapping.config.maximum = 164;
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_route_output(&project, 1, 2, 3, 19, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 126, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_route_output(&project, 1, 2, 4, 29, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_route_output(&project, 1, 2, 4, 29, 127, 17, 1, 128, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 0, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 16, 0, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 16, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.channel == 15 && packet.count == 4 &&
           packet.cc[2].value == 1 && packet.cc[3].value == 36);
    mapping.relative = 1;
    assert(nrpn_project_set(&project, &mapping) == NRPN_OK);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 1, 1, 127, -1, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.cc[2].value == 63 && packet.cc[3].value == 127);
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    route = NRPN_ROUTE_PACKET;
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 17, 1, 127, 0, &route, &packet) == NRPN_INVALID &&
           route == NRPN_ROUTE_SILENT);
    assert(nrpn_project_begin(&project) == NRPN_OK);
    route = NRPN_ROUTE_PACKET;
    assert(nrpn_route_output(&project, 1, 2, 3, 29, 127, 1, 1, 127, 0, &route, &packet) == NRPN_INVALID &&
           route == NRPN_ROUTE_SILENT);
    route = NRPN_ROUTE_PACKET;
    assert(nrpn_route_output(NULL, 1, 2, 3, 29, 127, 1, 1, 127, 0, &route, &packet) == NRPN_INVALID &&
           route == NRPN_ROUTE_SILENT);
}

static uint8_t mock_bank, mock_part, mock_track;
static uint8_t mock_page, mock_trig_keys[2];
static uint8_t mock_channels[16][4][8], mock_cc[8][10], mock_enable[16][4][8][2];
static uint32_t mock_stage1[6], mock_stage2[6], mock_turned1, mock_turned2;
static uint32_t mock_midi_mode, mock_window, mock_scene_held, mock_func_held;
static uint32_t mock_clock;
static unsigned mock_redraw1, mock_redraw2;
static const char *mock_dir = "/project/A";
static uint8_t mock_file[NRPN_LEGACY_SIZE];
struct mock_file {
    char name[260];
    uint8_t bytes[NRPN_LEGACY_SIZE];
    unsigned length;
    int readable;
};
static struct mock_file mock_files[16];
static unsigned mock_count, mock_file_reads, mock_notices;
static int mock_fail_write, mock_fail_copy, mock_edit_on_write;
static unsigned mock_midi_count, mock_midi_notices, mock_midi_length;
static uint8_t mock_midi_bytes[12];
static int mock_midi_result = 1;

static struct mock_file *mock_find(const char *path) {
    for (unsigned i = 0; i < mock_count; ++i)
        if (!strcmp(mock_files[i].name, path)) return &mock_files[i];
    return 0;
}

static struct mock_file *mock_put(const char *path, const uint8_t *bytes) {
    struct mock_file *f = mock_find(path);
    if (!f) {
        assert(mock_count < sizeof mock_files / sizeof mock_files[0]);
        f = &mock_files[mock_count++];
        assert(strlen(path) < sizeof f->name);
        strcpy(f->name, path);
    }
    memcpy(f->bytes, bytes, sizeof f->bytes);
    f->length = sizeof f->bytes;
    f->readable = 1;
    return f;
}

const char *nrpn_storage_project_dir(void) { return mock_dir; }
int nrpn_storage_exists(const char *path) { return mock_find(path) != 0; }
int nrpn_storage_read(const char *path, uint8_t *data, unsigned length) {
    ++mock_file_reads;
    assert(length == sizeof mock_file);
    struct mock_file *f = mock_find(path);
    if (!f || !f->readable || f->length != length) return 0;
    memcpy(data, f->bytes, length);
    return 1;
}
int nrpn_storage_write(const char *path, const uint8_t *data, unsigned length) {
    assert(length == sizeof mock_file);
    if (mock_fail_write) return 0;
    mock_put(path, data);
    if (mock_edit_on_write) {
        unsigned track = (unsigned)mock_edit_on_write - 1u;
        mock_edit_on_write = 0;
        mock_track = (uint8_t)track;
        assert(nrpn_device_turn(1, 2, 1));
        mock_track = 0;
    }
    return 1;
}
int nrpn_storage_copy(const char *to, const char *from) {
    struct mock_file *f = mock_find(from);
    if (mock_fail_copy || !f || !f->readable) return 0;
    mock_put(to, f->bytes);
    return 1;
}
void nrpn_storage_notice(const char *text) {
    if (!strcmp(text, "NRPN FILE ERROR")) ++mock_notices;
    else {
        assert(!strcmp(text, "NRPN MIDI ERROR"));
        ++mock_midi_notices;
    }
}

int nrpn_midi_send_sequence(unsigned length, const unsigned char *bytes) {
    assert(length <= sizeof mock_midi_bytes);
    ++mock_midi_count;
    mock_midi_length = length;
    memcpy(mock_midi_bytes, bytes, length);
    return mock_midi_result;
}

uint8_t nrpn_device_read8(uint32_t address) {
    if (address == 0x80000002u) return mock_bank;
    if (address == 0x80000003u) return mock_part;
    if (address == 0x100b14ccu) return mock_track;
    if (address == 0x460d1687u) return mock_page;
    if (address == 0x46100b18u || address == 0x46100b19u) return mock_trig_keys[address - 0x46100b18u];
    for (unsigned track = 0; track < 8; ++track) {
        for (unsigned slot = 0; slot < 10; ++slot)
            if (address == 0x46c76df4u + track * 0x44u + slot) return mock_cc[track][slot];
    }
    if (address >= 0x40171360u) {
        uint32_t offset = address - 0x40171360u;
        unsigned bank = offset / 0x9b340u;
        offset %= 0x9b340u;
        unsigned part = offset / 0x18b2u;
        offset %= 0x18b2u;
        if (bank < 16 && part < 4 && offset >= 0xe2u &&
            (offset - 0xe2u) % 0x24u == 0 && (offset - 0xe2u) / 0x24u < 8)
            return mock_channels[bank][part][(offset - 0xe2u) / 0x24u];
        unsigned track = offset / 32u, byte = offset % 32u;
        if (bank < 16 && part < 4 && track < 8 && byte < 2)
            return mock_enable[bank][part][track][byte];
    }
    assert(!"unexpected device address");
    return 0;
}

uint32_t nrpn_device_read32(uint32_t address) {
    if (address == 0xfc07c00cu) return mock_clock;
    if (address == 0x80000012u) return mock_midi_mode;
    if (address == 0x460d175cu) return mock_window;
    if (address == 0x460d169cu) return mock_scene_held;
    if (address == 0x46c7dd26u) return mock_func_held;
    if (address >= 0x460d5ce0u && address < 0x460d5ce0u + 24u)
        return mock_stage1[(address - 0x460d5ce0u) / 4u];
    if (address >= 0x460d5d0cu && address < 0x460d5d0cu + 24u)
        return mock_stage2[(address - 0x460d5d0cu) / 4u];
    if (address == 0x46c7d32cu) return mock_turned1;
    assert(address == 0x46c7d8dau);
    return mock_turned2;
}

void nrpn_device_write32(uint32_t address, uint32_t value) {
    if (address >= 0x460d5ce0u && address < 0x460d5ce0u + 24u)
        mock_stage1[(address - 0x460d5ce0u) / 4u] = value;
    else if (address >= 0x460d5d0cu && address < 0x460d5d0cu + 24u)
        mock_stage2[(address - 0x460d5d0cu) / 4u] = value;
    else if (address == 0x46c7d32cu) mock_turned1 = value;
    else {
        assert(address == 0x46c7d8dau);
        mock_turned2 = value;
    }
}

void nrpn_device_redraw(unsigned page) {
    assert(pthread_mutex_lock(&device_mutex) == 0);
    if (page == 1) ++mock_redraw1;
    else { assert(page == 2); ++mock_redraw2; }
    assert(pthread_mutex_unlock(&device_mutex) == 0);
}

static void device_adapter(void) {
    unsigned char frame[1024] = {0};
    uint8_t sidecar[NRPN_LEGACY_SIZE];
    NrpnVersion version;
    NrpnPacket packet;
    NrpnRoute route;
    assert(nrpn_device_turn(1, 1, 1) == 0);
    mock_stage1[2] = 127;
    assert(!strcmp(nrpn_device_text(1, 2, 127), "FILE ERR"));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 127, 0, &route, &packet) == NRPN_INVALID);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    mock_track = 8;
    assert(!nrpn_device_turn(1, 2, 1) && !mock_turned1);
    assert(!nrpn_device_text(1, 2, 127) && !nrpn_device_press(1, 58, 0));
    mock_track = 0;
    assert(nrpn_device_turn(1, 2, 1) == 1 && mock_turned1 == 1);
    assert(mock_redraw1 == 1);
    assert(!strcmp(nrpn_device_text(1, 2, 127), "NRPN"));
    assert(nrpn_device_press(1, 58, 0) == 0);
    mock_turned1 = 0;
    assert(nrpn_device_press(1, 58, 1) == 0);
    assert(nrpn_device_press(1, 58, 0) == 1);
    module_draw(frame);
    unsigned drawn = 0;
    for (unsigned i = 0; i < sizeof frame; ++i) drawn |= frame[i];
    assert(drawn && module_enc(NRPN_LEVEL, 1));
    assert(module_key(NRPN_KEY_YES, 1));
    assert(module_key(NRPN_KEY_YES, 0));
    assert(!module_enc(NRPN_LEVEL, 1));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.number == 128 && packet.cc[2].value == 127);
    mock_channels[0][0][0] = 1;
    mock_cc[0][0] = 127;
    mock_enable[0][0][0][0] = 1u << 2;
    assert(nrpn_device_live_output(0, 20, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.number == 128);
    assert(nrpn_device_send_value(0, 20, 127));
    nrpn_device_tick();
    assert(mock_midi_count == 1 && mock_midi_length == 9);
    assert(!memcmp(mock_midi_bytes, (uint8_t[]){0xb0, 99, 1, 0xb0, 98, 0, 0xb0, 6, 127}, 9));
    mock_midi_result = 0;
    mock_clock += 3960000u;
    assert(nrpn_device_send_value(0, 20, 127));
    nrpn_device_tick();
    assert(mock_midi_count == 2);
    nrpn_storage_tick();
    assert(mock_midi_notices == 1);
    mock_midi_result = 1;
    mock_enable[0][0][0][0] = 0;
    assert(nrpn_device_live_output(0, 20, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    assert(nrpn_device_send_value(0, 20, 127) && mock_midi_count == 2);
    mock_enable[0][0][0][0] = 1u << 2;
    mock_cc[0][0] = 126;
    assert(nrpn_device_live_output(0, 20, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(!nrpn_device_send_value(0, 20, 127) && mock_midi_count == 2);
    mock_cc[0][0] = 127;
    mock_channels[0][0][0] = 0;
    assert(nrpn_device_live_output(0, 20, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    mock_channels[0][0][0] = 1;
    mock_bank = 16;
    assert(nrpn_device_live_output(0, 20, 127, 0, &route, &packet) == NRPN_INVALID &&
           route == NRPN_ROUTE_SILENT);
    mock_bank = 0;
    assert(nrpn_device_live_output(0, 19, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_device_live_output(8, 20, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_device_output(0, 0, 1, 20, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_device_turn(1, 2, -1) == 1);
    assert(mock_redraw1 == 2);
    assert(!nrpn_device_text(1, 2, 127));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_device_snapshot(sidecar, sizeof sidecar) == NRPN_OK);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_sidecar(sidecar, sizeof sidecar) == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    assert(!nrpn_device_text(1, 2, 127));
    mock_turned1 = 0;
    assert(!nrpn_device_press(1, 58, 0));
    assert(nrpn_device_turn(1, 2, 1));
    assert(mock_redraw1 == 3);
    assert(!strcmp(nrpn_device_text(1, 2, 127), "NRPN"));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 127, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.number == 128);
    mock_track = 1;
    assert(!nrpn_device_text(1, 2, 127));
    mock_stage2[5] = 126;
    assert(!nrpn_device_turn(2, 5, 1) && !mock_redraw2);
    assert(nrpn_device_turn(2, 5, 2) == 1 && mock_stage2[5] == 127);
    assert(mock_redraw2 == 1 && !strcmp(nrpn_device_text(2, 5, 127), "NRPN"));
    assert(nrpn_device_turn(2, 5, -2) == 1 && mock_stage2[5] == 126);
    assert(mock_redraw2 == 2 && !nrpn_device_text(2, 5, 127));
    mock_stage2[5] = 0;
    assert(nrpn_device_turn(2, 5, INT_MAX) == 1 && mock_stage2[5] == 127);
    assert(nrpn_device_turn(2, 5, INT_MIN) == 1 && mock_stage2[5] == 0);
    assert(mock_redraw2 == 4 && !nrpn_device_text(2, 5, 127));
    mock_stage2[5] = 127;
    assert(nrpn_device_turn(2, 5, 1) == 1 && mock_turned2 == 1);
    assert(mock_redraw2 == 5);
    assert(!strcmp(nrpn_device_text(2, 5, 127), "NRPN"));
    mock_channels[0][0][1] = 16;
    mock_cc[1][9] = 127;
    mock_enable[0][0][1][1] = 1u << 5;
    assert(nrpn_device_live_output(1, 29, 100, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.channel == 15 && packet.cc[2].value == 100);
    mock_enable[0][0][1][1] = 1u << 4;
    assert(nrpn_device_live_output(1, 29, 100, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    mock_turned2 = 0;
    assert(nrpn_device_press(2, 61, 0) == 1);
    assert(nrpn_device_key(NRPN_KEY_NO, 1));
    assert(nrpn_device_key(NRPN_KEY_NO, 0));
    mock_track = 0;
    assert(!strcmp(nrpn_device_text(1, 2, 127), "NRPN"));
    assert(nrpn_device_snapshot_versioned(sidecar, sizeof sidecar, &version) == NRPN_OK);
    assert(nrpn_device_snapshot_current(&version));
    mock_track = 2;
    assert(nrpn_device_turn(1, 2, 1) == 1);
    assert(!nrpn_device_snapshot_current(&version));
    mock_track = 0;
    assert(nrpn_device_snapshot_versioned(sidecar, sizeof sidecar, &version) == NRPN_OK);
    mock_turned1 = 0;
    assert(nrpn_device_press(1, 58, 0) == 1);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(!nrpn_device_snapshot_current(&version));
    assert(!nrpn_device_enc(NRPN_LEVEL, 1));
    assert(nrpn_device_snapshot(sidecar, sizeof sidecar) == NRPN_INVALID);
    assert(nrpn_device_load_finish() == NRPN_OK);
    assert(!nrpn_device_text(1, 2, 127));
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_sidecar(sidecar, sizeof sidecar) == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    assert(!nrpn_device_snapshot_current(&version));
    assert(!strcmp(nrpn_device_text(1, 2, 127), "NRPN"));
    assert(nrpn_device_load_begin() == NRPN_OK);
    sidecar[10] ^= 1;
    assert(nrpn_device_load_sidecar(sidecar, sizeof sidecar) == NRPN_INVALID);
    assert(nrpn_device_load_finish() == NRPN_INVALID);
    assert(nrpn_device_snapshot(sidecar, sizeof sidecar) == NRPN_INVALID);
    assert(!strcmp(nrpn_device_text(1, 2, 127), "FILE ERR"));
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_cancel() == NRPN_OK);
    assert(nrpn_device_snapshot(sidecar, sizeof sidecar) == NRPN_INVALID);
}

static void live_routing(void) {
    NrpnPacket packet;
    NrpnRoute route;
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    mock_bank = 15;
    mock_part = 3;
    mock_track = 7;
    mock_stage2[5] = 127;
    assert(nrpn_device_turn(2, 5, 1));
    mock_channels[15][3][7] = 16;
    mock_cc[7][9] = 127;
    mock_enable[15][3][7][1] = 1u << 5;
    assert(nrpn_device_live_output(7, 29, 100, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.channel == 15);
    mock_enable[15][3][7][1] = 0;
    mock_enable[14][3][7][1] = 1u << 5;
    assert(nrpn_device_live_output(7, 29, 100, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_SILENT);
    mock_enable[15][3][7][1] = 1u << 5;
    mock_channels[15][3][7] = 17;
    assert(nrpn_device_live_output(7, 29, 100, 0, &route, &packet) == NRPN_INVALID &&
           route == NRPN_ROUTE_SILENT);
    mock_bank = mock_part = mock_track = 0;
}

static void absolute_rate(void) {
    NrpnProject source;
    NrpnMapping mapping;
    uint8_t bytes[NRPN_LEGACY_SIZE];
    nrpn_project_init(&source);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    mapping.config.bits = 14;
    mapping.config.maximum = 256;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    mapping.config.slot = 1;
    mapping.config.number = 1;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&source, bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_sidecar(bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    mock_bank = mock_part = mock_track = 0;
    mock_channels[0][0][0] = 1;
    mock_cc[0][0] = mock_cc[0][1] = 127;
    mock_enable[0][0][0][0] = (1u << 2) | (1u << 3);
    mock_clock += 3960000u;
    nrpn_device_tick();
    mock_clock = 0xfff00000u;
    unsigned before = mock_midi_count;
    assert(nrpn_device_send_value(0, 20, 1));
    nrpn_device_tick();
    assert(mock_midi_count == before + 1 && mock_midi_bytes[8] == 0 && mock_midi_bytes[11] == 2);
    for (unsigned value = 2; value <= 127; ++value) {
        mock_clock += 1000u;
        assert(nrpn_device_send_value(0, 20, value));
        nrpn_device_tick();
    }
    assert(mock_midi_count == before + 1);
    mock_clock = 0xfff00000u + 3960000u - 1u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 1);
    ++mock_clock;
    nrpn_device_tick();
    assert(mock_midi_count == before + 2 && mock_midi_bytes[8] == 2 && mock_midi_bytes[11] == 0);
    assert(nrpn_device_send_value(0, 20, 10));
    assert(nrpn_device_send_value(0, 21, 20));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 3 && mock_midi_bytes[5] == 1);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 4 && mock_midi_bytes[5] == 0);
    mock_midi_result = 0;
    assert(nrpn_device_send_value(0, 20, 30));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 5);
    mock_midi_result = 1;
    assert(nrpn_device_send_value(0, 20, 40));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 6 && mock_midi_bytes[11] == 81);
    assert(nrpn_device_send_value(0, 20, 30));
    mock_part = 1;
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 6);
    mock_part = 0;
    nrpn_device_tick();
    assert(mock_midi_count == before + 6);
    assert(nrpn_device_send_value(0, 20, 40));
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 6);
    nrpn_project_init(&source);
    mapping.config.slot = 0;
    mapping.config.number = 0;
    mapping.config.bits = 7;
    mapping.config.maximum = 127;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&source, bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_sidecar(bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    assert(nrpn_device_send_value(0, 20, 0));
    nrpn_device_tick();
    assert(mock_midi_count == before + 7 && mock_midi_length == 9 && mock_midi_bytes[8] == 0);
    assert(nrpn_device_send_value(0, 20, 30));
    assert(nrpn_device_send_value(0, 20, 127));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 8 && mock_midi_bytes[8] == 127);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 8);
    mock_midi_result = 0;
    assert(nrpn_device_send_value(0, 20, 5));
    nrpn_device_tick();
    assert(mock_midi_count == before + 9);
    mock_midi_result = 1;
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 10 && mock_midi_bytes[8] == 5);
    unsigned sweep_start = mock_midi_count;
    for (unsigned ms = 0; ms < 560u; ++ms) {
        mock_clock += 132000u;
        assert(nrpn_device_send_value(0, 20, (ms * 127u) / 559u));
        nrpn_device_tick();
    }
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count - sweep_start <= 20u && mock_midi_bytes[8] == 127);
}

static void relative_knobs(void) {
    NrpnProject source;
    NrpnMapping mapping;
    uint8_t bytes[NRPN_LEGACY_SIZE];
    nrpn_project_init(&source);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    mapping.config.number = 225;
    mapping.config.bits = 14;
    mapping.relative = 1;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    mapping.config.slot = 4;
    mapping.controllers[2] = 12;
    mapping.controllers[3] = 45;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    mapping.config.slot = 1;
    mapping.relative = 0;
    assert(nrpn_project_set(&source, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&source, bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_sidecar(bytes, sizeof bytes) == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    mock_bank = mock_part = mock_track = 0;
    mock_midi_mode = 1;
    mock_page = 3;
    mock_channels[0][0][0] = 3;
    mock_cc[0][0] = mock_cc[0][1] = mock_cc[0][4] = 127;
    mock_enable[0][0][0][0] = (1u << 2) | (1u << 3);
    mock_enable[0][0][0][1] = 1u;
    mock_clock += 3960000u;
    nrpn_device_tick();
    unsigned before = mock_midi_count;
    assert(module_enc(2, -1) && mock_midi_count == before);
    nrpn_device_tick();
    assert(mock_midi_count == before + 1);
    assert(mock_midi_length == 12 && !memcmp(mock_midi_bytes,
           (uint8_t[]){0xb2, 99, 1, 0xb2, 98, 97, 0xb2, 6, 63, 0xb2, 38, 127}, 12));
    assert(module_enc(2, 1));
    mock_clock += 3959999u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 1);
    ++mock_clock;
    nrpn_device_tick();
    assert(mock_midi_count == before + 2);
    assert(!memcmp(mock_midi_bytes,
           (uint8_t[]){0xb2, 99, 1, 0xb2, 98, 97, 0xb2, 6, 64, 0xb2, 38, 1}, 12));
    assert(!module_enc(3, 1) && !module_enc(1, 1) && !module_enc(2, 0));
    mock_page = 4;
    assert(module_enc(0, -1));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 3);
    assert(mock_midi_bytes[7] == 12 && mock_midi_bytes[8] == 63 &&
           mock_midi_bytes[10] == 45 && mock_midi_bytes[11] == 127);
    mock_window = 1;
    assert(!module_enc(0, 1));
    mock_window = 0;
    mock_scene_held = 1;
    assert(!module_enc(0, 1));
    mock_scene_held = 0;
    mock_func_held = 1;
    assert(!module_enc(0, 1));
    mock_func_held = 0;
    mock_trig_keys[1] = 1;
    assert(!module_enc(0, 1));
    mock_trig_keys[1] = 0;
    mock_midi_mode = 0;
    assert(!module_enc(0, 1));
    mock_midi_mode = 1;
    mock_cc[0][4] = 126;
    assert(!module_enc(0, 1));
    mock_cc[0][4] = 127;
    mock_enable[0][0][0][1] = 0;
    assert(module_enc(0, 1) && mock_midi_count == before + 3);
    mock_page = 3;
    for (unsigned i = 0; i < 256; ++i) assert(module_enc(2, i & 1u ? 1 : -1));
    nrpn_device_tick();
    assert(mock_midi_count == before + 3);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 4 && mock_midi_bytes[8] == 64 && mock_midi_bytes[11] == 1);
    assert(module_enc(2, -1));
    assert(nrpn_device_send_value(0, 21, 127));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 5 && mock_midi_bytes[7] == 12);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 6 && mock_midi_bytes[7] == 6 &&
           mock_midi_bytes[8] == 63 && mock_midi_bytes[11] == 127);
    mock_midi_result = 0;
    assert(module_enc(2, -1));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 7);
    mock_midi_result = 1;
    assert(module_enc(2, 1));
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before + 8 && mock_midi_bytes[8] == 64 && mock_midi_bytes[11] == 1);
    unsigned sweep_start = mock_midi_count;
    for (unsigned ms = 0; ms < 560u; ++ms) {
        mock_clock += 132000u;
        assert(module_enc(2, 1));
        nrpn_device_tick();
    }
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count - sweep_start <= 20u && mock_midi_bytes[8] == 64 && mock_midi_bytes[11] == 1);
    before = mock_midi_count;
    assert(module_enc(2, -1));
    mock_enable[0][0][0][0] &= (uint8_t)~(1u << 2);
    mock_clock += 3960000u;
    nrpn_device_tick();
    assert(mock_midi_count == before);
    mock_enable[0][0][0][0] |= 1u << 2;
    assert(module_enc(2, -1));
    mock_part = 1;
    mock_clock += 3960000u;
    nrpn_device_tick();
    mock_part = 0;
    nrpn_device_tick();
    assert(mock_midi_count == before);
    mock_midi_mode = 0;
}

static void *card_worker(void *arg) {
    const uint8_t *input = arg;
    for (unsigned i = 0; i < 1000; ++i) {
        uint8_t snapshot[NRPN_LEGACY_SIZE];
        NrpnProject restored;
        assert(nrpn_device_load_begin() == NRPN_OK);
        assert(nrpn_device_load_sidecar(input, NRPN_LEGACY_SIZE) == NRPN_OK);
        assert(nrpn_device_load_finish() == NRPN_OK);
        assert(nrpn_device_snapshot(snapshot, sizeof snapshot) == NRPN_OK);
        nrpn_project_init(&restored);
        assert(nrpn_project_begin(&restored) == NRPN_OK);
        assert(nrpn_project_legacy(&restored, snapshot, sizeof snapshot) == NRPN_OK);
        assert(nrpn_project_finish(&restored) == NRPN_OK);
    }
    return 0;
}

static void *ui_worker(void *arg) {
    (void)arg;
    for (unsigned i = 0; i < 10000; ++i) {
        NrpnPacket packet;
        NrpnRoute route;
        nrpn_device_turn(1, 2, 1);
        mock_turned1 = 0;
        nrpn_device_press(1, 58, 0);
        nrpn_device_enc(NRPN_LEVEL, 1);
        nrpn_device_key(NRPN_KEY_YES, 1);
        nrpn_device_key(NRPN_KEY_YES, 0);
        NrpnResult result = nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 127, 0, &route, &packet);
        assert(result == NRPN_OK || result == NRPN_INVALID);
        if (result == NRPN_OK) {
            assert(route == NRPN_ROUTE_STOCK || route == NRPN_ROUTE_PACKET);
            if (route == NRPN_ROUTE_PACKET) assert(packet.count == 3 && packet.channel == 0);
        }
    }
    return 0;
}

static void device_concurrent(void) {
    uint8_t sidecar[NRPN_LEGACY_SIZE];
    pthread_t card, ui;
    assert(nrpn_device_load_begin() == NRPN_OK);
    assert(nrpn_device_load_finish() == NRPN_OK);
    assert(nrpn_device_turn(1, 2, 1));
    assert(nrpn_device_snapshot(sidecar, sizeof sidecar) == NRPN_OK);
    assert(pthread_create(&card, 0, card_worker, sidecar) == 0);
    assert(pthread_create(&ui, 0, ui_worker, 0) == 0);
    assert(pthread_join(card, 0) == 0);
    assert(pthread_join(ui, 0) == 0);
}

static int mock_has_track(const char *path, unsigned track) {
    struct mock_file *f = mock_find(path);
    NrpnProject restored;
    NrpnMapping mapping;
    assert(f && f->readable);
    nrpn_project_init(&restored);
    assert(nrpn_project_begin(&restored) == NRPN_OK);
    assert(nrpn_project_legacy(&restored, f->bytes, sizeof f->bytes) == NRPN_OK);
    assert(nrpn_project_finish(&restored) == NRPN_OK);
    return nrpn_project_get(&restored, 0, 0, track, 0, &mapping) == NRPN_OK;
}

static void storage_events(void) {
    NrpnProject file_project;
    NrpnMapping mapping;
    NrpnPacket packet;
    NrpnRoute route;
    nrpn_project_init(&file_project);
    assert(nrpn_mapping_default(&mapping, 0, 0, 0, 0) == NRPN_OK);
    mapping.config.number = 34;
    assert(nrpn_project_set(&file_project, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&file_project, mock_file, sizeof mock_file) == NRPN_OK);
    mock_put("/project/A/nrpn.work", mock_file);
    mock_dir = 0;
    assert(nrpn_ev_modules_ready() == 0 && mock_file_reads == 0);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    mock_dir = "/project/A";
    assert(nrpn_ev_modules_ready() == 0 && mock_file_reads == 1);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.number == 34);

    nrpn_ev_banks_load();
    assert(nrpn_ev_banks_loaded() == 0 && mock_file_reads == 1);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    mock_dir = "/project/B";
    mapping.config.number = 56;
    assert(nrpn_project_set(&file_project, &mapping) == NRPN_OK);
    assert(nrpn_project_legacy_encode(&file_project, mock_file, sizeof mock_file) == NRPN_OK);
    mock_put("/project/B/nrpn.work", mock_file);
    nrpn_ev_bank_load(0xffff, 0);
    assert(mock_file_reads == 1);
    for (unsigned i = 0; i < 3601; ++i) nrpn_storage_tick();
    nrpn_ev_project_new();
    assert(mock_file_reads == 1);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    assert(mock_file_reads == 2);
    nrpn_ev_project_new();
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET && packet.number == 56);

    mock_track = 2;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    mock_edit_on_write = 2;
    assert(nrpn_ev_bank_written() == 0);
    assert(mock_has_track("/project/B/nrpn.bak", 0));
    assert(!mock_has_track("/project/B/nrpn.bak", 2));
    assert(mock_has_track("/project/B/nrpn.work", 2));
    assert(!mock_has_track("/project/B/nrpn.work", 1));
    assert(nrpn_ev_bank_written() == 0);
    assert(mock_has_track("/project/B/nrpn.work", 1));
    nrpn_ev_project_store();
    assert(nrpn_ev_project_stored() == 0);
    assert(mock_has_track("/project/B/nrpn.strd", 1));

    mock_track = 3;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    nrpn_ev_project_store();
    assert(nrpn_ev_project_stored() == 0);
    assert(!mock_has_track("/project/B/nrpn.sbak", 3));
    assert(mock_has_track("/project/B/nrpn.strd", 3));
    mock_dir = "/project/D";
    nrpn_ev_project_store();
    assert(nrpn_ev_project_stored() == 0);
    assert(mock_has_track("/project/D/nrpn.work", 3));
    assert(mock_has_track("/project/D/nrpn.strd", 3));
    mock_track = 6;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    mock_edit_on_write = 8;
    nrpn_ev_project_store();
    assert(nrpn_ev_project_stored() == 0);
    assert(mock_has_track("/project/D/nrpn.work", 6));
    assert(!mock_has_track("/project/D/nrpn.work", 7));
    assert(!mock_has_track("/project/D/nrpn.strd", 6));
    nrpn_storage_tick();
    assert(mock_notices == 1);
    mock_dir = "/project/B";
    nrpn_ev_banks_load();
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    nrpn_ev_project_new();
    mock_track = 4;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    assert(nrpn_ev_bank_written() == 0);
    assert(mock_has_track("/project/B/nrpn.work", 4));
    nrpn_ev_project_reload();
    nrpn_ev_banks_load();
    assert(nrpn_ev_project_reloaded() == 0);
    nrpn_ev_project_new();
    assert(mock_has_track("/project/B/nrpn.bak", 4));
    assert(!mock_has_track("/project/B/nrpn.work", 4));
    assert(mock_has_track("/project/B/nrpn.work", 3));
    assert(nrpn_device_output(0, 0, 4, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);

    struct mock_file *saved = mock_find("/project/B/nrpn.strd");
    saved->bytes[10] ^= 1;
    struct mock_file *work = mock_find("/project/B/nrpn.work");
    memcpy(mock_file, work->bytes, sizeof mock_file);
    nrpn_ev_project_reload();
    assert(nrpn_ev_project_reloaded() == 0);
    nrpn_ev_project_new();
    assert(!memcmp(work->bytes, mock_file, sizeof mock_file));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    nrpn_storage_tick();
    assert(mock_notices == 2);
    saved->bytes[10] ^= 1;
    nrpn_ev_banks_load();
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    nrpn_ev_project_new();

    work->bytes[10] ^= 1;
    memcpy(mock_file, work->bytes, sizeof mock_file);
    mock_track = 5;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    assert(nrpn_ev_bank_written() == 0);
    assert(!memcmp(work->bytes, mock_file, sizeof mock_file));
    nrpn_storage_tick();
    assert(mock_notices == 3);

    mock_dir = "/project/C";
    nrpn_ev_project_new();
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    mock_part = 1;
    assert(nrpn_device_turn(1, 2, 1));
    mock_part = 0;
    assert(nrpn_device_turn(1, 2, 1));
    mock_turned1 = 0;
    assert(nrpn_device_press(1, 58, 0));
    nrpn_ev_part_clear(0);
    assert(!nrpn_device_enc(NRPN_LEVEL, 1));
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    assert(nrpn_device_output(0, 1, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_PACKET);
    assert(nrpn_ev_bank_written() == 0);
    assert(!mock_has_track("/project/C/nrpn.work", 0));
    nrpn_ev_project_reload();
    assert(nrpn_ev_project_reloaded() == 0);
    nrpn_ev_project_new();
    assert(nrpn_device_output(0, 1, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_OK &&
           route == NRPN_ROUTE_STOCK);
    mock_part = 1;
    assert(nrpn_device_turn(1, 2, 1));
    mock_part = 0;
    assert(nrpn_ev_bank_written() == 0);
    struct mock_file *new_work = mock_find("/project/C/nrpn.work");
    memcpy(mock_file, new_work->bytes, sizeof mock_file);
    struct mock_file *new_backup = mock_find("/project/C/nrpn.bak");
    assert(new_backup);
    new_backup->bytes[10] ^= 1;
    mock_track = 1;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    assert(nrpn_ev_bank_written() == 0);
    assert(!memcmp(new_work->bytes, mock_file, sizeof mock_file));
    nrpn_storage_tick();
    assert(mock_notices == 4);
    new_backup->bytes[10] ^= 1;
    nrpn_ev_banks_load();
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    mock_track = 1;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    mock_fail_write = 1;
    assert(nrpn_ev_bank_written() == 0);
    mock_fail_write = 0;
    assert(!memcmp(new_work->bytes, mock_file, sizeof mock_file));
    assert(!memcmp(mock_find("/project/C/nrpn.bak")->bytes, mock_file, sizeof mock_file));
    nrpn_storage_tick();
    assert(mock_notices == 5);
    nrpn_ev_banks_load();
    mock_dir = "/project/C";
    new_work->length++;
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    assert(nrpn_ev_bank_written() == 0);
    assert(new_work->length == NRPN_LEGACY_SIZE + 1);
    assert(!memcmp(new_work->bytes, mock_file, sizeof mock_file));
    nrpn_storage_tick();
    assert(mock_notices == 6);
    new_work->length = NRPN_LEGACY_SIZE - 1;
    nrpn_ev_banks_load();
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
    assert(nrpn_ev_bank_written() == 0);
    assert(new_work->length == NRPN_LEGACY_SIZE - 1);
    nrpn_storage_tick();
    assert(mock_notices == 7);
    new_work->length = NRPN_LEGACY_SIZE;
    nrpn_ev_banks_load();
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    mock_track = 1;
    assert(nrpn_device_turn(1, 2, 1));
    mock_track = 0;
    mock_fail_copy = 1;
    assert(nrpn_ev_bank_written() == 0);
    mock_fail_copy = 0;
    assert(!memcmp(new_work->bytes, mock_file, sizeof mock_file));
    nrpn_storage_tick();
    assert(mock_notices == 8);
    nrpn_ev_banks_load();
    unsigned reads_before = mock_file_reads;
    mock_file[10] ^= 1;
    mock_dir = "/project/B";
    mock_put("/project/B/nrpn.work", mock_file);
    assert(nrpn_ev_banks_loaded() == 0);
    nrpn_ev_project_new();
    assert(mock_file_reads == reads_before);
    nrpn_ev_bank_load(0xffff, 0x400853deu);
    assert(nrpn_device_output(0, 0, 0, 20, 127, 1, 1, 10, 0, &route, &packet) == NRPN_INVALID);
}

int main(void) {
    scaling(); sending(); sending_lifecycle(); sending_relative(); wire_packets(); editing(); receiving(); storage(); mapping_storage();
    project_storage(); legacy_storage(); panel(); panel_mode_text(); setup_events(); output_routing(); device_adapter(); live_routing(); absolute_rate(); relative_knobs(); device_concurrent();
    storage_events();
    puts("NRPN core host checks passed");
    return 0;
}
