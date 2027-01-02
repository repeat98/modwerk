/* SPDX-License-Identifier: MIT */
#include "nrpn.h"

#ifdef NRPN_HOST
int nrpn_midi_send_sequence(unsigned length, const unsigned char *bytes);
#else
typedef int NrpnMidiSender(unsigned length, const unsigned char *bytes);
NrpnMidiSender *raise_ev_midi_cc_sequence __attribute__((section(".data"))) = 0;
#endif

#ifdef NRPN_HOST
uint8_t nrpn_device_read8(uint32_t address);
uint32_t nrpn_device_read32(uint32_t address);
void nrpn_device_write32(uint32_t address, uint32_t value);
uint16_t nrpn_device_lock(void);
void nrpn_device_unlock(uint16_t sr);
void nrpn_device_redraw(unsigned page);
#else
static uint8_t nrpn_device_read8(uint32_t address) {
    return *(volatile uint8_t *)(uintptr_t)address;
}
static uint32_t nrpn_device_read32(uint32_t address) {
    return *(volatile uint32_t *)(uintptr_t)address;
}
static void nrpn_device_write32(uint32_t address, uint32_t value) {
    *(volatile uint32_t *)(uintptr_t)address = value;
}
uint16_t nrpn_device_lock(void) {
    uint16_t sr;
    __asm__ volatile ("move.w %%sr,%0" : "=d"(sr) :: "memory");
    if ((sr & 0x0700u) < 0x0400u) {
        uint16_t raised = (uint16_t)((sr & ~0x0700u) | 0x0400u);
        __asm__ volatile ("move.w %0,%%sr" :: "d"(raised) : "memory");
    }
    return sr;
}
void nrpn_device_unlock(uint16_t sr) {
    __asm__ volatile ("move.w %0,%%sr" :: "d"(sr) : "memory");
}
static void nrpn_device_redraw(unsigned page) {
    ((void (*)(void))(uintptr_t)(page == 1u ? 0x4003f9acu : 0x4003f490u))();
    nrpn_device_write32(0x46c7c72cu, 1);
}
#endif

enum {
    UI_TRACK = 0x100b14ccu, BANK_NOW = 0x80000002u, PART_NOW = 0x80000003u,
    MIDI_MODE = 0x80000012u, UI_PAGE = 0x460d1687u, UI_WINDOW = 0x460d175cu,
    SCENE_HELD = 0x460d169cu, FUNC_HELD = 0x46c7dd26u, TRIG_KEYS = 0x46100b18u,
    STAGE1 = 0x460d5ce0u, STAGE2 = 0x460d5d0cu,
    TURNED1 = 0x46c7d32cu, TURNED2 = 0x46c7d8dau,
    LIVE_CC = 0x46c76df4u, PART_ENABLE = 0x40171360u, PART_CHANNEL = 0x40171442u,
    BANK_STRIDE = 0x9b340u, PART_STRIDE = 0x18b2u,
    TIMER = 0xfc07c00cu, MIDI_INTERVAL = 3960000u
};

typedef struct {
    uint32_t generation, revision;
    uint8_t bank, part;
} OutputContext;

typedef struct {
    OutputContext context;
    uint8_t active, value;
    int8_t direction;
} PendingValue;

static NrpnProject project;
static NrpnProject project_snapshot;
static NrpnPanel panel;
static uint8_t initialized;
static PendingValue pending[80];
static unsigned pending_next, pending_count;
static uint32_t last_midi_send;
static uint8_t midi_cooling;
static struct {
    uint8_t active, bank, part, track, slot;
    NrpnResult error;
} setup_error;

static int send_value(unsigned track, unsigned flat, unsigned value, int direction, int relative_only);

static void copy_locked(void *to, const void *from, size_t length) {
    volatile uint8_t *destination = to;
    const volatile uint8_t *source = from;
    for (size_t i = 0; i < length; ++i) destination[i] = source[i];
}

static void initialize(void) {
    if (initialized) return;
    nrpn_project_init(&project);
    project.blocked = 1;
    nrpn_panel_init(&panel);
    initialized = 1;
}

