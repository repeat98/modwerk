/* SPDX-License-Identifier: MIT
 * Standalone MIDI half of VECTOR 0.3.0 (#1339). All callbacks run on the UI
 * task. The base owns MIDI NOTE SETUP, input routing and ARP reset. */
#include "modwerk_events.h"
#include "phrase.h"

#ifndef MW_HOST
#define AT(a) ((volatile uint8_t *)(uintptr_t)(a))
#define U8(a) (*AT(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#define CALL(type, a) ((type)(uintptr_t)(a))
#endif

#define BANK_PTR 0x46c82456u
#define PART_IDX 0x100b14cfu
#define TRACK_IDX 0x100b14ccu
#define PATTERN_IDX 0x100b14d0u
#define PART_OFF 0x8ed80u
#define PART_STRIDE 0x18b2u
#define PATTERN_STRIDE 0x8ed8u
#define SRAM_PART 0x100a4eceu
#define SRAM_PATTERNS 0x1001614eu
#define MOTIF_NO_LOCK 255u
#define MIDI_TRACKS 0x48d0u
#define MIDI_TRACK_BYTES 0x8b0u
#define MIDI_LOCKS 0x30u
#define MIDI_TIMING 0x830u           /* the trig word, high byte first, two bytes a step */
#define MIDI_PAGE1(t) (0x3e2u + 32u * (t)) /* the NOTE page's values: NOTE, VEL, LEN, NOT2-4 */
#define MIDI_NOTES(t) (0x1832u + 16u * (t))
#define MIDI_MARK 12u                /* a thirteenth byte: 'V' once MOTIF wrote its controls there */
#define MIDI_NOTE_FORMAT (0x400d3e3eu + 0xcau) /* the NOTE page descriptor's formatters: NOTE's, then VEL's, LEN's */


static int valid_track(unsigned t)
{
    uint32_t bank = U32(BANK_PTR);
    return bank >= 0x40000000u && bank < 0x47f00000u && t < 8u && U8(PART_IDX) < 4u;
}
static volatile uint8_t *current_part(void)
{
    return AT(U32(BANK_PTR) + PART_OFF + U8(PART_IDX) * PART_STRIDE);
}
static void dirty_part(unsigned part) {
    U8(U32(BANK_PTR)+0x95048u)|=(uint8_t)(1u<<part);
    U8(0x100b145eu)|=(uint8_t)(1u<<part);
    U32(U32(BANK_PTR)+0x9b332u)=1; U32(0x100f8598u)=1;
    CALL(void (*)(void), 0x40027e00u)();
}

/* Keep the Part encoding and generator id of the original MIDI implementation. */
enum { C_TYPE, C_DENS, C_ROOT, C_SCAL, C_GATE, C_ACNT, C_SEED, C_SPAN, C_OFST, C_ROT, C_RPT, C_DIR, C_OCT, C_VEL, C_PROB, C_HUMN, C_PATH, C_VAR, C_NONE };
static const char *const midi_names[C_NONE + 1] = {"TYPE", "DENS", "ROOT", "SCAL", "GATE", "ACNT", "SEED", "SPAN", "OFST", "ROT",
                                           "RPT", "DIR", "OCT", "VEL", "PROB", "HUMN", "PATH", "VAR", ""};
static const uint8_t midi_max[C_NONE] = {COUNT(type_names) - 1, 16, 11, COUNT(scales) - 1, 126, 127, 127, 12, 24, 63, 64, 1, 9, 127, 21, 23, COUNT(path_names) - 1, 127};
static const uint8_t midi_byte[C_NONE] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 0, 13, 14, 4, 15};
/* SRC; AMP; FUNC+AMP. */
static const uint8_t midi_layout[3][6] = {
    {C_TYPE, C_DENS, C_ROOT, C_SCAL, C_OCT, C_SEED},
    {C_VEL, C_ACNT, C_GATE, C_SPAN, C_OFST, C_RPT},
    {C_ROT, C_DIR, C_PROB, C_HUMN, C_PATH, C_VAR},
};

