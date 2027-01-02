/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 aleksanderfourfloor
 *
 * MACROS: one page on which knobs A-F each turn one parameter on the audio
 * tracks chosen for it.
 *
 *   LEVEL clicked                 opens the page, and closes it (NO closes too);
 *                                 held and turned it is stock's, but for the
 *                                 first detent, a click's slip
 *   turn A-F                      the parameter on every chosen track, by the
 *                                 same step, each within its own range
 *   a knob clicked                selects it; clicked again (or NO, YES): done
 *     selected: turned            which parameter (SRC, LFO, AMP, FX1, FX2)
 *     selected: T1-T8             a track in, inverted (it moves the other way), out
 *
 * Until the help was seen, a hint on how to open it shows for some seconds after
 * a start, never while playing. The first opening shows the help, seven steps (YES next, NO skips); YES on the
 * page shows them again.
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
#define KEY_LEVEL   0x3e
#define ENC_LEVEL   6
#define KEY_UP      0x33
#define KEY_CUE     0x2a
#define KEY_FUNC    0x2d
#define LED_L0_DRAW 0x460e762cu         /* stock's trig light layer: its redraw and its blinks */
#define LED_L0_TICK 0x460e7630u
#define PLAYING     (rd32(0x800065b8u) == 1u)
/* the panel's key matrix: a key is down, whoever took it (stock's key records miss a key a module took) */
#define KEY_IS_DOWN(code) (M8(0x46100b18u + ((uint32_t)(code) >> 3)) >> ((code) & 7) & 1)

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
/* the help was seen */
#define NH          0x100f8f60u
#define NH_M        0x4fu

struct macro { uint8_t param, tracks, inverted; };
static struct macro mac[PAGES * KNOBS];
static uint8_t page_;                   /* the page shown, 0 or 1 */
static struct macro *cur(int k) { return &mac[page_ * KNOBS + (unsigned)k]; }
static uint8_t loaded, open_, dirty;
static uint8_t level;                   /* LEVEL: 0 up, 1 pressed, 2 its slip taken, 3 used otherwise */
static uint8_t tracks_taken, knobs_taken, scenes, end_taken, arrows_taken;
static uint8_t stale;                   /* ticks some held key has been up without its release */
static uint32_t stale_was[2];
#define STALE_AFTER 6
#define HELPS       7
static uint8_t help_;                   /* the help step shown, 1 to HELPS, 0: none */
static uint8_t help_wait, frame_;       /* its picture moves on every HELP_TICKS */
#define HELP_TICKS  15
static uint8_t hint_;                   /* 0: to show, 1: on, 2: done */
static uint16_t hint_ticks;
#define HINT_AFTER  180u                /* UI ticks, 60 a second */
#define HINT_FOR    360u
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

static int seen(void) { return M8(NH) == NH_M && M8(NH + 1) == (NH_M ^ 0xffu); }

/* Another module may take UP or DOWN, or the knobs, before this one hears of it (LFO View: speed and depth on
 * the knobs, while UP or DOWN is held or after a tap). Its change must not happen behind this page. */
static uint8_t lfo_seen[6], lfo_track, lfo_part;

static int lfo_moved(int note)          /* the shown track's LFO speeds and depths; note: only remember them */
{
    uint32_t p = BANK_PTR + PART_IDX * 0x18b2u + 0x8ee9au + (uint32_t)(ACTIVE & 7) * 24u;
    int same = !note && lfo_track == ACTIVE && lfo_part == PART_IDX, moved = 0;
    for (unsigned i = 0; i < 6; ++i) {
        uint8_t v = M8(p + i);
        if (same && v != lfo_seen[i]) moved = 1;
        lfo_seen[i] = v;
    }
    lfo_track = ACTIVE;
    lfo_part = PART_IDX;
    return moved;
}

/* stock's trig light layer is switched off: a module has the trigs, and maybe the knobs */
#define LIGHTS_TAKEN (!rd32(LED_L0_DRAW) && !rd32(LED_L0_TICK))