static void record_error(NrpnResult result, unsigned bank, unsigned part,
                         unsigned track, unsigned slot) {
    setup_error.active = result < NRPN_IGNORED;
    setup_error.bank = (uint8_t)bank;
    setup_error.part = (uint8_t)part;
    setup_error.track = (uint8_t)track;
    setup_error.slot = (uint8_t)slot;
    setup_error.error = result;
}

int nrpn_device_turn(unsigned page, unsigned encoder, int delta) {
    unsigned slot;
    if (nrpn_setup_slot(page, encoder, &slot) != NRPN_OK) return 0;
    uint16_t sr = nrpn_device_lock();
    initialize();
    unsigned bank = nrpn_device_read8(BANK_NOW), part = nrpn_device_read8(PART_NOW);
    unsigned track = nrpn_device_read8(UI_TRACK);
    if (bank >= 16u || part >= 4u || track >= 8u) {
        nrpn_device_unlock(sr);
        return 0;
    }
    uint32_t stage_address = (page == 1u ? STAGE1 : STAGE2) + 4u * encoder;
    unsigned staged = nrpn_device_read32(stage_address);
    int crosses_top = !panel.editor.open && staged < 127u && delta > 0 &&
                      (unsigned)delta > 127u - staged;
    NrpnResult result = nrpn_setup_turn(&project, &panel, bank, part, track, page,
                                       encoder, crosses_top ? 127u : staged, delta);
    if (result == NRPN_IGNORED) {
        nrpn_device_unlock(sr);
        return 0;
    }
    if (crosses_top)
        nrpn_device_write32(stage_address, 127);
    else if (result == NRPN_OK && !panel.editor.open && staged == 127u && delta < -1)
        nrpn_device_write32(stage_address, delta <= -128 ? 0u : (unsigned)(128 + delta));
    record_error(result, bank, part, track, slot);
    nrpn_device_write32(page == 1u ? TURNED1 : TURNED2, 1);
    nrpn_device_unlock(sr);
    nrpn_device_redraw(page);
    return 1;
}

const char *nrpn_device_text(unsigned page, unsigned encoder, unsigned staged) {
    unsigned slot;
    if (staged != 127u || nrpn_setup_slot(page, encoder, &slot) != NRPN_OK) return 0;
    uint16_t sr = nrpn_device_lock();
    initialize();
    unsigned bank = nrpn_device_read8(BANK_NOW), part = nrpn_device_read8(PART_NOW);
    unsigned track = nrpn_device_read8(UI_TRACK);
    if (bank >= 16u || part >= 4u || track >= 8u) {
        nrpn_device_unlock(sr);
        return 0;
    }
    if (setup_error.active && setup_error.bank == bank && setup_error.part == part &&
        setup_error.track == track && setup_error.slot == slot) {
        const char *text = setup_error.error == NRPN_FULL ? "FULL" : "FILE ERR";
        nrpn_device_unlock(sr);
        return text;
    }
    NrpnMapping mapping;
    NrpnResult result = nrpn_project_get(&project, bank, part, track, slot, &mapping);
    nrpn_device_unlock(sr);
    if (result == NRPN_OK) return mapping.enabled ? "NRPN" : 0;
    return result == NRPN_IGNORED ? 0 : "FILE ERR";
}

int nrpn_device_press(unsigned page, unsigned code, unsigned phase) {
    if ((page != 1u && page != 2u) || code < 56u || code >= 62u) return 0;
    uint16_t sr = nrpn_device_lock();
    initialize();
    unsigned encoder = code - 56u;
    unsigned bank = nrpn_device_read8(BANK_NOW), part = nrpn_device_read8(PART_NOW);
    unsigned track = nrpn_device_read8(UI_TRACK);
    if (bank >= 16u || part >= 4u || track >= 8u) {
        nrpn_device_unlock(sr);
        return 0;
    }
    unsigned staged = nrpn_device_read32((page == 1u ? STAGE1 : STAGE2) + 4u * encoder);
    unsigned turned = nrpn_device_read32(page == 1u ? TURNED1 : TURNED2);
    NrpnResult result = nrpn_setup_press(&panel, &project, bank, part, track, page,
                                        code, phase, turned, staged);
    if (result < NRPN_IGNORED) {
        unsigned slot;
        if (nrpn_setup_slot(page, encoder, &slot) == NRPN_OK)
            record_error(result, bank, part, track, slot);
    }
    nrpn_device_unlock(sr);
    return result != NRPN_IGNORED;
}