static unsigned midi_value(unsigned t, unsigned k) { return (uint8_t)((int8_t)current_part()[MIDI_NOTES(t) + k] + 64); }
/* A byte of the current Part and its battery-backed copy. */
static void midi_part(unsigned at, uint8_t v)
{
    current_part()[at] = v;
    U8(SRAM_PART + (U8(PART_IDX) & 3u) * PART_STRIDE + at) = v;
}
static void midi_put(unsigned t, unsigned k, unsigned v) { midi_part(MIDI_NOTES(t) + k, (uint8_t)(v - 64u)); }
/* A NOTE page value, and its live copy while the track plays this bank and Part (as the base's arp reset). */
static void midi_page1(unsigned t, unsigned k, unsigned v)
{
    midi_part(MIDI_PAGE1(t) + k, (uint8_t)v);
    if (U8(0x8000666eu + t) == U8(0x80000002u) && U8(0x80006676u + t) == U8(0x80000003u))
        U8(0x46c76dc0u + 0x44u * t + k) = (uint8_t)v;
}
static unsigned midi_control(unsigned t, unsigned c)
{
    const volatile uint8_t *page1 = current_part() + MIDI_PAGE1(t);
    unsigned v;
    if (c >= C_NONE) return 0;
    if (c == C_OCT) v = page1[0] / 12u;
    else if (c == C_VEL) v = page1[1];
    else if (c == C_GATE) v = page1[2];
    else if (midi_value(t, MIDI_MARK) != 'V') {
        static const uint8_t first[C_NONE] = {[C_TYPE] = ACID, [C_DENS] = 9, [C_SCAL] = 1, [C_ACNT] = 64,
                                               [C_SPAN] = 12, [C_OFST] = 12};
        return c == C_SEED ? t + 1u : first[c];
    } else if ((c == C_PATH || c == C_VAR) && midi_value(t, 4) == 64u) {
        /* VECTOR 0.3.0 left both spare arp bytes at stock zero. */
        return 0;
    } else v = midi_value(t, midi_byte[c]);
    return v > midi_max[c] ? midi_max[c] : v;
}
/* OCT and ROOT both set NOTE: the root in that octave. The first control kept writes every default and the mark. */
static void midi_set_control(unsigned t, unsigned c, unsigned v)
{
    if (c == C_OCT || c == C_ROOT)
        midi_page1(t, 0, 12u * (c == C_OCT ? v : midi_control(t, C_OCT)) + (c == C_ROOT ? v : midi_control(t, C_ROOT)));
    if (c == C_VEL) { midi_page1(t, 1, v); return; }
    if (c == C_GATE) { midi_page1(t, 2, v); return; }
    if (c == C_OCT) return;
    if (midi_value(t, MIDI_MARK) != 'V') {
        for (unsigned k = 0; k < C_NONE; ++k)
            if (k != C_GATE && k != C_OCT && k != C_VEL) midi_put(t, midi_byte[k], midi_control(t, k));
        midi_put(t, MIDI_MARK, 'V');
    }
    if ((c == C_PATH || c == C_VAR) && midi_value(t, 4) == 64u) {
        midi_put(t, 4, 0);
        midi_put(t, 15, 0);
    }
    midi_put(t, midi_byte[c], v);
}
static unsigned midi_bit(const uint8_t *r, unsigned mask, unsigned step) { return (r[mask * 8u + 7u - step / 8u] >> (step % 8u)) & 1u; }
static void midi_setbit(uint8_t *r, unsigned mask, unsigned step, unsigned on)
{
    uint8_t *byte = r + mask * 8u + 7u - step / 8u, b = (uint8_t)(1u << (step % 8u));
    *byte = on ? (uint8_t)(*byte | b) : (uint8_t)(*byte & (uint8_t)~b);
}
/* No trigs, trigless trigs or locks: a phrase may be written without replacing anything. Swing (mask 3) is a default. */
static int midi_empty(const volatile uint8_t *r)
{
    for (unsigned i = 0; i < 24; ++i) if (r[i]) return 0;
    for (unsigned i = 32; i < 40; ++i) if (r[i]) return 0;
    for (unsigned i = 0; i < MOTIF_STEPS * 32u; ++i) if (r[MIDI_LOCKS + i] != MOTIF_NO_LOCK) return 0;
    return 1;
}
/* A byte of the track record and its battery-backed copy, stored only when it changes. */
static void midi_set(volatile uint8_t *r, volatile uint8_t *mirror, unsigned at, uint8_t v)
{
    if (r[at] != v) { r[at] = v; mirror[at] = v; }
}
/* A note's trig word from PROB and HUMN: off the beat (a step not a multiple of 4) it gets the condition PROB names,
 * 99% (1) down to 1% (21) of stock's list; HUMN moves every note by up to that many micro-timing units either way.
 * From the seed and the step, so turning another control keeps them where they were. */
