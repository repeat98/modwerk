/* SPDX-License-Identifier: MIT */
#ifndef MIDI_NRPN_H
#define MIDI_NRPN_H

#include <stddef.h>
#include <stdint.h>

enum { NRPN_CHANNELS = 16, NRPN_MAX_NUMBER = 16382, NRPN_MAX_VALUE = 16383,
       NRPN_MAX_ENTRIES = 16 * 4 * 8 * 10, NRPN_LINE_SIZE = 80,
       NRPN_PROJECT_CAPACITY = 24, NRPN_LEGACY_SIZE = 10 + 15 * NRPN_PROJECT_CAPACITY };

typedef struct {
    uint8_t bank, part, track, slot;
    uint16_t number, maximum;
    uint8_t bits;
} NrpnConfig;

typedef struct { uint8_t controller, value; } NrpnCc;

typedef struct {
    uint16_t selected[NRPN_CHANNELS];
    uint8_t valid[NRPN_CHANNELS];
} NrpnTx;

typedef struct {
    NrpnCc cc[4];
    uint16_t number;
    uint8_t channel, count;
} NrpnPacket;

typedef struct {
    uint8_t msb, lsb, data_msb, selected, has_data;
} NrpnRxChannel;

typedef struct { NrpnRxChannel channel[NRPN_CHANNELS]; } NrpnRx;

typedef struct {
    uint16_t number, value;
    uint8_t bits;
} NrpnValue;

typedef enum { NRPN_FULL = -2, NRPN_INVALID = -1, NRPN_IGNORED = 0, NRPN_OK = 1 } NrpnResult;

typedef struct {
    NrpnConfig config;
    uint8_t relative, enabled;
    uint8_t controllers[4];
} NrpnMapping;

typedef struct {
    NrpnMapping work;
    uint8_t cursor, open;
} NrpnEditor;

typedef struct {
    NrpnMapping rows[2][NRPN_PROJECT_CAPACITY];
    uint8_t count[2], active, loading, failed, blocked;
    uint32_t generation, revision;
} NrpnProject;

typedef struct { uint32_t generation, revision; } NrpnVersion;

typedef struct {
    NrpnEditor editor;
    const NrpnProject *project;
    uint32_t generation;
    uint32_t held[2];
    NrpnResult error;
} NrpnPanel;

typedef enum {
    NRPN_LEFT, NRPN_RIGHT, NRPN_UP, NRPN_DOWN
} NrpnDirection;

typedef enum {
    NRPN_ROUTE_STOCK, NRPN_ROUTE_SILENT, NRPN_ROUTE_PACKET
} NrpnRoute;

enum {
    NRPN_KEY_DOWN = 0x20, NRPN_KEY_RIGHT = 0x21, NRPN_KEY_YES = 0x31,
    NRPN_KEY_NO = 0x32, NRPN_KEY_UP = 0x33, NRPN_KEY_LEFT = 0x34,
    NRPN_LEVEL = 6
};

int nrpn_config_valid(const NrpnConfig *config);
NrpnResult nrpn_scale_out(const NrpnConfig *config, unsigned knob, uint16_t *value);
NrpnResult nrpn_scale_in(const NrpnConfig *config, unsigned value, uint8_t *knob);

void nrpn_tx_reset(NrpnTx *state);
void nrpn_tx_playback_start(NrpnTx *state);
void nrpn_tx_project_load(NrpnTx *state);
NrpnResult nrpn_tx_observe(NrpnTx *state, unsigned channel, unsigned controller);
/* One state per output stream: serialize lifecycle events, prepare, atomic enqueue and finish.
 * Observe other senders' selectors, and finish with accepted=0 after any failed enqueue. */
NrpnResult nrpn_tx_prepare(const NrpnTx *state, unsigned channel, const NrpnConfig *config,
                           unsigned knob, NrpnPacket *packet);
/* One signed direction per relative step; zero leaves packet untouched. */
NrpnResult nrpn_tx_prepare_relative(const NrpnTx *state, unsigned channel, const NrpnConfig *config,
                                    int direction, NrpnPacket *packet);
NrpnResult nrpn_tx_finish(NrpnTx *state, const NrpnPacket *packet, int accepted);

int nrpn_mapping_valid(const NrpnMapping *mapping);
NrpnResult nrpn_mapping_default(NrpnMapping *mapping, unsigned bank, unsigned part,
                                unsigned track, unsigned slot);
NrpnResult nrpn_mapping_prepare(const NrpnMapping *mapping, unsigned channel,
                                unsigned knob, int direction, NrpnPacket *packet);
NrpnResult nrpn_packet_bytes(const NrpnPacket *packet, uint8_t *bytes, size_t capacity,
                             size_t *length);
NrpnResult nrpn_editor_begin(NrpnEditor *editor, const NrpnMapping *mapping);
NrpnResult nrpn_editor_move(NrpnEditor *editor, NrpnDirection direction);
NrpnResult nrpn_editor_change(NrpnEditor *editor, int delta);
NrpnResult nrpn_editor_commit(NrpnEditor *editor, NrpnMapping *mapping);
NrpnResult nrpn_editor_cancel(NrpnEditor *editor);

void nrpn_rx_reset(NrpnRx *state);
NrpnResult nrpn_rx_cc(NrpnRx *state, unsigned channel, unsigned controller, unsigned value,
                      NrpnValue *result);
