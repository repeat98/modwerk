// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
/* BRAIDS: Emilie Gillet's Braids macro oscillator (MIT, braids_*.s) as an Octatrack track machine, 47 models.
 * Not affiliated with or endorsed by Mutable Instruments.
 *
 *   SRC        A PTCH  B MODL  C TIMB  D COLR  E ENV
 *   SRC SETUP  A OCT   B EDST  E PENV  F FINE
 *
 * ENV and PENV fall with the AMP page's REL. A block is 32 samples, one every other frame, and the BRAIDS tracks take
 * turns. A track whose AMP envelope has fully released is not computed until its next START (br_amp.h).
 * The render record is written to "Its own render" in docs/module-guides/machines.md. */
#include <stdint.h>
#include "modwerk_events.h"
#include "modwerk_page.h"

#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define CURSOR 0x80001c80u
#define FP_PTR 0x800062a8u
#define RS_PTR 0x800062a4u
#define EVENTS 0x46104d0cu
#define LANE 0x80000810u
#define TRANSPORT 0x800065b8u
#define KILLMASK 0x8000184bu

#define ENV_ONE 0x01000000u
#define K_NUM 380400u
#define K_MAX 0xfffffu
#define MODELS 47u

#define BLOCK 32u
#define AMP_REL 14u
#define XFADE 256u

void braids_init(unsigned track);
void braids_block(unsigned track, int shape, int pitch, int timbre, int color, int strike, int16_t *out, unsigned size);

#define BR_DATA __attribute__((section(".data")))
typedef struct {
    int16_t fifo[BLOCK];
    uint8_t pos, len, strike, hold, fresh;
    uint32_t env;
    int32_t slide;
    int16_t last, tail;
    uint16_t fade;
    uint8_t model;
} Voice;
static Voice voices[8] = {{.env = 1u}};
static uint8_t ready BR_DATA, owned BR_DATA, played BR_DATA;
static uint8_t frame BR_DATA, last_track BR_DATA;
static uint32_t was_running[8] BR_DATA;

#include "br_amp.h"
#define SEQ_STEP 0x800065b2u
#define SEQ_TICK 0x800065b6u
#define QUIET_NEP (12u << 16)
#define SLOW_TICK 230u
#define HOLD_INF 0xffffffffu
static uint32_t amp_hold[8] BR_DATA = {HOLD_INF, HOLD_INF, HOLD_INF, HOLD_INF, HOLD_INF, HOLD_INF, HOLD_INF, HOLD_INF};
static uint32_t amp_nep[8] BR_DATA;
static uint8_t quiet BR_DATA;
volatile uint32_t br_quiet_log[8];
static uint32_t frames BR_DATA, tick_at BR_DATA, tick_last BR_DATA, tick_len_now BR_DATA, tick_len_prev BR_DATA;
static uint8_t tick_ok BR_DATA;

static void tick_measure(void)
{
    ++frames;
    const uint32_t now = (uint32_t)*(volatile uint16_t *)(uintptr_t)SEQ_STEP << 8 | U8(SEQ_TICK);
    if (now == tick_last) return;
    const uint32_t d = frames - tick_at;
    tick_last = now, tick_at = frames;
    if (d >= 8u && d <= SLOW_TICK) {
        tick_len_prev = tick_len_now, tick_len_now = d;
        if (tick_ok < 3u) ++tick_ok;
    } else tick_ok = 0;
}
static uint32_t tick_len(void)
{
    if (U32(TRANSPORT) != 1u || tick_ok < 3u) return SLOW_TICK;
    return tick_len_now > tick_len_prev ? tick_len_now : tick_len_prev;
}

static uint8_t amp_age[8] BR_DATA;

static uint32_t amp_hold_now(unsigned track)
{
    const volatile uint8_t *amp = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 12u);
    const unsigned atk = amp[0] & 127u, hold = amp[1] & 127u;
    if (hold == 127u) return HOLD_INF;
    uint32_t f = amp_hold128[hold] * tick_len() * 6u >> 7;
    f += (f >> 2) + 16u;
    if (f < amp_atk_frames[atk] + 16u) f = amp_atk_frames[atk] + 16u;
    return f;
}

