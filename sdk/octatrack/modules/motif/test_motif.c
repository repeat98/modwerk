/* SPDX-License-Identifier: MIT
 * Only the RAM and callbacks reached by the MIDI generator. */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MW_HOST
static uint8_t bank[0x9b340], battery[0x9b340], general[256], live[8*0x44],
               fast[0x6700], locks[64], descriptor[0x192];
static uint32_t bank_addr = 0x40100000u, dirty, saved_dirty;
static uint32_t midi_mode, param_page, grid_page, held_offset, playing, closed, redraw;
static uint8_t held[2], scenes[1];
static unsigned publishes, track, notices;
static uint8_t *host_at(uint32_t a)
{
#define REGION(base, buf) if (a - (base) < sizeof(buf)) return (buf) + (a - (base))
    REGION(0x40100000u, bank);
    REGION(0x1001614eu, battery);
    REGION(0x100b1400u, general);
    REGION(0x46c76dc0u, live);
    REGION(0x80000000u, fast);
    REGION(0x46c7d2e4u, locks);
    REGION(0x400d3e3eu, descriptor);
    REGION(0x460d174au, held);
    REGION(0x46100b1bu, scenes);
    abort();
}
static uint32_t *word(uint32_t a)
{
    if (a == 0x46c82456u) return &bank_addr;
    if (a == 0x4019b332u) return &dirty;
    if (a == 0x100f8598u) return &saved_dirty;
    if (a == 0x80000012u) return &midi_mode;
    if (a == 0x460d1684u) return &param_page;
    if (a == 0x460d1e04u) return &grid_page;
    if (a == 0x460d174cu) return &held_offset;
    if (a == 0x800065b8u) return &playing;
    if (a == 0x46c7c72cu) return &redraw;
    if (a == 0x400bc6c0u || a == 0x460d175cu || a == 0x460e5e30u ||
        a == 0x460d173au || a == 0x460d1694u) return &closed;
    abort();
}
static void refresh(void) { assert(dirty && saved_dirty); }
static void publish(unsigned t) { assert(t == track + 8); ++publishes; }
static void message(const char *text, unsigned duration) { assert(text && duration); ++notices; }
#define AT(a) host_at(a)
#define U8(a) (*AT(a))
#define U32(a) (*word(a))
#define CALL(type,a) ((type)((a) == 0x40027e00u ? (void *)refresh : (a) == 0x4009da20u ? (void *)publish : (void *)message))
#include "midi.c"

/* On the MKII, PAGE survives key release but the held-trig offset clears.
 * One note per page, in a different column, exposes a stale page read. */
static void display_pages(void)
{
    uint8_t panel[1024] = {0}, frame[1024];
    for (unsigned x = 79; x <= 99; x += 20) memset(panel + 8*x + 1, 0x55, 7);
    bank_addr = 0x40100000u;
    memset(bank, 0, sizeof bank);
    U8(TRACK_IDX) = U8(PATTERN_IDX) = U8(PART_IDX) = 0;
    midi_mode = 1;
    bank[0x8e53] = 64;
    bank[PART_OFF + 0x1822] = 'M';
    bank[PART_OFF + 0x1823] = 'V';
    uint8_t *r = bank + MIDI_TRACKS;
    for (unsigned i = 0; i < 4; ++i) {
        midi_setbit(r, 0, 17*i, 1);
        r[MIDI_LOCKS + 32*17*i + 1] = 100;
    }
    for (grid_page = 0; grid_page < 4; ++grid_page) {
        held_offset = 16*grid_page;
        held[1] = 1;
        memcpy(frame, panel, sizeof panel);
        motif_draw(frame);
        assert(!memcmp(frame, panel, sizeof panel));
        held[1] = held_offset = 0;
        motif_draw(frame);
        for (unsigned i = 0; i < 4; ++i)
            assert(!!(frame[8*motif_column(i)+4] & 2) == (i == grid_page)); /* pitch at y=25 */
    }
    grid_page = 0;
    playing = 1;
    fast[0x64e8] = 51;
    memcpy(frame, panel, sizeof panel);
    motif_draw(frame);
    assert(frame[8*motif_column(3)+2] & 2); /* playhead at y=41 */
    assert(frame[8*motif_column(3)+4] & 2);
}

