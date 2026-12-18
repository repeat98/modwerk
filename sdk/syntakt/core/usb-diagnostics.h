/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MW_SYNTAKT_USB_DIAGNOSTICS_H
#define MW_SYNTAKT_USB_DIAGNOSTICS_H

#include <stdint.h>

enum {
    MW_SYNTAKT_DIAG = 0x22,
    MW_SYNTAKT_LOAD = 0x23,
    MW_SYNTAKT_LOG = 0x24,
    MW_SYNTAKT_LOG_REQUEST_BYTES = 10,
    MW_SYNTAKT_LOG_CHUNK_BYTES = 128,
    MW_SYNTAKT_DIAG_PAYLOAD_BYTES = 10 + (MW_SYNTAKT_LOG_CHUNK_BYTES * 8 + 6) / 7,
};

unsigned mw_syntakt_diagnostics_reply(uint8_t command, const uint8_t *body, uint8_t length,
                                     uint8_t *status, uint8_t *payload);

#endif
