// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#include "nb_engine.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define NB_DATA __attribute__((section(".data")))
#define CURSOR 0x80001c80u
#define FP_PTR 0x800062a8u
#define EVENTS 0x46104d0cu
#define LANE 0x80000810u
#define FRAME_CLOCK 0x46104cf0u
#define BANK 0x46c82456u
#define NB_SPRD(t) (63u + 30u * (t))
static const uint8_t sprd_width[4] = {0, 64, 90, 127};
static unsigned sprd_pos(uint8_t b) { return (b & 0xfcu) == 0x50u ? b & 3u : 2u; }
#define NB_NOIS(t) (64u + 30u * (t))
static unsigned nois_lvl(uint8_t b) { return b >= 0x20u && b <= 0x30u ? b - 0x20u : 8u; }
static uint8_t nois_of(unsigned l) { return (uint8_t)(l ? l * 8u - (l == 16u) : 0u); }
static int bank_ok(void) { const uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8u && p[0x22u + t] == 1u && s[0] == 'N' && s[1] == 'B' && s[2] == 1u;
}
static Nb voices[8] NB_DATA = {{.rng = 1u}};
static uint8_t ready NB_DATA, owned NB_DATA;
static uint32_t frame_at[8] NB_DATA = {1u};
static NbControls ctls[8] NB_DATA = {{.chrd = 48u}};
int nube_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u) return 0;
    if (!(owned >> track & 1u) && !(bank_ok() && ours(part_at(U8(0x100b14cfu) & 3u), track))) return 0;
    *increment = 0x04000000u;
    return 1;
}
static int16_t fin_g[8] NB_DATA = {32767, 32767, 32767, 32767, 32767, 32767, 32767, 32767};
static uint8_t fin_at[8] NB_DATA = {1u};
static uint8_t was_on NB_DATA, armed NB_DATA;
static void fade_in(unsigned t, volatile uint32_t *o, unsigned start, unsigned n)
{
    int32_t g = fin_g[t];
    if (g >= 32767) return;
    const unsigned at = fin_at[t];
    for (unsigned i = 0; i < n; ++i) {
        if (start + i < at) continue;
        const int32_t l = (int32_t)o[2u * i] >> 16, r = (int32_t)o[2u * i + 1u] >> 16;
        o[2u * i] = (uint32_t)((l * g) >> 15) << 16, o[2u * i + 1u] = (uint32_t)((r * g) >> 15) << 16;
        if ((g += 128) >= 32767) { g = 32767; break; }
    }
    fin_g[t] = (int16_t)g;
}
static void fade_trig(unsigned t)
{
    const uint8_t b = (uint8_t)(1u << t), ev = U8(EVENTS + t);
    if (!U32(0x800065b8u)) { was_on &= (uint8_t)~b; return; }
    if (!(was_on & b)) was_on |= b, armed |= b;
    if ((armed & b) && (ev & 16u)) armed &= (uint8_t)~b, fin_g[t] = 0, fin_at[t] = (uint8_t)(ev & 15u);
}
static void nube_leave(unsigned track)
{
    if (track < 8u) owned &= (uint8_t)~(1u << track), ready &= (uint8_t)~(1u << track);
}
static int nube_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    volatile uint32_t *h = (volatile uint32_t *)(uintptr_t)U32(CURSOR);
    unsigned n = end > start && end <= 16u ? end - start : 0u;
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    if (track < 8u) owned |= (uint8_t)(1u << track);
    if (n && track < 8u) {
        if (!(ready >> track & 1u)) nb_reset(&voices[track]), ready |= (uint8_t)(1u << track);
        const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(FP_PTR);
        const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 0x20u);
        const uint32_t now = U32(FRAME_CLOCK);
        const int fresh = now != frame_at[track];
        frame_at[track] = now;
        NbControls *const kc = &ctls[track];
        if (fresh) {
            fade_trig(track);
            kc->ptch = fp[0];
            kc->chrd = (uint8_t)((fp[1] >> 8) & 127u), kc->detn = (uint8_t)((fp[2] >> 8) & 127u);
            kc->volt = (uint8_t)((fp[3] >> 8) & 127u), kc->octv = (uint8_t)((fp[4] >> 8) & 7u);
            kc->tone = (uint8_t)((fp[5] >> 8) & 127u);
            kc->coro = setup[0] & 3u, kc->sub = setup[1] & 1u;
            if (bank_ok()) {
                const volatile uint8_t *pt = part_at(U8(0x100b14cfu) & 3u);
                kc->sprd = sprd_width[sprd_pos(pt[NB_SPRD(track)])], kc->nois = nois_of(nois_lvl(pt[NB_NOIS(track)]));
            } else kc->sprd = 90u;
            kc->drft = setup[4] & 3u, kc->move = 0u, kc->crsh = setup[5] & 127u;
        }
        if (end == 16u) {
            const uint8_t ev = U8(EVENTS + track);
            if (!(ev & 16u)) U8(EVENTS + track) = (uint8_t)(ev & 0xf0u);
        }
        nb_render_out(&voices[track], kc, h + 4, n, fresh);
        fade_in(track, h + 4, start, n);
        if (end == 16u) fin_at[track] = 0;
    }
    U32(CURSOR) = (uint32_t)(uintptr_t)(h + 4 + 2 * n);
    return 0;
}
static uint8_t dr_src NB_DATA;
static uint8_t dr_hold NB_DATA, dr_track NB_DATA, dr_part NB_DATA, dr_pitch NB_DATA;
int module_nube_tick(void)
{
    if (!dr_hold) return 0;
    --dr_hold;
    if (!bank_ok()) return 0;
    volatile uint8_t *part = part_at(dr_part);
    const unsigned a = 0x30u + 30u * dr_track;
    if (part[a] != dr_pitch || U8(LANE + 72u * dr_track) != dr_pitch) {
        part[a] = dr_pitch;
        U8(0x100a4eceu + dr_part * 6322u + a) = dr_pitch;
        U8(LANE + 72u * dr_track) = dr_pitch;
        U32(0x46c7c72cu) = 1;
    }
    return 0;
}
static void dr_keep_pitch(void)
{
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!bank_ok()) return;
    volatile uint8_t *part = part_at(pi);
    if (!ours(part, t)) return;
    dr_track = (uint8_t)t, dr_part = (uint8_t)pi, dr_pitch = part[0x30u + 30u * t], dr_hold = 8u;
}
int module_nube_key(int code, int pressed)
{
    if (code == 0x22) dr_src = pressed != 0;
    else if (code == 0x31 && pressed && dr_src) dr_keep_pitch();
    return 0;
}
static void word(char *out, const char *text) { while ((*out++ = *text++)) {} }
static void number(char *out, int v)
{
    unsigned i = 0, a;
    if (v < 0) out[i++] = '-', v = -v;
    a = (unsigned)v;
    if (a >= 100u) out[i++] = (char)('0' + a / 100u);
    if (a >= 10u) out[i++] = (char)('0' + a / 10u % 10u);
    out[i++] = (char)('0' + a % 10u);
    out[i] = 0;
}
static void ptch_text(char *out, int v) { number(out, v - 4); }
static void chrd_text(char *out, int v)
{
    static const char *const s[16] = {"UNIS", "OCT", "5TH", "4TH", "SUS2", "SUS4", "MAJ", "MIN", "MAJ7", "MIN7", "DOM7",
                                      "ADD9", "MIN9", "QRTL", "DIM", "CLST"};
    word(out, s[(v < 0 ? 0 : v > 127 ? 127 : v) >> 3]);
}
static void coro_text(char *out, int v)
{
    const int c = v <= 2 ? (v < 0 ? 0 : v) : v >= 95 ? 2 : v >= 32 ? 1 : 0;
    out[0] = (char)('1' + c), out[1] = 0;
}
static void sub_text(char *out, int v) { word(out, v <= 0 ? "OFF" : "ON"); }
static void octv_text(char *out, int v)
{
    static const char *const s[8] = {"SAME", "DOWN", "UP", "OPEN", "RISE", "WIDE", "5TH", "FAR"};
    word(out, s[v < 0 ? 0 : v > 7 ? 7 : v]);
}
static void drft_text(char *out, int v)
{
    static const char *const s[4] = {"OFF", "SLOW", "FAST", "WILD"};
    word(out, s[v < 0 ? 0 : v > 3 ? 3 : v]);
}
static void sprd_text(char *out, int v)
{
    static const char *const s[4] = {"MONO", "NARW", "WIDE", "FULL"};
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    (void)v;
    word(out, s[bank_ok() ? sprd_pos(part_at(pi)[NB_SPRD(t)]) : 2u]);
}
static unsigned nois_now(void)
{
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    return bank_ok() ? nois_lvl(part_at(pi)[NB_NOIS(t)]) : 8u;
}
static void nois_text(char *out, int v) { (void)v; number(out, (int)nois_now()); }
typedef void (*StockKnob)(uintptr_t, int, int, int, unsigned, const void *, void *);
static void sprd_dial(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    (void)flags;
    value = sprd_width[bank_ok() ? sprd_pos(part_at(pi)[NB_SPRD(t)]) : 2u];
    ((StockKnob)(uintptr_t)0x400479b4u)(a, y, slot, value, 8u, text, surface);
}
static void nois_dial(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    (void)flags, (void)value;
    ((StockKnob)(uintptr_t)0x400479b4u)(a, y, slot, (int)nois_of(nois_now()), 8u, text, surface);
}
static void coro_dial(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    (void)flags;
    value = (value < 0 ? 0 : value > 2 ? 2 : value) * 63;
    ((StockKnob)(uintptr_t)0x400479b4u)(a, y, slot, value, 8u, text, surface);
}
#define KNOBS 12u
#include "func_giro.h"
static int fg_ptch_step(int s, int d, int v) { return fg_step(s, d, v, 4, 124, 4, 24); }
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = { {52, 121, "PTCH", ptch_text}, {0, 128, "CHRD", chrd_text}, {40, 128, "DETN", 0}, {0, 128, "VOLT", 0},
    {2, 8, "OCTV", octv_text}, {64, 128, "TONE", 0},
    {1, 3, "LAYR", coro_text}, {1, 2, "SUB", sub_text}, {0, 2, "NOIS", nois_text}, {0, 128, "SPRD", sprd_text},
    {0, 4, "DRFT", drft_text}, {0, 128, "CRSH", 0}};
