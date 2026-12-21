/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 aleksanderfourfloor
 *
 * MACROS: one page on which knobs A-F each turn one parameter on the audio
 * tracks chosen for it.
 *
 *   TRACK held + a knob pressed   opens the page, and closes it (NO closes too)
 *   turn A-F                      the parameter on every chosen track, by the
 *                                 same step, each within its own range
 *   a knob clicked                selects it; clicked again (or NO, YES): done
 *     selected: turned            which parameter (SRC, LFO, AMP, FX1, FX2)
 *     selected: T1-T8             a track in, inverted (it moves the other way), out
 *
 * It patches no stock code. Values are written with stock's own page-1 writer
 * (0x40054cd8: the Part, the engine and the changed flags), from the UI task.
 * Two pages of six assignments (LEFT, RIGHT), the same for every project, live in battery RAM.
 * Addresses are OS 1.40C. MC_HOST builds the file for test_macros.py. */
#include <stdint.h>

#ifdef MC_HOST
volatile uint8_t *mc_mem(uint32_t addr);
uint32_t mc_fw_desc(int32_t track, int32_t page);
void mc_fw_write(int32_t track, int32_t flat, int32_t value);
void mc_fw_text(int x, int top, const char *s);
void mc_fw_format(uint32_t fn, char *out, int value);
void mc_fw_redraw(void);
#define M8(a) (*mc_mem(a))
#define fw_desc mc_fw_desc
#define fw_write mc_fw_write
#define fw_format mc_fw_format
#define redraw mc_fw_redraw
#else
#define M8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define FW(type, addr) ((type)(uintptr_t)(addr))
#define fw_desc FW(uint32_t (*)(int32_t, int32_t), 0x40031da4u)
#define fw_write FW(void (*)(int32_t, int32_t, int32_t), 0x40054cd8u)
#define fw_format(fn, out, value) FW(void (*)(char *, int), fn)(out, value)
static void redraw(void)                /* as stock after a trig mode change */
{
    FW(void (*)(void), 0x4004d780u)();
    FW(void (*)(int32_t), 0x4004d948u)(-1);
    FW(void (*)(void), 0x4004581cu)();
}
#endif

static uint32_t rd32(uint32_t a)
{
    return (uint32_t)M8(a) << 24 | (uint32_t)M8(a + 1) << 16 | (uint32_t)M8(a + 2) << 8 | M8(a + 3);
}

#define TRIG_MODE   rd32(0x460d16f0u)   /* 0: TRACKS */
#define MIDI_MODE   rd32(0x80000012u)
#define ACTIVE      M8(0x80000000u)
#define PART_IDX    M8(0x80000003u)
#define BANK_PTR    rd32(0x46c82456u)
#define PAGE        M8(0x460d1687u)     /* 0 SRC, 1 LFO, 2 AMP, 3 FX1, 4 FX2 */
#define WINDOW      rd32(0x460d175cu)   /* a window is open */

#define KEY_T1      0x10
#define KEY_SCENE_A 0x19
#define KEY_SCENE_B 0x1a
#define KEY_DOWN    0x20
#define KEY_YES     0x31
#define KEY_NO      0x32
#define KEY_RIGHT   0x21
#define KEY_LEFT    0x34
#define KEY_PUSH_A  0x38

/* A page descriptor, from the pointer stock's getter returns: names (6 bytes a
 * slot), lowest value, count, text function, and a 64-bit map of the slots in
 * use (a nibble a slot, its low bit), whose low word covers page 1. */
#define D_NAME      0x16u
#define D_LOW       0x6au
#define D_COUNT     0x9au
#define D_TEXT      0xcau
#define D_USED      398u

#define PARAMS      30
#define KNOBS       6
#define PAGES       2u

/* battery-ram.json: macros. Magic, six (parameter, tracks) pairs, check. */
#define NV(g)       ((g) ? 0x100f8f50u : 0x100f85f0u)   /* 16 bytes a page */
#define NV_M0       0x4du
#define NV_M1       0x31u

