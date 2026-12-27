/* SPDX-License-Identifier: MIT
 * Popup lettering adapted from Beat Slicer's device font (MIT, twwwy).
 */
#ifndef TS_DEVICE_FONT_H
#define TS_DEVICE_FONT_H
#include <stdint.h>
void ts_device_text_at(unsigned char *, uint32_t, uint32_t, const char *);
void ts_device_box(unsigned char *, uint32_t, uint32_t, uint32_t, uint32_t);
void ts_device_invert(unsigned char *, uint32_t, uint32_t, uint32_t, uint32_t);
void ts_device_small_text(unsigned char *, uint32_t, uint32_t, const char *);
/* The popup's own copy of the screen: 128 columns of 64 pixels, 8 bytes each. */
#define TS_POPUP_X 3u
#define TS_POPUP_W 122u
union ts_device_popup { unsigned char bytes[1024]; uint32_t words[256]; };
void ts_device_blank(union ts_device_popup *);
void ts_device_copy(unsigned char *, const union ts_device_popup *);
void ts_device_clear(unsigned char *, uint32_t, uint32_t, uint32_t, uint32_t);
/* One column, rows y to last. */
void ts_device_column(unsigned char *, uint32_t, uint32_t, uint32_t);
/* One pixel turned over, so it shows on lit and dark alike. */
void ts_device_dot(unsigned char *, uint32_t, uint32_t);
void ts_device_dashed_box(unsigned char *, uint32_t, uint32_t, uint32_t, uint32_t);
#endif