static void set_open(int on)
{
    open_ = (uint8_t)on;
    if (on) ++opens;
    open_part = PART_IDX;
    if (on) lfo_moved(1);
    sel = 0;
    help_ = on && !seen();
    frame_ = 0;
    dirty = 1;
}

static void help_seen(void)
{
    help_ = 0;
    M8(NH) = NH_M;
    M8(NH + 1) = NH_M ^ 0xffu;
}

/* FUNC or CUE held: a combination, stock's or another module's (mute, cue, Temp Save) */
static int combined(void) { return KEY_IS_DOWN(KEY_FUNC) || KEY_IS_DOWN(KEY_CUE); }

int mc_key(int code, int pressed)
{
    if (code == KEY_LEVEL) {                /* stock gets it too: it shows the level */
        if (pressed) {
            if (!level) level = trigs || scenes || tracks_taken || knobs_taken || combined() ? 3 : 1;
        } else {
            if ((level == 1 || level == 2) && (open_ || can_open())) set_open(!open_);
            level = 0;
        }
        return 0;
    }
    if (pressed) {
        if (level) level = 3;
        if (hint_ == 1) { hint_ = 2; dirty = 1; }
    }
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
            tracks_taken &= (uint8_t)~b;
            return took != 0;
        }
        if (tracks_taken & b) return 1;  /* a repeat */
        if (open_ && sel && !combined()) {
            struct macro *m = cur(sel - 1);    /* in, inverted, out */
            if (!(m->tracks & b)) m->tracks |= b;
            else if (!(m->inverted & b)) m->inverted |= b;
            else m->tracks &= (uint8_t)~b, m->inverted &= (uint8_t)~b;
            save();
            tracks_taken |= b;
            dirty = 1;
            return 1;
        }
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
        if (!open_) return 0;
        if (help_) { knobs_taken |= b; return 1; }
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
        if (!open_ || combined()) return 0;
        if (help_) {
            if (code == KEY_YES && help_ < HELPS) ++help_, frame_ = 0;
            else help_seen();
        } else if (sel) sel = 0;            /* first the selection, then the page */
        else if (code == KEY_YES) help_ = 1, frame_ = 0;
        else set_open(0);
        dirty = 1;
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
        if (!open_ || trigs || combined()) return 0;    /* a trig held: stock's micro timing */
        if (help_) {
            if (code == KEY_RIGHT ? help_ < HELPS : help_ > 1) help_ += code == KEY_RIGHT ? 1 : -1;
            frame_ = 0;
        } else {
            page_ = code == KEY_RIGHT;
            sel = 0;
        }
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
    if (knob == ENC_LEVEL && level) {
        if (level == 1 && (delta == 1 || delta == -1)) { level = 2; return 1; }
        level = 3;
        return 0;
    }
    if (!open_ || knob < 0 || knob >= KNOBS) return 0;
    if (help_) return 1;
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
        lfo_moved(1);                   /* its own change */
    }
    dirty = 1;
    return 1;
}

/* What this page remembers of a key that is down: the set it is in, and its bit there. */
static uint8_t *held(int code, uint8_t *bit)
{
    *bit = (uint8_t)(1u << (code & 7));
    if (code >= KEY_T1 && code < KEY_T1 + 8) return &tracks_taken;
    if (code >= KEY_PUSH_A && code < KEY_PUSH_A + KNOBS) return &knobs_taken;
    if (code == KEY_SCENE_A || code == KEY_SCENE_B) { *bit = code == KEY_SCENE_A ? 1 : 2; return &scenes; }
    if (code == KEY_NO || code == KEY_YES) { *bit = code == KEY_NO ? 1 : 2; return &end_taken; }
    if (code == KEY_LEFT || code == KEY_RIGHT) { *bit = code == KEY_LEFT ? 1 : 2; return &arrows_taken; }
    if (code == KEY_LEVEL) { *bit = 0xff; return &level; }
    return 0;
}

/* Another module may take a key's release (Track Solo: a track key held for half a second). Forget a key that is up,
 * or its next tap is lost, or the page thinks a trig is held. Not at once: a release on its way must still count. */