/* ... and the inverted tracks: six masks, magic, check */
#define NI(g)       (0x100f8f40u + 8u * (g))
#define NI_M        0x49u

struct macro { uint8_t param, tracks, inverted; };
static struct macro mac[PAGES * KNOBS];
static uint8_t page_;                   /* the page shown, 0 or 1 */
static struct macro *cur(int k) { return &mac[page_ * KNOBS + (unsigned)k]; }
static uint8_t loaded, open_, dirty;
static uint8_t tracks_held, tracks_taken, knobs_taken, scenes, end_taken, arrows_taken;
static uint8_t sel;                     /* the selected knob + 1, 0: none */
static uint16_t trigs;
static uint8_t open_part, opens;

/* ==== the assignments ======================================================= */
static unsigned check(const struct macro *m)
{
    unsigned s = 0x5a;
    for (int i = 0; i < KNOBS; ++i) s = s * 31u + m[i].param * 7u + m[i].tracks;
    return s & 0xffffu;
}

static uint8_t check_inverted(const struct macro *m)
{
    unsigned s = 0xa5;
    for (int i = 0; i < KNOBS; ++i) s = s * 31u + m[i].inverted;
    return (uint8_t)(s ^ s >> 8);
}

static void save(void)                  /* the shown page */
{
    const struct macro *m = cur(0);
    uint32_t nv = NV(page_), ni = NI(page_);
    M8(ni + 6) = 0;                     /* not valid while it is written */
    for (unsigned i = 0; i < KNOBS; ++i) M8(ni + i) = m[i].inverted;
    M8(ni + 7) = check_inverted(m);
    M8(ni + 6) = NI_M;
    M8(nv) = 0;
    for (unsigned i = 0; i < KNOBS; ++i) {
        M8(nv + 2 + 2 * i) = m[i].param;
        M8(nv + 3 + 2 * i) = m[i].tracks;
    }
    unsigned c = check(m);
    M8(nv + 14) = (uint8_t)(c >> 8);
    M8(nv + 15) = (uint8_t)c;
    M8(nv + 1) = NV_M1;
    M8(nv) = NV_M0;
}

static void load(void)
{
    for (unsigned g = 0; g < PAGES; ++g) {
        struct macro *m = &mac[g * KNOBS];
        uint32_t nv = NV(g), ni = NI(g);
        int ok = M8(nv) == NV_M0 && M8(nv + 1) == NV_M1;
        for (unsigned i = 0; i < KNOBS; ++i) {
            m[i].param = M8(nv + 2 + 2 * i);
            m[i].tracks = M8(nv + 3 + 2 * i);
            m[i].inverted = M8(ni + i);
            if (m[i].param >= PARAMS) ok = 0;
        }
        unsigned c = check(m);
        if (M8(nv + 14) != (uint8_t)(c >> 8) || M8(nv + 15) != (uint8_t)c) ok = 0;
        int inv = M8(ni + 6) == NI_M && M8(ni + 7) == check_inverted(m);
        for (unsigned i = 0; i < KNOBS; ++i) {
            if (!ok) {                  /* new: FX1 A-F, on no track */
                m[i].param = (uint8_t)(18u + i);
                m[i].tracks = 0;
            }
            m[i].inverted = inv ? m[i].inverted & m[i].tracks : 0;
        }
    }
    loaded = 1;
}

/* ==== a parameter of a track ================================================ */
struct cell { uint32_t desc; int slot, low, count, value; };

/* 0: the track's machine or effect has nothing on that knob */
static int look(int track, int param, struct cell *c)
{
    int page = param / 6, s = param % 6;
    c->slot = s;
    c->desc = fw_desc(track, page);
    if (!c->desc || !(rd32(c->desc + D_USED) >> (4 * s) & 1u)) return 0;
    c->low = (int)rd32(c->desc + D_LOW + 4u * (unsigned)s);
    c->count = (int)rd32(c->desc + D_COUNT + 4u * (unsigned)s);
    if (c->count < 1 || c->count > 256) return 0;
    uint32_t p = BANK_PTR + PART_IDX * 0x18b2u;
    if (page == 0) p += 0x8edaau + (uint32_t)track * 30u + M8(p + 0x8eda2u + (uint32_t)track) * 6u;
    else p += 0x8ee9au + (uint32_t)track * 24u + (uint32_t)(page - 1) * 6u;
    c->value = M8(p + (uint32_t)s);
    return 1;
}

