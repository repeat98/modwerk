/* SPDX-License-Identifier: MIT
 * LAST SLICE: select a sliced playback start silently from the trig keys.
 */
#include <stdint.h>
#include "modwerk_module.h"

#define K_TRIG_FIRST  0x00
#define K_TRIG_LAST   0x0f
#define K_TRACK_FIRST 0x10
#define K_TRACK_LAST  0x17
#define K_DOWN        0x20
#define K_NO          0x32
#define K_UP          0x33
#define K_MIDI        0x35

#define OT_TRIG_MODE       0x460d16f0u
#define OT_SELECTOR_HANDLE 0x400bebaeu
#define OT_GRID_REC        0x460d1736u
#define OT_SLICES_PAGE     0x460d16f4u
#define OT_FLAT_PARAM      0x460d1684u
#define OT_TRACK           0x100b14ccu
#define OT_PART            0x100b14cfu
#define OT_PARTS           0x46c82456u
#define PART_BYTES         6322u
#define PART_MACHINE       0x8eda2u
#define PART_PLAYBACK      0x8edaaU
#define TRACK_BYTES        30u
#define MACHINE_BYTES      6u
#define START_SLOT         1u
#define STOCK_LAST_MODE    5u
#define STOCK_SLICES_MODE  3u
#define START_SETTER       0x40055008u

static uint8_t last_slice_mode;
static uint32_t consumed[2];

static uint8_t read8(uint32_t address)
{
#ifdef LAST_SLICE_HOST
    extern uint8_t ls_host_read8(uint32_t);
    return ls_host_read8(address);
#else
    return *(volatile uint8_t *)(uintptr_t)address;
#endif
}

static uint32_t read32(uint32_t address)
{
#ifdef LAST_SLICE_HOST
    extern uint32_t ls_host_read32(uint32_t);
    return ls_host_read32(address);
#else
    return *(volatile uint32_t *)(uintptr_t)address;
#endif
}

static void write32(uint32_t address, uint32_t value)
{
#ifdef LAST_SLICE_HOST
    extern void ls_host_write32(uint32_t, uint32_t);
    ls_host_write32(address, value);
#else
    *(volatile uint32_t *)(uintptr_t)address = value;
#endif
}

static uintptr_t active_part(void)
{
    unsigned part = read8(OT_PART);
    uint32_t parts = read32(OT_PARTS);
    if (!parts || part >= 4u) return 0;
    return (uintptr_t)parts + part * PART_BYTES;
}

static int sample_track(unsigned track)
{
    uintptr_t part = active_part();
    if (!part || track >= 8u) return 0;
    return read8((uint32_t)(part + PART_MACHINE + track)) <= 1u; /* Static or Flex. */
}

static void set_start(unsigned slice_zero_based)
{
    unsigned track = read8(OT_TRACK);
    uintptr_t part = active_part();
    if (!part || track >= 8u || slice_zero_based >= 64u || !sample_track(track)) return;
    unsigned machine = read8((uint32_t)(part + PART_MACHINE + track));

    /* PLAYBACK has six 7-bit values. With 64 slices, each SL value spans 2 raws. */
    uintptr_t start_at = part + PART_PLAYBACK + track * TRACK_BYTES + machine * MACHINE_BYTES + START_SLOT;
    int target = (int)(slice_zero_based * 2u);
    int current = (int)read8((uint32_t)start_at);
    int delta = target - current;
    if (!delta) return;

    /* The stock knob routine writes Part and battery mirrors and redraws START. */
#ifdef LAST_SLICE_HOST
    extern void ls_host_start_setter(int, int);
    ls_host_start_setter((int)START_SLOT, delta);
#else
    ((void (*)(int, int))(uintptr_t)START_SETTER)((int)START_SLOT, delta);
#endif
}

static int consume(int code)
{
    if (code < 0 || code >= 64) return 0;
    consumed[(unsigned)code >> 5] |= 1u << ((unsigned)code & 31u);
    return 1;
}

int ls_key(int code, int pressed)
{
    if (code < 0 || code >= 64) return 0;
    uint32_t mask = 1u << ((unsigned)code & 31u);
    uint32_t *word = &consumed[(unsigned)code >> 5];
    if (!pressed) {
        if (!(*word & mask)) return 0;
        *word &= ~mask;
        return 1;
    }

    int open = read32(OT_SELECTOR_HANDLE) != 0;
    unsigned mode = read32(OT_TRIG_MODE);
    if (open && !last_slice_mode && mode == STOCK_LAST_MODE && code == K_DOWN &&
        sample_track(read8(OT_TRACK)) && read32(OT_FLAT_PARAM) == 0u) {
        last_slice_mode = 1;
        /* Borrow stock SLICES paging and its per-slice trig LEDs. */
        write32(OT_TRIG_MODE, STOCK_SLICES_MODE);
        return consume(code);
    }
    if (open && last_slice_mode) {
        if (code == K_UP) {
            last_slice_mode = 0;
            write32(OT_TRIG_MODE, STOCK_LAST_MODE);
            return consume(code);
        }
        if (code == K_DOWN) return consume(code); /* LAST SLICE is the final row. */
    }
    if (last_slice_mode && !open && code >= K_TRACK_FIRST && code <= K_TRACK_LAST &&
        !sample_track((unsigned)(code - K_TRACK_FIRST))) {
        last_slice_mode = 0;
        return 0;
    }
    if (last_slice_mode && !open && code == K_MIDI) last_slice_mode = 0;
    if (last_slice_mode && !open && code >= K_TRIG_FIRST && code <= K_TRIG_LAST &&
        !read32(OT_GRID_REC) && sample_track(read8(OT_TRACK)) && read32(OT_FLAT_PARAM) == 0u) {
        unsigned page = read32(OT_SLICES_PAGE);
        if (page <= 3u)
            set_start(page * 16u + (unsigned)code);
        return consume(code); /* The trig key never reaches the stock sound trigger. */
    }
    return 0;
}