static unsigned midi_word(unsigned step, uint32_t seed, unsigned prob, unsigned humn)
{
    uint32_t h = (seed + 1u) * 0x9e3779b9u ^ (step + 1u) * 0x85ebca6bu;
    h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12;
    int micro = humn ? (int)(h % (2u * humn + 1u)) - (int)humn : 0;
    unsigned condition = prob && step % 4u ? 30u - prob : 0u;
    return ((unsigned)micro & 0x3fu) << 7 | condition;
}
/* In place, as stock's own editors store: module code and data run uncached, so a whole-record copy in and out cost
 * about 0.8 ms of a 1.3 ms knob turn on the owner's MKII (21 October 2026); this touches the five masks, three locks
 * a step and the trig words of the steps that change. NOTE locks from the phrase's semitones over `octave`, VEL from
 * its volumes, LEN from its holds. Other locks and swing stay; old and new notes lose stale trigless marks, and their
 * trig words are rewritten (none on a removed note). `locked` gets whether each step keeps any lock (the lock index). */
static void midi_write(volatile uint8_t *r, volatile uint8_t *mirror, const MotifPhrase *phrase, unsigned octave,
                       uint32_t seed, unsigned prob, unsigned humn, uint8_t locked[MOTIF_STEPS])
{
    uint8_t masks[40];
    for (unsigned k = 0; k < 40; ++k) masks[k] = r[k];
    for (unsigned i = 0; i < phrase->length; ++i) {
        const MotifStep *s = &phrase->steps[i];
        unsigned at = MIDI_LOCKS + 32u * i, old = midi_bit(masks, 0, i);
        int note = (int)octave + s->pitch;
        /* Fold the lowest octave up to preserve scale membership. */
        if (note < 0) note += 12;
        midi_set(r, mirror, at, s->active ? (uint8_t)note : MOTIF_NO_LOCK);
        midi_set(r, mirror, at + 1u, s->active ? s->volume : MOTIF_NO_LOCK);
        midi_set(r, mirror, at + 2u, s->active ? s->hold : MOTIF_NO_LOCK);
        midi_setbit(masks, 0, i, s->active);
        if (old || s->active) {
            unsigned word = s->active ? midi_word(i, seed, prob, humn) : 0u;
            midi_set(r, mirror, MIDI_TIMING + 2u * i, (uint8_t)(word >> 8));
            midi_set(r, mirror, MIDI_TIMING + 2u * i + 1u, (uint8_t)word);
            midi_setbit(masks, 1, i, 0); midi_setbit(masks, 4, i, 0);
        }
        unsigned any = s->active;
        for (unsigned k = 3; !any && k < 32; ++k) any = r[at + k] != MOTIF_NO_LOCK;
        locked[i] = (uint8_t)any;
        midi_setbit(masks, 2, i, !s->active && any);
    }
    for (unsigned k = 0; k < 40; ++k) midi_set(r, mirror, k, masks[k]);
}
#include "protect.h"

/* Stage the edit until the pattern and phrase have been validated. A short
 * track keeps the steps beyond its end, including their lock index bits. */
