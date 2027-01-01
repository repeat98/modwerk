/* SPDX-License-Identifier: GPL-3.0-or-later
 * Private machine loader. No package address is retained by the OS's knob tables.
 * A slot is named by the module id, never by an address supplied over USB.
 * The fixed slots stand for SAMPLE. Keep kit numbers in sync with dt2-machine-slots.ts.
 */
#include "machine-packages.h"
#include "fx-packages.h"

struct slot { uint32_t id, type, start, bytes; };
static const struct slot slots[DT2_USB_PLAYERS] = {
    {0x7ddd6c41u, 8, 0x200e0000u, 0x8000u},
    {0x98605138u, 9, 0x200e8000u, 0x9000u},
#ifdef MODWERK_DT2_SHARED_MACHINE_SLOTS
    {0xe029c123u, 10, 0x200f1000u, 0x2000u},
    {0x4b2a29dcu, 7, 0x200f3000u, 0x5000u},
#endif
};
struct labels {
    char name[16], brief[5], menu[16];
    struct { char name[16], label[5]; dt2_player_value values[DT2_PLAYER_VALUES]; } knob[DT2_MACHINE_KNOBS];
    uint8_t reserved[2];
};
_Static_assert(sizeof(struct labels) == 3984, "machine_labels in build_package.py");
struct resident {
    struct dt2_machine record;
    struct labels labels;
    void (*frame)(int16_t *, int);
    volatile uint32_t *views;
};
static struct resident resident[DT2_USB_PLAYERS];
extern const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT];

unsigned dt2_player_slot(uint32_t id)
{
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i)
        if (slots[i].id == id) return i + 1u;
    return 0;
}

uint32_t dt2_player_start(unsigned index)
{
    return slots[index].start - 0x20025000u; /* relative to FX_START */
}

static uint32_t read32(const uint8_t *p)
{
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

static int label(const char *p, unsigned n)
{
    for (unsigned j = 0; j < n; ++j) {
        if (!p[j]) return 1;
        if ((unsigned char)p[j] < 32 || (unsigned char)p[j] > 126) return 0;
    }
    return 0;
}

/* Called both before relocation and at the switch. Check every bound again
 * after relocation. The only module callbacks allowed are core hooks and
 * the optional parameter writer within the controller. */
int dt2_player_admit(const struct runtime_dsp *to)
{
    unsigned slot = dt2_player_slot(to->module);
    if (!slot || to->requires != DT2_MACHINE_FEATURE || !to->image || to->flags ||
        to->count || to->claim_count || to->image_bytes > RUNTIME_IMAGE_BYTES) return RUNTIME_MALFORMED;
    const struct slot *s = &slots[slot - 1u];
    for (unsigned i = 0; i < DT2_MACHINE_COUNT && core_machines[i]; ++i)
        if (core_machines[i]->type == s->type) return RUNTIME_CONFLICT;
    const unsigned tail = 24u + s->bytes + sizeof(struct labels);
    if (to->image_bytes < tail + 16u) return RUNTIME_MALFORMED;
    const uint8_t *f = to->image + to->image_bytes - 24u;
    const uint32_t len = read32(f + 8), bss = read32(f + 12), frame = read32(f + 16), views = read32(f + 20);
    if (read32(f) != 0x444d4332u || read32(f + 4) != s->type || len < 16 || len > to->image_bytes - tail ||
        bss != to->image_bytes - tail - len || ((len | bss | views) & 3u) || views < 12 || views > len - 4u ||
        (frame & 1u) || frame >= len || read32(to->image + views - 12) != 0x444d4332u ||
        read32(to->image + views - 4) != frame) return RUNTIME_MALFORMED;
    for (unsigned i = 0; i < RUNTIME_HOOKS; ++i) {
        uint32_t h = to->hook_offset[i];
        if (h != RUNTIME_NONE && (i >= RUNTIME_EVENTS || h >= len || (h & 1u))) return RUNTIME_MALFORMED;
    }
    const struct labels *p = (const struct labels *)(to->image + len + bss);
    if (!p->name[0] || !p->brief[0] || !label(p->name, 16) || !label(p->brief, 5) || !label(p->menu, 16) ||
        p->reserved[0] || p->reserved[1]) return RUNTIME_MALFORMED;
    for (unsigned k = 0; k < DT2_MACHINE_KNOBS; ++k) {
        if (!label(p->knob[k].name, 16) || !label(p->knob[k].label, 5) ||
            (!p->knob[k].name[0] && p->knob[k].label[0])) return RUNTIME_MALFORMED;
        int ended = !p->knob[k].name[0];
        for (unsigned i = 0; i < DT2_PLAYER_VALUES; ++i) {
            const char *v = p->knob[k].values[i];
            if (!label(v, 6) || (ended && v[0])) return RUNTIME_MALFORMED;
            if (!v[0]) ended = 1;
        }
    }
    return RUNTIME_OK;
}

static int ready(unsigned i) { return !!(dt2_fx_ready & (1u << (DT2_FX_SLOTS + i))); }
/* A late DSP write or lost final reply must never make the next frame
 * select an unacknowledged player. As on kit load, use SAMPLE if absent. */
unsigned dt2_player_wire_type(unsigned type)
{
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i)
        if (type == slots[i].type && !ready(i)) return 0;
    return type;
}