static const uint8_t defaults[12] = {52, 0, 40, 0, 2, 64, 1, 1, 0, 0, 0, 0};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x4e42000du
static uint32_t nube_page_any(void)
{
    if (page_built != BUILT) {
        static const char title[5] = "STCK", kind[13] = "STACK DRONE";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i);
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < KNOBS; ++k)
            modwerk_page_control(page, k, knobs[k].name, knobs[k].start, knobs[k].count, knobs[k].text);
        modwerk_page_put32(page, 0xa2u, 4u);
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)fg_ptch_step);
        for (unsigned k = 1; k < KNOBS; ++k)
            if (knobs[k].count == 128u && k != 9u) modwerk_page_put32(page, 0x162u + 4u * k, (uint32_t)(uintptr_t)fg_full_step);
        page[0x1c2] = 0x00; page[0x1c3] = 0x00; page[0x1c4] = 0x15; page[0x1c5] = 0x11;
        page[0x1c6] = 0x51; page[0x1c7] = 0x11; page[0x1c8] = 0x11; page[0x1c9] = 0x11;
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 9u, (uint32_t)(uintptr_t)sprd_dial);
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 6u, (uint32_t)(uintptr_t)coro_dial);
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 8u, (uint32_t)(uintptr_t)nois_dial);
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
static uint32_t nube_page(const volatile uint8_t *slot) { (void)slot; return nube_page_any(); }
static uint32_t nube_setup_page(uint32_t stock) { (void)stock; return nube_page_any(); }
static unsigned nube_setup_knob(unsigned index, int delta)
{
    if (index != 2u && index != 3u) return 0;
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!bank_ok()) return 1;
    volatile uint8_t *part = part_at(pi), *mirror = (volatile uint8_t *)(uintptr_t)(0x100a4eceu + pi * 6322u);
    if (!ours(part, t)) return 1;
    const int step = delta > 0 ? 1 : delta < 0 ? -1 : 0;
    if (index == 2u) {
        const unsigned a = NB_NOIS(t);
        int l = (int)nois_lvl(part[a]) + step;
        l = l < 0 ? 0 : l > 16 ? 16 : l;
        part[a] = mirror[a] = (uint8_t)(0x20u + (unsigned)l);
    } else {
        const unsigned a = NB_SPRD(t);
        int pos = (int)sprd_pos(part[a]) + step;
        pos = pos < 0 ? 0 : pos > 3 ? 3 : pos;
        part[a] = mirror[a] = (uint8_t)(0x50u + (unsigned)pos);
    }
    {
        const uintptr_t b = U32(BANK);
        U8(b + 0x95048u) |= (uint8_t)(1u << pi); U8(0x100b145eu) |= (uint8_t)(1u << pi);
        U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
    }
    return 1;
}
const struct modwerk_machine_setup nube_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'N', 'B'}, .sig_lo = 1, .sig_hi = 1, .label = "STACK DRONE",
    .flags = MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = nube_page, .render = nube_render, .leave = nube_leave,
    .reserved = {16},
}, .page = nube_setup_page, .knob = nube_setup_knob};
