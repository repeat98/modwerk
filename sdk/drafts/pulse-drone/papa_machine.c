// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#include "pp_engine.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define PP_DATA __attribute__((section(".data")))
#define CURSOR 0x80001c80u
#define FP_PTR 0x800062a8u
#define EVENTS 0x46104d0cu
#define LANE 0x80000810u
#define FRAME_CLOCK 0x46104cf0u
#define BANK 0x46c82456u
#define NB_SPRD(t) (63u + 30u * (t))
#define NB_NOIS(t) (64u + 30u * (t))
static unsigned nois_lvl(uint8_t b) { return b >= 0x60u && b <= 0x70u ? b - 0x60u : 6u; }
static const uint8_t sprd_width[4] = {0, 64, 90, 127};
static unsigned sprd_pos(uint8_t b) { return (b & 0xfcu) == 0x60u ? b & 3u : 2u; }
static int bank_ok(void) { const uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8u && p[0x22u + t] == 1u && s[0] == 'P' && s[1] == 'P' && s[2] == 1u;
}
static Pp voices[8] PP_DATA = {{.rng = 1u}};
static uint8_t ready PP_DATA, owned PP_DATA;
static uint32_t frame_at[8] PP_DATA = {1u};
static PpControls ctls[8] PP_DATA = {{.rate = 40u}};
int papa_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u || !(owned >> track & 1u)) return 0;
    *increment = 0x04000000u;
    return 1;
}
static void papa_leave(unsigned track)
{
    if (track < 8u) owned &= (uint8_t)~(1u << track), ready &= (uint8_t)~(1u << track);
}
static int papa_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    volatile uint32_t *h = (volatile uint32_t *)(uintptr_t)U32(CURSOR);
    unsigned n = end > start && end <= 16u ? end - start : 0u;
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    if (track < 8u) owned |= (uint8_t)(1u << track);
    if (n && track < 8u) {
        if (!(ready >> track & 1u)) pp_reset(&voices[track]), ready |= (uint8_t)(1u << track);
        const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(FP_PTR);
        const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 0x20u);
        const uint32_t now = U32(FRAME_CLOCK);
        const int fresh = now != frame_at[track];
        frame_at[track] = now;
        PpControls *const kc = &ctls[track];
        if (fresh) {
            kc->ptch = fp[0];
            kc->rate = (uint8_t)((fp[1] >> 8) & 127u), kc->amt = (uint8_t)((fp[2] >> 8) & 127u);
            kc->divd = (uint8_t)((fp[3] >> 8) & 127u), kc->sh = (uint8_t)((fp[4] >> 8) & 127u);
            kc->tone = (uint8_t)((fp[5] >> 8) & 127u);
            kc->mode = setup[0] & 3u, kc->rng = setup[1] & 1u;
            kc->sprd = bank_ok() ? sprd_width[sprd_pos(part_at(U8(0x100b14cfu) & 3u)[NB_SPRD(track)])] : 90u;
            kc->nois = (uint8_t)(bank_ok() ? nois_lvl(part_at(U8(0x100b14cfu) & 3u)[NB_NOIS(track)]) : 6u), kc->detn = setup[5] & 127u;
        }
        if (end == 16u) {
            const uint8_t ev = U8(EVENTS + track);
            if (!(ev & 16u)) U8(EVENTS + track) = (uint8_t)(ev & 0xf0u);
        }
        pp_render_out(&voices[track], kc, h + 4, n, fresh);
    }
    U32(CURSOR) = (uint32_t)(uintptr_t)(h + 4 + 2 * n);
    return 0;
}
static uint8_t dr_src PP_DATA;
static uint8_t dr_hold PP_DATA, dr_track PP_DATA, dr_part PP_DATA, dr_pitch PP_DATA;
int module_papa_tick(void)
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
int module_papa_key(int code, int pressed)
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
static void divd_text(char *out, int v) { number(out, 1 + (v < 0 ? 0 : v > 127 ? 127 : v) / 16); }
static void mode_text(char *out, int v)
{
    static const char *const s[4] = {"FM", "AM", "PWM", "FMAM"};
    word(out, s[v < 0 ? 0 : v > 3 ? 3 : v]);
}
static void rng_text(char *out, int v) { word(out, v <= 0 ? "LO" : "HI"); }
static unsigned nois_now(void)
{
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    return bank_ok() ? nois_lvl(part_at(pi)[NB_NOIS(t)]) : 6u;
}
static void nois_text(char *out, int v) { (void)v; number(out, (int)nois_now()); }
static void sprd_text(char *out, int v)
{
    static const char *const s[4] = {"MONO", "NARW", "WIDE", "FULL"};
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    (void)v;
    word(out, s[bank_ok() ? sprd_pos(part_at(pi)[NB_SPRD(t)]) : 2u]);
}
static void blank_text(char *out, int v) { (void)v; *out = 0; }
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
    const unsigned l = nois_now();
    (void)flags, (void)value;
    ((StockKnob)(uintptr_t)0x400479b4u)(a, y, slot, (int)(l ? l * 8u - (l == 16u) : 0u), 8u, text, surface);
}
#define KNOBS 12u
#include "func_giro.h"
static int fg_ptch_step(int s, int d, int v) { return fg_step(s, d, v, 4, 124, 4, 24); }
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = { {28, 121, "PTCH", ptch_text}, {40, 128, "RATE", 0}, {30, 128, "AMT", 0}, {0, 128, "DIVD", divd_text},
    {0, 128, "S&H", 0}, {100, 128, "TONE", 0},
    {0, 4, "MODE", mode_text}, {0, 2, "RNG", rng_text}, {0, 2, "", blank_text}, {0, 128, "SPRD", sprd_text},
    {0, 4, "NOIS", nois_text}, {20, 128, "DETN", 0}};
