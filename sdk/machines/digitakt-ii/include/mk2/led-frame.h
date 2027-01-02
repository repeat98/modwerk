/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef MODWERK_DT2_LED_FRAME_H
#define MODWERK_DT2_LED_FRAME_H
#include <stdint.h>

/* Borrowed for one UI callback. Logical key numbers match fw_led_set, 1..49.
 * value is the native panel byte, including temporary indications. Leave
 * temporary keys alone. Zero in the proposal passes this key to the next
 * handler. Use the high nibble
 * 1, 2, 4 or 7. Only native 0x11, 0x21, 0x41 and 0x71 are eligible. */
enum { DT2_LED_SLOTS = 50 };
struct dt2_led_frame {
    uint8_t value[DT2_LED_SLOTS];
    uint8_t temporary[DT2_LED_SLOTS];
};
struct dt2_led_colours { uint8_t colour[DT2_LED_SLOTS]; };
typedef void (*dt2_led_handler)(const struct dt2_led_frame *, struct dt2_led_colours *);
#endif