static void forget_stale(void)
{
    uint32_t now[2] = { 0, 0 };
    uint8_t b, *h;
    if (!(trigs || scenes || tracks_taken || knobs_taken || end_taken || arrows_taken || level)) { stale = 0; return; }
    for (int code = 0; code < 64; ++code) {
        int on = code < 16 ? trigs >> code & 1 : (h = held(code, &b)) && (*h & b);
        if (on && !KEY_IS_DOWN(code)) now[code >> 5] |= 1u << (code & 31);
    }
    if (!(now[0] | now[1]) || now[0] != stale_was[0] || now[1] != stale_was[1]) {
        stale = 0;
        stale_was[0] = now[0];
        stale_was[1] = now[1];
    } else if (++stale >= STALE_AFTER) {
        stale = 0;
        trigs &= (uint16_t)~now[0];
        for (int code = 16; code < 64; ++code)
            if (now[code >> 5] >> (code & 31) & 1 && (h = held(code, &b))) *h &= (uint8_t)~b;
    }
}

struct mc_api { volatile uint32_t value; };     /* modwerk_runtime_api */

void mc_tick(void *api)
{
    /* DIAG: LEVEL, knob presses taken, then trigs 8, scenes 4, may open 2, open 1, then the times opened */
    if (api) ((struct mc_api *)api)->value = (uint32_t)level << 24 | (uint32_t)knobs_taken << 16 |
        (uint32_t)((trigs ? 8 : 0) | (scenes ? 4 : 0) | (can_open() ? 2 : 0) | open_) << 8 | opens;
    if (!loaded) load();
    forget_stale();
    if (open_ && !can_open()) set_open(0);
    if (open_ && (KEY_IS_DOWN(KEY_UP) || KEY_IS_DOWN(KEY_DOWN))) set_open(0);
    if (open_ && lfo_moved(0) && LIGHTS_TAKEN) set_open(0);
    if (open_ && open_part != PART_IDX) { open_part = PART_IDX; dirty = 1; }
    if (hint_ == 0) {                       /* some seconds after the start, stopped, on a parameter page */
        if (seen() || open_) hint_ = 2;
        else if (hint_ticks < HINT_AFTER) ++hint_ticks;
        else if (can_open() && !PLAYING) { hint_ = 1; hint_ticks = 0; frame_ = 0; dirty = 1; }
    } else if (hint_ == 1 && (++hint_ticks >= HINT_FOR || open_ || PLAYING || !can_open())) {
        hint_ = 2;
        dirty = 1;
    }
    if ((help_ || hint_ == 1) && ++help_wait >= HELP_TICKS) {
        help_wait = 0;
        frame_ = (uint8_t)((frame_ + 1) % 48);
        dirty = 1;
    }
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

/* T1-T8 of a cell: a numbered square in, a number between two lines inverted; out a dot, or its number to tap */
static void tracks_row(int x, int y, int tracks, int inverted, int on)
{
    for (int t = 0; t < 8; ++t) {
        int tx = x + 5 * t, in = tracks >> t & 1;
        if (inverted >> t & 1) {
            box(tx, y + 19, tx + 4, y + 19, 1);
            box(tx, y + 27, tx + 4, y + 27, 1);
        } else if (in) box(tx, y + 20, tx + 4, y + 26, 1);
        if (in || on) digit(tx + 1, y + 21, t);
        else box(tx + 2, y + 23, tx + 2, y + 23, 1);
    }
}

/* small print, three pixels by five a letter: these letters and the space */
static void small(int x, int y, const char *s)
{
    static const char set[] = "BEIKSVY/";
    static const uint8_t letters[8][5] = {
        { 6, 5, 6, 5, 6 }, { 7, 4, 6, 4, 7 }, { 7, 2, 2, 2, 7 }, { 5, 5, 6, 5, 5 },
        { 3, 4, 2, 1, 6 }, { 5, 5, 5, 5, 2 }, { 5, 5, 2, 2, 2 }, { 1, 1, 2, 4, 4 } };
    for (; *s; ++s, x += 4)
        for (int i = 0; i < 8; ++i)
            for (int r = 0; r < 5 && set[i] == *s; ++r)
                for (int c = 0; c < 3; ++c)
                    if (letters[i][r] >> (2 - c) & 1) box(x + c, y + r, x + c, y + r, 1);
}

/* ==== the help: a caption and a moving picture a step ======================== */
static const char captions[HELPS][28] = {
    "ONE KNOB, MANY TRACKS", "CLICK A KNOB TO SET IT UP", "TURN TO PICK A PARAMETER",
    "TAP T1-T8 TO PICK TRACKS", "CLICK AGAIN, THEN PLAY IT", "LEFT AND RIGHT FOR 6 MORE", "LEVEL OPENS AND CLOSES IT" };

static void knob(int cx, int cy, int at)    /* at: 0-7, from low left round to low right */
{
    static const int8_t to[8][2] = { { -6, 6 }, { -8, 1 }, { -7, -4 }, { -3, -8 }, { 3, -8 }, { 7, -4 }, { 8, 1 }, { 6, 6 } };
    for (int x = -12; x <= 12; ++x)
        for (int y = -12; y <= 12; ++y) {
            int r = x * x + y * y;
            if (r <= 150 && r >= 118) box(cx + x, cy + y, cx + x, cy + y, 1);
        }
    for (int i = 3; i <= 8; ++i) {
        int x = cx + to[at][0] * i / 8, y = cy + to[at][1] * i / 8;
        box(x, y, x + 1, y + 1, 1);
    }
}

static void arrow(int x, int y, int dx, int dy)     /* its tip, and where it points */
{
    for (int i = 0; i < 5; ++i) box(x - dx * i - (dy ? i : 0), y - dy * i - (dx ? i : 0), x - dx * i + (dy ? i : 0), y - dy * i + (dx ? i : 0), 1);
}

static void cell(int x, int y, const char *a, const char *b, int tracks, int on)
{
    text(x + 1, y + 1, a);
    text(x + 1, y + 10, b);
    tracks_row(x, y, tracks, 0, on);
    if (on) box(x, y, x + 40, y + 17, 2);  /* not the tracks: they look the same */
}

/* a knob and the tracks it moves, their values as bars */
static void fan(int tracks, int inverted, int step)
{
    int n = 0;
    knob(20, 31, step);
    box(35, 31, 46, 31, 1);
    box(46, 18, 46, 44, 1);
    for (int t = 0; t < 8; ++t) {
        if (!(tracks >> t & 1)) continue;
        int y = 18 + 13 * n++, inv = inverted >> t & 1, v = 6 * (inv ? 7 - step : step) + 3;
        box(46, y, 52, y, 1);
        if (inv) { box(56, y - 4, 60, y - 4, 1); box(56, y + 4, 60, y + 4, 1); }
        else box(56, y - 3, 60, y + 3, 1);
        digit(57, y - 2, t);
        box(66, y, 118, y, 1);
        box(66, y - 2, 66 + v, y + 2, 1);
    }
}

static void draw_hint(void)
{
    box(10, 12, 117, 51, 0);
    box(11, 13, 116, 50, 1);
    box(12, 14, 115, 49, 0);
    knob(30, 34, 3);
    arrow(30, frame_ >> 1 & 1 ? 20 : 17, 0, 1);
    text(50, 19, "MACROS");
    text(50, 29, "CLICK LEVEL");
    text(50, 38, "TO OPEN");
}

static void draw_help(void)
{
    static const char sound[4][9] = { "SRC PTCH", "AMP VOL", "FX1 BASE", "FX2 SEND" };
    static const char state[3][12] = { "T2 ON", "T2 INVERTED", "T2 OFF" };
    int f = frame_ & 15, sweep = f < 8 ? f : 15 - f, half = f >> 1 & 1;
    text(3, 2, captions[help_ - 1]);
    box(0, 0, 127, 9, 2);
    if (help_ == 1) { fan(0x07, 0, sweep); small(80, 49, "BY VIBSEEK"); }
    else if (help_ == 5) fan(0x07, 0x02, sweep);
    else if (help_ == 2) {
        int down = (f >> 2) & 1;
        knob(26, 36, 3);
        arrow(26, down ? 22 : 18, 0, 1);
        cell(70, 18, down ? "FX1 BASE" : "A", down ? "TAP T1-8" : "EMPTY", 0, down);
    } else if (help_ == 3) {
        int n = f >> 2;
        knob(26, 32, 2 * n + 1);
        arrow(46, 32, 1, 0);
        arrow(6, 32, -1, 0);
        cell(70, 18, sound[n], "TAP T1-8", 0, 1);
    } else if (help_ == 4) {
        int n = frame_ % 12 / 4, tap = frame_ % 4 == 0;
        for (int t = 0; t < 8; ++t) {       /* the track keys */
            int x = 9 + 14 * t;
            box(x, 14, x + 11, 25, 1);
            if (t != 1 || !tap) box(x + 1, 15, x + 10, 24, 0);
            digit(x + 5, 18, t);
        }
        tracks_row(18, 13, n == 2 ? 1 : 3, n == 1 ? 2 : 0, 0);
        text(66, 33, state[n]);
    } else if (help_ == 7) {
        int down = f >> 2 & 1;              /* the page there, then not */
        knob(30, 36, 3);
        arrow(30, down ? 22 : 18, 0, 1);
        text(47, 32, "LEV");
        box(70, 17, 113, 46, 1);
        box(71, 18, 112, 45, 0);
        for (int k = 0; k < 6 && f >= 4 && f < 12; ++k) box(75 + 13 * (k % 3), 21 + 13 * (k / 3), 82 + 13 * (k % 3), 29 + 13 * (k / 3), 1);
    } else {
        for (int g = 0; g < 2; ++g) {       /* two pages of six knobs */
            int x = 24 + 42 * g;
            box(x, 17, x + 37, 46, 1);
            if (g != half) box(x + 1, 18, x + 36, 45, 0);
            digit(x + 17, 48, g);
            for (int k = 0; k < 6; ++k) {
                int kx = x + 6 + 10 * (k % 3), ky = 22 + 13 * (k / 3);
                box(kx, ky, kx + 5, ky + 6, 2);
                box(kx + 2, ky + 1, kx + 3, ky + 3, 2);
            }
        }
        arrow(8, 32, -1, 0);
        arrow(119, 32, 1, 0);
    }
    text(3, 55, "NO SKIP");
    text(help_ == HELPS ? 88 : 93, 55, help_ == HELPS ? "YES START" : "YES NEXT");
    for (int i = 0; i < HELPS; ++i)         /* where in the help */
        if (i + 1 == help_) box(43 + 6 * i, 57, 46 + 6 * i, 60, 1);
        else box(44 + 6 * i, 58, 45 + 6 * i, 59, 1);
}

void mc_draw(uint8_t *frame)
{
    fb = frame;
    if (hint_ == 1 && !open_) draw_hint();
    if (!open_) return;
    box(0, 0, 127, 63, 0);
    if (help_) {
        draw_help();
        return;
    }
    digit(58, 29, page_);               /* between the rows: 1/2 or 2/2 */
    small(62, 29, "/");
    digit(66, 29, 1);
    for (int k = 0; k < KNOBS; ++k) {
        const struct macro *m = cur(k);
        int x = 1 + 43 * (k % 3), y = 34 * (k / 3), param = m->param, t, found = 0;
        struct cell c;
        char s[32];
        for (t = 0; t < 8 && !found; ++t)   /* the first chosen track that has it */
            if (m->tracks >> t & 1) found = look(t, param, &c);
        int chosen = m->tracks != 0, on = sel == k + 1;
        if (!chosen && !on) {               /* no track yet: nothing of the shown track */
            s[0] = (char)('A' + k);
            s[1] = 0;
            text(x + 1, y + 1, s);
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
        tracks_row(x, y, m->tracks, m->inverted, on);
        if (on) box(x, y, x + 40, y + 17, 2);  /* not the tracks: they look the same */
    }
}
