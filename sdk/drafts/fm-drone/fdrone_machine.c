// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
/* FM DRONE's track machine: its ot_machines record, its pages and the render stock's packer calls.
 * The render is written to "Its own render" in docs/module-guides/machines.md; the packer's event byte is described
 * in sdk/octatrack/modules/synth/upstream/synth/README.md ("The per-frame record and its renderers"). */
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"
#include "fd_engine.h"
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define FD_DATA __attribute__((section(".data")))
/* OS 1.40C */
#define PACKER_CURSOR 0x80001c80u   /* where the track's record goes */
#define PARAMS 0x800062a8u          /* the rendered track's parameter record: SRC A-F as halfwords, value << 8 */
#define EVENT_BYTE 0x46104d0cu      /* a byte a track: low nibble the event's sample in the frame, bit 4 a voice starts */
#define LANE 0x80000810u            /* the track's live lane, 72 bytes; SRC SETUP at +0x20 */
#define FRAME_CLOCK 0x46104cf0u
#define BANK 0x46c82456u
#define TRANSPORT 0x800065b8u
#define UI_TRACK 0x100b14ccu
#define UI_PART 0x100b14cfu
#define UNITY 0x04000000u           /* rate 1.0, Q26 */
static uint8_t bit(unsigned t) { return (uint8_t)(1u << t); }
static int bank_ok(void) { const uint32_t b = U32(BANK); return b >= 0x40000000u && b < 0x47f00000u; }
static volatile uint8_t *part_at(unsigned i) { return (volatile uint8_t *)(uintptr_t)(U32(BANK) + 0x8ed80u + i * 6322u); }
static volatile uint8_t *ui_part(void) { return part_at(U8(UI_PART) & 3u); }
static int ours(const volatile uint8_t *p, unsigned t)
{
    const volatile uint8_t *s = p + 60u + 30u * t;
    return t < 8u && p[0x22u + t] == 1u && s[0] == 'F' && s[1] == 'D' && s[2] == 1u;
}
/* Write one Part byte the way the stock editor does: both copies, and the Part marked as edited. */
static void part_store(unsigned pi, unsigned a, uint8_t v)
{
    const uintptr_t b = U32(BANK);
    part_at(pi)[a] = v;
    U8(0x100a4eceu + pi * 6322u + a) = v;
    U8(b + 0x95048u) |= bit(pi); U8(0x100b145eu) |= bit(pi);
    U32(b + 0x9b332u) = 1; U32(0x100f8598u) = 1;
}

/* SPRD and OCT live in one Part byte past the signature (60 + 30 t + 3): 0x08 + 4 OCT + SPRD. A byte from before OCT
 * (0x40 + SPRD) or none reads OCT 1. */
#define EXTRA(t) (63u + 30u * (t))
#define EXTRA_NEW 0x08u
#define OCT_DEFAULT 1u
static const uint8_t sprd_width[4] = {0, 64, 90, 127};
static unsigned extra_code(uint8_t b)
{
    if (b >= EXTRA_NEW && b < EXTRA_NEW + 4u * (FD_OCT_TOP + 1u)) return b - EXTRA_NEW;
    return 4u * OCT_DEFAULT + ((b & 0xfcu) == 0x40u ? b & 3u : 2u);
}
static unsigned ui_extra(void)
{
    return bank_ok() ? extra_code(ui_part()[EXTRA(U8(UI_TRACK) & 7u)]) : 4u * OCT_DEFAULT + 2u;
}
static void ui_extra_store(unsigned code)
{
    const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
    if (bank_ok() && ours(part_at(pi), t)) part_store(pi, EXTRA(t), (uint8_t)(EXTRA_NEW + code));
}

static Fd voices[8] FD_DATA = {{.rng = 1u}};
static FdControls ctls[8] FD_DATA = {{.rtio = 24u}};
static uint8_t owned FD_DATA, ready FD_DATA, asked FD_DATA, mine FD_DATA, seen FD_DATA, buffered FD_DATA;

/* Stock plays a track's record at the increment it makes from FLEX's PTCH and RATE; a drone's record is at its own
 * pitch already, so its tracks play at unity (ev_play_increment). A track not yet rendered is asked about by its
 * Part, every 16 frames. */
