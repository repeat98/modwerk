// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#include "pp_engine.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define PP_DATA __attribute__((section(".data")))
/* OS 1.40C */
#define PACKER_CURSOR 0x80001c80u   /* where the track's record goes */
#define PARAMS 0x800062a8u          /* the rendered track's parameter record: SRC A-F as halfwords, value << 8 */
#define EVENT_BYTE 0x46104d0cu      /* a byte a track: low nibble the event's sample in the frame, bit 4 a voice starts */
#define LANE 0x80000810u            /* the track's live lane, 72 bytes; SRC SETUP at +0x20 */
#define BANK 0x46c82456u
#define UI_TRACK 0x100b14ccu
#define UI_PART 0x100b14cfu
#define UNITY 0x04000000u           /* rate 1.0, Q26 */
#define NB_SPRD(t) (63u + 30u * (t))
#define NB_NOIS(t) (64u + 30u * (t))
static unsigned nois_lvl(uint8_t b) { return b >= 0x60u && b <= 0x70u ? b - 0x60u : 6u; }
static const uint8_t sprd_width[4] = {0, 64, 90, 127};
/* SPRD and OCT live in one Part byte past the signature (60 + 30 t + 3): EXTRA_NEW + 4 OCT + SPRD. A byte from
 * before OCT (OLD + SPRD) or none reads OCT OCT_DEFAULT. */
#define EXTRA_NEW 0x64u
#define OCT_DEFAULT 1u
static unsigned extra_code(uint8_t b)
{
    if (b >= EXTRA_NEW && b < EXTRA_NEW + 4u * (PP_OCT_TOP + 1u)) return b - EXTRA_NEW;
    return 4u * OCT_DEFAULT + ((b & 0xfcu) == 0x60u ? b & 3u : 2u);
}
static unsigned sprd_pos(uint8_t b) { return extra_code(b) & 3u; }
static int bank_ok(void) { const uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8u && p[0x22u + t] == 1u && s[0] == 'P' && s[1] == 'P' && s[2] == 1u;
}
/* The render is written to "Its own render" in docs/module-guides/machines.md; the packer's event byte is described
 * in sdk/octatrack/modules/synth/upstream/synth/README.md ("The per-frame record and its renderers"). */
static uint8_t bit(unsigned t) { return (uint8_t)(1u << t); }
static unsigned ui_extra(void)
{
    return bank_ok() ? extra_code(part_at(U8(UI_PART) & 3u)[NB_SPRD(U8(UI_TRACK) & 7u)]) : 4u * OCT_DEFAULT + 2u;
}
static Pp voices[8] PP_DATA = {{.rng = 1u}};
static uint8_t ready PP_DATA, owned PP_DATA, begun PP_DATA;
static PpControls ctls[8] PP_DATA = {{.rate = 40u}};
int papa_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u || !(owned >> track & 1u)) return 0;
    *increment = 0x04000000u;
    return 1;
}
static void papa_leave(unsigned track)
{
    if (track < 8u) {
        const uint8_t keep = (uint8_t)~bit(track);
        owned &= keep, ready &= keep, begun &= keep;
    }
}
/* The controls, read at a frame's start: knobs from the parameter record (locks, LFOs and scenes applied), SETUP from
 * the lane, SPRD, OCT and NOIS from the Part. */
static void read_controls(unsigned t)
{
    const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(PARAMS);
    const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * t + 0x20u);
    PpControls *const kc = &ctls[t];
    kc->ptch = fp[0];
    kc->rate = (uint8_t)((fp[1] >> 8) & 127u), kc->amt = (uint8_t)((fp[2] >> 8) & 127u);
    kc->divd = (uint8_t)((fp[3] >> 8) & 127u), kc->sh = (uint8_t)((fp[4] >> 8) & 127u);
    kc->tone = (uint8_t)((fp[5] >> 8) & 127u);
    kc->mode = setup[0] & 3u, kc->rng = setup[1] & 1u, kc->detn = setup[5] & 127u;
    if (bank_ok()) {
        const volatile uint8_t *pt = part_at(U8(UI_PART) & 3u);
        const unsigned code = extra_code(pt[NB_SPRD(t)]);
        kc->sprd = sprd_width[code & 3u], kc->oct = (uint8_t)(code >> 2), kc->nois = (uint8_t)nois_lvl(pt[NB_NOIS(t)]);
    } else kc->sprd = 90u, kc->oct = OCT_DEFAULT, kc->nois = 6u;
}
static void play(unsigned t, unsigned start, unsigned end, volatile uint32_t *out)
{
    const unsigned count = end - start;
    const int first = start == 0u || !(begun & bit(t));   /* the frame's first call with samples */
    if (!(ready & bit(t))) pp_reset(&voices[t]), ready |= bit(t);
    if (first) {
        read_controls(t);
    }
    pp_render_out(&voices[t], &ctls[t], out, count, first);
    if (end == 16u) begun &= (uint8_t)~bit(t);
    else begun |= bit(t);
}
/* The packer clears the event byte's high bits after a voice start, never its low nibble: a frame with no event
 * would still be cut where the last one fell. Without a start this frame, the drone sets the nibble back to 0. */
