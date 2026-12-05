/* SPDX-License-Identifier: MIT */
#include "nrpn.h"
#include <string.h>

int nrpn_config_valid(const NrpnConfig *c) {
    return c && c->bank < 16 && c->part < 4 && c->track < 8 && c->slot < 10 &&
           c->number <= NRPN_MAX_NUMBER &&
           ((c->bits == 7 && c->maximum <= 127) ||
            (c->bits == 14 && c->maximum <= NRPN_MAX_VALUE));
}

NrpnResult nrpn_scale_out(const NrpnConfig *c, unsigned knob, uint16_t *value) {
    if (!nrpn_config_valid(c) || knob > 127 || !value) return NRPN_INVALID;
    *value = (uint16_t)((knob * (uint32_t)c->maximum + 63u) / 127u);
    return NRPN_OK;
}

NrpnResult nrpn_scale_in(const NrpnConfig *c, unsigned value, uint8_t *knob) {
    if (!nrpn_config_valid(c) || value > (c->bits == 7 ? 127u : NRPN_MAX_VALUE) || !knob)
        return NRPN_INVALID;
    if (value > c->maximum) value = c->maximum;
    *knob = c->maximum ? (uint8_t)((value * 127u + c->maximum / 2u) / c->maximum) : 0;
    return NRPN_OK;
}

void nrpn_tx_reset(NrpnTx *state) {
    memset(state, 0, sizeof(*state));
}

void nrpn_tx_playback_start(NrpnTx *state) {
    nrpn_tx_reset(state);
}

void nrpn_tx_project_load(NrpnTx *state) {
    nrpn_tx_reset(state);
}

NrpnResult nrpn_tx_observe(NrpnTx *state, unsigned channel, unsigned controller) {
    if (!state || channel >= NRPN_CHANNELS || controller > 127) return NRPN_INVALID;
    if (controller == 98 || controller == 99 || controller == 100 ||
        controller == 101 || controller == 121) state->valid[channel] = 0;
    return NRPN_OK;
}

NrpnResult nrpn_tx_prepare(const NrpnTx *state, unsigned channel, const NrpnConfig *c,
                           unsigned knob, NrpnPacket *packet) {
    uint16_t value;
    if (!state || !packet || channel >= NRPN_CHANNELS ||
        nrpn_scale_out(c, knob, &value) != NRPN_OK) return NRPN_INVALID;
    NrpnPacket p = { .number = c->number, .channel = (uint8_t)channel };
    if (!state->valid[channel] || state->selected[channel] != c->number) {
        p.cc[p.count++] = (NrpnCc){ 99, (uint8_t)(c->number >> 7) };
        p.cc[p.count++] = (NrpnCc){ 98, (uint8_t)(c->number & 127) };
    }
    if (c->bits == 14) {
        p.cc[p.count++] = (NrpnCc){ 6, (uint8_t)(value >> 7) };
        p.cc[p.count++] = (NrpnCc){ 38, (uint8_t)(value & 127) };
    } else {
        p.cc[p.count++] = (NrpnCc){ 6, (uint8_t)value };
    }
    *packet = p;
    return NRPN_OK;
}

NrpnResult nrpn_tx_finish(NrpnTx *state, const NrpnPacket *packet, int accepted) {
    if (!state || !packet || packet->channel >= NRPN_CHANNELS ||
        packet->number > NRPN_MAX_NUMBER || packet->count == 0 || packet->count > 4 ||
        (accepted != 0 && accepted != 1)) return NRPN_INVALID;
    state->valid[packet->channel] = accepted != 0;
    if (accepted) state->selected[packet->channel] = packet->number;
    return NRPN_OK;
}

void nrpn_rx_reset(NrpnRx *state) {
    memset(state, 0, sizeof(*state));
}

NrpnResult nrpn_rx_cc(NrpnRx *state, unsigned channel, unsigned controller, unsigned value,
                      NrpnValue *result) {
    if (!state || !result || channel >= NRPN_CHANNELS || controller > 127 || value > 127)
        return NRPN_INVALID;
    NrpnRxChannel *c = &state->channel[channel];
    if (controller == 100 || controller == 101 || controller == 121) {
        memset(c, 0, sizeof(*c));
        return NRPN_IGNORED;
    }
    if (controller == 99 || controller == 98) {
        if (controller == 99) { c->msb = (uint8_t)value; c->selected |= 1; }
        else { c->lsb = (uint8_t)value; c->selected |= 2; }
        c->has_data = 0;
        if (c->selected == 3 && c->msb == 127 && c->lsb == 127)
            memset(c, 0, sizeof(*c));
        return NRPN_IGNORED;
    }
    if (c->selected != 3) return NRPN_IGNORED;
    NrpnValue output = { .number = (uint16_t)((c->msb << 7) | c->lsb) };
    if (controller == 6) {
        c->data_msb = (uint8_t)value;
        c->has_data = 1;
        output.bits = 7;
        output.value = (uint16_t)value;
    } else if (controller == 38 && c->has_data) {
        output.bits = 14;
        output.value = (uint16_t)((c->data_msb << 7) | value);
    } else return NRPN_IGNORED;
    *result = output;
    return NRPN_OK;
}