static int midi_generate(unsigned t, unsigned edit, unsigned value, int confirming)
{
    pending.active = 0;
    unsigned pattern = U8(PATTERN_IDX);
    if (!valid_track(t) || pattern >= 16u) return 0;
    uint32_t bank = U32(BANK_PTR), base = pattern * PATTERN_STRIDE;
    uint32_t off = base + MIDI_TRACKS + t * MIDI_TRACK_BYTES;
    volatile uint8_t *r = AT(bank + off);
    if (edit == C_NONE && !midi_empty(r)) return 0;
    const volatile uint8_t *pat = AT(bank + base);
    unsigned length = pat[0x8e55u] ? r[0x28u] : pat[0x8e53u];
    if (!length || length > MOTIF_STEPS) return 0;
    uint8_t v[C_NONE];
    for (unsigned c = 0; c < C_NONE; ++c) v[c] = (uint8_t)midi_control(t, c);
    if (edit < C_NONE && !propose(t, length, edit, value, v, confirming)) return 0;
    if (edit < C_NONE) v[edit] = (uint8_t)value;
    MotifParams params = {v[C_TYPE], v[C_DENS], v[C_ROOT], v[C_SCAL], v[C_GATE], v[C_ACNT],
                           v[C_SPAN], v[C_OFST], v[C_ROT], v[C_RPT], v[C_DIR], v[C_PATH], v[C_VAR]};
    static MotifPhrase phrase;
    if (!motif_generate(&phrase, &params, length, v[C_VEL], v[C_SEED])) return 0;
    uint8_t locked[MOTIF_STEPS];
    midi_write(r, AT(SRAM_PATTERNS + off), &phrase, 12u * v[C_OCT], v[C_SEED], v[C_PROB], v[C_HUMN], locked);
    if (midi_value(t, MIDI_MARK) != 'V') {
        midi_set_control(t, C_SEED, v[C_SEED]);
        midi_page1(t, 0, 12u * v[C_OCT] + v[C_ROOT]);
        for (unsigned k = 3; k < 6; ++k) midi_page1(t, k, 64);
    }
    if (edit < C_NONE) midi_set_control(t, edit, value);
    remember(&written[t], bank + off, length);
    dirty_part(U8(PART_IDX));
    /* Only our MIDI track's bit changes. A full stock rescan would visit 16 tracks. */
    for (unsigned i = 0; i < length; ++i)
        U8(0x46c7d2e4u + i) = (uint8_t)((U8(0x46c7d2e4u + i) & ~(1u << t)) | locked[i] << t);
    CALL(void (*)(unsigned), 0x4009da20u)(t + 8u);
    return 1;
}