int fdrone_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u) return 0;
    if (!(owned & bit(track))) {
        if (!(asked & bit(track)) || !((U32(FRAME_CLOCK) + track) & 15u)) {
            asked |= bit(track);
            if (bank_ok() && ours(ui_part(), track)) mine |= bit(track);
            else mine &= (uint8_t)~bit(track);
        }
        if (!(mine & bit(track))) return 0;
    }
    *increment = UNITY;
    return 1;
}

/* A fade-in on the first trig after PLAY, so the drone does not start with a click. */
static uint8_t was_on FD_DATA, armed FD_DATA, fading FD_DATA;
static int16_t fade_gain[8] FD_DATA = {1};
static void fade_arm(unsigned t)
{
    if (!U32(TRANSPORT)) { was_on &= (uint8_t)~bit(t); return; }
    if (!(was_on & bit(t))) was_on |= bit(t), armed |= bit(t);
}
static void fade(unsigned t, volatile uint32_t *o)
{
    const uint8_t ev = U8(EVENT_BYTE + t);
    unsigned i = 0;
    if ((armed & bit(t)) && (ev & 16u)) {
        armed &= (uint8_t)~bit(t), fading |= bit(t), fade_gain[t] = 0;
        for (; i < (ev & 15u); ++i) o[2u * i] = 0, o[2u * i + 1u] = 0;
    }
    if (!(fading & bit(t))) return;
    int32_t g = fade_gain[t];
    for (; i < 16u && g < 32640; ++i, g += 128) {
        const int32_t l = (int32_t)o[2u * i] >> 16, r = (int32_t)o[2u * i + 1u] >> 16;
        o[2u * i] = (uint32_t)((l * g) >> 15) << 16, o[2u * i + 1u] = (uint32_t)((r * g) >> 15) << 16;
    }
    fade_gain[t] = (int16_t)g;
    if (g >= 32640) fading &= (uint8_t)~bit(t);
}

/* The controls, read at a frame's start. Knobs follow at once; SETUP, SPRD and OCT after 31 steady frames (a turn
 * passes through values). After 40 frames without a change the engine works its slow figures less often. */
#define NRAW 11u
static uint16_t raw_prev[8][NRAW] FD_DATA = {{1u}}, raw_used[8][NRAW] FD_DATA = {{1u}};
static uint8_t steady[8][NRAW] FD_DATA = {{1u}};
static uint32_t words_prev[8][5] FD_DATA = {{1u}};
static uint8_t still[8] FD_DATA = {1u}, poll[8] FD_DATA = {1u};
static void read_controls(unsigned t)
{
    const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(PARAMS);
    const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * t + 0x20u);
    const volatile uint32_t *const fw = (const volatile uint32_t *)fp, *const sw = (const volatile uint32_t *)setup;
    uint32_t *const wp = words_prev[t];
    const uint32_t w0 = fw[0], w1 = fw[1], w2 = fw[2], w3 = sw[0], w4 = sw[1];
    const int first = !(seen & bit(t));
    if (first || ((w0 ^ wp[0]) | (w1 ^ wp[1]) | (w2 ^ wp[2]) | (w3 ^ wp[3]) | (w4 ^ wp[4]))) {
        wp[0] = w0, wp[1] = w1, wp[2] = w2, wp[3] = w3, wp[4] = w4, still[t] = 0;
    } else if (still[t] < 40u) ++still[t];
    else if (!(++poll[t] & 15u) && bank_ok() && extra_code(ui_part()[EXTRA(t)]) != raw_used[t][10])
        still[t] = 0;
    if (still[t] >= 40u) return;
    uint16_t r[NRAW];
    r[0] = fp[0], r[1] = fp[1];
    for (unsigned i = 2u; i < 6u; ++i) r[i] = (uint16_t)((fp[i] >> 8) & 127u);
    r[6] = setup[0] & 3u, r[7] = setup[1] & 1u, r[8] = setup[4] & 3u, r[9] = setup[5] & 127u;
    r[10] = bank_ok() ? (uint16_t)extra_code(ui_part()[EXTRA(t)]) : raw_prev[t][10];
    uint16_t *const pv = raw_prev[t], *const ap = raw_used[t];
    uint8_t *const st = steady[t];
    seen |= bit(t);
    for (unsigned i = 0; i < NRAW; ++i) {
        st[i] = first || r[i] != pv[i] ? 0u : st[i] < 255u ? (uint8_t)(st[i] + 1u) : 255u;
        if (first || st[i] >= (i < 6u ? 1u : 31u)) ap[i] = r[i];
        pv[i] = r[i];
    }
    FdControls *const c = &ctls[t];
    c->ptch = ap[0];
    c->rtio = (uint8_t)((ap[1] >> 8) & 127u), c->rtio_frac = (uint8_t)ap[1];
    c->dept = (uint8_t)ap[2], c->beat = (uint8_t)ap[3], c->fdbk = (uint8_t)ap[4], c->dist = (uint8_t)ap[5];
    c->voic = (uint8_t)ap[6], c->brng = (uint8_t)ap[7], c->dtyp = (uint8_t)ap[8], c->move = (uint8_t)ap[9];
    c->sprd = sprd_width[ap[10] & 3u], c->oct = (uint8_t)(ap[10] >> 2);
}