static void music(void)
{
    MotifParams v = {ACID, 9, 0, 1, 6, 64, 12, 12, 0, 0, 0, ROW, 0};
    MotifPhrase a = {0}, b = {0};
    for (unsigned len = 1; len <= 64; ++len) {
        for (unsigned path = 0; path < COUNT(path_names); ++path) {
            uint8_t order[64], seen[64] = {0};
            read_path(order, len, path, 123);
            for (unsigned i = 0; i < len; ++i) {
                assert(order[i] < len && !seen[order[i]]);
                seen[order[i]] = 1;
            }
        }
        for (unsigned type = 0; type < COUNT(type_names); ++type) {
            v.type = type;
            for (unsigned d = 0; d <= 16; ++d) {
                v.density = d;
                assert(motif_generate(&a, &v, len, 100, 1));
                unsigned notes = 0;
                for (unsigned i = 0; i < len; ++i) {
                    notes += a.steps[i].active;
                    if (d && type != EUCLID && b.steps[i].active)
                        assert(!memcmp(&a.steps[i], &b.steps[i], sizeof(MotifStep)));
                }
                assert(notes == (len * d + 8) / 16);
                b = a;
            }
        }
    }
    for (unsigned seed = 0; seed < 128; ++seed) {
        for (unsigned scale = 0; scale < COUNT(scales); ++scale) {
            v.scale = scale; v.type = seed % 16; v.root = seed % 12;
            v.offset = seed % 25; v.span = seed % 13; v.accent = seed;
            v.path = seed % COUNT(path_names); v.repeat = 7; v.variation = 0;
            assert(motif_generate(&a, &v, 64, 1, seed));
            v.variation = 127;
            assert(motif_generate(&b, &v, 64, 1, seed));
            assert(!memcmp(a.steps, b.steps, 7 * sizeof(MotifStep)));
            for (unsigned i = 0; i < 64; ++i) {
                assert(!memcmp(&a.steps[i], &a.steps[i % 7], sizeof(MotifStep)));
                int pitch = b.steps[i].pitch;
                assert(pitch >= -12 && pitch <= 12 && b.steps[i].active);
                assert((scales[scale] >> ((pitch + 24 - v.root) % 12)) & 1);
                assert(b.steps[i].volume == 1 && b.steps[i].hold <= v.gate);
            }
        }
    }
    v = (MotifParams){RISE, 16, 0, 2, 15, 64, 12, 12, 0, 8, 0, ROW, 0};
    assert(motif_generate(&a, &v, 32, 96, 7));
    v.path = SNAKE;
    assert(motif_generate(&b, &v, 32, 96, 7));
    assert(a.steps[7].pitch == b.steps[4].pitch && a.steps[4].pitch != b.steps[4].pitch);
    v.variation = 127;
    assert(motif_generate(&a, &v, 32, 96, 7));
    assert(memcmp(a.steps + 8, b.steps + 8, 8 * sizeof(MotifStep)));
    v.rotation = 5; v.direction = 1;
    assert(motif_generate(&b, &v, 32, 96, 7));
    for (unsigned i = 0; i < 32; ++i)
        assert(!memcmp(&b.steps[(i + 5) % 32], &a.steps[31 - i], sizeof(MotifStep)));
}

static void show_question(void)
{
    uint8_t panel[1024] = {0};
    for (unsigned x = 79; x <= 99; x += 20) memset(panel + 8*x + 1, 0x55, 7);
    assert(pending.active);
    motif_draw(panel);
    assert(pending.shown);
}