static void amp_start(unsigned track)
{
    amp_hold[track] = amp_hold_now(track), amp_nep[track] = 0, amp_age[track] = 0;
    quiet &= (uint8_t)~(1u << track);
}

static void amp_frame(unsigned track)
{
    const volatile uint8_t *amp = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 12u);
    uint32_t h = amp_hold[track];
    if (amp_age[track] < 8u) {

        const uint32_t now = amp_hold_now(track), age = ++amp_age[track];
        if (now == HOLD_INF) h = HOLD_INF;
        else if (h != HOLD_INF && now > age && now - age > h) h = now - age;
        amp_hold[track] = h, amp_nep[track] = 0;
    }
    if (h) {
        if (h != HOLD_INF && (amp[1] & 127u) != 127u) amp_hold[track] = h - 1u;
        return;
    }
    const uint32_t n = amp_rel_nep[amp[2] & 127u];
    if (n && (amp_nep[track] += n) >= QUIET_NEP) quiet |= (uint8_t)(1u << track), br_quiet_log[track] = frames;
}

static void decay(Voice *v, uint32_t dec)
{
    if (dec >= 127u) return;
    if (!dec) { v->env = 0; return; }
    uint32_t tau = dec;
    if (dec > 32u) tau += (dec - 32u) * (dec - 32u) * 143u >> 8;
    uint32_t k = K_NUM / tau;
    if (k > K_MAX) k = K_MAX;
    uint32_t step = (v->env >> 12) * k >> 8;
    if (!step) step = 1;
    v->env = v->env > step ? v->env - step : 0;
}

static int32_t clamp(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }


static void make_block(unsigned track, Voice *v, const volatile uint8_t *setup, const volatile uint16_t *fp)
{
    unsigned turn = frame;
    for (unsigned below = owned & ((1u << track) - 1u); below; below &= below - 1u) ++turn;
    const unsigned size = turn & 1u ? 16u : BLOCK;
    const int32_t e = (int32_t)(v->env >> 9);
    int32_t p = clamp((int32_t)fp[0] - 0x4000, -60 * 256, 60 * 256) / 5;
    p += ((int32_t)(setup[5] & 127u) - 64) * 256 / 100;
    p += ((int32_t)(setup[0] & 3u) - 2) * 12 * 256;
    static const uint8_t reach[4] = {0, 12, 24, 48};
    p += (e >> 7) * reach[setup[4] & 3u];
    const int32_t pitch = clamp(60 * 128 + (p >> 1), 0, 16383);
    int32_t timbre = (int32_t)fp[2] * 32767 / 0x7f00;
    int32_t color = (int32_t)fp[3] * 32767 / 0x7f00;
    const int32_t amount = (int32_t)(fp[4] >> 8 & 127u) - 64;
    const int32_t move = amount * (e >> 6);
    if (setup[1] & 1u) color += move;
    else timbre += move;
    int shape = (int)(fp[1] >> 8 & 127u);
    if (shape >= (int)MODELS) shape = (int)MODELS - 1;
    if (v->model && v->model != shape + 1) v->tail = v->last, v->fade = XFADE, v->strike = 1;
    v->model = (uint8_t)(shape + 1);
    braids_block(track, shape, pitch, clamp(timbre, 0, 32767), clamp(color, 0, 32767), v->strike, v->fifo, size);
    v->strike = 0;
    v->pos = 0, v->len = (uint8_t)size;
}