/* FM DRONE makes a whole frame at the frame's first call that has samples, and keeps it here when the frame is split
 * by an event, for the call after it. */
static uint32_t frame_buf[8][32] FD_DATA = {{1u}};
static void play(unsigned t, unsigned start, unsigned end, volatile uint32_t *out)
{
    if (!(ready & bit(t))) fd_reset(&voices[t]), ready |= bit(t);
    if (start == 0u || !(buffered & bit(t))) {
        fade_arm(t);
        read_controls(t);
        const int mode = still[t] >= 40u ? 2 : 1;
        volatile uint32_t *const dst = start == 0u && end == 16u ? out : frame_buf[t];
        fd_render_out(&voices[t], &ctls[t], dst, 16u, mode);
        if ((armed | fading) & bit(t)) fade(t, dst);
        if (dst == out) return;
        buffered |= bit(t);
    }
    const uint32_t *s = frame_buf[t] + 2u * start;
    for (unsigned i = 0; i < 2u * (end - start); ++i) out[i] = s[i];
    if (end == 16u) buffered &= (uint8_t)~bit(t);
}

/* The packer clears the event byte's high bits after a voice start, never its low nibble: a frame with no event
 * would still be cut where the last one fell. Without a start this frame, the drone sets the nibble back to 0. */
static void event_settled(unsigned t)
{
    const uint8_t ev = U8(EVENT_BYTE + t);
    if (!(ev & 16u) && (ev & 15u)) U8(EVENT_BYTE + t) = (uint8_t)(ev & 0xf0u);
}

/* Called twice a frame for each FM DRONE track: (0, n) up to the event's sample and (n, 16) after it, with n 0 when
 * the frame has no event. A call writes its record at the packer's cursor: sample count, ring position, rate and read
 * position (Q26), then one L and one R long a sample, the 16-bit sample in the high half; then moves the cursor. */
static int fdrone_render(unsigned track, unsigned ping, unsigned start, unsigned end)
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
static void fdrone_leave(unsigned track)
{
    if (track < 8u) {
        const uint8_t keep = (uint8_t)~bit(track);
        owned &= keep, asked &= keep, ready &= keep, seen &= keep, buffered &= keep;
    }
}

/* SRC + YES randomizes the SRC page; PTCH is put back for 8 UI ticks after it. */
static uint8_t src_held FD_DATA, keep_ticks FD_DATA, keep_track FD_DATA, keep_part FD_DATA, keep_pitch FD_DATA;
int module_fdrone_tick(void)
{
    if (!keep_ticks) return 0;
    --keep_ticks;
    if (!bank_ok()) return 0;
    volatile uint8_t *part = part_at(keep_part);
    const unsigned a = 0x30u + 30u * keep_track;
    if (part[a] != keep_pitch || U8(LANE + 72u * keep_track) != keep_pitch) {
        part[a] = keep_pitch;
        U8(0x100a4eceu + keep_part * 6322u + a) = keep_pitch;
        U8(LANE + 72u * keep_track) = keep_pitch;
        U32(0x46c7c72cu) = 1;
    }
    return 0;
}
int module_fdrone_key(int code, int pressed)
{
    if (code == 0x22) src_held = pressed != 0;
    else if (code == 0x31 && pressed && src_held && bank_ok()) {
        const unsigned t = U8(UI_TRACK) & 7u, pi = U8(UI_PART) & 3u;
        volatile uint8_t *part = part_at(pi);
        if (ours(part, t)) keep_track = (uint8_t)t, keep_part = (uint8_t)pi, keep_pitch = part[0x30u + 30u * t], keep_ticks = 8u;
    }
    return 0;
}

