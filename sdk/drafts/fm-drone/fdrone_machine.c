// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#include "fd_engine.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define FD_DATA __attribute__((section(".data")))
#define CURSOR 0x80001c80u
#define FP_PTR 0x800062a8u
#define EVENTS 0x46104d0cu
#define LANE 0x80000810u
#define FRAME_CLOCK 0x46104cf0u
#define BANK 0x46c82456u
#define NB_SPRD(t) (63u + 30u * (t))
static const uint8_t sprd_width[4] = {0, 64, 90, 127};
static unsigned sprd_pos(uint8_t b) { return (b & 0xfcu) == 0x40u ? b & 3u : 2u; }
static int bank_ok(void) { const uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8u && p[0x22u + t] == 1u && s[0] == 'F' && s[1] == 'D' && s[2] == 1u;
}
static Fd voices[8] FD_DATA = {{.rng = 1u}};
static uint8_t ready FD_DATA, owned FD_DATA, asked FD_DATA, mine FD_DATA;
static uint32_t frame_at[8] FD_DATA = {1u};
static FdControls ctls[8] FD_DATA = {{.rtio = 24u}};
int fdrone_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u) return 0;
    if (!(owned >> track & 1u)) {
        const uint32_t now = U32(FRAME_CLOCK);
        if (!((now ^ track) & 15u) || !(asked >> track & 1u)) {
            asked |= (uint8_t)(1u << track);
            if (bank_ok() && ours(part_at(U8(0x100b14cfu) & 3u), track)) mine |= (uint8_t)(1u << track);
            else mine &= (uint8_t)~(1u << track);
        }
        if (!(mine >> track & 1u)) return 0;
    }
    *increment = 0x04000000u;
    return 1;
}
#define NRAW 11u
static uint16_t raw_prev[8][NRAW] FD_DATA = {{1u}}, raw_used[8][NRAW] FD_DATA = {{1u}};
static uint32_t kn_prev[8][5] FD_DATA = {{1u}};
static uint8_t still[8] FD_DATA = {1u};
static uint8_t seen FD_DATA, stable[8][NRAW] FD_DATA = {{1u}};
static uint32_t fbuf[8][32] FD_DATA = {{1u}};
static volatile uint32_t *full_at[8] FD_DATA = {(volatile uint32_t *)1};
static uint16_t cover[8] FD_DATA = {1u};
static uint8_t buffered FD_DATA;
static uint8_t dg_skip FD_DATA, dg_over FD_DATA, dg_split FD_DATA, dg_trig FD_DATA;
#define TRANSPORT 0x800065b8u
static uint8_t was_on FD_DATA, armed FD_DATA, fading_in FD_DATA;
static int16_t fin_g[8] FD_DATA = {1};
static void first_trig(unsigned t)
{
    const uint8_t b = (uint8_t)(1u << t);
    if (!U32(TRANSPORT)) { was_on &= (uint8_t)~b; return; }
    if (!(was_on & b)) was_on |= b, armed |= b;
}
static void fade_in(unsigned t, volatile uint32_t *o)
{
    const uint8_t b = (uint8_t)(1u << t), ev = U8(EVENTS + t);
    unsigned i = 0;
    if ((armed & b) && (ev & 16u)) {
        armed &= (uint8_t)~b, fading_in |= b, fin_g[t] = 0;
        for (; i < (ev & 15u); ++i) o[2u * i] = 0, o[2u * i + 1u] = 0;
    }
    if (!(fading_in & b)) return;
    int32_t g = fin_g[t];
    for (; i < 16u && g < 32640; ++i, g += 128) {
        const int32_t l = (int32_t)o[2u * i] >> 16, r = (int32_t)o[2u * i + 1u] >> 16;
        o[2u * i] = (uint32_t)((l * g) >> 15) << 16, o[2u * i + 1u] = (uint32_t)((r * g) >> 15) << 16;
    }
    fin_g[t] = (int16_t)g;
    if (g >= 32640) fading_in &= (uint8_t)~b;
}
static void fdrone_leave(unsigned track)
{
    if (track < 8u) owned &= (uint8_t)~(1u << track), asked &= (uint8_t)~(1u << track), ready &= (uint8_t)~(1u << track), seen &= (uint8_t)~(1u << track);
}
static int fdrone_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    volatile uint32_t *h = (volatile uint32_t *)(uintptr_t)U32(CURSOR);
    unsigned n = end > start && end <= 16u ? end - start : 0u;
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    if (track < 8u) owned |= (uint8_t)(1u << track);
    if (n && track < 8u) {
        if (!(ready >> track & 1u)) fd_reset(&voices[track]), ready |= (uint8_t)(1u << track);
        const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(FP_PTR);
        const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 0x20u);
        const uint32_t now = U32(FRAME_CLOCK);
        const int fresh = now != frame_at[track];
        const uint32_t gap = now - frame_at[track];
        frame_at[track] = now;
        FdControls *const kc = &ctls[track];
        if (fresh) {
            if (seen >> track & 1u) {
                if ((cover[track] && cover[track] != 0xffffu) || gap == 2u || gap == 3u) { if (dg_skip < 99u) ++dg_skip; }
            }
            cover[track] = 0, buffered &= (uint8_t)~(1u << track), full_at[track] = 0;
            if (U8(EVENTS + track) & 16u) { if (dg_trig < 99u) ++dg_trig; }
            first_trig(track);
            const volatile uint32_t *const fl = (const volatile uint32_t *)fp, *const sl = (const volatile uint32_t *)setup;
            uint32_t *const kn = kn_prev[track];
            const uint32_t w0 = fl[0], w1 = fl[1], w2 = fl[2], w3 = sl[0], w4 = sl[1];
            if (((w0 ^ kn[0]) | (w1 ^ kn[1]) | (w2 ^ kn[2]) | (w3 ^ kn[3]) | (w4 ^ kn[4])) || !(seen >> track & 1u)) {
                kn[0] = w0, kn[1] = w1, kn[2] = w2, kn[3] = w3, kn[4] = w4, still[track] = 0;
            } else if (still[track] < 40u) ++still[track];
            else if (!(now & 15u) && bank_ok() && sprd_pos(part_at(U8(0x100b14cfu) & 3u)[NB_SPRD(track)]) != raw_used[track][10])
                still[track] = 0;
            if (still[track] < 40u) {
            uint16_t r[NRAW];
            r[0] = fp[0], r[1] = fp[1];
            for (unsigned i = 2u; i < 6u; ++i) r[i] = (uint16_t)((fp[i] >> 8) & 127u);
            r[6] = setup[0] & 3u, r[7] = setup[1] & 1u, r[8] = setup[4] & 3u, r[9] = setup[5] & 127u;
            r[10] = bank_ok() ? sprd_pos(part_at(U8(0x100b14cfu) & 3u)[NB_SPRD(track)]) : raw_prev[track][10];
            uint16_t *const pv = raw_prev[track], *const ap = raw_used[track];
            uint8_t *const st = stable[track];
            const int start = !(seen >> track & 1u);
            seen |= (uint8_t)(1u << track);
            for (unsigned i = 0; i < NRAW; ++i) {
                st[i] = start || r[i] != pv[i] ? 0u : st[i] < 255u ? (uint8_t)(st[i] + 1u) : 255u;
                if (start || st[i] >= (i < 6u ? 1u : 31u)) ap[i] = r[i];
                pv[i] = r[i];
            }
            kc->ptch = ap[0];
            kc->rtio = (uint8_t)((ap[1] >> 8) & 127u), kc->rtio_frac = (uint8_t)ap[1];
            kc->dept = (uint8_t)ap[2], kc->beat = (uint8_t)ap[3], kc->fdbk = (uint8_t)ap[4], kc->dist = (uint8_t)ap[5];
            kc->voic = (uint8_t)ap[6], kc->brng = (uint8_t)ap[7], kc->dtyp = (uint8_t)ap[8], kc->move = (uint8_t)ap[9];
            kc->sprd = sprd_width[ap[10] & 3u];
            }
        }
        if (end == 16u) {
            const uint8_t ev = U8(EVENTS + track);
            if (!(ev & 16u)) U8(EVENTS + track) = (uint8_t)(ev & 0xf0u);
        }
        const uint16_t mask = (uint16_t)((((uint32_t)1 << end) - 1u) & ~(((uint32_t)1 << start) - 1u));
        if (cover[track] & mask) { if (dg_over < 99u) ++dg_over; }
        cover[track] |= mask;
        const uint32_t *src = 0;
        if (fresh && start == 0u && end == 16u) {
            fd_render_out(&voices[track], kc, h + 4, 16u, still[track] >= 40u ? 2 : 1);
            if ((armed | fading_in) >> track & 1u) fade_in(track, h + 4);
            full_at[track] = h + 4;
        } else if (fresh) {
            if (dg_split < 99u) ++dg_split;
            fd_render_out(&voices[track], kc, fbuf[track], 16u, still[track] >= 40u ? 2 : 1);
            if ((armed | fading_in) >> track & 1u) fade_in(track, fbuf[track]);
            buffered |= (uint8_t)(1u << track);
            src = fbuf[track];
        } else if (buffered >> track & 1u) {
            src = fbuf[track];
        } else if (full_at[track]) {
            src = (const uint32_t *)full_at[track];
        } else {
            fd_render_out(&voices[track], kc, h + 4, n, 0);
        }
        if (src) {
            const uint32_t *s = src + 2u * start;
            for (unsigned i = 0; i < 2u * n; ++i) h[4u + i] = s[i];
        }
    }
    U32(CURSOR) = (uint32_t)(uintptr_t)(h + 4 + 2 * n);
    return 0;
}
static uint8_t dr_src FD_DATA;
static uint8_t dr_hold FD_DATA, dr_track FD_DATA, dr_part FD_DATA, dr_pitch FD_DATA;
int module_fdrone_tick(void)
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
int module_fdrone_key(int code, int pressed)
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
static void dtyp_text(char *out, int v)
{
    static const char *const s[4] = { "FOLD", "ASYM", "CRSH", "HARD" };
    word(out, s[v < 0 ? 0 : v > 3 ? 3 : v]);
}
static void voic_text(char *out, int v) { out[0] = (char)('1' + (v < 0 ? 0 : v > 3 ? 3 : v)); out[1] = 0; }
static void brng_text(char *out, int v) { word(out, v <= 0 ? "FINE" : "WIDE"); }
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
#define KNOBS 12u
#include "func_giro.h"
static int fg_ptch_step(int s, int d, int v) { return fg_step(s, d, v, 4, 124, 4, 24); }
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = { {28, 121, "PTCH", ptch_text}, {24, 128, "RTIO", 0}, {40, 128, "DEPT", 0}, {30, 128, "DETN", 0},
    {0, 128, "FDBK", 0}, {0, 128, "DIST", 0},
    {3, 4, "VOIC", voic_text}, {0, 2, "BRNG", brng_text}, {0, 2, "", blank_text}, {0, 128, "SPRD", sprd_text},
    {0, 4, "DTYP", dtyp_text}, {24, 128, "MOVE", 0}};