/* a chosen track has it, or with none chosen the shown track */
static int usable(const struct macro *m, int param)
{
    struct cell c;
    if (!m->tracks) return look(ACTIVE & 7, param, &c);
    for (int t = 0; t < 8; ++t)
        if (m->tracks >> t & 1 && look(t, param, &c)) return 1;
    return 0;
}

static void turn(int knob, int delta)
{
    const struct macro *m = cur(knob);
    for (int t = 0; t < 8; ++t) {
        struct cell c;
        if (!(m->tracks >> t & 1) || !look(t, m->param, &c)) continue;
        int v = c.value + (m->inverted >> t & 1 ? -delta : delta), top = c.low + c.count - 1;
        if (v < c.low) v = c.low;
        if (v > top) v = top;
        if (v != c.value) fw_write(t, m->param, v);
    }
}

/* ==== the page ============================================================== */
static int can_open(void) { return !MIDI_MODE && !WINDOW && PAGE <= 4 && ACTIVE <= 7; }

static void set_open(int on)
{
    open_ = (uint8_t)on;
    if (on) ++opens;
    open_part = PART_IDX;
    sel = 0;
    dirty = 1;
}

int mc_key(int code, int pressed)
{
    if (code >= 0 && code < 16) {
        if (pressed) trigs |= (uint16_t)(1u << code); else trigs &= (uint16_t)~(1u << code);
        return 0;
    }
    if (code == KEY_SCENE_A || code == KEY_SCENE_B) {
        uint8_t b = code == KEY_SCENE_A ? 1 : 2;
        if (pressed) scenes |= b; else scenes &= (uint8_t)~b;
        return 0;
    }
    if (code >= KEY_T1 && code < KEY_T1 + 8) {
        uint8_t b = (uint8_t)(1u << (code - KEY_T1));
        if (!pressed) {
            int took = tracks_taken & b;
            tracks_held &= (uint8_t)~b;
            tracks_taken &= (uint8_t)~b;
            return took != 0;
        }
        if (tracks_taken & b) return 1;  /* a repeat */
        if (open_ && sel) {
            struct macro *m = cur(sel - 1);    /* in, inverted, out */
            if (!(m->tracks & b)) m->tracks |= b;
            else if (!(m->inverted & b)) m->inverted |= b;
            else m->tracks &= (uint8_t)~b, m->inverted &= (uint8_t)~b;
            save();
            tracks_taken |= b;
            dirty = 1;
            return 1;
        }
        tracks_held |= b;
        return 0;
    }
    if (code >= KEY_PUSH_A && code < KEY_PUSH_A + KNOBS) {
        uint8_t b = (uint8_t)(1u << (code - KEY_PUSH_A));
        if (!pressed) {
            int took = knobs_taken & b;
            knobs_taken &= (uint8_t)~b;
            return took != 0;
        }
        if (knobs_taken & b) return 1;
        if (tracks_held && !trigs && !scenes && (open_ || can_open())) {
            set_open(!open_);
            knobs_taken |= b;
            return 1;
        }
        if (!open_) return 0;
        uint8_t k = (uint8_t)(code - KEY_PUSH_A + 1);
        sel = sel == k ? 0 : k;
        knobs_taken |= b;
        dirty = 1;
        return 1;
    }
    if (code == KEY_NO || code == KEY_YES) {
        uint8_t b = code == KEY_NO ? 1 : 2;
        if (!pressed) {
            int took = end_taken & b;
            end_taken &= (uint8_t)~b;
            return took != 0;
        }
        if (end_taken & b) return 1;
        if (!open_) return 0;
        if (sel) { sel = 0; dirty = 1; }    /* first the selection, then the page */
        else {
            set_open(0);
            if (code == KEY_YES) return 0;
        }
        end_taken |= b;
        return 1;
    }
    if (code == KEY_LEFT || code == KEY_RIGHT) {
        uint8_t b = code == KEY_LEFT ? 1 : 2;
        if (!pressed) {
            int took = arrows_taken & b;
            arrows_taken &= (uint8_t)~b;
            return took != 0;
        }
        if (arrows_taken & b) return 1;
        if (!open_ || trigs) return 0;      /* a trig held: stock's micro timing */
        page_ = code == KEY_RIGHT;
        sel = 0;
        dirty = 1;
        arrows_taken |= b;
        return 1;
    }
    /* a page key, or a key that would work a stock page nobody sees: back to stock, which gets the key.
     * 0x20 DOWN, 0x22-0x26 SRC AMP LFO FX1 FX2, 0x33 UP */
    if (pressed && open_ && (code == KEY_DOWN || (code >= 0x22 && code <= 0x26) || code == 0x33))
        set_open(0);
    return 0;
}

