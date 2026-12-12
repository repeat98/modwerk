/* SPDX-License-Identifier: GPL-3.0-or-later
 * A module carries one independently linked SHARC engine in its runtime image.
 * The controller never calls it. Only the frame interrupt advances the transfer.
 * Queue ownership changes under the loader's mask, before it releases the old image.
 * The receiver's matching ABI is in src/engine/elektron/dt2-fx-receiver.ts. */
#include "loader.h"
#include "mk2/fx.h"
#include "fx-packages.h"

#define FX_FEATURE 0x8000u
#define SLOT_BYTES 16384u
#define BLOCK 32u
#define RETRIES 1500u

extern const struct dt2_fx *const core_fx[DT2_FX_COUNT];
static const uint8_t *images[DT2_FX_SLOTS];
static uint32_t sizes[DT2_FX_SLOTS];
static volatile uint32_t pending, failed;
volatile uint32_t dt2_fx_ready;
static unsigned active;
static uint32_t token, offset, check, retries;
static int started;
/* Diagnostic cursor at the last send, preserved across a timeout. Slot in the high
 * byte, zero for start, otherwise bytes sent including this block. */
static volatile uint32_t progress;
uint32_t dt2_fx_progress(void) { return progress; }

static uint32_t word(const uint8_t *p)
{
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

static unsigned slot_of(uint32_t module)
{
    for (unsigned i = 0; i < DT2_FX_SLOTS; ++i) if (dt2_fx_ids[i] == module) return i + 1u;
    return 0;
}

unsigned modwerk_machine_dsp_features(void) { return FX_FEATURE; }

int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to)
{
    (void)from;
    if (to->count) return RUNTIME_MALFORMED;
    if (!to->present) return RUNTIME_OK;
    unsigned slot = slot_of(to->module);
    if (!slot) return to->requires ? RUNTIME_CONFLICT : RUNTIME_OK;
    const uint8_t *p = to->image;
    if (to->requires != FX_FEATURE || to->flags || !p || to->image_bytes < 16u + BLOCK ||
        to->image_bytes > 16u + (slot == DT2_FX_MVRB ? 4u : 1u) * SLOT_BYTES || (to->image_bytes - 16u) % BLOCK ||
        word(p) != 0x44465831u || word(p + 8) != slot || word(p + 12) != to->image_bytes - 16u ||
        !core_fx[slot - 1u] || word(p + 4) != word((const uint8_t *)core_fx[slot - 1u]->tag))
        return RUNTIME_MALFORMED;
    for (unsigned i = 0; i < RUNTIME_HOOKS; ++i)
        if (to->hook_offset[i] != RUNTIME_NONE) return RUNTIME_MALFORMED;
    return RUNTIME_OK;
}

void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to)
{
    const unsigned slot = slot_of(to->present ? to->module : from->module);
    if (!slot) return;
    const unsigned i = slot - 1u, bit = 1u << i;
    uint32_t sr = modwerk_machine_mask();
    if (active == slot) active = 0;
    dt2_fx_ready &= ~bit;
    failed &= ~bit;
    images[i] = to->present ? to->image + 16 : 0;
    sizes[i] = to->present ? to->image_bytes - 16u : 0;
    pending |= bit;  /* removal sends only the reset packet */
    modwerk_machine_unmask(sr);
}

uint32_t dt2_fx_status(void)
{
    const uint32_t sr = modwerk_machine_mask();
    const uint32_t result = 0xe0000000u | failed << 14 | pending;
    modwerk_machine_unmask(sr);
    return result;
}

static uint32_t reply(const volatile uint16_t *h) { return (uint32_t)h[1] << 16 | h[0]; }

int dt2_fx_packet(const volatile uint16_t *echo, uint32_t packet[16])
{
    if (!pending) return 0;
    if (!active) {
        active = 1;
        while (!(pending & (1u << (active - 1u)))) ++active;
        if (!++token) ++token;
        started = 0;
        retries = offset = 0;
    }
    const unsigned i = active - 1u, bit = 1u << i;
    /* Midiverb occupies offsets 12 through 15. Row 14 starts at offset 16. */
    const uint32_t start = (i + (active > DT2_FX_MVRB ? 3u : 0u)) * SLOT_BYTES;
    if (retries && echo && reply(echo) == 0x46584131u && reply(echo + 2) == token &&
        reply(echo + 4) == start + offset && reply(echo + 6) == check) {
        if (started) offset += BLOCK;
        started = 1;
        retries = 0;
        if (offset == sizes[i]) {
            if (sizes[i]) dt2_fx_ready |= bit;
            images[i] = 0;
            pending &= ~bit;
            active = 0;
            return 0;
        }
    }
    if (++retries > RETRIES) {
        failed |= bit;
        pending &= ~bit;
        images[i] = 0;
        active = 0;
        return 0;
    }
    progress = active << 24 | (started ? offset + BLOCK : 0u);
    packet[0] = 0x44584631u;
    packet[1] = token;
    packet[2] = start + offset;
    packet[3] = started ? sizes[i] : 0;
    for (unsigned k = 4; k < 16; ++k) packet[k] = 0;
    if (started) {
        const uint8_t *p = images[i] + offset;
        for (unsigned k = 4; k < 12; ++k, p += 4)
            packet[k] = (uint32_t)p[3] << 24 | (uint32_t)p[2] << 16 | (uint32_t)p[1] << 8 | p[0];
    }
    check = packet[0];
    for (unsigned k = 1; k < 12; ++k) check = ((check >> 1) | (check << 31)) ^ packet[k];
    packet[12] = check;
    return 1;
}
