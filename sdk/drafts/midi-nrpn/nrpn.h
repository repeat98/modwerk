/* SPDX-License-Identifier: MIT */
#ifndef MIDI_NRPN_H
#define MIDI_NRPN_H

#include <stddef.h>
#include <stdint.h>

enum { NRPN_CHANNELS = 16, NRPN_MAX_NUMBER = 16382, NRPN_MAX_VALUE = 16383,
       NRPN_MAX_ENTRIES = 16 * 4 * 8 * 10, NRPN_LINE_SIZE = 80 };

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

typedef enum { NRPN_INVALID = -1, NRPN_IGNORED = 0, NRPN_OK = 1 } NrpnResult;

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
NrpnResult nrpn_tx_finish(NrpnTx *state, const NrpnPacket *packet, int accepted);

void nrpn_rx_reset(NrpnRx *state);
NrpnResult nrpn_rx_cc(NrpnRx *state, unsigned channel, unsigned controller, unsigned value,
                      NrpnValue *result);
/* A CC 6 result is 7-bit; a CC 38 result is 14-bit. Only the matching size updates a knob. */
NrpnResult nrpn_rx_value(const NrpnConfig *config, const NrpnValue *value, uint8_t *knob);

NrpnResult nrpn_line_format(const NrpnConfig *config, char *out, size_t capacity, size_t *length);
NrpnResult nrpn_line_parse(const char *line, size_t length, NrpnConfig *config);
NrpnResult nrpn_list_add(NrpnConfig *list, size_t *count, size_t capacity, const NrpnConfig *config);

#endif