NrpnResult nrpn_rx_value(const NrpnConfig *config, const NrpnValue *value, uint8_t *knob) {
    if (!nrpn_config_valid(config) || !value || !knob || value->number > NRPN_MAX_NUMBER ||
        (value->bits != 7 && value->bits != 14) ||
        value->value > (value->bits == 7 ? 127u : NRPN_MAX_VALUE)) return NRPN_INVALID;
    if (config->number != value->number || config->bits != value->bits) return NRPN_IGNORED;
    return nrpn_scale_in(config, value->value, knob);
}

static int same_slot(const NrpnConfig *a, const NrpnConfig *b) {
    return a->bank == b->bank && a->part == b->part && a->track == b->track && a->slot == b->slot;
}

NrpnResult nrpn_list_add(NrpnConfig *list, size_t *count, size_t capacity, const NrpnConfig *c) {
    if (!list || !count || !nrpn_config_valid(c) || capacity > NRPN_MAX_ENTRIES ||
        *count > capacity) return NRPN_INVALID;
    for (size_t i = 0; i < *count; ++i)
        if (same_slot(&list[i], c)) return NRPN_INVALID;
    if (*count == capacity) return NRPN_INVALID;
    list[(*count)++] = *c;
    return NRPN_OK;
}

static const char prefix[] = "#MODWERK_NRPN=";

static void decimal(char *out, size_t *n, unsigned value) {
    char digits[5];
    unsigned count = 0;
    do { digits[count++] = (char)('0' + value % 10); value /= 10; } while (value);
    while (count) out[(*n)++] = digits[--count];
}

NrpnResult nrpn_line_format(const NrpnConfig *c, char *out, size_t capacity, size_t *length) {
    if (!nrpn_config_valid(c) || !out || !length) return NRPN_INVALID;
    char line[NRPN_LINE_SIZE];
    size_t n = 0;
    for (size_t i = 0; i < sizeof(prefix) - 1; ++i) line[n++] = prefix[i];
    const unsigned fields[] = { 1, c->bank, c->part, c->track, c->slot,
                                c->number, c->bits, c->maximum };
    for (size_t i = 0; i < sizeof(fields) / sizeof(fields[0]); ++i) {
        if (i) line[n++] = ':';
        decimal(line, &n, fields[i]);
    }
    line[n++] = '\r'; line[n++] = '\n';
    if (capacity <= n) return NRPN_INVALID;
    line[n] = '\0';
    memcpy(out, line, n + 1);
    *length = n;
    return NRPN_OK;
}

NrpnResult nrpn_line_parse(const char *line, size_t length, NrpnConfig *config) {
    if (!line || !config) return NRPN_INVALID;
    size_t prefix_len = sizeof(prefix) - 1;
    if (length < prefix_len - 1 || memcmp(line, prefix, prefix_len - 1)) return NRPN_IGNORED;
    if (length < prefix_len || line[prefix_len - 1] != '=') return NRPN_INVALID;
    unsigned fields[8];
    size_t pos = prefix_len;
    for (unsigned i = 0; i < 8; ++i) {
        unsigned value = 0, digits = 0;
        while (pos < length && line[pos] >= '0' && line[pos] <= '9') {
            unsigned digit = (unsigned)(line[pos++] - '0');
            if (++digits > 5 || value > (NRPN_MAX_VALUE - digit) / 10u) return NRPN_INVALID;
            value = value * 10u + digit;
        }
        if (!digits) return NRPN_INVALID;
        fields[i] = value;
        if (i < 7 && (pos == length || line[pos++] != ':')) return NRPN_INVALID;
    }
    if (pos < length && line[pos] == '\r') ++pos;
    if (pos < length && line[pos] == '\n') ++pos;
    if (pos != length || fields[0] != 1 || fields[1] >= 16 || fields[2] >= 4 ||
        fields[3] >= 8 || fields[4] >= 10 || fields[5] > NRPN_MAX_NUMBER ||
        (fields[6] != 7 && fields[6] != 14) || fields[7] > NRPN_MAX_VALUE)
        return NRPN_INVALID;
    NrpnConfig parsed = { (uint8_t)fields[1], (uint8_t)fields[2], (uint8_t)fields[3],
                          (uint8_t)fields[4], (uint16_t)fields[5], (uint16_t)fields[7],
                          (uint8_t)fields[6] };
    if (!nrpn_config_valid(&parsed)) return NRPN_INVALID;
    *config = parsed;
    return NRPN_OK;
}