static const uint8_t defaults[12] = {28, 40, 30, 0, 0, 100, 0, 0, 0, 0, 0, 20};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x50500004u
static uint32_t papa_page_any(void)
{
    if (page_built != BUILT) {
        static const char title[5] = "PULS", kind[13] = "PULSE DRONE";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i);
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < KNOBS; ++k)
            modwerk_page_control(page, k, knobs[k].name, knobs[k].start, knobs[k].count, knobs[k].text);
        modwerk_page_put32(page, 0xa2u, 4u);
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)fg_ptch_step);
        for (unsigned k = 1; k < KNOBS; ++k)
            if (knobs[k].count == 128u && k != 9u) modwerk_page_put32(page, 0x162u + 4u * k, (uint32_t)(uintptr_t)fg_full_step);
        page[0x1c2] = 0x00; page[0x1c3] = 0x00; page[0x1c4] = 0x11; page[0x1c5] = 0x10;
        page[0x1c6] = 0x55; page[0x1c7] = 0x11; page[0x1c8] = 0x11; page[0x1c9] = 0x11;
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 9u, (uint32_t)(uintptr_t)sprd_dial);
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 10u, (uint32_t)(uintptr_t)nois_dial);
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
static uint32_t papa_page(const volatile uint8_t *slot) { (void)slot; return papa_page_any(); }
static uint32_t papa_setup_page(uint32_t stock) { (void)stock; return papa_page_any(); }
static unsigned papa_setup_knob(unsigned index, int delta)
{
    if (index == 2u) return 1;
    if (index != 3u && index != 4u) return 0;
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!bank_ok()) return 1;
    volatile uint8_t *part = part_at(pi), *mirror = (volatile uint8_t *)(uintptr_t)(0x100a4eceu + pi * 6322u);
    if (!ours(part, t)) return 1;
    const int step = delta > 0 ? 1 : delta < 0 ? -1 : 0;
    if (index == 4u) {
        const unsigned a = NB_NOIS(t);
        int l = (int)nois_lvl(part[a]) + step;
        l = l < 0 ? 0 : l > 16 ? 16 : l;
        part[a] = mirror[a] = (uint8_t)(0x60u + (unsigned)l);
    } else {
        const unsigned a = NB_SPRD(t);
        int pos = (int)sprd_pos(part[a]) + step;
        pos = pos < 0 ? 0 : pos > 3 ? 3 : pos;
        part[a] = mirror[a] = (uint8_t)(0x60u + (unsigned)pos);
    }
    {
        const uintptr_t b = U32(BANK);
        U8(b + 0x95048u) |= (uint8_t)(1u << pi); U8(0x100b145eu) |= (uint8_t)(1u << pi);
        U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
    }
    return 1;
}
const struct modwerk_machine_setup papa_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'P', 'P'}, .sig_lo = 1, .sig_hi = 1, .label = "PULSE DRONE",
    .flags = MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = papa_page, .render = papa_render, .leave = papa_leave,
    .reserved = {10},
}, .page = papa_setup_page, .knob = papa_setup_knob};