static void pixel(unsigned char *frame, int x, int y, int on)
{
    if ((unsigned)x >= 128u || (unsigned)y >= 64u) return;
    unsigned char *byte = frame + (unsigned)x * 8u + 7u - ((unsigned)y >> 3);
    unsigned char mask = (unsigned char)(1u << ((unsigned)y & 7u));
    if (on) *byte |= mask;
    else *byte &= (unsigned char)~mask;
}

static void rect(unsigned char *frame, int x0, int y0, int x1, int y1, int on)
{
    for (int y = y0; y <= y1; ++y)
        for (int x = x0; x <= x1; ++x) pixel(frame, x, y, on);
}

/* Five rows of three pixels; only letters used by the three visible rows. */
static uint8_t glyph(char c, unsigned row)
{
    static const uint8_t blank[5] = {0,0,0,0,0};
    static const uint8_t a[5] = {2,5,7,5,5}, c_[5] = {3,4,4,4,3};
    static const uint8_t d[5] = {6,5,5,5,6}, e[5] = {7,4,6,4,7};
    static const uint8_t i[5] = {7,2,2,2,7}, k[5] = {5,5,6,5,5};
    static const uint8_t l[5] = {4,4,4,4,7}, m[5] = {5,7,7,5,5};
    static const uint8_t q[5] = {2,5,5,3,1}, r[5] = {6,5,6,5,5};
    static const uint8_t s[5] = {3,4,2,1,6}, t[5] = {7,2,2,2,2};
    static const uint8_t u[5] = {5,5,5,5,7}, y[5] = {5,5,2,2,2};
    const uint8_t *rows = blank;
    switch (c) {
    case 'A': rows = a; break; case 'C': rows = c_; break;
    case 'D': rows = d; break; case 'E': rows = e; break;
    case 'I': rows = i; break; case 'K': rows = k; break;
    case 'L': rows = l; break; case 'M': rows = m; break;
    case 'Q': rows = q; break; case 'R': rows = r; break;
    case 'S': rows = s; break; case 'T': rows = t; break;
    case 'U': rows = u; break; case 'Y': rows = y; break;
    default: break;
    }
    return rows[row];
}

static void text(unsigned char *frame, int x, int y, const char *value, int ink)
{
    for (; *value; ++value, x += 4) {
        for (unsigned row = 0; row < 5; ++row) {
            uint8_t bits = glyph(*value, row);
            for (unsigned col = 0; col < 3; ++col)
                if (bits & (uint8_t)(4u >> col)) pixel(frame, x + (int)col, y + (int)row, ink);
        }
    }
}

static void smiley(unsigned char *frame, int x, int y)
{
    static const uint8_t face[7] = {0x1c,0x22,0x2a,0x22,0x22,0x14,0x08};
    for (unsigned row = 0; row < 7; ++row)
        for (unsigned col = 0; col < 7; ++col)
            if (face[row] & (uint8_t)(0x40u >> col)) pixel(frame, x + (int)col, y + (int)row, 0);
}

void ls_draw(unsigned char *frame)
{
    if (!frame || !last_slice_mode || read32(OT_SELECTOR_HANDLE) == 0) return;

    /* The stock selector has three rows. Scroll its final view to 4, 5, 6. */
    rect(frame, 26, 17, 101, 45, 0);
    rect(frame, 26, 17, 101, 17, 1);
    rect(frame, 26, 45, 101, 45, 1);
    rect(frame, 26, 17, 26, 45, 1);
    rect(frame, 101, 17, 101, 45, 1);
    text(frame, 32, 20, "QUICK MUTE", 1);
    text(frame, 32, 29, "DELAY CTRL", 1);
    rect(frame, 28, 35, 99, 44, 1);
    smiley(frame, 29, 36);
    text(frame, 39, 38, "LAST SLICE", 0);
}

#ifdef LAST_SLICE_HOST
void ls_host_reset(void)
{
    last_slice_mode = 0;
    consumed[0] = consumed[1] = 0;
}
#endif
