/* SPDX-License-Identifier: MIT */
#include "nrpn.h"

int nrpn_config_valid(const NrpnConfig *c) {
    return c && c->bank < 16 && c->part < 4 && c->track < 8 && c->slot < 10 &&
           c->number <= NRPN_MAX_NUMBER &&
           ((c->bits == 7 && c->maximum <= 127) ||
            (c->bits == 14 && c->maximum <= NRPN_MAX_VALUE));
}

static void copy_config(NrpnConfig *to, const NrpnConfig *from) {
    to->bank = from->bank;
    to->part = from->part;
    to->track = from->track;
    to->slot = from->slot;
    to->number = from->number;
    to->maximum = from->maximum;
    to->bits = from->bits;
}

static void copy_packet(NrpnPacket *to, const NrpnPacket *from) {
    to->number = from->number;
    to->channel = from->channel;
    to->count = from->count;
    for (unsigned i = 0; i < 4; ++i) {
        to->cc[i].controller = i < from->count ? from->cc[i].controller : 0;
        to->cc[i].value = i < from->count ? from->cc[i].value : 0;
    }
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
    for (unsigned i = 0; i < NRPN_CHANNELS; ++i) {
        state->selected[i] = 0;
        state->valid[i] = 0;
    }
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
    NrpnPacket p;
    p.number = c->number;
    p.channel = (uint8_t)channel;
    p.count = 0;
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
    copy_packet(packet, &p);
    return NRPN_OK;
}