void nrpn_device_draw(unsigned char *frame) {
    if (!frame) return;
    uint16_t sr = nrpn_device_lock();
    initialize();
    if (!panel.editor.open) {
        nrpn_device_unlock(sr);
        return;
    }
    NrpnPanel snapshot;
    copy_locked(&snapshot, &panel, sizeof snapshot);
    nrpn_device_unlock(sr);
    nrpn_panel_draw(&snapshot, frame);
}

int nrpn_device_key(int code, int pressed) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    int result = nrpn_panel_key(&panel, &project, code, pressed);
    nrpn_device_unlock(sr);
    return result;
}

int nrpn_device_enc(int encoder, int delta) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    int result = nrpn_panel_enc(&panel, encoder, delta);
    nrpn_device_unlock(sr);
    if (result || encoder < 0 || encoder >= 6 || !delta) return result;
    if (!nrpn_device_read32(MIDI_MODE) || nrpn_device_read32(UI_WINDOW) ||
        nrpn_device_read32(SCENE_HELD) || nrpn_device_read32(FUNC_HELD) ||
        nrpn_device_read8(TRIG_KEYS) || nrpn_device_read8(TRIG_KEYS + 1u)) return 0;
    unsigned page = nrpn_device_read8(UI_PAGE);
    if ((page != 3u && page != 4u) || (page == 3u && encoder < 2)) return 0;
    unsigned track = nrpn_device_read8(UI_TRACK);
    if (track >= 8u) return 0;
    return send_value(track, page * 6u + (unsigned)encoder, 0, delta, 1);
}

NrpnResult nrpn_device_output(unsigned bank, unsigned part, unsigned track, unsigned flat,
                               unsigned stock_cc, unsigned channel, unsigned enabled, unsigned value,
                               int direction, NrpnRoute *route, NrpnPacket *packet) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    NrpnResult result = nrpn_route_output(&project, bank, part, track, flat, stock_cc, channel,
                                          enabled, value, direction, route, packet);
    nrpn_device_unlock(sr);
    return result;
}

static NrpnResult live_output(unsigned track, unsigned flat, unsigned value, int direction,
                              int relative_only, NrpnRoute *route, NrpnPacket *packet,
                              OutputContext *context) {
    if (!route) return NRPN_INVALID;
    *route = NRPN_ROUTE_SILENT;
    if (!packet) return NRPN_INVALID;
    if (track >= 8u || flat < 20u || flat > 29u) {
        *route = NRPN_ROUTE_STOCK;
        return NRPN_OK;
    }
    uint16_t sr = nrpn_device_lock();
    initialize();
    unsigned bank = nrpn_device_read8(BANK_NOW), part = nrpn_device_read8(PART_NOW);
    if (bank >= 16u || part >= 4u) {
        nrpn_device_unlock(sr);
        return NRPN_INVALID;
    }
    unsigned slot = flat - 20u;
    unsigned channel = nrpn_device_read8(PART_CHANNEL + bank * BANK_STRIDE +
                                         part * PART_STRIDE + track * 0x24u);
    unsigned cc = nrpn_device_read8(LIVE_CC + track * 0x44u + slot);
    uint32_t enable_address = PART_ENABLE + bank * BANK_STRIDE + part * PART_STRIDE +
                              track * 32u + (slot >= 4u);
    unsigned bit = slot < 4u ? slot + 2u : slot - 4u;
    unsigned enabled = (nrpn_device_read8(enable_address) >> bit) & 1u;
    if (relative_only && cc == 127u) {
        NrpnMapping mapping;
        NrpnResult lookup = nrpn_project_get(&project, bank, part, track, slot, &mapping);
        if (lookup != NRPN_OK && lookup != NRPN_IGNORED) {
            nrpn_device_unlock(sr);
            return lookup;
        }
        if (lookup == NRPN_IGNORED || !mapping.enabled || !mapping.relative) {
            *route = NRPN_ROUTE_STOCK;
            nrpn_device_unlock(sr);
            return NRPN_OK;
        }
    } else if (relative_only) {
        *route = NRPN_ROUTE_STOCK;
        nrpn_device_unlock(sr);
        return NRPN_OK;
    }
    NrpnResult result = nrpn_route_output(&project, bank, part, track, flat, cc, channel,
                                          enabled, value, direction, route, packet);
    if (context && result == NRPN_OK && *route == NRPN_ROUTE_PACKET) {
        context->bank = (uint8_t)bank;
        context->part = (uint8_t)part;
        context->generation = project.generation;
        context->revision = project.revision;
    }
    nrpn_device_unlock(sr);
    return result;
}