static void event_settled(unsigned t)
{
    const uint8_t ev = U8(EVENT_BYTE + t);
    if (!(ev & 16u) && (ev & 15u)) U8(EVENT_BYTE + t) = (uint8_t)(ev & 0xf0u);
}
/* Called twice a frame for each of its tracks: (0, n) up to the event's sample and (n, 16) after it, with n 0 when
 * the frame has no event. A call writes its record at the packer's cursor: sample count, ring position, rate and read
 * position (Q26), then one L and one R long a sample, the 16-bit sample in the high half; then moves the cursor. */
static int papa_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    volatile uint32_t *const record = (volatile uint32_t *)(uintptr_t)U32(PACKER_CURSOR);
    volatile uint32_t *const samples = record + 4;
    const unsigned count = start < end && end <= 16u ? end - start : 0u;
    (void)ping;
    record[0] = count, record[1] = start, record[2] = UNITY, record[3] = start << 26;
    if (track < 8u) {
        owned |= bit(track);
        if (count) play(track, start, end, samples);
        if (end == 16u) event_settled(track);
    }
    U32(PACKER_CURSOR) = (uint32_t)(uintptr_t)(samples + 2u * count);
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
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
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
/* PTCH as the note it plays: OCT's C at 64, 5 a semitone; between semitones (an LFO), the nearest. */
static void ptch_text(char *out, int v)
{
    static const char names[12][3] = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"};
    if (v < 4) v = 4;
    if (v > 124) v = 124;
    const unsigned semi = 12u * (ui_extra() >> 2) + (unsigned)(v - 4 + 2) / 5u;
    word(out, names[semi % 12u]);
    while (*out) ++out;
    out[0] = (char)('0' + semi / 12u), out[1] = 0;
}
static void divd_text(char *out, int v) { number(out, 1 + (v < 0 ? 0 : v > 127 ? 127 : v) / 16); }
static void mode_text(char *out, int v)
{
    static const char *const s[4] = {"FM", "AM", "PWM", "FMAM"};
    word(out, s[v < 0 ? 0 : v > 3 ? 3 : v]);
}
static void rng_text(char *out, int v) { word(out, v <= 0 ? "LO" : "HI"); }
static unsigned nois_now(void)
{
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
    return bank_ok() ? nois_lvl(part_at(pi)[NB_NOIS(t)]) : 6u;
}
static void nois_text(char *out, int v) { (void)v; number(out, (int)nois_now()); }
static void sprd_text(char *out, int v)
{
    static const char *const s[4] = {"MONO", "NARW", "WIDE", "FULL"};
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
    (void)v;
    word(out, s[bank_ok() ? sprd_pos(part_at(pi)[NB_SPRD(t)]) : 2u]);
}
static void blank_text(char *out, int v) { (void)v; *out = 0; }
typedef void (*StockKnob)(uintptr_t, int, int, int, unsigned, const void *, void *);
static void sprd_dial(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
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
/* PTCH moves a semitone a detent (7 with the encoder pressed); with FUNC it moves OCT, an octave a detent. */
static int ptch_step(int slot, int detents, int value)
{
    if (!detents) return value;
    if (FG_KEY(FG_FUNC)) {
        const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u, code = ui_extra();
        int oct = (int)(code >> 2) + (detents > 0 ? 1 : -1);
        oct = oct < 0 ? 0 : oct > (int)PP_OCT_TOP ? (int)PP_OCT_TOP : oct;
        if (bank_ok() && ours(part_at(pi), t)) {
            const unsigned a = NB_SPRD(t);
            const uint8_t v = (uint8_t)(EXTRA_NEW + 4u * (unsigned)oct + (code & 3u));
            const uintptr_t b = U32(BANK);
            part_at(pi)[a] = v, U8(0x100a4eceu + pi * 6322u + a) = v;
            U8(b + 0x95048u) |= bit(pi); U8(0x100b145eu) |= bit(pi);
            U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
        }
        return value;
    }
    int st = (value - 4 + 2) / 5 + detents * (FG_KEY(56u + (unsigned)slot % 6u) ? 7 : 1);
    st = st < 0 ? 0 : st > 24 ? 24 : st;
    return 4 + 5 * st;
}
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = { {49, 121, "PTCH", ptch_text}, {40, 128, "RATE", 0}, {30, 128, "AMT", 0}, {0, 128, "DIVD", divd_text},
    {0, 128, "S&H", 0}, {100, 128, "TONE", 0},
    {0, 4, "MODE", mode_text}, {0, 2, "RNG", rng_text}, {0, 2, "", blank_text}, {0, 128, "SPRD", sprd_text},
    {0, 4, "NOIS", nois_text}, {20, 128, "DETN", 0}};
static const uint8_t defaults[12] = {49, 40, 30, 0, 0, 100, 0, 0, 0, 0, 0, 20};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x50500005u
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
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)ptch_step);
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
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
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
        part[a] = mirror[a] = (uint8_t)(EXTRA_NEW + (extra_code(part[a]) & ~3u) + (unsigned)pos);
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
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = papa_page, .render = papa_render, .leave = papa_leave,
    .reserved = {11},
}, .page = papa_setup_page, .knob = papa_setup_knob};