#define PART_AT(t) (U32(0x46c82456u) + (U8(0x100b14cfu) & 3u) * 6322u + 0x8ed80u + (t))
static unsigned unheard(unsigned track)
{
    const volatile uint16_t *r0 = (const volatile uint16_t *)(uintptr_t)(0x80000110u + 64u * track);
    const volatile uint16_t *r1 = (const volatile uint16_t *)(uintptr_t)(0x80000310u + 64u * track);
    if (!((r0[3] | r1[3]) >> 8) || !((r0[5] | r1[5]) >> 8)) return 1;
    if (U8(0x80000009u) >> track & 1u) return 0;
    if (track < 7u && U8(PART_AT(0x22u + track + 1u)) == 3u) return 0;
    const unsigned solo = U8(0x8000000bu);
    if (!(solo >> track & 1u) && (solo || U8(0x8000000au) >> track & 1u)) return 1;
    if (!U8(0x80000037u) && *(volatile uint16_t *)(uintptr_t)(0x80000c60u + 4u * track) < 0x100u) return 1;
    return 0;
}
static int braids_render(unsigned track, unsigned ping, unsigned start, unsigned end)
{
    (void)ping;
    volatile uint32_t *h = (volatile uint32_t *)(uintptr_t)U32(CURSOR);
    unsigned n = end > start && end <= 16u ? end - start : 0u;
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    unsigned filled = 0;
    if (track < 8u) {
        owned |= (uint8_t)(1u << track);
        if (end == 16u) {
            if (track <= last_track) ++frame, tick_measure();
            last_track = (uint8_t)track;
        }
        Voice *v = &voices[track];
        if (!(ready >> track & 1u)) {
            braids_init(track);
            ready |= (uint8_t)(1u << track);
            played &= (uint8_t)~(1u << track);
        }
        const volatile uint16_t *fp = (const volatile uint16_t *)(uintptr_t)U32(FP_PTR);
        const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * track + 0x20u);
        unsigned trig = 0;
        if (end == 16u) {
            const uint8_t ev = U8(EVENTS + track);
            if (ev & 0x30u) amp_start(track);
            if (ev & 16u) trig = 1;
            else U8(EVENTS + track) = (uint8_t)(ev & 0xf0u);
        }
        const uint32_t running = U32(TRANSPORT) == 1u;
        if ((was_running[track] && !running) || (U8(KILLMASK) >> track & 1u)) played &= (uint8_t)~(1u << track);
        was_running[track] = running;
        if (trig) {

            v->env = ENV_ONE;
            v->hold = 1, v->strike = 1;
            v->pos = v->len = 0;
            played |= (uint8_t)(1u << track);
        }
        if ((played >> track & 1u) && end == 16u) amp_frame(track);
        if ((played & ~quiet) >> track & 1u) {
            if (end == 16u) {
                if (v->hold) v->hold = 0;
                else {
                    const uint32_t rel = U8(LANE + 72u * track + AMP_REL) & 127u;
                    decay(v, rel ? rel : 1u);
                }
            }
            if (unheard(track)) {

                v->pos = v->len = 0, v->tail = 0, v->fade = XFADE, v->last = 0;
                goto silent;
            }            volatile uint32_t *to = h + 4;
            int32_t s = 0;
            for (unsigned i = 0; i < n;) {
                if (v->pos >= v->len) make_block(track, v, setup, fp);
                unsigned take = (unsigned)v->len - v->pos;
                if (take > n - i) take = n - i;
                const int16_t *from = v->fifo + v->pos;
                v->pos = (uint8_t)(v->pos + take);
                i += take;
                if (v->fade) {
                    unsigned fade = v->fade;
                    do {
                        s = *from++ >> 1;
                        if (fade) s += ((v->tail - s) * (int32_t)fade) >> 8, --fade;
                        to[0] = to[1] = (uint32_t)s << 16, to += 2;
                    } while (--take);
                    v->fade = (uint16_t)fade;
                } else do s = *from++ >> 1, to[0] = to[1] = (uint32_t)s << 16, to += 2; while (--take);
                v->last = (int16_t)s;
            }
            filled = 1;
        }
silent:;
    }
    if (!filled) for (unsigned i = 0; i < n; ++i) h[4 + 2 * i] = h[5 + 2 * i] = 0;
    U32(CURSOR) = (uint32_t)(uintptr_t)(h + 4 + 2 * n);
    return 0;
}