NrpnResult nrpn_device_live_output(unsigned track, unsigned flat, unsigned value, int direction,
                                   NrpnRoute *route, NrpnPacket *packet) {
    return live_output(track, flat, value, direction, 0, route, packet, 0);
}

static int send_packet(const NrpnPacket *packet) {
    uint8_t bytes[12];
    size_t length;
    if (nrpn_packet_bytes(packet, bytes, sizeof bytes, &length) != NRPN_OK) {
        nrpn_storage_midi_error();
        return 0;
    }
#ifdef NRPN_HOST
    int sent = nrpn_midi_send_sequence((unsigned)length, bytes);
#else
    int sent = raise_ev_midi_cc_sequence ? raise_ev_midi_cc_sequence((unsigned)length, bytes) : 0;
#endif
    if (sent != 1) nrpn_storage_midi_error();
    return sent == 1;
}

static int context_current(const OutputContext *context) {
    return !project.loading && !project.blocked &&
           context->generation == project.generation && context->revision == project.revision &&
           context->bank == nrpn_device_read8(BANK_NOW) && context->part == nrpn_device_read8(PART_NOW);
}

void nrpn_device_tick(void) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    uint32_t now = nrpn_device_read32(TIMER);
    if (midi_cooling && now - last_midi_send < MIDI_INTERVAL) {
        nrpn_device_unlock(sr);
        return;
    }
    midi_cooling = 0;
    if (!pending_count) {
        nrpn_device_unlock(sr);
        return;
    }
    unsigned index;
    PendingValue selected;
    for (unsigned i = 0; i < 80u; ++i) {
        index = (pending_next + i) % 80u;
        if (!pending[index].active) continue;
        copy_locked(&selected, &pending[index], sizeof selected);
        pending[index].active = 0;
        --pending_count;
        if (!context_current(&selected.context)) continue;
        pending_next = (index + 1u) % 80u;
        last_midi_send = now;
        midi_cooling = 1;
        nrpn_device_unlock(sr);
        NrpnRoute route;
        NrpnPacket packet;
        OutputContext current;
        NrpnResult result = live_output(index / 10u, 20u + index % 10u, selected.value,
                                        selected.direction, selected.direction != 0,
                                        &route, &packet, &current);
        if (result != NRPN_OK) {
            sr = nrpn_device_lock();
            int current_context = context_current(&selected.context);
            nrpn_device_unlock(sr);
            if (current_context) nrpn_storage_midi_error();
        }
        else if (route == NRPN_ROUTE_PACKET &&
                 current.generation == selected.context.generation &&
                 current.revision == selected.context.revision &&
                 current.bank == selected.context.bank && current.part == selected.context.part &&
                 !send_packet(&packet)) {
            sr = nrpn_device_lock();
            if (context_current(&selected.context) && !pending[index].active) {
                copy_locked(&pending[index], &selected, sizeof selected);
                ++pending_count;
            }
            nrpn_device_unlock(sr);
        }
        return;
    }
    nrpn_device_unlock(sr);
}

