/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The Digitakt II's USB MIDI receive binding for the link (#2524), OS 1.17. Host-tested only: no base.json names it.
 * It decides which complete SysEx messages from stock's router belong to the link and hands them to the link's
 * receive entry, mw_link_rx(msg, len, source): the Digitone II's seam (#1842), which the shared link (#2442) keeps.
 * The link copies what it takes into its own bounded storage and returns at once; queueing, commands and replies are
 * the link's, not this file's. Everything else, and anything from a source not shown to be USB, goes on to stock. */
#ifndef DT2_USB_RX_H
#define DT2_USB_RX_H

#include <stdint.h>

/* Stock's router source tags. 2: USB MIDI, seen on a unit in USB MIDI mode (LKD1 and QU41, 3-4 December 2026: every
 * link request arrived with 2). The other USB modes (Audio/MIDI, Overbridge) and DIN have not been seen: until a unit
 * shows their tags, they are not served. */
#define DT2_RX_SOURCE_USB 2u
#define DT2_RX_MIN 9u /* F0 7D 'M' 'W' 'L' version seq cmd .. F7 */

struct dt2_rx_counters {
    uint32_t taken;            /* link messages handed to mw_link_rx */
    uint32_t foreign_source;   /* link messages from a source not served, left to stock */
    uint32_t sources_refused;  /* those sources' tags, OR'd: the next unit run reads which ones the other modes use */
    uint32_t malformed;        /* link header but too short or not ending in F7, left to stock */
};

/* From the router shim (usb-rx-os117.s), in the task that runs stock's router. 1: taken, stock skips it. */
int dt2_rx_admit(const uint8_t *msg, int len, int source);

/* The link's receive entry (shared link, #2442; the Digitone II's mw_link_rx). Copies and returns; never waits. */
void mw_link_rx(const uint8_t *msg, uint32_t len, uint32_t source);

const struct dt2_rx_counters *dt2_rx_counters(void);

#endif