int braids_play_increment(uint32_t *increment, unsigned track)
{
    if (track >= 8u || !(owned >> track & 1u)) return 0;
    uint32_t state = U32(RS_PTR);
    if (state >= 0x80000000u && state < 0x80010000u) U32(state + 4u) = 0;
    *increment = 0x04000000u;
    return 1;
}
static void braids_leave(unsigned track)
{
    if (track < 8u) owned &= (uint8_t)~(1u << track), ready &= (uint8_t)~(1u << track), played &= (uint8_t)~(1u << track);
}

static void word(char *out, const char *text) { while ((*out++ = *text++)) {} }
static void signed_text(char *out, int v)
{
    int d = v - 64;
    if (d < 0) *out++ = '-', d = -d;
    else if (d > 0) *out++ = '+';
    if (d >= 10) *out++ = (char)('0' + d / 10);
    *out++ = (char)('0' + d % 10);
    *out = 0;
}
static void ptch_text(char *out, int v)
{
    static const char names[12][3] = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"};
    const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(LANE + 72u * (U8(0x100b14ccu) & 7u) + 0x20u);
    if (v < 4) v = 4;
    if (v > 124) v = 124;
    const unsigned note = (unsigned)(60 + 12 * ((int)(setup[0] & 3u) - 2) + (v - 4 + 2) / 5 - 12);
    word(out, names[note % 12u]);
    while (*out) ++out;
    out[0] = (char)('0' + note / 12u - 1u), out[1] = 0;
}
static void model_text(char *out, int v)
{
    static const char names[MODELS][5] = {
        "CSAW", "MORF", "SWSQ", "FOLD", "BUZZ", "SQSB", "SWSB", "SQSY", "SWSY", "SAW3", "SQR3", "TRI3", "SIN3", "RING",
        "SWRM", "COMB", "TOY", "ZLPF", "ZPKF", "ZBPF", "ZHPF", "VOSM", "VOWL", "VFOF", "HARM", "FM", "FBFM", "WTFM",
        "PLUK", "BOWD", "BLOW", "FLUT", "BELL", "DRUM", "KICK", "CYMB", "SNAR", "WTBL", "WMAP", "WLIN", "WTX4", "NOIS",
        "TWNQ", "CLKN", "CLOU", "PRTC", "QPSK"};
    word(out, names[v < 0 ? 0 : v >= (int)MODELS ? (int)MODELS - 1 : v]);
}
static void oct_text(char *out, int v) { word(out, v <= 0 ? "-2" : v == 1 ? "-1" : v == 2 ? "0" : "+1"); }
static void edst_text(char *out, int v) { word(out, v <= 0 ? "TIMB" : "COLR"); }
static void penv_text(char *out, int v) { word(out, v <= 0 ? "OFF" : v == 1 ? "LOW" : v == 2 ? "MID" : "HIGH"); }
static void blank_text(char *out, int v) { (void)v; *out = 0; }
#define KNOBS 12u
static const struct { uint8_t start, count; char name[6]; void (*text)(char *, int); } knobs[KNOBS] = {
    {64, 121, "PTCH", ptch_text}, {0, MODELS, "MODL", model_text}, {64, 128, "TIMB", 0}, {64, 128, "COLR", 0},
    {64, 128, "ENV", signed_text}, {60, 128, "", blank_text},
    {2, 4, "OCT", oct_text}, {0, 2, "EDST", edst_text}, {0, 1, "", blank_text}, {0, 1, "", blank_text},
    {0, 4, "PENV", penv_text}, {64, 128, "FINE", signed_text}};