static int send_value(unsigned track, unsigned flat, unsigned value, int direction, int relative_only) {
    NrpnRoute route;
    NrpnPacket packet;
    OutputContext context;
    NrpnResult result = live_output(track, flat, value, direction, relative_only, &route, &packet, &context);
    if (result != NRPN_OK) {
        nrpn_storage_midi_error();
        return 1;
    }
    if (route == NRPN_ROUTE_STOCK) return 0;
    if (route == NRPN_ROUTE_SILENT) return 1;
    uint16_t sr = nrpn_device_lock();
    if (context_current(&context)) {
        PendingValue *entry = &pending[track * 10u + flat - 20u];
        if (!entry->active) ++pending_count;
        copy_locked(&entry->context, &context, sizeof context);
        entry->value = (uint8_t)value;
        entry->direction = direction < 0 ? -1 : direction > 0 ? 1 : 0;
        entry->active = 1;
    }
    nrpn_device_unlock(sr);
    return 1;
}

int nrpn_device_send_value(unsigned track, unsigned flat, unsigned value) {
    return send_value(track, flat, value, 0, 0);
}

NrpnResult nrpn_device_load_begin(void) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    NrpnResult result = nrpn_project_begin(&project);
    if (result == NRPN_OK) {
        nrpn_panel_abort(&panel);
        setup_error.active = 0;
    }
    nrpn_device_unlock(sr);
    return result;
}

NrpnResult nrpn_device_load_sidecar(const uint8_t *data, size_t length) {
    /* Card-task lifecycle calls are serialized; readers refuse the table while loading. */
    return nrpn_project_legacy(&project, data, length);
}

NrpnResult nrpn_device_load_finish_versioned(NrpnVersion *version) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    NrpnResult result = nrpn_project_finish(&project);
    if (result == NRPN_OK && version) {
        version->generation = project.generation;
        version->revision = project.revision;
    }
    nrpn_device_unlock(sr);
    return result;
}

NrpnResult nrpn_device_load_finish(void) {
    return nrpn_device_load_finish_versioned(0);
}
NrpnResult nrpn_device_load_cancel(void) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    NrpnResult result = nrpn_project_cancel(&project);
    nrpn_device_unlock(sr);
    return result;
}

NrpnResult nrpn_device_snapshot(uint8_t *data, size_t capacity) {
    NrpnVersion version;
    return nrpn_device_snapshot_versioned(data, capacity, &version);
}

NrpnResult nrpn_device_snapshot_versioned(uint8_t *data, size_t capacity, NrpnVersion *version) {
    if (!version) return NRPN_INVALID;
    uint16_t sr = nrpn_device_lock();
    initialize();
    if (project.loading || project.blocked) {
        nrpn_device_unlock(sr);
        return NRPN_INVALID;
    }
    copy_locked(&project_snapshot, &project, sizeof project_snapshot);
    NrpnVersion captured = {project.generation, project.revision};
    nrpn_device_unlock(sr);
    NrpnResult result = nrpn_project_legacy_encode(&project_snapshot, data, capacity);
    if (result == NRPN_OK) *version = captured;
    return result;
}

int nrpn_device_snapshot_current(const NrpnVersion *version) {
    if (!version) return 0;
    uint16_t sr = nrpn_device_lock();
    initialize();
    int current = !project.loading && !project.blocked &&
                  version->generation == project.generation && version->revision == project.revision;
    nrpn_device_unlock(sr);
    return current;
}

NrpnResult nrpn_device_clear_part(unsigned part) {
    uint16_t sr = nrpn_device_lock();
    initialize();
    unsigned bank = nrpn_device_read8(BANK_NOW);
    NrpnResult result = nrpn_project_clear_part(&project, bank, part);
    if (result == NRPN_OK && panel.editor.open &&
        panel.editor.work.config.bank == bank && panel.editor.work.config.part == part)
        nrpn_panel_abort(&panel);
    nrpn_device_unlock(sr);
    return result;
}