/* A CC 6 result is 7-bit; a CC 38 result is 14-bit. Only the matching size updates a knob. */
NrpnResult nrpn_rx_value(const NrpnConfig *config, const NrpnValue *value, uint8_t *knob);

NrpnResult nrpn_line_format(const NrpnConfig *config, char *out, size_t capacity, size_t *length);
NrpnResult nrpn_line_parse(const char *line, size_t length, NrpnConfig *config);
NrpnResult nrpn_list_add(NrpnConfig *list, size_t *count, size_t capacity, const NrpnConfig *config);
NrpnResult nrpn_mapping_format(const NrpnMapping *mapping, char *out, size_t capacity, size_t *length);
NrpnResult nrpn_mapping_parse(const char *line, size_t length, NrpnMapping *mapping);

/* The caller serializes project changes and reads across instrument tasks. */
void nrpn_project_init(NrpnProject *project);
NrpnResult nrpn_project_get(const NrpnProject *project, unsigned bank, unsigned part,
                            unsigned track, unsigned slot, NrpnMapping *mapping);
NrpnResult nrpn_project_set(NrpnProject *project, const NrpnMapping *mapping);
NrpnResult nrpn_project_remove(NrpnProject *project, unsigned bank, unsigned part,
                               unsigned track, unsigned slot);
NrpnResult nrpn_project_clear_part(NrpnProject *project, unsigned bank, unsigned part);
NrpnResult nrpn_project_size(const NrpnProject *project, size_t *count);
NrpnResult nrpn_project_at(const NrpnProject *project, size_t index, NrpnMapping *mapping);
NrpnResult nrpn_project_begin(NrpnProject *project);
NrpnResult nrpn_project_line(NrpnProject *project, const char *line, size_t length);
NrpnResult nrpn_project_legacy(NrpnProject *project, const uint8_t *data, size_t length);
NrpnResult nrpn_project_legacy_encode(const NrpnProject *project, uint8_t *data, size_t capacity);
NrpnResult nrpn_project_finish(NrpnProject *project);
NrpnResult nrpn_project_cancel(NrpnProject *project);

void nrpn_panel_init(NrpnPanel *panel);
NrpnResult nrpn_panel_open(NrpnPanel *panel, const NrpnProject *project, unsigned bank,
                           unsigned part, unsigned track, unsigned slot);
int nrpn_panel_key(NrpnPanel *panel, NrpnProject *project, int code, int pressed);
int nrpn_panel_enc(NrpnPanel *panel, int encoder, int delta);
int nrpn_panel_draw(const NrpnPanel *panel, unsigned char *frame);
void nrpn_panel_abort(NrpnPanel *panel);

NrpnResult nrpn_setup_slot(unsigned page, unsigned encoder, unsigned *slot);
NrpnResult nrpn_setup_turn(NrpnProject *project, const NrpnPanel *panel, unsigned bank,
                           unsigned part, unsigned track, unsigned page, unsigned encoder,
                           unsigned staged, int delta);
NrpnResult nrpn_setup_press(NrpnPanel *panel, const NrpnProject *project, unsigned bank,
                            unsigned part, unsigned track, unsigned page, unsigned code,
                            unsigned phase, unsigned turned, unsigned staged);
NrpnResult nrpn_route_output(const NrpnProject *project, unsigned bank, unsigned part,
                             unsigned track, unsigned flat, unsigned stock_cc, unsigned channel,
                             unsigned enabled, unsigned value, int direction,
                             NrpnRoute *route, NrpnPacket *packet);

/* Draft adapters: task access is serialized inside the device adapter. */
uint16_t nrpn_device_lock(void);
void nrpn_device_unlock(uint16_t sr);
int nrpn_device_turn(unsigned page, unsigned encoder, int delta);
const char *nrpn_device_text(unsigned page, unsigned encoder, unsigned staged);
int nrpn_device_press(unsigned page, unsigned code, unsigned phase);
void nrpn_device_draw(unsigned char *frame);
int nrpn_device_key(int code, int pressed);
int nrpn_device_enc(int encoder, int delta);
void nrpn_device_tick(void);
NrpnResult nrpn_device_output(unsigned bank, unsigned part, unsigned track, unsigned flat,
                               unsigned stock_cc, unsigned channel, unsigned enabled, unsigned value,
                               int direction, NrpnRoute *route, NrpnPacket *packet);
NrpnResult nrpn_device_live_output(unsigned track, unsigned flat, unsigned value, int direction,
                                   NrpnRoute *route, NrpnPacket *packet);
int nrpn_device_send_value(unsigned track, unsigned flat, unsigned value);
/* Lifecycle and snapshot calls must run serially on the card/engine task. */
NrpnResult nrpn_device_load_begin(void);
NrpnResult nrpn_device_load_sidecar(const uint8_t *data, size_t length);
NrpnResult nrpn_device_load_finish(void);
NrpnResult nrpn_device_load_finish_versioned(NrpnVersion *version);
NrpnResult nrpn_device_load_cancel(void);
NrpnResult nrpn_device_snapshot(uint8_t *data, size_t capacity);
NrpnResult nrpn_device_snapshot_versioned(uint8_t *data, size_t capacity, NrpnVersion *version);
int nrpn_device_snapshot_current(const NrpnVersion *version);
NrpnResult nrpn_device_clear_part(unsigned part);
void nrpn_storage_tick(void);
void nrpn_storage_midi_error(void);

#endif