static void put32(uint8_t *p,uint32_t value) {
    p[0]=(uint8_t)(value>>24); p[1]=(uint8_t)(value>>16);
    p[2]=(uint8_t)(value>>8); p[3]=(uint8_t)value;
}
static void label(uint8_t *out,const char *text) {
    unsigned i=0; for(;i<5 && text[i];++i) out[i]=(uint8_t)text[i];
    for(;i<6;++i) out[i]=0;
}
static uint8_t src_page[0x192] __attribute__((aligned(4)));
static uint32_t midi_page_built = 0;
static unsigned midi_view;
static void midi_format_value(char *out, unsigned c, unsigned v)
{
    typedef void (*Format)(char *, int);
    unsigned t = U8(TRACK_IDX);
    if (!valid_track(t)) { out[0] = 0; return; }
    if (c == C_GATE) { CALL(Format, U32(MIDI_NOTE_FORMAT + 8u))(out, (int)v); return; }
    if (c == C_OCT) { CALL(Format, U32(MIDI_NOTE_FORMAT))(out, (int)(12u * v + midi_control(t, C_ROOT))); return; }
    static const char *const roots[] = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"};
    const char *name = c == C_ROOT ? roots[v % 12] : c == C_SCAL ? scale_names[v] :
                       c == C_TYPE ? type_names[v] : c == C_PATH ? path_names[v] : c == C_DIR ? (v ? "REV" : "FWD") :
                       (c == C_RPT || c == C_PROB) && !v ? "OFF" : c == C_NONE ? "" :
                       c == C_PROB ? *(const char *const *)(uintptr_t)(0x400b2588u + 4u * (30u - v)) : 0;
    unsigned i = 0;
    if (name) { do out[i] = name[i]; while (name[i++]); return; }
    if (c == C_OFST) { int s = (int)v - 12; if (s < 0) { out[i++] = '-'; v = (unsigned)-s; } else v = (unsigned)s; }
    if (v >= 100) out[i++] = (char)('0' + v / 100);
    if (v >= 10) out[i++] = (char)('0' + v / 10 % 10);
    out[i++] = (char)('0' + v % 10); out[i] = 0;
}
static void midi_format(char *out, unsigned c)
{
    unsigned t = U8(TRACK_IDX);
    if (!valid_track(t)) { out[0] = 0; return; }
    midi_format_value(out, c, midi_control(t, c));
}
#define MIDI_FORMATTER(n) static void midi_format_##n(char *out, int value) { (void)value; midi_format(out, midi_layout[midi_view][n]); }
MIDI_FORMATTER(0) MIDI_FORMATTER(1) MIDI_FORMATTER(2) MIDI_FORMATTER(3) MIDI_FORMATTER(4) MIDI_FORMATTER(5)
static unsigned midi_view_of(unsigned page, unsigned second) { return page == 0u ? 0u : 1u + (second & 1u); }
static uint32_t motif_page(uint32_t stock, unsigned page, unsigned second)
{
    unsigned view = midi_view_of(page, second);
    midi_view = view;
    if (midi_page_built != stock + view + 1u) {
        static void (*const formats[6])(char *, int) = {midi_format_0, midi_format_1, midi_format_2, midi_format_3,
                                                        midi_format_4, midi_format_5};
        static const char titles[3][13] = {"MOTIF SRC", "MOTIF AMP 1", "MOTIF AMP 2"};
        const volatile uint8_t *source = AT(stock);
        uint8_t *d = src_page;
        for (unsigned i = 0; i < sizeof src_page; ++i) d[i] = source[i];
        label(d + 4, "MTF");
        for (unsigned i = 0; i < 13; ++i) d[9 + i] = (uint8_t)titles[view][i];
        for (unsigned i = 0; i < 6; ++i) {
            label(d + 0x16 + 6 * i, midi_names[midi_layout[view][i]]);
            put32(d + 0xca + 4 * i, (uint32_t)(uintptr_t)formats[i]);
            put32(d + 0xfa + 4 * i, 0x400467a4u); /* stock's value-text cell, as the NOTE page's */
        }
        put32(d + 0x18a, 0x00005555u);
        put32(d + 0x18e, 0x55555555u);
        midi_page_built = stock + view + 1u;
    }
    return (uint32_t)(uintptr_t)src_page;
}
static void motif_knob(unsigned page, unsigned index, int delta, unsigned second)
{
    unsigned t = U8(TRACK_IDX), c = index < 6u ? midi_layout[midi_view_of(page, second)][index] : C_NONE;
    if (c >= C_NONE || !valid_track(t)) return;
    unsigned old = midi_control(t, c);
    if (pending.active && !same_page(t)) pending.active = 0;
    int adjusting = pending.active && pending.edit == c;
    int value = (int)(adjusting ? pending.value : old) + delta;
    if (value < 0) value = 0;
    if (value > midi_max[c]) value = midi_max[c];
    if ((unsigned)value == old) {
        if (adjusting) pending.active = 0;
        return;
    }
    (void)midi_generate(t, c, (unsigned)value, 0);
}
static void motif_yes(unsigned page)
{
    unsigned t = U8(TRACK_IDX);
    if (!valid_track(t)) { pending.active = 0; return; }
    int ok;
    if (pending.active) {
        if (page != pending.page || !same_page(t)) { pending.active = 0; return; }
        if (!pending.shown) return;
        ok = midi_generate(t, pending.edit, pending.value, 1);
    } else {
        ok = midi_generate(t, C_SEED, (midi_control(t, C_SEED) + 1u) & 127u, 0);
        if (pending.active) return;
    }
    CALL(void (*)(const char *, unsigned), 0x4005a2b8u)(
        ok ? "MOTIF GENERATED" : "NO CHANGE", 32);
}
/* Defer NOTE and NOT2–4 as well as the first phrase on populated tracks. */
static void motif_assign(unsigned t, unsigned on)
{
    pending.active = 0;
    if (t >= 8) return;
    written[t].address = 0;
    if (on) (void)midi_generate(t, C_NONE, 0, 0);
}
const struct modwerk_midi_generator motif = {
    MODWERK_MIDI_GENERATOR_ABI, "MOTIF", 'V', 1u, motif_assign, motif_page, motif_knob, motif_yes, 0,
};

