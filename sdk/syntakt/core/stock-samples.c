/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Build the native sample stream one sender page at a time. MAIN needs only
 * the slot lengths and bounded scratch, even when all 64 slots are full. */
typedef __UINT8_TYPE__ uint8_t;
typedef __UINT32_TYPE__ uint32_t;
typedef __UINTPTR_TYPE__ uintptr_t;

enum {
    SLOT_COUNT = 64,
    FIRST_SLOT = 8,
    SECTORS_PER_SLOT = 1024,
    SECTOR_BYTES = 512,
    SAMP_HEADER_BYTES = 64,
    MAX_FRAMES = 240000,
    COUNT_BYTES = 4,
    PAGE_BYTES = 2048,
    READ_BYTES = PAGE_BYTES + SECTOR_BYTES,
};

extern int mw_stock_mmc_read(uint32_t sector, uint32_t size, void *destination);
extern void *mw_stock_malloc(uint32_t size);
extern void mw_stock_free(void *pointer);
extern void *mw_stock_memcpy(void *destination, const void *source, uint32_t size);
extern void *mw_stock_memset(void *destination, int value, uint32_t size);

static uint32_t frames[SLOT_COUNT];
static uint8_t page[PAGE_BYTES] __attribute__((aligned(4)));
static uint8_t *scratch;
static uint32_t cached_page;
uint32_t mw_stock_samples_length;

static uint32_t read_be32(const uint8_t *bytes)
{
    return (uint32_t)bytes[0] << 24 | (uint32_t)bytes[1] << 16 |
           (uint32_t)bytes[2] << 8 | bytes[3];
}

void mw_stock_samples_release(void)
{
    uint8_t *allocation = scratch;
    scratch = 0;
    if (allocation) mw_stock_free(allocation);
}

void mw_stock_samples_plan(void)
{
    mw_stock_samples_release();
    cached_page = __UINT32_MAX__;
    mw_stock_samples_length = SLOT_COUNT * COUNT_BYTES;
    scratch = mw_stock_malloc(READ_BYTES);
    if ((uintptr_t)scratch < 0x40000000u || (uintptr_t)scratch >= 0x48000000u)
        scratch = 0;

    for (unsigned slot = 0; slot < SLOT_COUNT; ++slot) {
        uint32_t count = 0;
        uint32_t sector = (FIRST_SLOT + slot) * SECTORS_PER_SLOT;
        if (scratch && !mw_stock_mmc_read(sector, SECTOR_BYTES, scratch) &&
            read_be32(scratch) == 0x53414d50u) {
            uint32_t stored_count = read_be32(scratch + 8);
            if (stored_count <= MAX_FRAMES) count = stored_count;
        }
        frames[slot] = count;
        mw_stock_samples_length += 2 * count;
    }
}

const uint8_t *mw_stock_samples_page(uint32_t ordinal)
{
    if (ordinal == cached_page) return page;
    cached_page = ordinal;
    mw_stock_memset(page, 0, PAGE_BYTES);
    if (!scratch || ordinal > (mw_stock_samples_length - 1) / PAGE_BYTES) return page;

    uint32_t offset = ordinal * PAGE_BYTES;
    unsigned written = 0;
    for (unsigned slot = 0; slot < SLOT_COUNT && written < PAGE_BYTES; ++slot) {
        uint32_t count = frames[slot];
        uint32_t record_bytes = COUNT_BYTES + 2 * count;
        if (offset >= record_bytes) {
            offset -= record_bytes;
            continue;
        }

        while (offset < COUNT_BYTES && written < PAGE_BYTES) {
            page[written++] = (uint8_t)(count >> (8 * (COUNT_BYTES - 1 - offset)));
            ++offset;
        }
        if (written == PAGE_BYTES) break;

        uint32_t available = record_bytes - offset;
        uint32_t take = PAGE_BYTES - written;
        if (take > available) take = available;
        if (take) {
            uint32_t file_offset = SAMP_HEADER_BYTES + offset - COUNT_BYTES;
            uint32_t skip = file_offset % SECTOR_BYTES;
            uint32_t sector = (FIRST_SLOT + slot) * SECTORS_PER_SLOT + file_offset / SECTOR_BYTES;
            uint32_t read_size = (skip + take + SECTOR_BYTES - 1) & ~(SECTOR_BYTES - 1u);
            if (!mw_stock_mmc_read(sector, read_size, scratch))
                mw_stock_memcpy(page + written, scratch + skip, take);
            written += take;
        }
        offset = 0;
    }
    return page;
}