int mc_enc(int knob, int delta)
{
    if (!open_ || knob < 0 || knob >= KNOBS) return 0;
    if (knobs_taken >> knob & 1) return 1;  /* a slip while it is clicked */
    if (sel == knob + 1) {
        struct macro *m = cur(knob);
        for (int p = m->param, step = delta > 0 ? 1 : -1; (p += step) >= 0 && p < PARAMS;)
            if (usable(m, p)) {             /* past the positions with nothing on them */
                m->param = (uint8_t)p;
                save();
                break;
            }
    } else if (!(scenes || (trigs && TRIG_MODE == 0))) {
        turn(knob, delta);              /* never a lock: with a scene or a TRACKS trig held, nothing */
    }
    dirty = 1;
    return 1;
}

struct mc_api { volatile uint32_t value; };     /* modwerk_runtime_api */

void mc_tick(void *api)
{
    /* DIAG: tracks held, knob presses taken, then trigs 8, scenes 4, may open 2, open 1, then the times opened */
    if (api) ((struct mc_api *)api)->value = (uint32_t)tracks_held << 24 | (uint32_t)knobs_taken << 16 |
        (uint32_t)((trigs ? 8 : 0) | (scenes ? 4 : 0) | (can_open() ? 2 : 0) | open_) << 8 | opens;
    if (!loaded) load();
    if (open_ && !can_open()) set_open(0);
    if (open_ && open_part != PART_IDX) { open_part = PART_IDX; dirty = 1; }
    if (dirty && !WINDOW) {
        dirty = 0;
        redraw();
    }
}

/* ==== the drawing: pixel (x, y) is bit y & 7 of byte x * 8 + 7 - y / 8 ======== */
static uint8_t *fb;

static void box(int x0, int y0, int x1, int y1, int how)    /* 0 clear, 1 set, 2 invert */
{
    for (int x = x0; x <= x1; ++x)
        for (int y = y0; y <= y1; ++y) {
            uint8_t *b = &fb[x * 8 + 7 - (y >> 3)], m = (uint8_t)(1u << (y & 7));
            if (how == 0) *b &= (uint8_t)~m;
            else if (how == 1) *b |= m;
            else *b ^= m;
        }
}

static void text(int x, int top, const char *s)
{
#ifdef MC_HOST
    mc_fw_text(x, top, s);
#else
    uint32_t surface[7];                /* stock's screen surface, on this frame */
    for (unsigned i = 0; i < 7u; ++i) surface[i] = rd32(0x400bf10au + 4u * i);
    surface[3] = (uint32_t)(uintptr_t)fb;
    FW(void (*)(uint32_t, void *, int, int, int, const char *), 0x40012bd8u)(0x400ba876u, surface, x, 59 - top, -1, s);
#endif
}