#include "view.h"

/* Use the small native face on the live surface as documented by Grain.
 * The old values remain in the six cells until YES. */
static void question(uint8_t *frame, unsigned t)
{
    for (unsigned x = 60; x < 119; ++x) {
        uint8_t *column = frame + 8*x;
        column[5] = column[4] = column[3] = 0;
        column[2] &= 0xfcu;
    }
#ifndef MW_HOST
    uint32_t surface[7];
    for (unsigned i = 0; i < 7; ++i) surface[i] = U32(0x400bf10au + 4*i);
    surface[3] = (uint32_t)(uintptr_t)frame;
    char line[24];
    line[0] = 'T'; line[1] = (char)('1' + t); line[2] = ' ';
    unsigned n = 3;
    const char *name = midi_names[pending.edit];
    while (*name) line[n++] = *name++;
    line[n++] = ' ';
    midi_format_value(line + n, pending.edit, pending.value);
    const char *text[] = {"REPLACE NOTES?", line, "YES  /  NO"};
    for (int i = 0; i < 3; ++i) {
        int width = CALL(int (*)(uint32_t, int, const char *), 0x40012f30u)(0x400ba876u, -1, text[i]);
        CALL(void (*)(uint32_t, void *, int, int, int, const char *), 0x40012bd8u)
            (0x400ba876u, surface, 60 + (59-width)/2, 41 - 8*i, -1, text[i]);
    }
#else
    (void)t;
#endif
    pending.shown = 1;
}

/* A shared generator owns only its selected tracks. Arp Key Locks
 * identified the playing step separately from the step being prepared. */
void motif_draw(uint8_t *frame)
{
    if (pending.active) {
        pending.shown = 0;
        if (!U32(0x80000012u) || !same_page(U8(TRACK_IDX))) pending.active = 0;
    }
    if (!U32(0x80000012u)) return;
    unsigned page = U32(0x460d1684u);
    if ((page != 0 && page != 2) || U32(0x400bc6c0u) || U32(0x460d175cu) ||
        U32(0x460e5e30u) || U32(0x460d173au) || U32(0x460d1694u) ||
        U8(0x460d174au) || U8(0x460d174bu) || (U8(0x46100b1bu) & 6u)) return;
    unsigned t = U8(TRACK_IDX), pattern = U8(PATTERN_IDX);
    if (!valid_track(t) || pattern >= 16) return;
    const volatile uint8_t *part = current_part();
    if (part[0x1822u + 2*t] != 'M' || part[0x1823u + 2*t] != 'V') return;
    const volatile uint8_t *pat = AT(U32(BANK_PTR) + PATTERN_STRIDE * pattern);
    const volatile uint8_t *r = pat + MIDI_TRACKS + MIDI_TRACK_BYTES * t;
    unsigned length = pat[0x8e55u] ? r[0x28u] : pat[0x8e53u];
    unsigned play = U32(0x800065b8u) == 1 ? U8(0x800064e8u + t) : MOTIF_STEPS;
    /* Like Arp Key Locks, use the displayed grid page. The held-trig
     * offset at 0x460d174c returns to zero when the key is released. */
    unsigned first = 16u * (U32(0x460d1e04u) & 3u);
    int ask = pending.active && length == pending.before.length && motif_panel(frame);
    motif_roll(frame, r, part + MIDI_PAGE1(t), length, play, first);
    if (ask) question(frame, t);
}