static void edits(void)
{
    const struct modwerk_midi_generator *g = &motif;
    assert(g->abi == MODWERK_MIDI_GENERATOR_ABI && g->id == 'V' && g->pages == 1 && !g->ui_tick);
    assert(!strcmp(g->label, "MOTIF"));
    for (unsigned view = 0; view < 3; ++view) {
        g->page(0x400d3e3e, view ? 2 : 0, view == 2);
        for (unsigned i = 0; i < 6; ++i)
            assert(!strcmp((char *)src_page + 0x16 + 6*i, midi_names[midi_layout[view][i]]));
    }
    bank[0x8e53] = 16;
    midi_mode = 1;
    memset(locks, 0x40, sizeof locks);
    for (track = 0; track < 8; ++track) {
        U8(TRACK_IDX) = track;
        uint8_t *r = bank + MIDI_TRACKS + track * MIDI_TRACK_BYTES;
        uint8_t *note = bank + PART_OFF + MIDI_PAGE1(track);
        bank[PART_OFF + 0x1822 + 2*track] = 'M';
        bank[PART_OFF + 0x1823 + 2*track] = 'V';
        note[0] = 51; note[1] = 100; note[2] = 6;
        memset(r + MIDI_LOCKS, 255, 64 * 32);
        r[24] = 0xaa; /* swing */
        memcpy(battery, bank, sizeof bank);
        g->assign(track, 1);
        assert(publishes == track + 1 && midi_control(track, C_SEED) == track + 1);
        assert(note[0] == 48 && note[3] == 64 && note[4] == 64 && note[5] == 64);
        assert(midi_control(track, C_DENS) == 9 && midi_control(track, C_VAR) == 0);
        assert(r[24] == 0xaa && !memcmp(r, battery + (r - bank), MIDI_TRACK_BYTES));
    }
    uint8_t other[MIDI_TRACK_BYTES];
    memcpy(other, bank + MIDI_TRACKS, sizeof other);
    track = U8(TRACK_IDX) = 7;
    uint8_t *r = bank + MIDI_TRACKS + track * MIDI_TRACK_BYTES;
    uint8_t *part = bank + PART_OFF;
    r[MIDI_LOCKS + 6] = 42; /* unrelated controller lock */
    r[MIDI_LOCKS + 32*16] = 74; /* hidden step */
    midi_setbit(r, 0, 16, 1);
    memcpy(battery, bank, sizeof bank);
    uint8_t prior[64]; memcpy(prior, locks, 64);
    g->knob(0, 1, -127, 0);
    assert(!midi_bit(r, 0, 0) && midi_bit(r, 2, 0) && r[MIDI_LOCKS + 6] == 42);
    assert((locks[0] & 128) && !(locks[1] & 128));
    for (unsigned i = 0; i < 64; ++i) assert(!((prior[i] ^ locks[i]) & 127));
    assert(midi_bit(r, 0, 16) && r[MIDI_LOCKS + 32*16] == 74);
    g->knob(0, 1, 16, 0);
    g->knob(2, 2, 21, 1);
    g->knob(2, 3, 23, 1);
    for (unsigned i = 0; i < 16; ++i) {
        unsigned w = r[MIDI_TIMING + 2*i] * 256u + r[MIDI_TIMING + 2*i + 1];
        assert((w & 127) == (i % 4 ? 9 : 0));
        assert((w >> 7) <= 23 || ((w >> 7) >= 41 && (w >> 7) < 64));
    }
    g->knob(0, 5, 127, 0);
    g->yes(0);
    assert(notices == 1 && midi_control(7, C_SEED) == 0);
    assert(!memcmp(other, bank + MIDI_TRACKS, sizeof other));
    assert(!memcmp(part, battery + PART_OFF, PART_STRIDE));
    assert(!memcmp(r, battery + (r - bank), MIDI_TRACK_BYTES));
    bank[0x8e55] = 1; r[0x28] = 64;
    /* Step 17 has just become visible. It still belongs to the player. */
    g->knob(0, 0, 1, 0);
    assert(midi_bit(r, 0, 16) && r[MIDI_LOCKS + 32*16] == 74);
    show_question();
    g->yes(0);
    assert(!pending.active && midi_control(track, C_TYPE) == ACID + 1);
    for (unsigned view = 0; view < 3; ++view)
        for (unsigned i = 0; i < 6; ++i) {
            unsigned c = midi_layout[view][i];
            g->knob(view ? 2 : 0, i, 127, view == 2);
            assert(midi_control(track, c) == midi_max[c]);
            g->knob(view ? 2 : 0, i, -127, view == 2);
            assert(midi_control(track, c) == 0);
        }
    g->knob(0, 1, 16, 0);
    assert(midi_bit(r, 0, 63));
    unsigned before = publishes;
    g->assign(7, 0);
    g->assign(7, 1);
    assert(publishes == before); /* populated track */
    r[0x28] = 65;
    g->knob(0, 1, 1, 0);
    assert(midi_control(7, C_DENS) == 16 && publishes == before);
    r[0x28] = 0;
    g->yes(0);
    assert(publishes == before);
    bank_addr = 0;
    g->assign(8, 1); g->yes(0); g->knob(0, 1, 1, 0);
    assert(publishes == before);
}