static const uint8_t defaults[12] = {64, 0, 64, 64, 64, 60, 2, 0, 0, 0, 0, 64};
#include "func_giro.h"
static int ptch_step(int slot, int detents, int value)
{
    if (!detents) return value;
    int st = (value - 4 + 2) / 5;
    st += detents * (FG_KEY(FG_FUNC) ? 12 : FG_KEY(56u + (unsigned)slot % 6u) ? 7 : 1);
    st = st < 0 ? 0 : st > 24 ? 24 : st;
    return 4 + 5 * st;
}
static int full_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, -1, 0); }
static int bipo_step(int s, int d, int v) { return fg_step(s, d, v, 0, 127, 64, 0); }
static uint8_t page[MODWERK_PAGE_BYTES] __attribute__((aligned(4)));
static uint32_t page_built;
#define BUILT 0x42524432u
static uint32_t braids_page_any(void)
{
    if (page_built != BUILT) {
        static const char title[5] = "BRDS", kind[13] = "BRAIDS";
        for (unsigned i = 0; i < sizeof page; ++i) page[i] = U8(0x400d3176u + i);
        for (unsigned i = 0; i < 5; ++i) page[0x3c + i] = (uint8_t)title[i];
        for (unsigned i = 0; i < 13; ++i) page[0x41 + i] = (uint8_t)kind[i];
        for (unsigned k = 0; k < KNOBS; ++k)
            modwerk_page_control(page, k, knobs[k].name, knobs[k].start, knobs[k].count, knobs[k].text);
        modwerk_page_put32(page, 0xa2u, 4u);

        modwerk_page_put32(page, 0x162u + 4u * 0u, (uint32_t)(uintptr_t)ptch_step);
        modwerk_page_put32(page, 0x162u + 4u * 2u, (uint32_t)(uintptr_t)full_step);
        modwerk_page_put32(page, 0x162u + 4u * 3u, (uint32_t)(uintptr_t)full_step);
        modwerk_page_put32(page, 0x162u + 4u * 4u, (uint32_t)(uintptr_t)bipo_step);
        modwerk_page_put32(page, 0x162u + 4u * 11u, (uint32_t)(uintptr_t)bipo_step);

        page[0x1c2] = 0x00; page[0x1c3] = 0x00; page[0x1c4] = 0x15; page[0x1c5] = 0x00;
        page[0x1c6] = 0x55; page[0x1c7] = 0x01;       page[0x1c8] = 0x11; page[0x1c9] = 0x11;
        page_built = BUILT;
    }
    return (uint32_t)(uintptr_t)(page + 0x38);
}
static uint32_t braids_page(const volatile uint8_t *slot) { (void)slot; return braids_page_any(); }
static uint32_t braids_setup_page(uint32_t stock) { (void)stock; return braids_page_any(); }
static unsigned braids_setup_knob(unsigned index, int delta) { (void)delta; return index == 2u || index == 3u; }

#define BANK 0x46c82456u
#define PART_OFF 0x8ed80u
#define PART_STRIDE 6322u
#define PART_IDX 0x100b14cfu
#define SIG 60u
#define TRACK_NOW 0x100b14ccu
#define SRAM_PART 0x100a4eceu
#define LIST 0x460e5e38u
#define LIST_HANDLERS 0x460e5e28u
#define LIST_LABELS 0x460e5e2cu
#define LIST_WINDOW 0x460e5e30u
#define LIST_TOP 0x460e5e38u
#define LIST_ROW 0x460e5e40u
#define DSP_WORDS 0x80000a50u
#define ROWS 6u

