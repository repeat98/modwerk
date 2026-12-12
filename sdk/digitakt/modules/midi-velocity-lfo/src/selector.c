// SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>

const char mvl_relative_label[] = "VEL REL";
const char mvl_absolute_label[] = "VEL ABS";

// Stock destination rows are std::strings. Use the OS constructor/destructor
// ownership, not a module-owned buffer or a pointer to a temporary C string.
void *mvl_make_destination_row(void *result, int32_t destination)
{
    char allocator = 0;
    const char *label = destination == 164 ? mvl_relative_label : mvl_absolute_label;
    ((void (*)(void *, const char *, void *))0x4017af20)(result, label, &allocator);
    return result;
}

// The MIDI DEST box is two rows, unlike the audio LFO's single-line callback.
// Keep stock's rectangle, coordinates and text ABI without indexing a stock
// descriptor with our UI-only ids (which stock renders as ERR).
void mvl_draw_destination_label(void *context, int32_t value, void *target,
                                int32_t x, int32_t y)
{
    (void)context;
    typedef void (*Clear)(void *, int32_t, int32_t, int32_t, int32_t, int32_t);
    typedef void (*Text)(void *, const void *, int32_t, int32_t, int32_t,
                         int32_t, const void *, const void *, const char *);
    Clear clear = (Clear)0x400c19b2;
    Text text = (Text)0x400c29f4;
    const void *font = (const void *)0x40200ebc;
    const void *ink = (const void *)0x401c3de2;
    const void *small = (const void *)0x401d0d7e;
    const char *mode = (value >> 8) == 41 ? "REL" : "ABS";
    clear(target, x - 1, y, x + 18, y + 16, 1);
    text(target, font, x + 8, y + 10, 1, 0, ink, small, "VEL");
    text(target, font, x + 8, y + 2, 1, 0, ink, small, mode);
}