static void protection(void)
{
    const struct modwerk_midi_generator *g = &motif;
    bank_addr = 0x40100000u;
    track = U8(TRACK_IDX) = U8(PATTERN_IDX) = U8(PART_IDX) = 0;
    midi_mode = 1;
    playing = param_page = grid_page = 0;
    memset(bank, 0, sizeof bank);
    bank[0x8e53] = 16;
    uint8_t *part = bank + PART_OFF, *r = bank + MIDI_TRACKS;
    uint8_t *p = part + MIDI_PAGE1(0);
    part[0x1822] = 'M'; part[0x1823] = 'V';
    p[0] = 51; p[1] = 97; p[2] = 6; p[3] = 71; p[4] = 76; p[5] = 79;
    memset(r + MIDI_LOCKS, 255, 64*32);
    midi_setbit(r, 0, 0, 1);
    r[MIDI_LOCKS] = 57;
    memcpy(battery, bank, sizeof bank);
    unsigned before = publishes;
    uint8_t old[MIDI_TRACK_BYTES], settings[PART_STRIDE], index[64];
    memcpy(old, r, sizeof old); memcpy(settings, part, sizeof settings); memcpy(index, locks, 64);
    dirty = saved_dirty = 0;
    g->assign(0, 1);
    g->knob(0, 2, -1, 0); /* ROOT already at the lower limit */
    assert(!pending.active);
    g->knob(0, 1, 2, 0);
    assert(pending.active && pending.value == 11);
    g->yes(0); /* no blind acceptance before a visible question */
    assert(pending.active && publishes == before);
    show_question();
    g->knob(0, 1, 1, 0);
    assert(pending.value == 12);
    show_question();
    assert(motif_key(0x32, 1) && motif_key(0x32, 0));
    assert(!pending.active && !motif_key(0x32, 1) && !motif_key(0x32, 0));
    assert(!memcmp(old, r, sizeof old) && !memcmp(settings, part, sizeof settings));
    assert(!memcmp(index, locks, 64) && !memcmp(battery, bank, sizeof bank));
    assert(!dirty && !saved_dirty && publishes == before);
    g->knob(0, 1, 1, 0);
    show_question();
    g->knob(0, 1, -1, 0);
    assert(!pending.active && publishes == before);
    g->knob(0, 1, 1, 0);
    show_question();
    assert(!motif_key(0x31, 1));
    g->yes(0);
    assert(!pending.active && publishes == before+1 && midi_control(0, C_DENS) == 10);
    assert(midi_control(0, C_SEED) == 1 && p[0] == 48 && p[3] == 64 && p[4] == 64 && p[5] == 64);
    g->knob(0, 1, -1, 0);
    g->yes(0);
    assert(!pending.active && publishes == before+3 && midi_control(0, C_SEED) == 2);

    /* Hand-edited locks, timing and deleted notes re-arm protection. */
    before = publishes;
    r[MIDI_LOCKS + 1] = 40;
    g->yes(0);
    show_question();
    assert(pending.edit == C_SEED && pending.value == 3 && publishes == before);
    r[MIDI_TIMING] ^= 1; /* edit arriving while the question is open */
    g->yes(0);
    assert(!pending.active && publishes == before && r[MIDI_LOCKS+1] == 40);
    g->yes(0);
    show_question();
    U8(PATTERN_IDX) = 1;
    g->yes(0);
    U8(PATTERN_IDX) = 0;
    assert(!pending.active && publishes == before);
    g->yes(0);
    show_question();
    g->yes(0);
    assert(midi_control(0, C_SEED) == 3 && publishes == before+1);
    r[MIDI_TIMING + 1] ^= 1;
    param_page = 2;
    g->knob(2, 5, 1, 1);
    show_question();
    assert(pending.edit == C_VAR && pending.value == 1);
    assert(!motif_key(0x20, 1) && !pending.active); /* navigation passes */
    r[MIDI_TIMING + 1] ^= 1;
    midi_setbit(r, 0, 0, 0);
    memset(r + MIDI_LOCKS, 255, 3);
    g->knob(2, 0, 1, 0);
    show_question();
    p[1] += 1;
    g->yes(2);
    assert(publishes == before+1 && !pending.active);
    /* A lock with no note is still user work. */
    memset(r, 0, 40);
    memset(r + MIDI_LOCKS, 255, 64*32);
    r[MIDI_LOCKS + 2] = 9;
    g->yes(2);
    show_question();
    assert(motif_key(0x32, 1) && motif_key(0x32, 0));
    assert(r[MIDI_LOCKS + 2] == 9 && publishes == before+1);
}

int main(void)
{
    music();
    edits();
    display_pages();
    protection();
    puts("MOTIF: phrases, paths, note locks, track isolation and overwrite protection passed");
    return 0;
}