static const char *const list_labels[MODELS] = {
    "01 CSAW CS SAW", "02 MORF MORPH", "03 SWSQ SAW-SQR", "04 FOLD WAVEFOLD", "05 BUZZ BUZZ", "06 SQSB SQR+SUB",
    "07 SWSB SAW+SUB", "08 SQSY SQR SYNC", "09 SWSY SAW SYNC", "10 SAW3 3 SAWS", "11 SQR3 3 SQUARES",
    "12 TRI3 3 TRIS", "13 SIN3 3 SINES", "14 RING RING MOD", "15 SWRM SAW SWARM", "16 COMB SAW COMB", "17 TOY TOY",
    "18 ZLPF DIGI LP", "19 ZPKF DIGI PEAK", "20 ZBPF DIGI BP", "21 ZHPF DIGI HP", "22 VOSM VOSIM",
    "23 VOWL VOWEL", "24 VFOF VOWEL FOF", "25 HARM HARMONICS", "26 FM 2-OP FM", "27 FBFM FEEDBK FM",
    "28 WTFM CHAOS FM", "29 PLUK PLUCKED", "30 BOWD BOWED", "31 BLOW BLOWN", "32 FLUT FLUTE", "33 BELL BELL",
    "34 DRUM DRUM", "35 KICK KICK", "36 CYMB CYMBAL", "37 SNAR SNARE", "38 WTBL WAVETABLE", "39 WMAP WAVE MAP",
    "40 WLIN WAVE LINE", "41 WTX4 WAVE X4", "42 NOIS NOISE", "43 TWNQ TWIN PEAK", "44 CLKN CLOCK NOIS",
    "45 CLOU CLOUD", "46 PRTC PARTICLES", "47 QPSK DIGI MOD"};
static void (*list_handlers[MODELS])(void) BR_DATA = {0};
static uint32_t list_bank;
static unsigned list_part, list_track;

static void call0(uint32_t f) { ((void (*)(void))(uintptr_t)f)(); }
static uint8_t *part_base(void)
{
    return (uint8_t *)(uintptr_t)(U32(BANK) + PART_OFF + (U8(PART_IDX) & 3u) * PART_STRIDE);
}
static void braids_pick(void)
{
    const unsigned model = U32(LIST_ROW);
    if (model >= MODELS || U32(BANK) != list_bank || (U8(PART_IDX) & 3u) != list_part || U8(TRACK_NOW) != list_track)
        return;
    uint8_t *part = part_base();
    volatile uint8_t *mirror = (volatile uint8_t *)(uintptr_t)(SRAM_PART + PART_STRIDE * list_part);
    const unsigned t = list_track, at = 0x31u + 30u * t;
    if (part[SIG + 30u * t] != 'B' || part[SIG + 30u * t + 1u] != 'R') return;
    part[at] = mirror[at] = (uint8_t)model;
    U8(LANE + 72u * t + 1u) = (uint8_t)model;
    *(volatile uint16_t *)(uintptr_t)(DSP_WORDS + 64u * t + 2u) = (uint16_t)(model << 8);
    U8(list_bank + 0x95048u) |= (uint8_t)(1u << list_part);
    U8(0x100b145eu) |= (uint8_t)(1u << list_part);
    U32(list_bank + 0x9b332u) = 1;
    U32(0x100f8598u) = 1;
    call0(0x40027e00u);
    ((void (*)(int))(uintptr_t)0x4004d948u)(-1);
}
unsigned braids_list_rows(void)
{
    uint32_t window = U32(LIST_WINDOW);
    if (!window || U32(LIST_LABELS) != (uint32_t)(uintptr_t)list_labels) return 0;
    void *surface = (void *)(uintptr_t)(window + 0x24);
    ((void (*)(void *))(uintptr_t)0x4003567cu)(surface);
    int height = (int)U32(window + 0x28);
    unsigned top = U32(LIST_TOP);
    if (top > MODELS - ROWS) top = MODELS - ROWS;
    for (unsigned row = 0; row < ROWS; ++row) {
        int y = height - 23 - 7 * (int)row;
        ((void (*)(uint32_t, void *, int, int, int, const char *))(uintptr_t)0x40012bd8u)
            (0x400ba876u, surface, 5, y, -1, list_labels[top + row]);
        if (top + row == U32(LIST_ROW))
            ((void (*)(void *, int, int, int, int, int))(uintptr_t)0x40012254u)
                (surface, 3, y - 1, (int)U32(window + 0x24) - 5, y + 5, -1);
    }
    U32(0x46c7c72cu) = 1;
    return 1;
}
static void braids_list_open(void)
{
    if (U32(LIST_WINDOW) || U8(TRACK_NOW) >= 8u) return;
    list_bank = U32(BANK), list_part = U8(PART_IDX) & 3u, list_track = U8(TRACK_NOW);
    uint8_t *part = part_base();
    if (part[SIG + 30u * list_track] != 'B' || part[SIG + 30u * list_track + 1u] != 'R') return;
    unsigned model = part[0x31u + 30u * list_track];
    if (model >= MODELS) model = 0;
    for (unsigned i = 0; i < MODELS; ++i) list_handlers[i] = braids_pick;
    ((void (*)(uint32_t, unsigned, unsigned))(uintptr_t)0x4007ec60u)(LIST, ROWS, MODELS);
    ((void (*)(uint32_t, unsigned))(uintptr_t)0x4007edb0u)(LIST, model);
    U32(LIST_HANDLERS) = (uint32_t)(uintptr_t)list_handlers;
    U32(LIST_LABELS) = (uint32_t)(uintptr_t)list_labels;
    U32(0x460e5e34u) = 0;
    uint32_t window = ((uint32_t (*)(int, int, int, int, int, uint32_t))(uintptr_t)0x4005829cu)(110, 64, -1, 0, 1, 0x4006d754u);
    U32(LIST_WINDOW) = window;
    if (!window) return;
    ((void (*)(uint32_t, const char *, unsigned))(uintptr_t)0x400570b8u)(window, "\xab MACHINE:BRAIDS", 0);
    ((void (*)(uint32_t))(uintptr_t)0x40031494u)(0x400ce0c4u);
    braids_list_rows();
}