static void word(char *out, const char *text) { while ((*out++ = *text++)) {} }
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
static void dtyp_text(char *out, int v)
{
    static const char *const s[4] = {"FOLD", "ASYM", "CRSH", "HARD"};
    word(out, s[v < 0 ? 0 : v > 3 ? 3 : v]);
}
static void voic_text(char *out, int v) { out[0] = (char)('1' + (v < 0 ? 0 : v > 3 ? 3 : v)); out[1] = 0; }
static void brng_text(char *out, int v) { word(out, v <= 0 ? "FINE" : "WIDE"); }
static void sprd_text(char *out, int v)
{
    static const char *const s[4] = {"MONO", "NARW", "WIDE", "FULL"};
    (void)v;
    word(out, s[ui_extra() & 3u]);
}
static void blank_text(char *out, int v) { (void)v; *out = 0; }
typedef void (*StockKnob)(uintptr_t, int, int, int, unsigned, const void *, void *);
static void sprd_dial(uintptr_t a, int y, int slot, int value, unsigned flags, const void *text, void *surface)
{
    (void)flags;
    value = sprd_width[ui_extra() & 3u];
    ((StockKnob)(uintptr_t)0x400479b4u)(a, y, slot, value, 8u, text, surface);
}
#define KNOBS 12u
#include "func_giro.h"
/* PTCH moves a semitone a detent (7 with the encoder pressed); with FUNC it moves OCT, an octave a detent. */
static int ptch_step(int slot, int detents, int value)
{
    if (!detents) return value;
    if (FG_KEY(FG_FUNC)) {
        const unsigned code = ui_extra();
        int oct = (int)(code >> 2) + (detents > 0 ? 1 : -1);
        if (oct < 0) oct = 0;
        if (oct > (int)FD_OCT_TOP) oct = (int)FD_OCT_TOP;
        ui_extra_store(4u * (unsigned)oct + (code & 3u));
        return value;
    }
    int st = (value - 4 + 2) / 5 + detents * (FG_KEY(56u + (unsigned)slot % 6u) ? 7 : 1);
    st = st < 0 ? 0 : st > 24 ? 24 : st;
    return 4 + 5 * st;
}
static int fg_full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = {
    {49, 121, "PTCH", ptch_text}, {24, 128, "RTIO", 0}, {40, 128, "DEPT", 0}, {30, 128, "DETN", 0},
    {0, 128, "FDBK", 0}, {0, 128, "DIST", 0},
    {3, 4, "VOIC", voic_text}, {0, 2, "BRNG", brng_text}, {0, 2, "", blank_text}, {0, 128, "SPRD", sprd_text},
    {0, 4, "DTYP", dtyp_text}, {24, 128, "MOVE", 0}};
static const uint8_t defaults[12] = {49, 24, 40, 30, 0, 0, 3, 0, 0, 0, 0, 24};
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x46443046u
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
        modwerk_page_put32(page, 0x162u, (uint32_t)(uintptr_t)ptch_step);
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
/* SRC SETUP: C stays hidden (FLEX's LEN under it); D is SPRD, kept in the Part byte with OCT. */
static unsigned fdrone_setup_knob(unsigned index, int delta)
{
    if (index == 2u) return 1;
    if (index != 3u) return 0;
    const unsigned code = ui_extra();
    int pos = (int)(code & 3u) + (delta > 0 ? 1 : delta < 0 ? -1 : 0);
    pos = pos < 0 ? 0 : pos > 3 ? 3 : pos;
    ui_extra_store((code & ~3u) + (unsigned)pos);
    return 1;
}
const struct modwerk_machine_setup fdrone_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'F', 'D'}, .sig_lo = 1, .sig_hi = 1, .label = "FM DRONE",
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = fdrone_page, .render = fdrone_render, .leave = fdrone_leave,
    .reserved = {14},
}, .page = fdrone_setup_page, .knob = fdrone_setup_knob};