static const uint8_t defaults[12] = {28, 24, 40, 30, 0, 0, 3, 0, 0, 0, 0, 24};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x46443045u
static uint32_t fdrone_page_any(void)
{
    if (page_built != BUILT) {
        static const char title[5] = "FMDR", kind[13] = "FM DRONE";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i);
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < KNOBS; ++k)
            modwerk_page_control(page, k, knobs[k].name, knobs[k].start, knobs[k].count, knobs[k].text);
        modwerk_page_put32(page, 0xa2u, 4u);
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)fg_ptch_step);
        for (unsigned k = 1; k < KNOBS; ++k)
            if (knobs[k].count == 128u && k != 9u) modwerk_page_put32(page, 0x162u + 4u * k, (uint32_t)(uintptr_t)fg_full_step);
        page[0x1c2] = 0x00; page[0x1c3] = 0x00; page[0x1c4] = 0x15; page[0x1c5] = 0x10;
        page[0x1c6] = 0x55; page[0x1c7] = 0x11; page[0x1c8] = 0x11; page[0x1c9] = 0x11;
        modwerk_page_put32(page + 0x38, 0xfau + 4u * 9u, (uint32_t)(uintptr_t)sprd_dial);
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
static uint32_t fdrone_page(const volatile uint8_t *slot) { (void)slot; return fdrone_page_any(); }
static uint32_t fdrone_setup_page(uint32_t stock) { (void)stock; return fdrone_page_any(); }
static unsigned fdrone_setup_knob(unsigned index, int delta)
{
    if (index == 2u) return 1;
    if (index != 3u) return 0;
    const unsigned t = U8(0x100b14ccu) & 7u, pi = U8(0x100b14cfu) & 3u;
    if (!bank_ok()) return 1;
    volatile uint8_t *part = part_at(pi), *mirror = (volatile uint8_t *)(uintptr_t)(0x100a4eceu + pi * 6322u);
    if (!ours(part, t)) return 1;
    const unsigned a = NB_SPRD(t);
    int pos = (int)sprd_pos(part[a]) + (delta > 0 ? 1 : delta < 0 ? -1 : 0);
    if (pos < 0) pos = 0;
    if (pos > 3) pos = 3;
    part[a] = mirror[a] = (uint8_t)(0x40u + (unsigned)pos);
    {
        const uintptr_t b = U32(BANK);
        U8(b + 0x95048u) |= (uint8_t)(1u << pi); U8(0x100b145eu) |= (uint8_t)(1u << pi);
        U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
    }
    return 1;
}
const struct modwerk_machine_setup fdrone_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'F', 'D'}, .sig_lo = 1, .sig_hi = 1, .label = "FM DRONE",
    .flags = MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = fdrone_page, .render = fdrone_render, .leave = fdrone_leave,
    .reserved = {10},
}, .page = fdrone_setup_page, .knob = fdrone_setup_knob};
