/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The Digitakt II's USB MIDI receive binding (#2524): see usb-rx.h. Runs in the router's task for every complete
 * SysEx, so it only reads the header and counts: no copy, no lock, no stock call. */
#include "usb-rx.h"

static struct dt2_rx_counters counters;

static int link_header(const uint8_t *m, int len)
{
    return len >= 5 && m[0] == 0xF0 && m[1] == 0x7D && m[2] == 'M' && m[3] == 'W' && m[4] == 'L';
}

int dt2_rx_admit(const uint8_t *msg, int len, int source)
{
    if (!msg || !link_header(msg, len))
        return 0;                                   /* stock's own traffic: untouched */
    if ((uint32_t)source != DT2_RX_SOURCE_USB) {
        counters.foreign_source++;
        counters.sources_refused |= (uint32_t)source;
        return 0;
    }
    if ((uint32_t)len < DT2_RX_MIN || msg[len - 1] != 0xF7) {
        counters.malformed++;
        return 0;
    }
    counters.taken++;
    mw_link_rx(msg, (uint32_t)len, (uint32_t)source);
    return 1;
}

const struct dt2_rx_counters *dt2_rx_counters(void) { return &counters; }