NrpnResult nrpn_tx_prepare_relative(const NrpnTx *state, unsigned channel, const NrpnConfig *c,
                                    int direction, NrpnPacket *packet) {
    if (!state || !packet || channel >= NRPN_CHANNELS || !nrpn_config_valid(c) || c->bits != 14)
        return NRPN_INVALID;
    if (!direction) return NRPN_IGNORED;
    NrpnPacket p;
    if (nrpn_tx_prepare(state, channel, c, 0, &p) != NRPN_OK) return NRPN_INVALID;
    p.cc[p.count - 2].value = direction > 0 ? 64 : 63;
    p.cc[p.count - 1].value = direction > 0 ? 1 : 127;
    copy_packet(packet, &p);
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

static void copy_mapping(NrpnMapping *to, const NrpnMapping *from) {
    copy_config(&to->config, &from->config);
    to->relative = from->relative;
    to->enabled = from->enabled;
    for (unsigned i = 0; i < 4; ++i) to->controllers[i] = from->controllers[i];
}

int nrpn_mapping_valid(const NrpnMapping *mapping) {
    if (!mapping || !nrpn_config_valid(&mapping->config) || mapping->relative > 1 || mapping->enabled > 1 ||
        (mapping->relative && mapping->config.bits != 14)) return 0;
    for (unsigned i = 0; i < 4; ++i)
        if (mapping->controllers[i] > 127) return 0;
    return 1;
}

NrpnResult nrpn_mapping_default(NrpnMapping *mapping, unsigned bank, unsigned part,
                                unsigned track, unsigned slot) {
    if (!mapping || bank >= 16 || part >= 4 || track >= 8 || slot >= 10) return NRPN_INVALID;
    mapping->config.bank = (uint8_t)bank;
    mapping->config.part = (uint8_t)part;
    mapping->config.track = (uint8_t)track;
    mapping->config.slot = (uint8_t)slot;
    mapping->config.number = 0;
    mapping->config.maximum = 127;
    mapping->config.bits = 7;
    mapping->relative = 0;
    mapping->enabled = 1;
    mapping->controllers[0] = 99;
    mapping->controllers[1] = 98;
    mapping->controllers[2] = 6;
    mapping->controllers[3] = 38;
    return NRPN_OK;
}

NrpnResult nrpn_mapping_prepare(const NrpnMapping *mapping, unsigned channel,
                                unsigned knob, int direction, NrpnPacket *packet) {
    if (!nrpn_mapping_valid(mapping) || !packet || channel >= NRPN_CHANNELS) return NRPN_INVALID;
    NrpnTx tx;
    NrpnPacket p;
    nrpn_tx_reset(&tx);
    NrpnResult result = mapping->relative ?
        nrpn_tx_prepare_relative(&tx, channel, &mapping->config, direction, &p) :
        nrpn_tx_prepare(&tx, channel, &mapping->config, knob, &p);
    if (result != NRPN_OK) return result;
    for (unsigned i = 0; i < p.count; ++i) p.cc[i].controller = mapping->controllers[i];
    copy_packet(packet, &p);
    return NRPN_OK;
}

NrpnResult nrpn_packet_bytes(const NrpnPacket *packet, uint8_t *bytes, size_t capacity,
                             size_t *length) {
    if (!packet || !bytes || !length || packet->channel >= NRPN_CHANNELS ||
        packet->number > NRPN_MAX_NUMBER || !packet->count || packet->count > 4 ||
        capacity < (size_t)packet->count * 3u) return NRPN_INVALID;
    for (unsigned i = 0; i < packet->count; ++i)
        if (packet->cc[i].controller > 127u || packet->cc[i].value > 127u)
            return NRPN_INVALID;
    for (unsigned i = 0; i < packet->count; ++i) {
        bytes[3u * i] = (uint8_t)(0xb0u | packet->channel);
        bytes[3u * i + 1u] = packet->cc[i].controller;
        bytes[3u * i + 2u] = packet->cc[i].value;
    }
    *length = (size_t)packet->count * 3u;
    return NRPN_OK;
}

NrpnResult nrpn_editor_begin(NrpnEditor *editor, const NrpnMapping *mapping) {
    if (!editor || !nrpn_mapping_valid(mapping)) return NRPN_INVALID;
    copy_mapping(&editor->work, mapping);
    editor->cursor = 0;
    editor->open = 1;
    return NRPN_OK;
}

NrpnResult nrpn_editor_move(NrpnEditor *editor, NrpnDirection direction) {
    if (!editor || !editor->open || editor->cursor >= 8) return NRPN_INVALID;
    switch (direction) {
    case NRPN_LEFT: editor->cursor &= 6u; break;
    case NRPN_RIGHT: editor->cursor |= 1u; break;
    case NRPN_UP: editor->cursor = (uint8_t)((editor->cursor + 6u) & 7u); break;
    case NRPN_DOWN: editor->cursor = (uint8_t)((editor->cursor + 2u) & 7u); break;
    default: return NRPN_INVALID;
    }
    return NRPN_OK;
}

static unsigned adjust(unsigned value, int delta, unsigned step, unsigned maximum) {
    unsigned magnitude = delta < 0 ? (unsigned)(-(delta + 1)) + 1u : (unsigned)delta;
    unsigned room = delta < 0 ? value : maximum - value;
    if (magnitude > room / step) return delta < 0 ? 0 : maximum;
    unsigned change = magnitude * step;
    return delta < 0 ? value - change : value + change;
}

NrpnResult nrpn_editor_change(NrpnEditor *editor, int delta) {
    if (!editor || !editor->open || editor->cursor >= 8 || !nrpn_mapping_valid(&editor->work))
        return NRPN_INVALID;
    if (!delta) return NRPN_IGNORED;
    NrpnMapping *mapping = &editor->work;
    NrpnConfig *c = &mapping->config;
    if (editor->cursor >= 4) {
        unsigned i = editor->cursor - 4u;
        mapping->controllers[i] = (uint8_t)adjust(mapping->controllers[i], delta, 1, 127);
    } else if (editor->cursor == 2) {
        unsigned mode = mapping->relative ? 2 : c->bits == 14 ? 1 : 0;
        mode = adjust(mode, delta, 1, 2);
        mapping->relative = (uint8_t)(mode == 2);
        c->bits = (uint8_t)(mode ? 14 : 7);
        if (c->bits == 7 && c->maximum > 127) c->maximum = 127;
    } else if (editor->cursor == 3) {
        if (mapping->relative) return NRPN_IGNORED;
        c->maximum = (uint16_t)adjust(c->maximum, delta, 1, c->bits == 7 ? 127 : NRPN_MAX_VALUE);
    } else {
        unsigned msb = c->number >> 7, lsb = c->number & 127u;
        if (editor->cursor == 0) msb = adjust(msb, delta, 1, 127);
        else lsb = adjust(lsb, delta, 1, 127);
        unsigned number = (msb << 7) | lsb;
        c->number = (uint16_t)(number > NRPN_MAX_NUMBER ? NRPN_MAX_NUMBER : number);
    }
    return NRPN_OK;
}

NrpnResult nrpn_editor_commit(NrpnEditor *editor, NrpnMapping *mapping) {
    if (!editor || !editor->open || !mapping || !nrpn_mapping_valid(&editor->work))
        return NRPN_INVALID;
    copy_mapping(mapping, &editor->work);
    editor->open = 0;
    return NRPN_OK;
}

NrpnResult nrpn_editor_cancel(NrpnEditor *editor) {
    if (!editor || !editor->open) return NRPN_INVALID;
    editor->open = 0;
    return NRPN_OK;
}

static void nrpn_rx_channel_reset(NrpnRxChannel *channel) {
    channel->msb = channel->lsb = channel->data_msb = channel->selected = channel->has_data = 0;
}

void nrpn_rx_reset(NrpnRx *state) {
    for (unsigned i = 0; i < NRPN_CHANNELS; ++i) nrpn_rx_channel_reset(&state->channel[i]);
}

NrpnResult nrpn_rx_cc(NrpnRx *state, unsigned channel, unsigned controller, unsigned value,
                      NrpnValue *result) {
    if (!state || !result || channel >= NRPN_CHANNELS || controller > 127 || value > 127)
        return NRPN_INVALID;
    NrpnRxChannel *c = &state->channel[channel];
    if (controller == 100 || controller == 101 || controller == 121) {
        nrpn_rx_channel_reset(c);
        return NRPN_IGNORED;
    }
    if (controller == 99 || controller == 98) {
        if (controller == 99) { c->msb = (uint8_t)value; c->selected |= 1; }
        else { c->lsb = (uint8_t)value; c->selected |= 2; }
        c->has_data = 0;
        if (c->selected == 3 && c->msb == 127 && c->lsb == 127)
            nrpn_rx_channel_reset(c);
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
    copy_config(&list[(*count)++], c);
    return NRPN_OK;
}

static const char prefix[] = "#MODWERK_NRPN=";

static void decimal(char *out, size_t *n, unsigned value) {
    char digits[5];
    unsigned count = 0;
    do { digits[count++] = (char)('0' + value % 10); value /= 10; } while (value);
    while (count) out[(*n)++] = digits[--count];
}

static NrpnResult format_fields(const unsigned *fields, size_t count, char *out,
                                size_t capacity, size_t *length) {
    if (!out || !length) return NRPN_INVALID;
    char line[NRPN_LINE_SIZE];
    size_t n = 0;
    for (size_t i = 0; i < sizeof(prefix) - 1; ++i) line[n++] = prefix[i];
    for (size_t i = 0; i < count; ++i) {
        if (i) line[n++] = ':';
        decimal(line, &n, fields[i]);
    }
    line[n++] = '\r'; line[n++] = '\n';
    if (capacity <= n) return NRPN_INVALID;
    line[n] = '\0';
    for (size_t i = 0; i <= n; ++i) out[i] = line[i];
    *length = n;
    return NRPN_OK;
}

NrpnResult nrpn_line_format(const NrpnConfig *c, char *out, size_t capacity, size_t *length) {
    if (!nrpn_config_valid(c)) return NRPN_INVALID;
    const unsigned fields[] = { 1, c->bank, c->part, c->track, c->slot,
                                c->number, c->bits, c->maximum };
    return format_fields(fields, sizeof(fields) / sizeof(fields[0]), out, capacity, length);
}

NrpnResult nrpn_mapping_format(const NrpnMapping *mapping, char *out, size_t capacity, size_t *length) {
    if (!nrpn_mapping_valid(mapping)) return NRPN_INVALID;
    const NrpnConfig *c = &mapping->config;
    const unsigned fields[] = { mapping->enabled ? 2u : 3u, c->bank, c->part, c->track, c->slot,
                                c->number, c->bits, c->maximum, mapping->relative,
                                mapping->controllers[0], mapping->controllers[1],
                                mapping->controllers[2], mapping->controllers[3], mapping->enabled };
    return format_fields(fields, mapping->enabled ? 13u : 14u, out, capacity, length);
}

static NrpnResult parse_fields(const char *line, size_t length, unsigned *fields, size_t *count) {
    if (!line) return NRPN_INVALID;
    size_t prefix_len = sizeof(prefix) - 1;
    if (length < prefix_len - 1) return NRPN_IGNORED;
    for (size_t i = 0; i < prefix_len - 1; ++i)
        if (line[i] != prefix[i]) return NRPN_IGNORED;
    if (length < prefix_len || line[prefix_len - 1] != '=') return NRPN_INVALID;
    size_t pos = prefix_len;
    size_t n = 0;
    for (;;) {
        if (n == 14) return NRPN_INVALID;
        unsigned value = 0, digits = 0;
        while (pos < length && line[pos] >= '0' && line[pos] <= '9') {
            unsigned digit = (unsigned)(line[pos++] - '0');
            if (++digits > 5 || value > (NRPN_MAX_VALUE - digit) / 10u) return NRPN_INVALID;
            value = value * 10u + digit;
        }
        if (!digits) return NRPN_INVALID;
        fields[n++] = value;
        if (pos == length || line[pos] != ':') break;
        ++pos;
    }
    if (pos < length && line[pos] == '\r') ++pos;
    if (pos < length && line[pos] == '\n') ++pos;
    if (pos != length) return NRPN_INVALID;
    *count = n;
    return NRPN_OK;
}

static NrpnResult parse_config(const unsigned *fields, NrpnConfig *config) {
    if (fields[1] >= 16 || fields[2] >= 4 ||
        fields[3] >= 8 || fields[4] >= 10 || fields[5] > NRPN_MAX_NUMBER ||
        (fields[6] != 7 && fields[6] != 14) || fields[7] > NRPN_MAX_VALUE)
        return NRPN_INVALID;
    NrpnConfig parsed = { (uint8_t)fields[1], (uint8_t)fields[2], (uint8_t)fields[3],
                          (uint8_t)fields[4], (uint16_t)fields[5], (uint16_t)fields[7],
                          (uint8_t)fields[6] };
    if (!nrpn_config_valid(&parsed)) return NRPN_INVALID;
    copy_config(config, &parsed);
    return NRPN_OK;
}

NrpnResult nrpn_line_parse(const char *line, size_t length, NrpnConfig *config) {
    if (!config) return NRPN_INVALID;
    unsigned fields[14];
    size_t count;
    NrpnResult result = parse_fields(line, length, fields, &count);
    if (result != NRPN_OK) return result;
    if (count != 8 || fields[0] != 1) return NRPN_INVALID;
    return parse_config(fields, config);
}

NrpnResult nrpn_mapping_parse(const char *line, size_t length, NrpnMapping *mapping) {
    if (!mapping) return NRPN_INVALID;
    unsigned fields[14];
    size_t count;
    NrpnResult result = parse_fields(line, length, fields, &count);
    if (result != NRPN_OK) return result;
    if (!((count == 8 && fields[0] == 1) || (count == 13 && fields[0] == 2) ||
          (count == 14 && fields[0] == 3 && fields[13] <= 1)))
        return NRPN_INVALID;
    NrpnMapping parsed;
    if (parse_config(fields, &parsed.config) != NRPN_OK) return NRPN_INVALID;
    parsed.relative = 0;
    parsed.enabled = count == 14 ? (uint8_t)fields[13] : 1;
    parsed.controllers[0] = 99;
    parsed.controllers[1] = 98;
    parsed.controllers[2] = 6;
    parsed.controllers[3] = 38;
    if (count >= 13) {
        if (fields[8] > 1) return NRPN_INVALID;
        parsed.relative = (uint8_t)fields[8];
        for (unsigned i = 0; i < 4; ++i) {
            if (fields[9 + i] > 127) return NRPN_INVALID;
            parsed.controllers[i] = (uint8_t)fields[9 + i];
        }
    }
    if (!nrpn_mapping_valid(&parsed)) return NRPN_INVALID;
    copy_mapping(mapping, &parsed);
    return NRPN_OK;
}

static int project_slot(unsigned bank, unsigned part, unsigned track, unsigned slot) {
    return bank < 16 && part < 4 && track < 8 && slot < 10;
}

static int project_find(const NrpnProject *project, unsigned table, const NrpnConfig *config) {
    for (unsigned i = 0; i < project->count[table]; ++i)
        if (same_slot(&project->rows[table][i].config, config)) return (int)i;
    return -1;
}

void nrpn_project_init(NrpnProject *project) {
    project->count[0] = project->count[1] = 0;
    project->active = project->loading = project->failed = project->blocked = 0;
    project->generation = project->revision = 0;
}

NrpnResult nrpn_project_get(const NrpnProject *project, unsigned bank, unsigned part,
                            unsigned track, unsigned slot, NrpnMapping *mapping) {
    if (!project || !mapping || project->loading || project->blocked ||
        !project_slot(bank, part, track, slot)) return NRPN_INVALID;
    NrpnConfig key = {(uint8_t)bank, (uint8_t)part, (uint8_t)track, (uint8_t)slot, 0, 0, 7};
    int index = project_find(project, project->active, &key);
    if (index < 0) return NRPN_IGNORED;
    copy_mapping(mapping, &project->rows[project->active][index]);
    return NRPN_OK;
}

NrpnResult nrpn_project_set(NrpnProject *project, const NrpnMapping *mapping) {
    if (!project || project->loading || project->blocked || !nrpn_mapping_valid(mapping))
        return NRPN_INVALID;
    unsigned table = project->active;
    int index = project_find(project, table, &mapping->config);
    if (index < 0) {
        if (project->count[table] == NRPN_PROJECT_CAPACITY) return NRPN_FULL;
        index = project->count[table]++;
    }
    copy_mapping(&project->rows[table][index], mapping);
    ++project->revision;
    return NRPN_OK;
}

NrpnResult nrpn_project_remove(NrpnProject *project, unsigned bank, unsigned part,
                               unsigned track, unsigned slot) {
    if (!project || project->loading || project->blocked ||
        !project_slot(bank, part, track, slot)) return NRPN_INVALID;
    NrpnConfig key = {(uint8_t)bank, (uint8_t)part, (uint8_t)track, (uint8_t)slot, 0, 0, 7};
    unsigned table = project->active;
    int index = project_find(project, table, &key);
    if (index < 0) return NRPN_IGNORED;
    unsigned last = --project->count[table];
    if ((unsigned)index != last) copy_mapping(&project->rows[table][index], &project->rows[table][last]);
    ++project->revision;
    return NRPN_OK;
}

NrpnResult nrpn_project_clear_part(NrpnProject *project, unsigned bank, unsigned part) {
    if (!project || project->loading || project->blocked || bank >= 16u || part >= 4u)
        return NRPN_INVALID;
    unsigned table = project->active, i = 0, removed = 0;
    while (i < project->count[table]) {
        NrpnConfig *config = &project->rows[table][i].config;
        if (config->bank != bank || config->part != part) {
            ++i;
            continue;
        }
        unsigned last = --project->count[table];
        if (i != last) copy_mapping(&project->rows[table][i], &project->rows[table][last]);
        removed = 1;
    }
    if (removed) ++project->revision;
    return removed ? NRPN_OK : NRPN_IGNORED;
}

NrpnResult nrpn_project_size(const NrpnProject *project, size_t *count) {
    if (!project || !count || project->loading || project->blocked) return NRPN_INVALID;
    *count = project->count[project->active];
    return NRPN_OK;
}

NrpnResult nrpn_project_at(const NrpnProject *project, size_t index, NrpnMapping *mapping) {
    if (!project || !mapping || project->loading || project->blocked) return NRPN_INVALID;
    if (index >= project->count[project->active]) return NRPN_IGNORED;
    copy_mapping(mapping, &project->rows[project->active][index]);
    return NRPN_OK;
}

NrpnResult nrpn_project_begin(NrpnProject *project) {
    if (!project || project->loading) return NRPN_INVALID;
    ++project->generation;
    project->count[project->active ^ 1u] = 0;
    project->failed = 0;
    project->loading = 1;
    return NRPN_OK;
}

static NrpnResult project_stage(NrpnProject *project, const NrpnMapping *mapping) {
    unsigned table = project->active ^ 1u;
    if (project_find(project, table, &mapping->config) >= 0) {
        project->failed = 1;
        return NRPN_INVALID;
    }
    if (project->count[table] == NRPN_PROJECT_CAPACITY) {
        project->failed = 1;
        return NRPN_FULL;
    }
    copy_mapping(&project->rows[table][project->count[table]++], mapping);
    return NRPN_OK;
}

NrpnResult nrpn_project_line(NrpnProject *project, const char *line, size_t length) {
    if (!project || !project->loading || project->failed) return NRPN_INVALID;
    NrpnMapping mapping;
    NrpnResult result = nrpn_mapping_parse(line, length, &mapping);
    if (result == NRPN_IGNORED) return result;
    if (result != NRPN_OK) {
        project->failed = 1;
        return NRPN_INVALID;
    }
    return project_stage(project, &mapping);
}

static uint32_t legacy_crc(const uint8_t *data, size_t length) {
    uint32_t crc = 0xffffffffu;
    for (size_t i = 0; i < length; ++i) {
        crc ^= data[i];
        for (unsigned bit = 0; bit < 8; ++bit)
            crc = (crc >> 1) ^ (0xedb88320u & (uint32_t)-(int32_t)(crc & 1u));
    }
    return ~crc;
}

NrpnResult nrpn_project_legacy_encode(const NrpnProject *project, uint8_t *data, size_t capacity) {
    if (!project || !data || capacity < NRPN_LEGACY_SIZE || project->loading || project->blocked ||
        project->active > 1 || project->count[project->active] > NRPN_PROJECT_CAPACITY)
        return NRPN_INVALID;
    unsigned count = project->count[project->active];
    for (unsigned i = 0; i < count; ++i)
        if (!nrpn_mapping_valid(&project->rows[project->active][i])) return NRPN_INVALID;
    for (unsigned i = 0; i < NRPN_LEGACY_SIZE; ++i) data[i] = 0;
    data[0] = 'N'; data[1] = 'R'; data[2] = 'P'; data[3] = 'N';
    data[4] = 1;
    for (unsigned i = 0; i < count; ++i)
        if (!project->rows[project->active][i].enabled) data[4] = 2;
    data[5] = (uint8_t)count;
    for (unsigned i = 0; i < count; ++i) {
        const NrpnMapping *mapping = &project->rows[project->active][i];
        uint8_t *record = data + 10u + 15u * i;
        record[0] = mapping->enabled ? 1 : 2;
        record[1] = mapping->config.bank; record[2] = mapping->config.part;
        record[3] = mapping->config.track; record[4] = mapping->config.slot;
        record[5] = (uint8_t)(mapping->config.number >> 8);
        record[6] = (uint8_t)mapping->config.number;
        record[7] = (uint8_t)(mapping->config.maximum >> 8);
        record[8] = (uint8_t)mapping->config.maximum;
        record[9] = mapping->config.bits;
        for (unsigned j = 0; j < 4; ++j) record[10 + j] = mapping->controllers[j];
        record[14] = mapping->relative;
    }
    uint32_t crc = legacy_crc(data + 10, NRPN_LEGACY_SIZE - 10);
    data[6] = (uint8_t)(crc >> 24); data[7] = (uint8_t)(crc >> 16);
    data[8] = (uint8_t)(crc >> 8); data[9] = (uint8_t)crc;
    return NRPN_OK;
}

NrpnResult nrpn_project_legacy(NrpnProject *project, const uint8_t *data, size_t length) {
    if (!project || !project->loading || project->failed) return NRPN_INVALID;
    if (!data || length != NRPN_LEGACY_SIZE || project->count[project->active ^ 1u] ||
        data[0] != 'N' || data[1] != 'R' || data[2] != 'P' || data[3] != 'N' ||
        (data[4] != 1 && data[4] != 2) || data[5] > NRPN_PROJECT_CAPACITY) {
        project->failed = 1;
        return NRPN_INVALID;
    }
    uint32_t stored = (uint32_t)data[6] << 24 | (uint32_t)data[7] << 16 |
                      (uint32_t)data[8] << 8 | data[9];
    if (stored != legacy_crc(data + 10, NRPN_LEGACY_SIZE - 10)) {
        project->failed = 1;
        return NRPN_INVALID;
    }
    unsigned count = 0;
    for (unsigned i = 0; i < NRPN_PROJECT_CAPACITY; ++i) {
        const uint8_t *record = data + 10 + 15u * i;
        if (!record[0]) {
            for (unsigned j = 1; j < 15; ++j) {
                if (record[j]) {
                    project->failed = 1;
                    return NRPN_INVALID;
                }
            }
            continue;
        }
        NrpnMapping mapping;
        mapping.config.bank = record[1];
        mapping.config.part = record[2];
        mapping.config.track = record[3];
        mapping.config.slot = record[4];
        mapping.config.number = (uint16_t)((unsigned)record[5] << 8 | record[6]);
        mapping.config.maximum = (uint16_t)((unsigned)record[7] << 8 | record[8]);
        mapping.config.bits = record[9];
        mapping.relative = record[14];
        mapping.enabled = record[0] == 1;
        for (unsigned j = 0; j < 4; ++j) mapping.controllers[j] = record[10 + j];
        if ((record[0] != 1 && !(data[4] == 2 && record[0] == 2)) ||
            !nrpn_config_valid(&mapping.config) || mapping.relative > 1) {
            project->failed = 1;
            return NRPN_INVALID;
        }
        if (mapping.relative) mapping.config.bits = 14;
        if (!nrpn_mapping_valid(&mapping) || project_stage(project, &mapping) != NRPN_OK) {
            project->failed = 1;
            return NRPN_INVALID;
        }
        ++count;
    }
    if (count != data[5]) {
        project->failed = 1;
        return NRPN_INVALID;
    }
    return NRPN_OK;
}

NrpnResult nrpn_project_finish(NrpnProject *project) {
    if (!project || !project->loading) return NRPN_INVALID;
    project->loading = 0;
    if (project->failed) {
        project->blocked = 1;
        return NRPN_INVALID;
    }
    project->active ^= 1u;
    project->blocked = 0;
    return NRPN_OK;
}

NrpnResult nrpn_project_cancel(NrpnProject *project) {
    if (!project || !project->loading) return NRPN_INVALID;
    project->loading = 0;
    project->blocked = 1;
    return NRPN_OK;
}

void nrpn_panel_init(NrpnPanel *panel) {
    panel->editor.open = 0;
    panel->project = 0;
    panel->generation = 0;
    panel->held[0] = panel->held[1] = 0;
    panel->error = NRPN_OK;
}

NrpnResult nrpn_panel_open(NrpnPanel *panel, const NrpnProject *project, unsigned bank,
                           unsigned part, unsigned track, unsigned slot) {
    if (!panel || panel->editor.open) return NRPN_INVALID;
    NrpnMapping mapping;
    NrpnResult result = nrpn_project_get(project, bank, part, track, slot, &mapping);
    if (result != NRPN_OK) return result;
    result = nrpn_editor_begin(&panel->editor, &mapping);
    panel->project = project;
    panel->generation = project->generation;
    panel->error = result;
    return result;
}

int nrpn_panel_key(NrpnPanel *panel, NrpnProject *project, int code, int pressed) {
    if (!panel || code < 0 || code >= 64) return 0;
    unsigned word = (unsigned)code / 32u;
    uint32_t mask = 1u << ((unsigned)code % 32u);
    if (!pressed) {
        int taken = (panel->held[word] & mask) != 0;
        panel->held[word] &= ~mask;
        return taken;
    }
    if (!panel->editor.open) return 0;
    panel->held[word] |= mask;
    NrpnResult result = NRPN_OK;
    switch (code) {
    case NRPN_KEY_LEFT: result = nrpn_editor_move(&panel->editor, NRPN_LEFT); break;
    case NRPN_KEY_RIGHT: result = nrpn_editor_move(&panel->editor, NRPN_RIGHT); break;
    case NRPN_KEY_UP: result = nrpn_editor_move(&panel->editor, NRPN_UP); break;
    case NRPN_KEY_DOWN: result = nrpn_editor_move(&panel->editor, NRPN_DOWN); break;
    case NRPN_KEY_YES:
        panel->error = project && project == panel->project && project->generation == panel->generation ?
                       nrpn_project_set(project, &panel->editor.work) : NRPN_INVALID;
        if (panel->error == NRPN_OK) panel->editor.open = 0;
        break;
    case NRPN_KEY_NO: panel->error = nrpn_editor_cancel(&panel->editor); break;
    default: break;
    }
    if (result < NRPN_IGNORED) panel->error = result;
    return 1;
}

int nrpn_panel_enc(NrpnPanel *panel, int encoder, int delta) {
    if (!panel || !panel->editor.open) return 0;
    if (encoder == NRPN_LEVEL && delta) {
        NrpnResult result = nrpn_editor_change(&panel->editor, delta);
        if (result < NRPN_IGNORED) panel->error = result;
    }
    return 1;
}

static void panel_pixel(unsigned char *frame, unsigned x, unsigned y, int invert) {
    if (x >= 128u || y >= 64u) return;
    unsigned char *cell = &frame[x * 8u + 7u - y / 8u];
    unsigned char bit = (unsigned char)(1u << (y % 8u));
    if (invert) *cell ^= bit;
    else *cell |= bit;
}

#ifdef NRPN_HOST
void nrpn_host_text(unsigned char *frame, unsigned x, unsigned y, const char *text);
unsigned nrpn_host_text_width(const char *text);
#define panel_text nrpn_host_text
#define panel_text_width nrpn_host_text_width
#else
static void panel_text(unsigned char *frame, unsigned x, unsigned y, const char *text) {
    uint32_t surface[7];
    const volatile uint32_t *stock = (const volatile uint32_t *)(uintptr_t)0x400bf10au;
    for (unsigned i = 0; i < 7u; ++i) surface[i] = stock[i];
    surface[3] = (uint32_t)(uintptr_t)frame;
    surface[4] = (uint32_t)(uintptr_t)frame;
    ((void (*)(uint32_t, void *, int, int, int, const char *))(uintptr_t)0x40012bd8u)(
        0x400ba876u, surface, (int)x, 59 - (int)y, -1, text);
}
static unsigned panel_text_width(const char *text) {
    return ((unsigned (*)(uint32_t, int, const char *))(uintptr_t)0x40012f30u)(0x400ba876u, -1, text);
}
#endif

static void panel_right(unsigned char *frame, unsigned right, unsigned y, const char *text) {
    unsigned width = panel_text_width(text);
    if (width <= right) panel_text(frame, right - width, y, text);
}

static void panel_number(unsigned char *frame, unsigned right, unsigned y, unsigned value, unsigned width) {
    char text[6] = {0, 0, 0, 0, 0, 0};
    for (unsigned i = width; i; --i) {
        text[i - 1u] = (char)('0' + value % 10u);
        value /= 10u;
    }
    panel_right(frame, right, y, text);
}

static void panel_invert(unsigned char *frame, unsigned x, unsigned y, unsigned width, unsigned height) {
    for (unsigned xx = x; xx < x + width; ++xx)
        for (unsigned yy = y; yy < y + height; ++yy) panel_pixel(frame, xx, yy, 1);
}

int nrpn_panel_draw(const NrpnPanel *panel, unsigned char *frame) {
    if (!panel || !panel->editor.open || !frame) return 0;
    const NrpnMapping *mapping = &panel->editor.work;
    for (unsigned i = 0; i < 1024u; ++i) frame[i] = 0;
    if (panel->error == NRPN_FULL) panel_text(frame, 2, 1, "FULL");
    else if (panel->error != NRPN_OK) panel_text(frame, 2, 1, "CANNOT SAVE");
    else {
        char track[] = {(char)('1' + mapping->config.track), 0};
        char slot[] = {(char)('0' + (mapping->config.slot + 1u) / 10u),
                       (char)('0' + (mapping->config.slot + 1u) % 10u), 0};
        unsigned x = 2;
        panel_text(frame, x, 1, "NRPN T"); x += panel_text_width("NRPN T");
        panel_text(frame, x, 1, track); x += panel_text_width(track);
        panel_text(frame, x, 1, " CC"); x += panel_text_width(" CC");
        panel_text(frame, x, 1, slot);
    }
    panel_text(frame, 97, 1, "#");
    panel_number(frame, 127, 1, mapping->config.number, 5);
    panel_invert(frame, 0, 0, 128, 9);
    panel_text(frame, 3, 12, "MSB");
    panel_number(frame, 61, 12, mapping->config.number >> 7, 3);
    panel_text(frame, 68, 12, "LSB");
    panel_number(frame, 126, 12, mapping->config.number & 127u, 3);
    panel_text(frame, 3, 25, "MODE");
    panel_right(frame, 61, 25, mapping->relative ? "14 REL" :
                mapping->config.bits == 14u ? "14 ABS" : "7 ABS");
    panel_text(frame, 68, 25, "MAX");
    if (mapping->relative) panel_right(frame, 126, 25, "REL");
    else panel_number(frame, 126, 25, mapping->config.maximum, 5);
    panel_text(frame, 3, 38, "NUM-M");
    panel_number(frame, 61, 38, mapping->controllers[0], 3);
    panel_text(frame, 68, 38, "NUM-L");
    panel_number(frame, 126, 38, mapping->controllers[1], 3);
    panel_text(frame, 3, 51, "VAL-M");
    panel_number(frame, 61, 51, mapping->controllers[2], 3);
    panel_text(frame, 68, 51, "VAL-L");
    panel_number(frame, 126, 51, mapping->controllers[3], 3);
    panel_invert(frame, panel->editor.cursor & 1u ? 66u : 2u,
                 11u + 13u * (panel->editor.cursor >> 1), 60, 9);
    return 1;
}

void nrpn_panel_abort(NrpnPanel *panel) {
    if (panel && panel->editor.open) panel->editor.open = 0;
}

NrpnResult nrpn_setup_slot(unsigned page, unsigned encoder, unsigned *slot) {
    if (!slot || (page != 1u && page != 2u) || encoder >= 6u) return NRPN_INVALID;
    if (page == 1u && encoder < 2u) return NRPN_IGNORED;
    *slot = page == 1u ? encoder - 2u : encoder + 4u;
    return NRPN_OK;
}

NrpnResult nrpn_setup_turn(NrpnProject *project, const NrpnPanel *panel, unsigned bank,
                           unsigned part, unsigned track, unsigned page, unsigned encoder,
                           unsigned staged, int delta) {
    unsigned slot;
    NrpnResult result = nrpn_setup_slot(page, encoder, &slot);
    if (result != NRPN_OK) return result;
    if (panel && panel->editor.open) return NRPN_OK;
    if (staged != 127u || !delta) return NRPN_IGNORED;
    NrpnMapping mapping;
    result = nrpn_project_get(project, bank, part, track, slot, &mapping);
    if (result != NRPN_OK && result != NRPN_IGNORED) return result;
    if (delta < 0) {
        if (result != NRPN_OK || !mapping.enabled) return NRPN_IGNORED;
        mapping.enabled = 0;
        return nrpn_project_set(project, &mapping);
    }
    if (result == NRPN_OK) {
        if (mapping.enabled) return NRPN_OK;
        mapping.enabled = 1;
        return nrpn_project_set(project, &mapping);
    }
    result = nrpn_mapping_default(&mapping, bank, part, track, slot);
    return result == NRPN_OK ? nrpn_project_set(project, &mapping) : result;
}

NrpnResult nrpn_setup_press(NrpnPanel *panel, const NrpnProject *project, unsigned bank,
                            unsigned part, unsigned track, unsigned page, unsigned code,
                            unsigned phase, unsigned turned, unsigned staged) {
    if (!panel) return NRPN_INVALID;
    if (panel->editor.open) return NRPN_OK;
    if (phase || turned || code < 56u || code >= 62u || staged != 127u) return NRPN_IGNORED;
    unsigned slot;
    NrpnResult result = nrpn_setup_slot(page, code - 56u, &slot);
    if (result != NRPN_OK) return result;
    NrpnMapping mapping;
    result = nrpn_project_get(project, bank, part, track, slot, &mapping);
    if (result != NRPN_OK) return result;
    if (!mapping.enabled) return NRPN_IGNORED;
    return nrpn_panel_open(panel, project, bank, part, track, slot);
}

NrpnResult nrpn_route_output(const NrpnProject *project, unsigned bank, unsigned part,
                             unsigned track, unsigned flat, unsigned stock_cc, unsigned channel,
                             unsigned enabled, unsigned value, int direction,
                             NrpnRoute *route, NrpnPacket *packet) {
    if (!route) return NRPN_INVALID;
    *route = NRPN_ROUTE_SILENT;
    if (!project || !packet) return NRPN_INVALID;
    if (flat < 20u || flat > 29u || stock_cc != 127u) {
        *route = NRPN_ROUTE_STOCK;
        return NRPN_OK;
    }
    NrpnMapping mapping;
    NrpnResult result = nrpn_project_get(project, bank, part, track, flat - 20u, &mapping);
    if (result == NRPN_IGNORED) {
        *route = NRPN_ROUTE_STOCK;
        return NRPN_OK;
    }
    if (result != NRPN_OK) return result;
    if (!mapping.enabled) {
        *route = NRPN_ROUTE_STOCK;
        return NRPN_OK;
    }
    if (channel > 16u || enabled > 1u || value > 127u) return NRPN_INVALID;
    if (!channel || !enabled) {
        *route = NRPN_ROUTE_SILENT;
        return NRPN_OK;
    }
    result = nrpn_mapping_prepare(&mapping, channel - 1u, value, direction, packet);
    if (result == NRPN_IGNORED) {
        *route = NRPN_ROUTE_SILENT;
        return NRPN_OK;
    }
    if (result != NRPN_OK) return result;
    *route = NRPN_ROUTE_PACKET;
    return NRPN_OK;
}
