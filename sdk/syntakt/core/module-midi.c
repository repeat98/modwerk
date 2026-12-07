/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "module-midi.h"

/* Rytm's link uses least-significant 7-bit group first for whole numbers, and
 * prefixes groups of up to seven packed bytes with their top-bit mask. */
static int get32(const uint8_t *p, uint32_t *value)
{
    uint32_t v = 0;
    for (unsigned i = 0; i < 4u; ++i) {
        if (p[i] >= 128u) return 0;
        v |= (uint32_t)p[i] << (7u * i);
    }
    if (p[4] >= 16u) return 0;
    *value = v | (uint32_t)p[4] << 28;
    return 1;
}

static int take_part(struct mw_syntakt_module_midi *midi, uint32_t offset,
                     const uint8_t *p, uint32_t length)
{
    uint8_t part[MW_SYNTAKT_PART_BYTES];
    unsigned used = 0;
    for (uint32_t at = 0; at < length;) {
        unsigned mask = p[at++], count = length - at;
        if (count > 7u) count = 7u;
        if (!count || mask >= 128u || (mask & ((1u << (7u - count)) - 1u)) ||
            count > sizeof part - used) return 0;
        for (unsigned k = 0; k < count; ++k) {
            if (p[at] >= 128u) return 0;
            part[used++] = p[at++] | (mask & (0x40u >> k) ? 0x80u : 0u);
        }
    }
    if (offset > midi->used || used > sizeof midi->frame - offset) return 0;
    if (offset && offset < midi->used) {
        if (used > midi->used - offset) return 0;
        for (unsigned i = 0; i < used; ++i) if (part[i] != midi->frame[offset + i]) return 0;
        return 1;
    }
    for (unsigned i = 0; i < used; ++i) midi->frame[offset + i] = part[i];
    midi->used = offset + used;
    return 1;
}

static unsigned pack_reply(const uint8_t *response, uint8_t *reply)
{
    unsigned used = 0;
    for (unsigned at = 0; at < MU_WIRE_RESPONSE;) {
        uint8_t *mask = reply + used++;
        *mask = 0;
        for (unsigned k = 0; k < 7u && at < MU_WIRE_RESPONSE; ++k) {
            uint8_t byte = response[at++];
            if (byte & 0x80u) *mask |= 0x40u >> k;
            reply[used++] = byte & 0x7fu;
        }
    }
    return used;
}

enum mw_syntakt_upload_status mw_syntakt_module_command(struct mw_syntakt_module_store *store,
    struct mw_syntakt_module_midi *midi, unsigned command, const uint8_t *payload, uint32_t length,
    uint8_t *reply, uint32_t capacity, uint32_t *reply_bytes)
{
    if (!reply_bytes) return MW_SYNTAKT_UPLOAD_BAD;
    *reply_bytes = 0;
    if (!store || !midi) return MW_SYNTAKT_UPLOAD_BAD;
    if (!store->loaded) return MW_SYNTAKT_UPLOAD_BUSY;
    if (command != MW_SYNTAKT_UP_PART && command != MW_SYNTAKT_UP_RUN) return MW_SYNTAKT_UPLOAD_BAD;

    uint32_t value;
    if (!payload || length < 5u || !get32(payload, &value) ||
        (command == MW_SYNTAKT_UP_PART ? length < 7u : length != 5u)) {
        midi->used = 0;
        return MW_SYNTAKT_UPLOAD_BAD;
    }
    if (command == MW_SYNTAKT_UP_PART) {
        if (length <= 5u + MW_SYNTAKT_PART_BYTES + (MW_SYNTAKT_PART_BYTES + 6u) / 7u &&
            take_part(midi, value, payload + 5, length - 5u)) return MW_SYNTAKT_UPLOAD_OK;
        midi->used = 0;
        return MW_SYNTAKT_UPLOAD_RANGE;
    }
    unsigned filled = midi->used;
    midi->used = 0;
    if (value != filled || value < MU_WIRE_HEADER || !reply || capacity < MW_SYNTAKT_UPLOAD_REPLY)
        return MW_SYNTAKT_UPLOAD_RANGE;
    uint8_t response[MU_WIRE_RESPONSE];
    if (mw_syntakt_modules_request(store, midi->frame, value, response, sizeof response) != sizeof response)
        return MW_SYNTAKT_UPLOAD_BUSY;
    *reply_bytes = pack_reply(response, reply);
    return MW_SYNTAKT_UPLOAD_OK;
}