static void number(char *out, int v)
{
    char d[8];
    int n = 0;
    if (v < 0) { *out++ = '-'; v = -v; }
    do { d[n++] = (char)('0' + v % 10); v /= 10; } while (v && n < 7);
    while (n) *out++ = d[--n];
    *out = 0;
}

/* 1-8, three pixels by five: a row of three bits a digit, top row first */
static const uint8_t digits[8][5] = {
    { 2, 6, 2, 2, 7 }, { 7, 1, 7, 4, 7 }, { 7, 1, 3, 1, 7 }, { 5, 5, 7, 1, 1 },
    { 7, 4, 7, 1, 7 }, { 7, 4, 7, 5, 7 }, { 7, 1, 1, 1, 1 }, { 7, 5, 7, 5, 7 } };

static void digit(int x, int y, int n)
{
    for (int r = 0; r < 5; ++r)
        for (int c = 0; c < 3; ++c)
            if (digits[n][r] >> (2 - c) & 1) box(x + c, y + r, x + c, y + r, 2);
}

static const char pages[5][4] = { "SRC", "LFO", "AMP", "FX1", "FX2" };

void mc_draw(uint8_t *frame)
{
    if (!open_) return;
    fb = frame;
    box(0, 0, 127, 63, 0);
    for (int i = 0; i < 128; ++i)           /* between the rows: the half of the shown page solid, the other dotted */
        if (i / 64 == page_ ? i != 63 && i != 64 : i % 4 == 2) box(i, 31, i, 31, 1);
    for (int k = 0; k < KNOBS; ++k) {
        const struct macro *m = cur(k);
        int x = 1 + 43 * (k % 3), y = 1 + 32 * (k / 3), param = m->param, t, found = 0;
        struct cell c;
        char s[32];
        for (t = 0; t < 8 && !found; ++t)   /* the first chosen track that has it */
            if (m->tracks >> t & 1) found = look(t, param, &c);
        int chosen = m->tracks != 0, on = sel == k + 1;
        if (!chosen && !on) {               /* no track yet: nothing of the shown track */
            s[0] = (char)('A' + k);
            s[1] = 0;
            text(x + 1, y + 1, s);
            text(x + 18, y + 1, page_ ? "P2" : "P1");
            text(x + 1, y + 10, "EMPTY");
        } else {
            text(x + 1, y + 1, pages[param / 6]);
            if (found || (!chosen && look(ACTIVE & 7, param, &c))) {
                for (int i = 0; i < 6; ++i) s[i] = (char)M8(c.desc + D_NAME + 6u * (unsigned)c.slot + (unsigned)i);
                s[5] = 0;
            } else {
                s[0] = (char)('A' + param % 6);
                s[1] = 0;
            }
            text(x + 18, y + 1, s);
            if (!chosen) text(x + 1, y + 10, "TAP T1-8");
            else if (found) {
                uint32_t fn = rd32(c.desc + D_TEXT + 4u * (unsigned)c.slot);
                for (int i = 0; i < 32; ++i) s[i] = 0;
                if (fn) fw_format(fn, s, c.value); else number(s, c.value);
                s[8] = 0;                   /* the cell's width */
                text(x + 1, y + 10, s);
            } else
                text(x + 1, y + 10, "---");
        }
        for (t = 0; t < 8; ++t) {           /* T1-T8: a numbered square in, a number between two lines inverted; out a dot, or its number to tap */
            int tx = x + 5 * t, in = m->tracks >> t & 1;
            if (m->inverted >> t & 1) {
                box(tx, y + 19, tx + 4, y + 19, 1);
                box(tx, y + 27, tx + 4, y + 27, 1);
            } else if (in) box(tx, y + 20, tx + 4, y + 26, 1);
            if (in || on) digit(tx + 1, y + 21, t);
            else box(tx + 2, y + 23, tx + 2, y + 23, 1);
        }
        if (on) box(x, y, x + 40, y + 28, 2);
    }
}