int dt2_player_enabled(uint32_t id)
{
    unsigned slot = dt2_player_slot(id);
    return !slot || ready(slot - 1u);
}

/* UI task locked, interrupts running. The sender has already revoked the
 * ready bit and cancelled any old reader under the interrupt mask. */
const uint8_t *dt2_player_switch(unsigned i, const struct runtime_dsp *to, uint32_t *bytes)
{
    struct resident *r = resident + i;
    core_machine_forget_knobs(slots[i].type);
    r->frame = 0;
    r->views = 0;
    *bytes = 0;
    if (!to->present) return 0;
    const uint8_t *f = to->image + to->image_bytes - 24u;
    const uint8_t *engine = f - slots[i].bytes;
    const uint8_t *src = engine - sizeof(r->labels);
    for (unsigned j = 0; j < sizeof(r->labels); ++j) ((uint8_t *)&r->labels)[j] = src[j];
    r->record.type = slots[i].type;
    r->record.stands_for = 0;
    r->record.strings[0] = r->labels.name;
    r->record.strings[1] = r->labels.brief;
    r->record.strings[2] = r->labels.menu[0] ? r->labels.menu : 0;
    for (unsigned k = 0; k < DT2_MACHINE_KNOBS; ++k) {
        struct dt2_machine_knob *knob = r->record.knobs + k;
        knob->name = r->labels.knob[k].name[0] ? r->labels.knob[k].name : 0;
        knob->label = r->labels.knob[k].label[0] ? r->labels.knob[k].label : 0;
    }
    if (read32(f + 16)) r->frame = (void (*)(int16_t *, int))(uintptr_t)(to->image + read32(f + 16));
    r->views = (volatile uint32_t *)(uintptr_t)(to->image + read32(f + 20));
    *bytes = slots[i].bytes;
    return engine;
}

/* The UI task invokes these while it owns the loaded set. A machine tick
 * takes the linked view controller. Other modules still take the runtime API. */
int dt2_player_tick(const struct runtime_module *m, void *ctrl)
{
    unsigned slot = dt2_player_slot(m->id);
    if (!slot) return 0;
    uintptr_t f = m->hook[RUNTIME_TICK];
    if (f && ctrl && ready(slot - 1u)) ((void (*)(struct modwerk_runtime_api *))f)(ctrl);
    return 1;
}

/* Sample view entry and ev_draw are in the same composed frame. A DSP
 * interrupt between them is neither guaranteed nor required. */
void dt2_player_views(void)
{
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i)
        if (ready(i)) *resident[i].views = core_machine_sample_views;
}

void dt2_player_frame(int16_t *values, int stride)
{
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i) if (ready(i)) {
        struct resident *r = resident + i;
        if (r->frame) r->frame(values, stride);
    }
}

const struct dt2_machine *dt2_player_record(uint32_t type)
{
    /* The private bench base reserves the menu positions at boot. The OS
     * builds the vector once. Never keep a pointer to that temporary vector
     * or put an address from a removable package into it. */
    static const struct dt2_machine empty[DT2_USB_PLAYERS] = {
        { .type = 8, .stands_for = 0, .strings = {"USB 8 EMPTY", "----", 0} },
        { .type = 9, .stands_for = 0, .strings = {"USB 9 EMPTY", "----", 0} },
#ifdef MODWERK_DT2_SHARED_MACHINE_SLOTS
        { .type = 10, .stands_for = 0, .strings = {"USB 10 EMPTY", "----", 0} },
        { .type = 7, .stands_for = 0, .strings = {"USB 7 EMPTY", "----", 0} },
#endif
    };
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i)
        if (slots[i].type == type) return ready(i) ? &resident[i].record : &empty[i];
    return 0;
}

/* Value strings stay in the resident's bounded copy. The SRC formatter
 * reads them in place, saving a second table of 129 pointers per knob. */
const dt2_player_value *dt2_player_values(const struct dt2_machine *record, unsigned knob)
{
    if (knob >= DT2_MACHINE_KNOBS) return 0;
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i) {
        const struct resident *r = resident + i;
        if (record == &r->record && r->labels.knob[knob].values[0][0])
            return r->labels.knob[knob].values;
    }
    return 0;
}
