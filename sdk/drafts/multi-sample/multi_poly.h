// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#define NB_VOICE 64u
#define NB_STAMP 63u
#define NB_CLONE 0x40u
#define PART_LEN 6322u
#define HELD_KEY(t) U8(0x460d171du + (t))
#define LIVE(t) (0x80000810u + 72u * (t))
#define LIVE_FX1(t) U8(0x80000ec4u + (t))
#define LIVE_FX2(t) U8(0x80000eccu + (t))
#define MUTES U32(0x80000008u)
#define SETTLE 24u
#define DEBOUNCE 20u
extern int8_t ms_oct[8];
struct region { uint16_t at, stride, len; };
static const struct region regions[9] = {{0x22, 1, 1}, {0x00, 1, 1}, {0x08, 1, 1}, {0x12, 2, 2}, {0x2a, 30, 30},
    {0x1da, 30, 30}, {0x11a, 24, 24}, {0x2f2, 30, 30}, {0x2ca, 5, 5}};
_Static_assert(1u + 1u + 1u + 2u + 30u + 30u + 24u + 30u + 5u == KEEP_DATA, "regions");
#define SCENES 0x662u
static uint8_t settle[8] __attribute__((section(".data"))) = {0}, want[8] __attribute__((section(".data"))) = {0};
static uint8_t broken[8] __attribute__((section(".data"))) = {0}, next_voice[8] __attribute__((section(".data"))) = {0};
static uint32_t age[8] __attribute__((section(".data"))) = {0}, age_clock, mutes_seen, poly_bank;
static uint8_t mutes_known, scene_turn;
static void edited(unsigned pi)
{
    uint32_t b = U32(BANK);
    U8(b + 0x95048u) |= (uint8_t)(1u << pi); U8(0x100b145eu) |= (uint8_t)(1u << pi);
    U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
    ((void (*)(void))(uintptr_t)0x40027e00u)();
}
static void put(unsigned pi, unsigned at, uint8_t v) { part_at(pi)[at] = v; mirror_at(pi)[at] = v; }
static int is_clone(const volatile uint8_t *p, unsigned t, unsigned k) { return ours(p, t) && p[NB_VOICE + 30u * t] == (NB_CLONE | k); }
static unsigned voices_of(const volatile uint8_t *p, unsigned m)
{
    unsigned n = 1, w;
    if (!ours(p, m) || (w = p[NB_VOICE + 30u * m]) > 3u) return 1;
    while (n <= w && m + n < 8u && is_clone(p, m + n, n)) ++n;
    return n;
}
static unsigned room_for(unsigned t) { return (U8(0x80000034u) ? 7u : 8u) - t; }
static int stock_fx(unsigned id) { return id < 32u && (0x137f3131u >> id & 1u); }
static void reload(unsigned pi, unsigned t)
{
    const volatile uint8_t *p = part_at(pi);
    LIVE_FX1(t) = p[t]; LIVE_FX2(t) = p[8u + t];
    U8(0x80000c50u + 2u * t) = p[0x12u + 2u * t];
    ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x40001f18u)(U8(0x100b14ceu), pi, t);
    ((void (*)(unsigned))(uintptr_t)0x4009da20u)(t);
}
static void live1(unsigned t, unsigned flat, uint8_t v)
{
    U32(0x80001538u + 4u * t) &= ~(1u << flat);
    U8(0x80001658u + 32u * t + flat) = 0;
    U8(LIVE(t) + flat) = v;
    U32(0x80000db4u + 32u * t + (flat & ~3u)) = 0xa0u;
    U8(1187501780u + 32u * t + flat) = 0;
}
static unsigned keep_copy(unsigned pi, unsigned t)            /* the stamp, 0 with no room */
{
    static struct keep now;
    const volatile uint8_t *p = part_at(pi);
    uint8_t *d = now.data;
    for (unsigned r = 0; r < 9u; ++r)
        for (unsigned k = 0; k < regions[r].len; ++k) *d++ = p[regions[r].at + regions[r].stride * t + k];
    for (unsigned s = 0; s < 16u; ++s)
        for (unsigned k = 0; k < 32u; ++k) now.scenes[32u * s + k] = p[SCENES + 32u * (8u * s + t) + k];
    return keep_take(&now, t);
}
static int shared(unsigned m, unsigned t) { return (m >> 2) == (t >> 2); }
static uint8_t mark_byte(unsigned m, unsigned t, unsigned k) { return k == 0u ? 0x5au : k == 1u ? 0x25u : k == 2u ? (uint8_t)(t - m) : 0u; }
static void strip_fx(unsigned pi, unsigned m, unsigned t)
{
    const volatile uint8_t *p = part_at(pi);
    for (unsigned s = 0; s < 2u; ++s) put(pi, 8u * s + t, 0);
    for (unsigned k = 0; k < 6u; ++k) put(pi, 0x11au + 24u * t + 12u + k, mark_byte(m, t, k));
    for (unsigned s = 0; s < 16u; ++s)
        for (unsigned k = 18u; k < 30u; ++k) put(pi, SCENES + 32u * (8u * s + t) + k, 255);
    for (unsigned k = 0; k < 3u; ++k)
        if (p[0x2f2u + 30u * m + k] >= 18u) put(pi, 0x11au + 24u * t + 3u + k, 0);
}
static int adopt(unsigned pi, unsigned m, unsigned t)        /* 0: the original has no room, nothing changed */
{
    const volatile uint8_t *p = part_at(pi);
    unsigned old = p[0x22u + t], mark = NB_CLONE | (t - m);
    if (ours(p, t) && p[NB_VOICE + 30u * t] == mark) return 1;
    unsigned stamp = p[NB_STAMP + 30u * t];
    if (!(ours(p, t) && p[NB_VOICE + 30u * t] > NB_CLONE && keep_find(t, stamp))) stamp = keep_copy(pi, t);
    if (!stamp) return 0;
    for (unsigned r = 0; r < 9u; ++r)
        for (unsigned k = 0; k < regions[r].len; ++k) {
            uint8_t v = p[regions[r].at + regions[r].stride * m + k];
            if ((r == 1u || r == 2u) && !stock_fx(v) && p[regions[r].at + t] != v) v = 0;
            put(pi, regions[r].at + regions[r].stride * t + k, v);
        }
    put(pi, NB_VOICE + 30u * t, (uint8_t)mark);
    put(pi, NB_STAMP + 30u * t, (uint8_t)stamp);
    for (unsigned s = 0; s < 16u; ++s)
        for (unsigned k = 0; k < 32u; ++k) put(pi, SCENES + 32u * (8u * s + t) + k, p[SCENES + 32u * (8u * s + m) + k]);
    if (shared(m, t)) strip_fx(pi, m, t);
    if (old) ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x400972fcu)(pi, t, old);
    reload(pi, t);
    ms_oct[t] = ms_oct[m];
    return 1;
}
static void let_go(unsigned pi, unsigned t)
{
    const volatile uint8_t *p = part_at(pi);
    struct keep *kept = keep_find(t, p[NB_STAMP + 30u * t]);
    if (kept) {
        const uint8_t *d = kept->data;
        for (unsigned r = 0; r < 9u; ++r)
            for (unsigned k = 0; k < regions[r].len; ++k) put(pi, regions[r].at + regions[r].stride * t + k, *d++);
        for (unsigned s = 0; s < 16u; ++s)
            for (unsigned k = 0; k < 32u; ++k) put(pi, SCENES + 32u * (8u * s + t) + k, kept->scenes[32u * s + k]);
        keep_back(kept);
        if (p[0x22u + t]) ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x400972fcu)(pi, t, 0);
        reload(pi, t);
    } else {
        put(pi, NB_VOICE + 30u * t, 0);
        put(pi, NB_STAMP + 30u * t, 0);
    }
}
static void follow(unsigned pi, unsigned m, unsigned t)
{
    const volatile uint8_t *p = part_at(pi);
    unsigned changed = 0, full = 0, turned = p[0x2au + 30u * t] != p[0x2au + 30u * m];
    uint8_t v, pitch = U8(LIVE(t));
    for (unsigned s = 0; s < 2u; ++s) {
        v = shared(m, t) ? 0 : p[8u * s + m];
        if (p[8u * s + t] != v && stock_fx(v)) put(pi, 8u * s + t, v), changed = full = 1;
    }
    for (unsigned k = 0; k < 5u; ++k)
        if (p[0x2cau + 5u * t + k] != (v = p[0x2cau + 5u * m + k])) put(pi, 0x2cau + 5u * t + k, v), changed = full = 1;
    for (unsigned k = 0; k < 30u; ++k) {
        unsigned at = 0x2au + k;
        if (at != NB_VOICE && at != NB_STAMP && p[at + 30u * t] != (v = p[at + 30u * m])) {
            put(pi, at + 30u * t, v), changed = 1;
            if (k < 6u) live1(t, k, v);
        }
        at = 0x1dau + k;
        if (p[at + 30u * t] != (v = p[at + 30u * m])) {
            put(pi, at + 30u * t, v), changed = 1;
            if (k < 6u) U8(LIVE(t) + 0x20u + k) = v;
        }
        unsigned fx = k >= 12u && k < 24u ? (k - 12u) / 6u : 2u;
        if (fx < 2u && p[8u * fx + t] != p[8u * fx + m]) continue;
        at = 0x2f2u + k;
        if (p[at + 30u * t] != (v = p[at + 30u * m])) {
            put(pi, at + 30u * t, v), changed = 1;
            U8(LIVE(t) + 0x26u + k) = v;
            if (k >= 3u && k < 6u && v > 10u) full = 1;
        }
        at = 0x11au + k;
        if (k >= 24u) continue;
        v = p[at + 24u * m];
        if (shared(m, t)) {
            if (k >= 12u && k < 18u) v = mark_byte(m, t, k - 12u);
            else if (k >= 18u) v = 0;
            else if (k >= 3u && k < 6u && p[0x2f2u + 30u * m + k - 3u] >= 18u) v = 0;
        }
        if (p[at + 24u * t] != v) put(pi, at + 24u * t, v), live1(t, 6u + k, v), changed = 1;
    }
    for (unsigned k = 0; k < 2u; ++k)
        if (p[0x12u + 2u * t + k] != (v = p[0x12u + 2u * m + k])) {
            put(pi, 0x12u + 2u * t + k, v), changed = 1;
            if (!k) U8(0x80000c50u + 2u * t) = v;
        }
    unsigned from = SCENES + 32u * (8u * scene_turn + m), to = SCENES + 32u * (8u * scene_turn + t);
    for (unsigned k = 0; k < 32u; ++k) {
        v = shared(m, t) && k >= 18u && k < 30u ? 255 : p[from + k];
        if (p[to + k] != v) put(pi, to + k, v), changed = 1;
    }
    if (!changed) return;
    edited(pi);
    if (full) reload(pi, t);
    else ((void (*)(unsigned))(uintptr_t)0x4009da20u)(t);
    if (!turned) U8(LIVE(t)) = pitch;
}
static void follow_mutes(const volatile uint8_t *p)
{
    uint32_t now = MUTES, moved = now ^ mutes_seen, next = now;
    if (mutes_known && moved)
        for (unsigned m = 0; m < 7u; ++m) {
            unsigned n = voices_of(p, m);
            for (unsigned g = 0; n > 1u && g < 24u; g += 8u)
                if (moved >> (g + m) & 1u)
                    for (unsigned k = 1; k < n; ++k) next = (next & ~(1u << (g + m + k))) | (now >> (g + m) & 1u) << (g + m + k);
        }
    if (next != now) {
        next = ((uint32_t (*)(uint32_t))(uintptr_t)0x4007c428u)(next);
        MUTES = next; U32(0x100b14d4u) = next;
        ((void (*)(void))(uintptr_t)0x4004d870u)();
        ((void (*)(void))(uintptr_t)0x4007cf28u)();
    }
    mutes_seen = next; mutes_known = 1;
}
static void drop_key(unsigned t)
{
    uint8_t k = HELD_KEY(t);
    if (!k) return;
    ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x4004fb94u)(t, k - 1u, 0);
    if (!HELD_KEY(t)) return;
    HELD_KEY(t) = 0;
    U8(0x46c7dfdau + 32u * t) = 0xffu;
    U32(0x46c80354u + 4u * t) = 64u;
    ((void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x4003f3a8u)(t, k + 71u, 0);
}
static void drop_orphans(const volatile uint8_t *p)
{
    unsigned ui = U8(0x100b14ccu);
    for (unsigned m = 0; m < 7u; ++m) {
        unsigned n = voices_of(p, m);
        if (n < 2u) continue;
        int mode = (int8_t)U8(0x8000004bu) <= 2 ? (int)U32(0x460d16f0u) : (int8_t)U8(0x80000063u + m);
        if (ui == m && mode == 1 && !U32(0x80000012u)) continue;
        for (unsigned k = 1; k < n; ++k) if (m + k != ui) drop_key(m + k);
    }
}
static void poly_tick(void)
{
    if (!bank_ok() || !kp.loaded) return;                   /* a project is loading: its originals come first */
    if (U32(BANK) != poly_bank) {
        poly_bank = U32(BANK); mutes_known = 0;
        for (unsigned t = 0; t < 8u; ++t) settle[t] = broken[t] = 0;
        return;
    }
    unsigned pi = U8(0x100b14cfu) & 3u;
    const volatile uint8_t *p = part_at(pi);
    scene_turn = (uint8_t)((scene_turn + 1u) & 15u);
    for (unsigned t = 0; t < 8u; ++t) {
        unsigned b;
        if (!ours(p, t) || !(b = p[NB_VOICE + 30u * t])) { settle[t] = broken[t] = 0; continue; }
        if (b > NB_CLONE && b < NB_CLONE + 4u) {
            unsigned k = b & 3u;
            int good = t >= k && ours(p, t - k) && p[NB_VOICE + 30u * (t - k)] >= k && p[NB_VOICE + 30u * (t - k)] < 4u;
            if (good) broken[t] = 0;
            else if (++broken[t] >= DEBOUNCE) broken[t] = 0, let_go(pi, t), edited(pi);
            continue;
        }
        if (b > 3u) continue;
        if (settle[t]) {
            if (want[t] != b) settle[t] = 1;
            if (--settle[t]) continue;
            if (want[t] != b) continue;
            unsigned got = 0;
            for (unsigned k = 1; k <= b && k < room_for(t) && adopt(pi, t, t + k); ++k) got = k;
            if (got < b) {
                put(pi, NB_VOICE + 30u * t, (uint8_t)got);
                ((void (*)(const char *, int))(uintptr_t)0x4005a2b8u)(kp.nowrite ? "MULTI FILE ERROR" : "NO ROOM FOR VOICES", 0x3c);
            }
            edited(pi);
        }
        unsigned n = voices_of(p, t);
        if (n - 1u == b) broken[t] = 0;
        else if (++broken[t] >= DEBOUNCE) {
            broken[t] = 0; put(pi, NB_VOICE + 30u * t, (uint8_t)(n - 1u)); edited(pi);
        }
        for (unsigned k = 1; k < n; ++k) follow(pi, t, t + k);
    }
    follow_mutes(p);
    drop_orphans(p);
}
#define TRACK_OFF(pat,t) (36568u * (pat) + 2330u * (t))
static uint8_t undo_mem[3][2332];
static uint8_t undo_n, undo_pat, undo_track;
static void copy_track(uint32_t to, uint32_t from) { ((void (*)(uint32_t, uint32_t, unsigned))(uintptr_t)0x40020898u)(to, from, 0x91au); }
void multi_poly_clear(unsigned pat, unsigned track, unsigned flags)
{
    void (*clear)(unsigned, unsigned, unsigned) = (void (*)(unsigned, unsigned, unsigned))(uintptr_t)0x40039df4u;
    undo_n = 0;
    if (track < 8u && pat < 16u && bank_ok()) {
        unsigned n = voices_of(part_at(U8(0x100b14cfu) & 3u), track);
        for (unsigned k = 1; k < n; ++k) copy_track((uint32_t)(uintptr_t)undo_mem[k - 1u], U32(BANK) + TRACK_OFF(pat, track + k)), clear(pat, track + k, flags);
        undo_n = (uint8_t)(n - 1u); undo_pat = (uint8_t)pat; undo_track = (uint8_t)track;
    }
    clear(pat, track, flags);
}
static unsigned undo_voices(uint32_t stock, unsigned kind, unsigned pat, unsigned track)
{
    unsigned done = ((unsigned (*)(unsigned, unsigned, unsigned))(uintptr_t)stock)(kind, pat, track);
    if (done && undo_pat == pat && undo_track == track)
        for (unsigned k = 0; k < undo_n; ++k) {
            unsigned t = track + 1u + k;
            copy_track(U32(BANK) + TRACK_OFF(pat, t), (uint32_t)(uintptr_t)undo_mem[k]);
            copy_track(0x1001614eu + TRACK_OFF(pat, t), (uint32_t)(uintptr_t)undo_mem[k]);
            ((void (*)(unsigned))(uintptr_t)0x40029b9cu)(t);
        }
    undo_n = 0;
    return done;
}
unsigned multi_poly_undo(unsigned kind, unsigned pat, unsigned track) { return undo_voices(0x4002a4dcu, kind, pat, track); }
unsigned multi_poly_undo_all(unsigned kind, unsigned pat, unsigned track) { return undo_voices(0x4002b3b4u, kind, pat, track); }
__asm__(".text\n\t.even\n\t.global multi_clear_entry, multi_undo_entry, multi_undo_all_entry\n"
    "multi_clear_entry:\n\tjsr multi_poly_clear\n\tjmp 0x4005f12e\n"
    "multi_undo_entry:\n\tjsr multi_poly_undo\n\tjmp 0x4005f0e0\n"
    "multi_undo_all_entry:\n\tjsr multi_poly_undo_all\n\tjmp 0x4005f008\n");
