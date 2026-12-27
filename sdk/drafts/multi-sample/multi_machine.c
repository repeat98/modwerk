// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define BANK 0x46c82456u
#define POOL_WINDOW 0x460e70e0u
#define STATIC_DESC 0x400d2fe4u
#define STATIC_DEFAULTS (STATIC_DESC + 0x96u)
#define K_FUNC 0x2du
static const uint8_t ours12[12] = {0x40, 48, 0, 0x7f, 0, 0x4f, 1, 1, 0, 0, 0, 0x40};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x4d554c54u
static uint32_t pool_bank;
static uint8_t pool_part, pool_track, pool_direct;
static uint8_t win_seen, win_track, adopted;
static int bank_ok(void) { uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static volatile uint8_t *mirror_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(0x100a4eceu + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8 && p[0x22u + t] == 0 && s[0] == 'M' && s[1] == 'S' && s[2] == 1;
}
#include "multi_keep.h"
#include "multi_poly.h"
#include "multi_sfz.h"
static int no_step(int slot, int detents, int value) { (void)slot; (void)detents; return value; }
#include "func_giro.h"
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static int ptch_step(int slot, int detents, int value)
{
    (void)slot;
    if (!detents) return value;
    int d = detents > 0 ? 1 : -1, v = value;
    if (U32(0x46c7d8eeu + 24u * K_FUNC)) v += d;
    else {
        int n = (v - 4 + (d > 0 ? 0 : 4)) / 5;
        v = 4 + 5 * (n + d);
    }
    return v < 4 ? 4 : v > 124 ? 124 : v;
}
#define LANE_PTR 0x800062a8u
#define STATE_PTR 0x800062a4u
static const uint32_t spd_step[128] = {
    1558265u, 1586775u, 1615806u, 1645369u, 1675473u, 1706127u, 1737342u, 1769128u,
    1801496u, 1834456u, 1868020u, 1902197u, 1936999u, 1972438u, 2008526u, 2045274u,
    2082694u, 2120799u, 2159601u, 2199113u, 2239348u, 2280319u, 2322039u, 2364523u,
    2407785u, 2451837u, 2496696u, 2542375u, 2588891u, 2636257u, 2684490u, 2733605u,
    2783619u, 2834548u, 2886408u, 2939218u, 2992994u, 3047753u, 3103515u, 3160297u,
    3218117u, 3276996u, 3336952u, 3398004u, 3460174u, 3523481u, 3587947u, 3653592u,
    3720437u, 3788506u, 3857821u, 3928403u, 4000277u, 4073466u, 4147994u, 4223885u,
    4301165u, 4379859u, 4459993u, 4541593u, 4624685u, 4709298u, 4795460u, 4883197u,
    4972540u, 5063517u, 5156159u, 5250496u, 5346559u, 5444379u, 5543989u, 5645421u,
    5748710u, 5853888u, 5960990u, 6070052u, 6181110u, 6294199u, 6409357u, 6526623u,
    6646033u, 6767629u, 6891449u, 7017535u, 7145927u, 7276669u, 7409802u, 7545371u,
    7683421u, 7823997u, 7967144u, 8112911u, 8261344u, 8412493u, 8566408u, 8723138u,
    8882736u, 9045254u, 9210746u, 9379265u, 9550868u, 9725610u, 9903549u, 10084744u,
    10269254u, 10457140u, 10648463u, 10843287u, 11041675u, 11243693u, 11449407u, 11658885u,
    11872195u, 12089408u, 12310595u, 12535829u, 12765184u, 12998735u, 13236559u, 13478735u,
    13725341u, 13976459u, 14232172u, 14492563u, 14757718u, 15027724u, 15302671u, 15582648u};
static uint32_t phase[8];
int multi_vibrato(uint32_t *increment, unsigned track)
{
    if (track >= 8u) return 0;
    sfz_increment(increment, track);
    uint32_t lane0 = U32(LANE_PTR), state0 = U32(STATE_PTR);
    if (lane0 - 0x80000510u < 768u && state0 - 0x80000000u < 0x10000u && !(U8(lane0 + 8u) & 127u) && !U32(state0 + 4u)) return 0;
    if (!bank_ok() || !ours(part_at(U8(0x100b14cfu) & 3u), track)) return 0;
    uint32_t lane = U32(LANE_PTR), state = U32(STATE_PTR);
    if (lane - 0x80000510u >= 768u || state - 0x80000000u >= 0x10000u) return 0;
    U32(state + 4u) = 0;
    unsigned vib = U8(lane + 8u) & 127u;
    phase[track] += spd_step[U8(lane + 10u) & 127u];
    if (!vib) return 0;
    int32_t t = (int32_t)(uint16_t)((phase[track] >> 16) + 16384u);
    int32_t tri = t < 32768 ? t - 16384 : 49152 - t;
    int32_t depth = (int32_t)(196608u * vib * vib / 16129u);
    int32_t x = ((depth >> 4) * tri) >> 10;
    int32_t y = (x * 3786) >> 16;
    int32_t d = y + ((y * y) >> 17);
    *increment += (uint32_t)((int32_t)(*increment >> 16) * d);
    return 0;
}
static uint32_t multi_page_any(void)
{
    if (page_built != BUILT) {
        static const char title[5] = "MLT", kind[13] = "MULTI";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(STATIC_DESC + i);
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)ptch_step);
        for (unsigned k = 1; k < 12; ++k) {
            for (unsigned i = 0; i < 6; ++i) page[0x4eu + 6u * k + i] = 0;
            if (k < 4) modwerk_page_put32(page, 0x162u + 4u * k, (uint32_t)(uintptr_t)no_step);
        }
        modwerk_page_control(page, 1, "VEL", 127, 128, vel_text);
        modwerk_page_put32(page, 0x132u + 4u, (uint32_t)(uintptr_t)vel_draw);
        modwerk_page_put32(page, 0x162u + 4u, (uint32_t)(uintptr_t)vel_step);
        modwerk_page_control(page, 2, "VOIC", 0, 4, voice_text);
        modwerk_page_put32(page, 0x132u + 8u, (uint32_t)(uintptr_t)voice_draw);
        modwerk_page_put32(page, 0x162u + 8u, (uint32_t)(uintptr_t)voice_step);
        modwerk_page_control(page, 4, "VIB", 0, 128, 0);
        modwerk_page_control(page, 5, "SPD", 79, 128, 0);
        modwerk_page_put32(page, 0x162u + 4u * 4u, (uint32_t)(uintptr_t)fg_full_step);
        modwerk_page_put32(page, 0x162u + 4u * 5u, (uint32_t)(uintptr_t)fg_full_step);
        page[0x1c4] = 0; page[0x1c5] = 0;
        page[0x1c6] = 0; page[0x1c7] = 0x11; page[0x1c8] = 0x01; page[0x1c9] = 0x11;
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
static uint32_t multi_page(const volatile uint8_t *slot) { (void)slot; return multi_page_any(); }
static uint32_t multi_setup_page(uint32_t stock) { (void)stock; return multi_page_any(); }
static unsigned multi_setup_knob(unsigned index, int delta) { (void)index; (void)delta; return 1; }
__asm__(".text\n\t.even\nmulti_stock_pool:\n\tmove.l %a2,-(%sp)\n\ttst.l 0x460e70e0\n\tjmp 0x400791ec\n");
extern void multi_stock_pool(void);
static int pool_ours(void)
{
    return pool_direct && bank_ok() && U32(BANK) == pool_bank && (U8(0x100b14cfu) & 3u) == pool_part &&
        U8(0x100b14ccu) == pool_track && !U8(0x80000015u) && ours(part_at(pool_part), pool_track);
}
static unsigned multi_chooser(unsigned type, const volatile uint8_t *slot)
{
    if (!pool_ours() && win_seen && U32(POOL_WINDOW) && bank_ok() && !U8(0x80000015u)) {
        unsigned part = U8(0x100b14cfu) & 3u, t = U8(0x100b14ccu);
        if (t != win_track && t < 8u && ours(part_at(part), t) && slot == part_at(part) + 0x22u + t) {
            pool_bank = U32(BANK); pool_part = (uint8_t)part; pool_track = (uint8_t)t; pool_direct = 1;
            win_track = (uint8_t)t; adopted = 1;
        }
    }
    return pool_ours() && slot == part_at(pool_part) + 0x22u + pool_track ? type : 5;
}
static void put12(volatile uint8_t *part, volatile uint8_t *mirror, unsigned t, const volatile uint8_t *from)
{
    for (unsigned k = 0; k < 12; ++k) {
        unsigned at = (k < 6 ? 0x2au : 0x1dau) + 30u * t + k % 6u;
        part[at] = mirror[at] = from[k];
    }
}
static unsigned multi_assign(volatile uint8_t *part, unsigned t, unsigned on)
{
    unsigned index = 0;
    if (!bank_ok() || t >= 8) return (unsigned)-1;
    while (index < 4 && part != part_at(index)) ++index;
    if (index == 4) return (unsigned)-1;
    volatile uint8_t *mirror = mirror_at(index), *sig = part + 60u + 30u * t;
    int was = ours(part, t), keep = pool_ours() && part == part_at(pool_part) && t == pool_track;
    if (!on && !keep && !was) return 0;
    if ((on || keep) && !was) put12(part, mirror, t, ours12);
    if (!on && !keep) put12(part, mirror, t, (const volatile uint8_t *)(uintptr_t)STATIC_DEFAULTS);
    for (unsigned k = 0; k < 3; ++k) {
        uint8_t v = on || keep ? (uint8_t)"MS\1"[k] : 0;
        sig[k] = v; mirror[60u + 30u * t + k] = v;
    }
    if ((!on && !keep && was) || ((on || keep) && !was))
        for (unsigned k = 63u; k < 67u; ++k) if (k != 65u) part[k + 30u * t] = mirror[k + 30u * t] = 0;
    if (on && !was && part[0x22u + t] == 0u && index == (U8(0x100b14cfu) & 3u) && !U8(0x80000015u))
        ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x40001f18u)(U8(0x100b14ceu), index, t);
    return 0;
}
static void multi_pool_open(void)
{
    if (!bank_ok() || U8(0x80000015u) || U32(0x460e5e30u) || U32(POOL_WINDOW)) return;
    unsigned part = U8(0x100b14cfu) & 3u, t = U8(0x100b14ccu);
    if (!ours(part_at(part), t)) return;
    pool_bank = U32(BANK); pool_part = (uint8_t)part; pool_track = (uint8_t)t; pool_direct = 1; adopted = 0;
    multi_stock_pool();
    if (!U32(POOL_WINDOW)) pool_direct = 0;
    ((void (*)(int))(uintptr_t)0x4004d948u)(-1);
}
static void multi_pool_left(unsigned key, unsigned edge)
{
    pool_direct = 0;
    ((void (*)(unsigned, unsigned))(uintptr_t)0x4007893cu)(key, edge);
}
static void multi_ui_tick(void)
{
    if (!U32(POOL_WINDOW)) {
        win_seen = 0;
        if (adopted) adopted = 0, pool_direct = 0;
    } else {
        unsigned cur = U8(0x100b14ccu);
        if (!win_seen) { win_seen = 1; win_track = (uint8_t)cur; }
        else if (cur < 8u && bank_ok() && !ours(part_at(U8(0x100b14cfu) & 3u), cur)) win_track = (uint8_t)cur;
    }
    if (pool_direct && !pool_ours()) pool_direct = 0;
    keep_tick();
    poly_tick();
#ifndef HOST
    sf_tick();
#endif
}
const struct modwerk_machine_setup multi_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'M', 'S'}, .sig_lo = 1, .sig_hi = 1, .label = "MULTI",
    .flags = MODWERK_MACHINE_POOL | MODWERK_MACHINE_SETUP_ALL | MODWERK_MACHINE_SETUP_PAGE,
    .assign = multi_assign, .chooser_type = multi_chooser, .track_page = multi_page, .ui_tick = multi_ui_tick,
    .pool_open = multi_pool_open, .pool_left = multi_pool_left,
    .reserved = {6, 0},
}, .page = multi_setup_page, .knob = multi_setup_knob};
