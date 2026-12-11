// SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>
#ifdef MW_SYNTAKT_DIAG_BUILD
#include "usb-diagnostics.h"
#endif

extern int mw_usb_try_lock(void *mutex);
extern void mw_usb_unlock(void *mutex);
extern void mw_usb_write(int length, const uint8_t *bytes);

extern uint32_t mw_usb_mutex;
extern volatile uint32_t mw_usb_midi_present, mw_usb_mode, mw_usb_ready, mw_usb_sysex_state;
extern volatile uint32_t mw_usb_ring_bytes, mw_usb_ring_cursor, mw_usb_endpoint_disabled;
extern volatile uint32_t mw_usb_endpoint_head, mw_usb_endpoint_tail;
extern const volatile uint8_t *volatile mw_usb_descriptor_head;

enum { USB_PORT = 2, IDENT = 1, LINK_VERSION = 1, RING_CAPACITY = 4096 };

// Zero means the slot is empty. The MIDI task fills it and the UI tick drains it.
static volatile uint32_t pending;
#ifdef MW_SYNTAKT_DIAG_BUILD
static uint8_t pending_command, pending_length, pending_body[MW_SYNTAKT_LOG_REQUEST_BYTES];
static uint8_t reply[10 + MW_SYNTAKT_DIAG_PAYLOAD_BYTES];
static unsigned reply_length;
#endif

int mw_syntakt_usb_receive(const uint8_t *message, int length, int port)
{
    if (port != USB_PORT || length < 9 || message[0] != 0xf0 || message[1] != 0x7d ||
        message[2] != 'M' || message[3] != 'W' || message[4] != 'L' || message[5] != LINK_VERSION ||
        message[6] >= 0x80 || message[length - 1] != 0xf7)
        return 0;
    if (message[7] != IDENT) {
#ifdef MW_SYNTAKT_DIAG_BUILD
        if (message[7] < MW_SYNTAKT_DIAG || message[7] > MW_SYNTAKT_LOG ||
            length > 9 + MW_SYNTAKT_LOG_REQUEST_BYTES) return 0;
        for (int i = 8; i < length - 1; ++i) if (message[i] & 0x80) return 0;
#else
        return 0;
#endif
    } else if (length != 9) return 0;
    if (!pending) {
#ifdef MW_SYNTAKT_DIAG_BUILD
        pending_command = message[7];
        pending_length = length - 9;
        for (unsigned i = 0; i < pending_length; ++i) pending_body[i] = message[8 + i];
        /* Publish the slot after all request bytes are in it. */
        __asm__ volatile ("" ::: "memory");
#endif
        pending = message[6] + 1u;
    }
    return 1;
}

static int send_reply(const uint8_t *bytes, unsigned length)
{
    if (!mw_usb_try_lock(&mw_usb_mutex)) return 0;
    int consumed = 0;

    // Keep the USB ISR from changing the descriptor list or endpoint between the checks and stock's submit.
    // The empty endpoint takes the direct submit path, with no flush, descriptor wait or tripwire polling.
    uint16_t status;
    __asm__ volatile ("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(status) :: "cc", "memory");
    const volatile uint8_t *descriptor = mw_usb_descriptor_head;
    if (!mw_usb_midi_present || mw_usb_mode != 1 || !mw_usb_ready || (mw_usb_endpoint_disabled & (1u << 5))) {
        consumed = 1;
    } else if (mw_usb_sysex_state != 0xf0 && !mw_usb_ring_bytes && !mw_usb_endpoint_head &&
               !mw_usb_endpoint_tail && descriptor && !(descriptor[7] & 0x80)) {
        const unsigned packets = 4 * ((length + 2) / 3);
        // Stock uses a producer cursor and subtracts each completion's size from the pending count.
        // An empty ring can wrap before the write so stock submits this reply as one transfer.
        if (mw_usb_ring_cursor >= RING_CAPACITY - packets)
            mw_usb_ring_cursor = 0;
        mw_usb_write(length, bytes);
        consumed = 1;
    }
    __asm__ volatile ("move.w %0,%%sr" :: "d"(status) : "cc", "memory");
    mw_usb_unlock(&mw_usb_mutex);
    return consumed;
}

void mw_syntakt_usb_tick(void)
{
    if (!pending) return;
#ifdef MW_SYNTAKT_DIAG_BUILD
    if (!reply_length) {
        const uint8_t header[] = {0xf0, 0x7d, 'M', 'W', 'L', LINK_VERSION, (uint8_t)(pending - 1)};
        for (unsigned i = 0; i < sizeof header; ++i) reply[i] = header[i];
        reply[7] = pending_command | 0x40;
        unsigned count;
        if (pending_command == IDENT) {
            const uint8_t identity[] = {0x16, 1, 42, 'M', 'W', 'D', '1'};
            reply[8] = 0;
            count = sizeof identity;
            for (unsigned i = 0; i < count; ++i) reply[9 + i] = identity[i];
        } else {
            count = mw_syntakt_diagnostics_reply(pending_command, pending_body, pending_length, reply + 8, reply + 9);
        }
        reply[9 + count] = 0xf7;
        reply_length = 10 + count;
    }
    if (send_reply(reply, reply_length)) {
        reply_length = 0;
        pending = 0;
    }
#else
    const uint8_t reply[] = {0xf0, 0x7d, 'M', 'W', 'L', LINK_VERSION, (uint8_t)(pending - 1),
                             IDENT | 0x40, 0, 0x16, 1, 42, 'M', 'W', 'U', '1', 0xf7};
    if (send_reply(reply, sizeof reply)) pending = 0;
#endif
}