unsigned multi_poly_track(unsigned track, unsigned key, unsigned edge)
{
    if (track > 7u || key > 24u || U32(0x80000012u) || !bank_ok()) return track;
    const volatile uint8_t *p = part_at(U8(0x100b14cfu) & 3u);
    unsigned n = voices_of(p, track), pick = n;
    if (n < 2u) return track;
    for (unsigned v = 0; v < n; ++v) if (HELD_KEY(track + v) == key + 1u) pick = v;
    if (!edge) return pick < n ? track + pick : track;
    if (pick == n) {
        for (unsigned i = 0; i < n && pick == n; ++i) {
            unsigned v = (next_voice[track] + i) % n;
            if (!HELD_KEY(track + v)) pick = v;
        }
        if (pick == n) {
            pick = 0;
            for (unsigned v = 1; v < n; ++v) if ((int32_t)(age[track + v] - age[track + pick]) < 0) pick = v;
        }
        next_voice[track] = (uint8_t)((pick + 1u) % n);
    }
    unsigned t = track + pick;
    if (!U32(0x46c7dd26u)) drop_key(t);
    age[t] = ++age_clock;
    if (pick) {
        ms_oct[t] = ms_oct[track];
    }
    return t;
}
/* The base's hooks inside the CHROMATIC key handler (unit.s). A key belongs to the master; its voices are the next tracks. */
unsigned multi_poly_pick(unsigned track, unsigned key) { return multi_poly_track(track, key, 1); }
unsigned multi_poly_held(unsigned track, unsigned key)        /* a voice after the master holds this key: its track, or 0 */
{
    unsigned t = multi_poly_track(track, key, 0);
    return t != track ? t : 0;
}
int multi_poly_master(unsigned track)
{
    return track < 8u && !U32(0x80000012u) && bank_ok() && voices_of(part_at(U8(0x100b14cfu) & 3u), track) > 1u;
}
int multi_track(unsigned track) { return track < 8u && bank_ok() && ours(part_at(U8(0x100b14cfu) & 3u), track); }
static int voice_step(int slot, int detents, int value)
{
    (void)slot;
    unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!detents || !bank_ok() || !ours(part_at(pi), t)) return value;
    int v = part_at(pi)[NB_VOICE + 30u * t], top = (int)room_for(t) - 1;
    if (v > 3 || top < 0) return value;
    v += detents > 0 ? 1 : -1;
    if (top > 3) top = 3;
    if (v < 0) v = 0;
    if (v > top) v = top;
    put(pi, NB_VOICE + 30u * t, (uint8_t)v);
    want[t] = (uint8_t)v; settle[t] = SETTLE; broken[t] = 0;
    edited(pi);
    return value;
}
static unsigned voice_now(void)
{
    unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    return bank_ok() && ours(part_at(pi), t) ? part_at(pi)[NB_VOICE + 30u * t] : 0;
}
static void voice_draw(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    (void)value;
    ((void (*)(uintptr_t, int, int, int, unsigned, const void *, void *))(uintptr_t)MODWERK_PAGE_SELECT)
        (a, y, slot, (int)(voice_now() & 3u), flags, text, surface);
}
static void voice_text(char *out, int v)
{
    unsigned b = voice_now(), t = U8(0x100b14ccu) & 7u;
    (void)v;
    if (b > NB_CLONE) *out++ = 'T', *out++ = (char)('1' + t - (b & 3u));
    else *out++ = (char)('1' + (b & 3u));
    *out = 0;
}
static unsigned vel_now(void)
{
    unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    unsigned v = bank_ok() && ours(part_at(pi), t) ? part_at(pi)[66u + 30u * t] : 0;
    return v && v <= 127u ? v : 127u;
}
static int vel_step(int slot, int detents, int value)
{
    (void)slot;
    unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!detents || !bank_ok() || !ours(part_at(pi), t)) return value;
    const volatile uint8_t *p = part_at(pi);
    int v = (int)vel_now() + detents;
    v = v < 1 ? 1 : v > 127 ? 127 : v;
    unsigned hole = p[0x2cau + 5u * t];
    for (unsigned k = 0; k < 8u; ++k) if (ours(p, k) && p[0x2cau + 5u * k] == hole) put(pi, 66u + 30u * k, (uint8_t)v);
    edited(pi);
    return value;
}
static void vel_text(char *out, int v)
{
    unsigned x = vel_now(); (void)v;
    if (x >= 100u) *out++ = (char)('0' + x / 100u);
    if (x >= 10u) *out++ = (char)('0' + x / 10u % 10u);
    *out++ = (char)('0' + x % 10u); *out = 0;
}
static void vel_draw(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    (void)value;
    ((void (*)(uintptr_t, int, int, int, unsigned, const void *, void *))(uintptr_t)0x400479b4u)(a, y, slot, (int)vel_now(), flags, text, surface);
}