void braids_stock_pool_open(void);
__asm__(
    "        .text\n"
    "        .globl  braids_stock_pool_open\n"
    "braids_stock_pool_open:\n"
    "        move.l  %a2,-(%sp)\n"
    "        tst.l   0x460e70e0\n"
    "        jmp     (0x400791ec).l\n");
static void braids_list_left(unsigned key, unsigned edge)
{
    (void)key, (void)edge;
    if (!U32(LIST_WINDOW) || U32(LIST_LABELS) != (uint32_t)(uintptr_t)list_labels) return;
    call0(0x4006d754u);
    braids_stock_pool_open();
    call0(0x4007893cu);
}
void braids_list_draw(void);
__asm__(
    "        .text\n"
    "        .globl  braids_list_draw\n"
    "braids_list_draw:\n"
    "        lea     -16(%sp),%sp\n"
    "        movem.l %d0-%d1/%a0-%a1,(%sp)\n"
    "        jsr     braids_list_rows\n"
    "        tst.l   %d0\n"
    "        beq.s   1f\n"
    "        movem.l (%sp),%d0-%d1/%a0-%a1\n"
    "        lea     16(%sp),%sp\n"
    "        rts\n"
    "1:      movem.l (%sp),%d0-%d1/%a0-%a1\n"
    "        lea     16(%sp),%sp\n"
    "        lea     -24(%sp),%sp\n"
    "        movem.l %d2-%d3/%a2-%a5,(%sp)\n"
    "        jmp     (0x4006d78c).l\n");

const struct modwerk_machine_setup braids_machine = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'B', 'R'}, .sig_lo = 1, .sig_hi = 1, .label = "BRAIDS",
    .flags = MODWERK_MACHINE_POOL | MODWERK_MACHINE_SETUP_PAGE | MODWERK_MACHINE_SETUP_ALL,
    .defaults = defaults, .track_page = braids_page, .render = braids_render, .leave = braids_leave,
    .pool_open = braids_list_open, .choice_left = braids_list_left, .list_draw = braids_list_draw,

    .reserved = {16},
}, .page = braids_setup_page, .knob = braids_setup_knob};
