// SPDX-License-Identifier: MIT
// OS 1.40C controller draft. The base must admit the matching DSP engine first.
#include "native.h"
#include "../../machines/octatrack/module-adapters/stock_hook_write_lease.h"
#include "../../machines/octatrack/include/modwerk_events.h"
#include "../../machines/octatrack/include/modwerk_page.h"

static struct float_player player;
enum { SETUP_PAGES = 3, LAYER = 1 + SETUP_PAGES, PAGES };
static uint8_t page[PAGES][MODWERK_PAGE_BYTES] __attribute__((aligned(4))); // SRC, the SRC SETUP pages, SRC with FUNC held
static void text_wave(char *s, int v);
static void text_voices(char *s, int v);
static void text_octave(char *s, int v);
static void text_cents(char *s, int v);
static void text_amount(char *s, int v);
static void text_tune(char *s, int v);
// In native.h's order: SRC, then six for each SRC SETUP page. Stock keeps and locks the SRC six; FLOAT keeps the
// others (setting_at).
static const struct { char name[5]; uint8_t start, count; void (*text)(char *, int); } knobs[P_COUNT] = {
    {"PTCH",64,128,0}, {"OCT1",3,7,text_octave}, {"OCT2",2,7,text_octave},
    {"FREQ",64,128,0}, {"RES",30,128,0}, {"ENV",84,128,text_amount},
    {"WAV1",2,4,text_wave}, {"SHAP",0,128,0}, {"LEV1",100,128,0},
    {"WAV2",0,4,text_wave}, {"DET",68,128,text_cents}, {"LEV2",80,128,0},
    {"FATK",4,128,0}, {"FDEC",75,128,0}, {"FSUS",26,128,0},
    {"FREL",75,128,0}, {"NOIS",0,128,0}, {"DRFT",20,128,0},
    {"HPF",0,128,0}, {"PMOD",64,128,text_amount}, {"VOIC",0,3,text_voices},
    {"KEY",64,128,0}, {"GLID",0,128,0}, {"TUNE",24,49,text_tune},
};
// What the SRC knobs set while FUNC is held.
static const uint8_t layer[6] = {P_NOIS, P_LEV1, P_LEV2, P_FATK, P_FDEC, P_FSUS};
static const uint8_t defaults[12] = {64,3,2,64,30,84}; // our own settings are kept as the difference from start
static volatile unsigned reset_requested;
#ifdef __m68k__
__attribute__((section(".data")))
#endif
modwerk_ev_trig_muted *raise_ev_trig_muted = 0;

#ifdef __m68k__
static void say(const char *text) { ((void (*)(const char *, int))(uintptr_t)0x4005a2b8u)(text,120); } // stock's message box, 2 s
#else
static void say(const char *text);
#endif
// One track of a Part at a time: the player and its DSP memory exist once. A refused pick says where DRSYNTH already is.
static unsigned admit(const volatile uint8_t *part, unsigned track) {
    if (track >= 8) return 0;
    for (unsigned i = 0; i < 8; ++i) {
        const volatile uint8_t *sig = part + 60 + 30*i;
        if (i != track && part[0x22+i] == 1 && sig[0] == 'F' && sig[1] == 'L' && sig[2] == 1) {
            static char text[] = "DRSYNTH IS ON T1";
            text[sizeof text - 2] = (char)('1' + i);
            say(text);
            return 0;
        }
    }
    return 1;
}

static void text_wave(char *s, int v) {
    static const char name[4][5] = {"SINE","TRI","SAW","PULS"};
    for (unsigned i = 0; i < 5; i++) s[i] = name[v & 3][i];
}
static void text_voices(char *s, int v) {
    static const char name[3][5] = {"POLY","MONO","UNI"};
    for (unsigned i = 0; i < 5; i++) s[i] = name[(unsigned)v < 3u ? v : 0][i];
}
static void text_signed(char *s, int v) {
    if (v) *s++ = v < 0 ? '-' : '+';
    if (v < 0) v = -v;
    if (v > 9) *s++ = (char)('0' + v/10);
    *s++ = (char)('0' + v%10);
    *s = 0;
}
static void text_octave(char *s, int v) { text_signed(s, v - 3); }
static void text_cents(char *s, int v) { text_signed(s, (v - 64)*25/32); }
static void text_amount(char *s, int v) { text_signed(s, v - 64); }
static void text_tune(char *s, int v) { text_signed(s, v - 24); }

#define U8(a) (*(const volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(const volatile uint32_t *)(uintptr_t)(a))
enum { PART_BYTES = 6322 };
#ifdef __m68k__
#define TIMER() U32(0xfc07c00cu)
#else
#define TIMER() 0u
#endif

// A track's Part bytes for the machines it is not: the eighteen that stock shows as "---" and lets be 0 to 127, so
// its check of a Part passes with or without FLOAT. NEIGHBOR's behind the signature, its SETUP, THRU's SETUP and
// the first three free ones of PICKUP's.
static const uint16_t setting_off[P_COUNT - 6] = {
    63, 64, 65,
    0x1ec, 0x1ed, 0x1ee, 0x1ef, 0x1f0, 0x1f1,
    0x1e6, 0x1e7, 0x1e8, 0x1e9, 0x1ea, 0x1eb,
    0x1f2, 0x1f3, 0x1f4,
};
static inline unsigned setting_at(unsigned track, unsigned k) {
    return 30u*track + setting_off[k - 6u];
}
// Kept as the difference from the starting value, so a new track's zeros are the starting sound.
static unsigned setting(const volatile uint8_t *part, unsigned track, unsigned k) {
    unsigned v = (part[setting_at(track, k)] ^ knobs[k].start) & 127u;
    return v < knobs[k].count ? v : knobs[k].count - 1u;
}
static void set_setting(volatile uint8_t *part, volatile uint8_t *mirror, unsigned track, unsigned k, unsigned v) {
    unsigned at = setting_at(track, k);
    mirror[at] = part[at] = (uint8_t)(v ^ knobs[k].start);
}
static unsigned ours(const volatile uint8_t *part, unsigned track) {
    const volatile uint8_t *sig = part + 60 + 30*track;
    return track < 8 && part[0x22 + track] == 1 && sig[0] == 'F' && sig[1] == 'L' && sig[2] == 1;
}
static uint32_t current_part(void) { return U32(0x46c82456u) + 0x8ed80u + (U8(0x100b14cfu) & 3u)*PART_BYTES; }
static uint32_t current_mirror(void) { return 0x100a4eceu + (U8(0x100b14cfu) & 3u)*PART_BYTES; }
static unsigned bank_ready(void) {
    uint32_t b = U32(0x46c82456u);
    return b >= 0x40000000u && b < 0x47f00000u;
}

static uint8_t view, shown;         // the SRC SETUP page, 0 to 2, and that the window shows it
// Held, with PERSONALIZE leaving FUNC + knob on: as stock's own knobs ask.
static unsigned func_held(void) { return U32(0x46c7dd26u) && !U32(0x800000a0u); }

// Stock draws the knob or switch; only the value is ours. A short range still turns the whole dial.
typedef void (*stock_widget)(uintptr_t, int, int, int, unsigned, const void *, void *);
static uint8_t drawn_knob, drawn_value;
static void text_drawn(char *s, int v) { (void)v; knobs[drawn_knob].text(s, drawn_value); }
static int dial(unsigned k, int v) { return v*127/(knobs[k].count - 1); }
static void control(uintptr_t x, int y, int slot, unsigned k, int value, unsigned flags, void *surface) {
    uint32_t draw = 0x400479b4u;
    void (*text)(char *, int) = knobs[k].text;
    if (knobs[k].count < 5) draw = modwerk_page_widget(knobs[k].count);
    else if (knobs[k].count < 128 && value >= 0) {
        if (value >= knobs[k].count) value = knobs[k].count - 1;
        drawn_knob = (uint8_t)k; drawn_value = (uint8_t)value;
        text = text_drawn;
        value = dial(k, value);
    }
    ((stock_widget)(uintptr_t)draw)(x, y, slot, value, flags, (const void *)(uintptr_t)text, surface);
}
static unsigned stored(unsigned k, int *value) {
    unsigned track = U8(0x100b14ccu) & 7u;
    if (!bank_ready()) return 0;
    const volatile uint8_t *part = (const volatile uint8_t *)(uintptr_t)current_part();
    if (!ours(part, track)) return 0;
    *value = (int)setting(part, track, k);
    return 1;
}
static void page_number(uintptr_t x, int y, void *surface) {
    char s[4] = {(char)('1' + view), '/', '0' + SETUP_PAGES, 0};
    ((void (*)(void *, uintptr_t, int, uintptr_t, int, int))(uintptr_t)0x40012254u)(surface, x - 15, y + 18, x - 3, y + 24, 0);
    ((void (*)(uint32_t, void *, uintptr_t, int, int, const char *))(uintptr_t)0x40012bd8u)(0x400ba876u, surface, x - 14, y + 19, -1, s);
}
static void widget(uintptr_t x, int y, int slot, int value, unsigned flags, const void *text, void *surface) {
    unsigned k = 6u + 6u*view + ((unsigned)slot < 6u ? (unsigned)slot : 0u);
    (void)text;
    stored(k, &value);
    control(x, y, slot, k, value, knobs[k].count < 5 ? flags : 8u, surface); // with its number
    if (!slot) page_number(x, y, surface);
}
static void main_widget(uintptr_t x, int y, int slot, int value, unsigned flags, const void *text, void *surface) {
    (void)text;
    control(x, y, slot, (unsigned)slot < 6u ? (unsigned)slot : 0u, value, flags, surface);
}
static void layer_widget(uintptr_t x, int y, int slot, int value, unsigned flags, const void *text, void *surface) {
    unsigned k = layer[(unsigned)slot < 6u ? slot : 0];
    (void)text;
    stored(k, &value);
    // Bit 1 is stock's small page, beside the keys of CHROMATIC and SLOTS: a number and no dial.
    control(x, y, slot, k, value, flags & 2u ? flags & ~1u : 8u, surface);
}
static unsigned change(unsigned k, int delta);
static volatile uint32_t keys_down, strike_seq;
static volatile uint8_t strikes[16]; // each key's presses, counted by the panel task; play() keeps its own count
static volatile uint8_t setup_dirty = 1;
static uint8_t scenes_down;
// FUNC + knob. A held trig or scene still locks the knob's own control. The value handed back is the SRC byte's.
static int layer_edit(int slot, int delta, int value) {
    unsigned locking = scenes_down || (keys_down && U32(0x460d16f0u) != 1);
    if (func_held() && !locking && (unsigned)slot < 6u) {
        change(layer[slot], delta);
        return value;
    }
    return ((int (*)(int, int, int))(uintptr_t)0x4003240cu)(slot, delta, value); // stock's stepper
}

static void setup_page(const volatile uint8_t *flex) {
    static const char name[] = "V25"; // the build, beside the machine's name on every SRC page. Raise it with each build.
    for (unsigned n = 0; n < PAGES; n++) {
        uint8_t *to = page[n];
        unsigned own = n && n < LAYER ? n - 1 : 0;
        for (unsigned i = 0; i < MODWERK_PAGE_BYTES; i++) to[i] = flex[i];
        for (unsigned i = 0; i < sizeof name; i++) to[0x41+i] = (uint8_t)name[i];
        // Slot 0 stays the stock pitch widget.
        for (unsigned i = 1; i < 12; i++) {
            unsigned k = i < 6 ? i : i + 6*own;
            modwerk_page_control(to,i,knobs[k].name,i < 6 ? knobs[k].start : 0,knobs[k].count,knobs[k].text);
            if (i > 5) modwerk_page_put32(to,0x132u + 4u*i,(uint32_t)(uintptr_t)widget);
            else if (i == P_OCT1 || i == P_OCT2) modwerk_page_put32(to,0x132u + 4u*i,(uint32_t)(uintptr_t)main_widget);
        }
        // The layer keeps the SRC controls' ranges: stock still stores the byte its knob returns.
        if (n == LAYER) for (unsigned i = 0; i < 6; i++) {
            for (unsigned c = 0; c < 5; c++) to[0x4eu + 6*i + c] = (uint8_t)knobs[layer[i]].name[c];
            modwerk_page_put32(to,0x132u + 4u*i,(uint32_t)(uintptr_t)layer_widget);
            modwerk_page_put32(to,0x162u + 4u*i,(uint32_t)(uintptr_t)layer_edit);
        }
        modwerk_page_put32(to,0x1c2,0x1111);
        modwerk_page_put32(to,0x1c6,0x11111111);
    }
}
static uint32_t descriptor(unsigned n) {
    static unsigned ready;
    if (!ready) {
        setup_page((const volatile uint8_t *)(uintptr_t)0x400d3176u);
        ready = 1;
    }
    return (uint32_t)(uintptr_t)(page[n] + 0x38);
}
static uint32_t track_page(const volatile uint8_t *slot) { (void)slot; return descriptor(func_held() ? LAYER : 0); }
static uint32_t setup_view(uint32_t stock) { (void)stock; shown = 1; return descriptor(1u + view); }
// Stock's SRC SETUP window: the window in front, its open mark, and the drawer its own encoders end in.
static unsigned setup_open(void) { return U32(0x400bcd14u) == 0x400bb7c8u && U32(0x400bb7d0u); }
static void setup_draw(void) { ((void (*)(void))(uintptr_t)U32(0x400bb7f4u))(); }
static void redraw(void) { ((void (*)(int))(uintptr_t)0x4004d948u)(-1); }
// Picking a machine changes the Part, but the values the sound reads only follow a turned knob. So when a track
// of this Part becomes FLOAT or stops being it, its six SRC bytes go to its live values too.
static void follow_pick(void) {
    static uint32_t seen;
    static uint8_t mine;
    if (!bank_ready()) { seen = 0; return; }
    uint32_t at = current_part();
    const volatile uint8_t *part = (const volatile uint8_t *)(uintptr_t)at;
    unsigned now = 0;
    for (unsigned t = 0; t < 8; t++) now |= (ours(part, t) ? 1u : 0u) << t;
    if (at == seen) for (unsigned t = 0; t < 8; t++) if ((now ^ mine) >> t & 1) {
        unsigned machine = part[0x22 + t];
        if (machine < 5) for (unsigned i = 0; i < 6; i++) { // as stock's knob does (0x40055182, 0x400551b6)
            unsigned v = part[0x2a + 30*t + 6*machine + i];
            ((volatile uint8_t *)(uintptr_t)0x80000810u)[72*t + i] = (uint8_t)v;
            ((volatile uint16_t *)(uintptr_t)0x80000a50u)[32*t + i] = (uint16_t)(v << 8);
        }
    }
    seen = at; mine = (uint8_t)now;
}
static void shapes_make(void);
// The base decides a controller's first lease in full: 24 to 33 % of a frame on an MKII, some 8 after that. Asked for on
// the first trig it took the frame to 124-136 %, a click, and no render runs before that trig. So the panel task asks
// while the track is silent, and again each second, since a module installed meanwhile makes the base decide anew.
enum { LEASE_ONLY = 0x100, LEASE_TICKS = 64 };
static unsigned tail; // frames that still write the record
int float_render(unsigned track, unsigned ping, unsigned start, unsigned end);
static void lease_ready(unsigned mine) {
    static uint8_t wait;
    if (!mine) { wait = 0; return; }
    if (wait && --wait) return;
    if (tail || float_sounding(&player)) return;
    if (!float_render(LEASE_ONLY,0,0,16)) wait = LEASE_TICKS;
}
static unsigned in_part(void) {
    unsigned n = 0;
    if (bank_ready()) for (unsigned t = 0; t < 8; t++) n += ours((const volatile uint8_t *)(uintptr_t)current_part(),t) != 0;
    return n;
}
static void ui_tick(void) {
    follow_pick();
    lease_ready(in_part());
    shapes_make();
    static uint8_t held;
    unsigned now = func_held() != 0;
    if (!setup_open()) view = shown = 0;
    if (now != held) { held = (uint8_t)now; redraw(); }
}

// A switch takes two clicks a step, so it does not run away.
static unsigned turned(unsigned k, unsigned v, int delta) {
    static int8_t rest, last = -1;
    if (last != (int)k || (rest ^ delta) < 0) rest = 0;
    last = (int8_t)k;
    if (knobs[k].count < 5) {
        delta = delta > 2 ? 2 : delta < -2 ? -2 : delta;
        rest = (int8_t)(rest + delta);
        delta = rest/2;
        rest = (int8_t)(rest - 2*delta);
    }
    int to = (int)v + delta;
    return to < 0 ? 0 : to >= knobs[k].count ? knobs[k].count - 1u : (unsigned)to;
}
static unsigned change(unsigned k, int delta) {
    unsigned track = U8(0x100b14ccu) & 7u, n = U8(0x100b14cfu) & 3u;
    if (!bank_ready()) return 0;
    volatile uint8_t *part = (volatile uint8_t *)(uintptr_t)current_part();
    if (!ours(part, track)) return 0;
    set_setting(part, (volatile uint8_t *)(uintptr_t)current_mirror(), track, k, turned(k, setting(part, track, k), delta));
    setup_dirty = 1;
    // The Part has changed: stock's own marks for that (0x40054fb2).
    uintptr_t bank = U32(0x46c82456u);
    *(volatile uint8_t *)(bank + 0x95048u) |= (uint8_t)(1u << n);
    *(volatile uint8_t *)(uintptr_t)0x100b145eu |= (uint8_t)(1u << n);
    *(volatile uint32_t *)(bank + 0x9b332u) = 1;
    *(volatile uint32_t *)(uintptr_t)0x100f8598u = 1;
    return 1;
}

static unsigned setup_knob(unsigned index, int delta) { return index < 6 && change(6u + 6u*view + index, delta); }

void float_stop(void) { reset_requested = 1; }
static volatile uint8_t last_key;
// Observe keys without consuming them. STOP silences, but not FUNC + STOP (paste).
int float_key(int code, int pressed) {
    static int function, taken;
    if (code == 0x2d) function = pressed;
    if (code == 0x19 || code == 0x1a) {
        unsigned bit = code == 0x19 ? 1u : 2u;
        scenes_down = (uint8_t)(pressed ? scenes_down | bit : scenes_down & ~bit);
    }
    // SRC SETUP has three pages: LEFT and RIGHT turn them. SRC steps on, and after the last goes back to SRC as
    // stock does. The machine list keeps UP and DOWN; on another machine's row the arrows are stock's.
    if (pressed && (code == 0x20 || code == 0x33)) shown = 0;
    if (pressed && !function && (code == 0x22 || code == 0x21 || code == 0x34) && shown && setup_open() && bank_ready()
            && ours((const volatile uint8_t *)(uintptr_t)current_part(), U8(0x100b14ccu))
            && (code != 0x22 || view + 1 < SETUP_PAGES)) {
        if (code == 0x34) view = (uint8_t)(view ? view - 1 : 0);
        else if (view + 1 < SETUP_PAGES) view++;
        setup_draw();
        taken = code;
        return 1;
    }
    if (!pressed && taken && code == taken) { // stock closes the window on a release whose press it never saw
        taken = 0;
        return 1;
    }
    if (code == 0x27 && pressed && !function) float_stop();
    if (code >= 0 && code < 16) {
        if (pressed) { last_key = (uint8_t)code; strikes[code]++; strike_seq++; keys_down |= 1u << code; }
        else keys_down &= ~(1u << code);
    }
    return 0;
}

// Chords on a step. PTCH's lock holds the lowest note as always; the step's lock byte 30, which no audio page uses,
// holds the notes above it. It copies, clears and saves with the step. A byte names 254 of the shapes the sixteen
// keys can make (1 to 254; 0 and 255 are none): two notes up to 15 semitones apart, three within an octave, four within 11, and these with an octave.
enum { NO_LOCK = 255, CHORD_SLOT = 30, SHAPES = 254, TOGETHER = 6600000 }; // 50 ms of the 132 MHz timer
static uint16_t shapes[SHAPES]; // bit n: a note n semitones above the lowest
static volatile uint8_t shapes_ready;
static void shapes_make(void) {
    static const uint16_t octave[8] = {0x1091,0x1089,0x1121,0x1221,0x1109,0x1211,0x10a1,0x1085};
    if (shapes_ready) return;
    unsigned n = 0;
    for (unsigned a = 1; a < 16; a++) shapes[n++] = (uint16_t)(1u | 1u << a);
    for (unsigned b = 2; b < 13; b++) for (unsigned a = 1; a < b; a++) {
        shapes[n++] = (uint16_t)(1u | 1u << a | 1u << b);
        if (b < 12) for (unsigned c = b + 1; c < 12; c++) shapes[n++] = (uint16_t)(1u | 1u << a | 1u << b | 1u << c);
    }
    for (unsigned i = 0; i < 8; i++) shapes[n++] = octave[i];
    shapes_ready = 1;
}
// The shape of these notes above the lowest, without the highest ones if there is none for all. raw: five a semitone.
static unsigned shape_of(const uint8_t *raw, unsigned n, unsigned *lowest) {
    unsigned low = raw[0], mask = 0;
    for (unsigned i = 1; i < n; i++) if (raw[i] < low) low = raw[i];
    for (unsigned i = 0; i < n; i++) if ((raw[i] - low)/5u < 16) mask |= 1u << (raw[i] - low)/5u;
    *lowest = low;
    for (unsigned top = 15; top && mask != 1; top--) {
        for (unsigned i = 0; i < SHAPES; i++) if (shapes[i] == mask) return i + 1;
        mask &= ~(1u << top);
    }
    return NO_LOCK;
}

// The chord of the trig that has just started. Stock has no saved value for the slot, so a step without the lock leaves an
// unrelated byte there; its mask says which slots the trig locked. Read once: the slot then says none until the next lock.
static unsigned take_shape(uint32_t locked, volatile uint8_t *live) {
    unsigned shape = locked >> CHORD_SLOT & 1 ? *live : 0;
    *live = 0;
    return shape == NO_LOCK ? 0 : shape;
}

static struct { uint8_t raw[FLOAT_VOICES], n; uint16_t codes; int step; uint32_t context, time; unsigned track; } chord;
#ifdef __m68k__
static int place(unsigned track, uint32_t context) { // stock's recorder puts the trig; FUNC held, its other one
    return ((int (*)(unsigned, uint32_t))(uintptr_t)(U32(0x46c7dd26u) ? 0x4004271cu : 0x40042d1cu))(track, context);
}
static void lock(unsigned track, unsigned slot, unsigned value, int step, uint32_t context) {
    ((void (*)(unsigned, unsigned, unsigned, int, uint32_t))(uintptr_t)0x40042158u)(track, slot, value, step, context);
}
#else
static int place(unsigned, uint32_t);
static void lock(unsigned, unsigned, unsigned, int, uint32_t);
#endif
// A CHROMATIC key goes to the live recorder. Keys struck together are one step, even when the step ends between them;
// so is a key added to held ones within their step. Any other key is a new note, as in stock.
static void record_key(unsigned track, unsigned raw, uint32_t context, uint32_t now) {
    unsigned same = chord.n && chord.n < FLOAT_VOICES && chord.track == track;
    int step = chord.step;
    if (!same || now - chord.time > TOGETHER) {
        step = place(track, context);
        if (step < 0) { chord.n = 0; return; }
        if (!same || step != chord.step || !(chord.codes & keys_down)) chord.n = chord.codes = 0;
        chord.track = track; chord.step = step; chord.context = context;
    }
    unsigned i = 0, low;
    while (i < chord.n && chord.raw[i] != raw) i++;
    if (i == chord.n) chord.raw[chord.n++] = (uint8_t)raw;
    chord.codes |= (uint16_t)(1u << last_key);
    chord.time = now;
    unsigned shape = shape_of(chord.raw, chord.n, &low);
    lock(track, 0, low, step, chord.context);
    lock(track, CHORD_SLOT, shape, step, chord.context);
}
#ifdef __m68k__
void float_record_key(unsigned track, unsigned raw) { record_key(track, raw, U32(0x46c7e956u), TIMER()); }
static int record_claims(unsigned arg) {
    (void)arg;
    unsigned track = U8(0x100b14ccu);
    return shapes_ready && bank_ready() && ours((const volatile uint8_t *)(uintptr_t)current_part(), track);
}
// In place of stock's recorder calls at 0x4004fce0: d2 the track, a2 the raw pitch. Then stock goes on to the MIDI note.
void float_record_entry(void);
__asm__(".text\n.globl float_record_entry\nfloat_record_entry:\n"
    "\tmove.l %a2,-(%sp)\n\tmove.l %d2,-(%sp)\n\tjsr float_record_key\n\taddq.l #8,%sp\n\tjmp 0x4004fd3e\n");
const struct modwerk_take float_take_record = {record_claims, (const void *)float_record_entry};
#endif

static void forget(volatile uint8_t *part, volatile uint8_t *mirror, unsigned track) {
    for (unsigned k = 6; k < P_COUNT; k++) part[setting_at(track, k)] = mirror[setting_at(track, k)] = 0;
}
static void leave(unsigned track) {
    float_stop();
    setup_dirty = 1;
    if (!bank_ready()) return;
    volatile uint8_t *part = (volatile uint8_t *)(uintptr_t)current_part();
    if (ours(part, track)) forget(part, (volatile uint8_t *)(uintptr_t)current_mirror(), track);
}

struct input {
    uint16_t pitch;             // SRC A with locks and modulation, 8.8
    uint8_t knob[P_INPUTS];     // PTCH here is the knob itself
    uint8_t trigger, held;      // held: the chromatic key the OS is playing, plus one
    uint8_t chromatic, base;    // base: the note of the first trig key, from CHROMATIC's octave
    uint8_t shape;              // the step's chord, 0 or NO_LOCK for none
};
enum { KEY_MINIMUM = 276 };     // a quick tap still sounds for 100 ms

// A chromatic key, a MIDI note and a parameter lock all arrive as a value of SRC A that is not
// the knob's. They play that note and the knob transposes it.
static void play(const struct input *in) {
    if (reset_requested) {
        float_stop_all(&player);
        reset_requested = 0;
    }
    uint32_t down = in->chromatic ? keys_down : 0;
    float_keys(&player,down,KEY_MINIMUM);
    static uint8_t heard[16];
    static uint32_t seen_seq;
    if (!in->chromatic) {
        uint32_t seq = strike_seq;
        if (seq != seen_seq) {
            seen_seq = seq;
            for (unsigned i = 0; i < 16; i++) heard[i] = strikes[i];
        }
    }
    if (!in->trigger) return;
    unsigned raw = in->pitch >> 8, owner = FLOAT_TIMED;
    unsigned struck = 0;
    for (unsigned i = 0; i < 16; i++)
        if (strikes[i] != heard[i] && (down >> i & 1)) struck++;
    unsigned key = (in->held && raw == 5u*(in->held - 1u) + 4u) || (in->chromatic && struck && (down >> last_key & 1));
    if (key && in->chromatic && (down >> last_key & 1)) owner = last_key;
    if (owner < 16) {
        // Several keys in one scan share a trig, so each key struck since the last one starts here. A key whose own
        // trig comes after that is already sounding.
        for (unsigned i = 0; i < 16; i++) {
            uint8_t n = strikes[i];
            unsigned semitone = in->base + i;
            if (n == heard[i]) continue;
            heard[i] = n;
            if (!(down >> i & 1)) continue;
            // Follow stock's (possibly scale-quantized) pitch for a single struck key so preview matches recording.
            int rel = (struck == 1u && raw <= 124) ? (int)raw - 64 : 5*(int)semitone + 4 - 64;
            if (struck != 1u && semitone > 24) continue;
            float_note_off(&player,i);
            float_note_on(&player,rel,i,in->knob);
        }
        return;
    }
    float_note_off(&player,owner);
    int locked = key || (!(in->pitch & 255) && raw != in->knob[P_PTCH]);
    int rel = locked ? (int)raw - 64 : 0;
    float_note_on(&player,rel,owner,in->knob);
    if (locked && !key && in->knob[P_VOIC] == POLY && in->shape && in->shape <= SHAPES && shapes_ready)
        for (unsigned i = 1; i < 16; i++)
            if (shapes[in->shape - 1] >> i & 1) float_note_on(&player,rel + 5*(int)i,owner,in->knob);
}

// Every trig restarts the track's own AMP envelope, which cuts into the notes already sounding: a click at each new
// key. So while that envelope is open a trig only starts FLOAT's note, and a key's release leaves it open for the
// others. word: the track's command to the DSP (stock's start at 0x4000d4aa edits it at this point too).
enum { CMD_TRIG = 0x80, CMD_GATE = 0x40, CMD_RELEASE = 0x20, CMD_HOW = 0x1f };
static unsigned command(unsigned word, unsigned sounding, unsigned *open) {
    if (sounding && *open && word & CMD_TRIG) word = (word & ~(unsigned)(CMD_TRIG | CMD_RELEASE | CMD_HOW)) | CMD_GATE;
    else if (sounding && *open && word & CMD_RELEASE) word = (word & ~(unsigned)CMD_RELEASE) | CMD_GATE;
    *open = word & (CMD_TRIG | CMD_GATE);
    return word;
}

// A new track's REL is INF, which for a sample means: to its end. A note here would ring for 20 s, so INF is a short tail.
static uint8_t amp_release(unsigned rel) { return (uint8_t)(rel == 127 ? 66 : rel); }
static void read_input(struct input *in, unsigned track, unsigned trigger) {
    const volatile uint16_t *live = (const volatile uint16_t *)(uintptr_t)U32(0x800062a8u);
    uint32_t part = current_part();
    static uint32_t last_part;
    static uint8_t turn, last_track = 255;
    in->pitch = live[0];
    in->knob[0] = U8(part + 0x2au + 30u*track + 6u) & 127;
    for (unsigned k = 1; k < 6; k++) in->knob[k] = live[k] >> 8 & 127;
    // The AMP page's own, with its locks: the copy behind `live` holds only SRC and the LFOs.
    const volatile uint8_t *amp = (const volatile uint8_t *)(uintptr_t)(0x80000a50u + 64u*track + 24u);
    in->knob[P_ATK] = amp[0] & 127;
    in->knob[P_REL] = amp_release(amp[4] & 127);
    for (unsigned k = P_OCT1; k <= P_OCT2; k++) if (in->knob[k] > 6) in->knob[k] = 6;
    // The setup pages follow at once on a knob turn, trigger or Part change, and within 12 ms otherwise.
    if (trigger || setup_dirty || part != last_part || track != last_track || !(turn++ & 31u)) {
        setup_dirty = 0; last_part = part; last_track = (uint8_t)track;
        const volatile uint8_t *p = (const volatile uint8_t *)(uintptr_t)part;
        for (unsigned k = 6; k < P_COUNT; k++) in->knob[k] = (uint8_t)setting(p, track, k);
    }
    in->trigger = trigger != 0;
    in->held = U8(0x460d171du + track);
    in->chromatic = U32(0x460d16f0u) == 1;
    in->base = (uint8_t)(12u*(U32(0x400beba2u) & 3u));
}

// Every track's step starts in the same frame, the longest one, and starting a note is this machine's dearest work. So a
// trig is read in its own frame, locks and chord included, and its note starts in the next one, 0.36 ms later. STOP
// drops a waiting note, and so does a pause in the renders (the frame guard's), or it would sound out of time.
enum { WAIT_TICKS = 1320000 }; // 10 ms
static void swap_input(struct input *a, struct input *b) { // a module has no memcpy for the compiler to call
    volatile uint8_t *x = (volatile uint8_t *)a, *y = (volatile uint8_t *)b;
    for (unsigned i = 0; i < sizeof *a; i++) { uint8_t was = x[i]; x[i] = y[i]; y[i] = was; }
}
static void start_later(struct input *in, unsigned was_reset) {
    static struct input wait;
    static uint32_t since;
    uint32_t at = TIMER();
    if (was_reset || at - since >= WAIT_TICKS) wait.trigger = 0;
    if (!in->trigger && !wait.trigger) return;
    if (!wait.trigger) { // it waits; the frame goes on with the same controls and no trig
        swap_input(in,&wait);
        for (unsigned i = 0; i < P_INPUTS; i++) ((volatile uint8_t *)in->knob)[i] = wait.knob[i];
        in->pitch = wait.pitch; in->held = wait.held; in->chromatic = wait.chromatic; in->base = wait.base;
        in->trigger = in->shape = 0;
    } else swap_input(in,&wait); // the waiting one plays; a trig of this frame waits in its place
    since = at;
}

// Two segments per track. Only the completed frame advances the envelopes.
typedef int (*silent_source)(unsigned, unsigned, unsigned, unsigned);

// Development readings in timer counts (132 MHz, 47891 a frame), behind the machine's record: frames rendered,
// frames refused the lease, then the longest and the summed begin, work and end.
extern struct float_machine_data { struct modwerk_machine_setup setup; volatile uint32_t meter[8]; } float_data;
static void measure(unsigned i, uint32_t t) {
    if (t > float_data.meter[2 + i]) float_data.meter[2 + i] = t;
    float_data.meter[5 + i] += t >> 4;
}
static int __attribute__((noinline)) end_frame(struct mw_controller_write_lease *lease) {
    return modwerk_controller_write_end(lease) == 1 ? 0 : -1;
}

// While the pattern plays, stock holds a live key back for the trig quantize of the sample slot the track points at
// (0x40005030). FLOAT plays no sample: its key starts on the next frame. The caller is the interrupt that empties this list.
static void play_now(unsigned track) {
    volatile uint32_t *wait = (volatile uint32_t *)(uintptr_t)(0x8000186eu + 4u*track), *how = wait + 8;
    if (!*wait || !(*how & 0x100u)) return;
    *(volatile uint32_t *)(uintptr_t)(0x46c80354u + 4u*track) = *how & 0xffu;
    *wait = *how = 0;
    if (U32(0x460d16f0u) != 1 || !keys_down) return;
    // Stock notes a key as held only when it starts at once, and the trig of a key just before may have used up the pitch.
    volatile uint8_t *pitch = (volatile uint8_t *)(uintptr_t)(0x46c7dfdau + 32u*track);
    unsigned semitone = 12u*(U32(0x400beba2u) & 3u) + last_key;
    if (*pitch == NO_LOCK && semitone <= 24) *pitch = (uint8_t)(5u*semitone + 4u);
    if (*pitch <= 124) *(volatile uint8_t *)(uintptr_t)(0x460d171du + track) = (uint8_t)((*pitch - 4u)/5u + 1u);
}
int float_render(unsigned track, unsigned ping, unsigned start, unsigned end) {
    struct mw_controller_write_lease lease __attribute__((aligned(4)));
    static struct input in;
    static unsigned open;
    uint32_t rec[FLOAT_LONGS], work_pre = 0;
    unsigned trigger = 0, sounding = 0, was_reset = 0;
    silent_source silence = (silent_source)(uintptr_t)0x400047f0u;
    if (track == LEASE_ONLY) goto ask;
    if (track >= 8 || start > end || end > 16) return 0;
    if (end != 16) return silence(track,ping,start,end);
    play_now(track);
    trigger = U8(0x46104d0cu + track) & 16u;
    // The step's chord lock stays in the track's live values until the next one: used once.
    volatile uint8_t *live = (volatile uint8_t *)(uintptr_t)(0x80000a50u + 64u*track + 2u*CHORD_SLOT);
    unsigned shape = trigger ? take_shape(U32(0x80001538u + 4u*track),live) : 0;
    if (trigger && raise_ev_trig_muted && (raise_ev_trig_muted() & (1u << track))) trigger = 0;
    // A write lease costs more than the voices do, so none is taken once both copies of the record are
    // silent. The Part's signature keeps the engine placed meanwhile (controller_board.c, use_tick).
    sounding = float_sounding(&player), was_reset = reset_requested;
    if (trigger || was_reset || sounding) tail = 4;
    if (!tail) return silence(track,ping,start,end);
    // Compute the DSP record before taking the write lease, so the interrupt-locked span only copies the finished words.
    uint32_t tw0 = TIMER();
    read_input(&in,track,trigger);
    in.shape = (uint8_t)shape;
    start_later(&in,was_reset);
    play(&in);
    float_record(&player,in.knob,rec);
    work_pre = TIMER() - tw0;
ask:;
    uint32_t t0 = TIMER();
    if (modwerk_controller_write_begin((uintptr_t)float_render, 16, &lease) != 1) {
        if (track == LEASE_ONLY) return -1;
        float_data.meter[1]++;
        return silence(track,ping,start,end);
    }
    if (track == LEASE_ONLY) return end_frame(&lease);
    uint32_t t1 = TIMER();
    volatile uint32_t *volatile *cursor = (volatile uint32_t *volatile *)(uintptr_t)0x80001c80u;
    volatile uint32_t *dst = *cursor;
    unsigned words = 4 + 2*(end-start);
    for (unsigned i = 0; i < words; i++) dst[i] = 0;
    volatile uint16_t *cmd = (volatile uint16_t *)(uintptr_t)(0x8000014cu + 512u*(ping & 1) + 64u*track);
    *cmd = (uint16_t)command(*cmd,!was_reset && sounding,&open);
    volatile uint32_t *out = (volatile uint32_t *)(uintptr_t)(0x80001c90u + (ping & 1)*0xa80u + track*336u);
    for (unsigned i = 0; i < FLOAT_LONGS; i++) out[i] = rec[i];
    if (tail) tail--;
    *cursor = dst + words;
    uint32_t t2 = TIMER();
    int done = end_frame(&lease);
    float_data.meter[0]++;
    measure(0, t1 - t0); measure(1, work_pre + (t2 - t1)); measure(2, TIMER() - t2);
    return done;
}

struct float_machine_data float_data = {.setup = {.machine = {
    .abi = MODWERK_MACHINE_ABI, .sig = {'F','L'}, .sig_lo = 1, .sig_hi = 1, .label = "DRSYNTH",
    .flags = MODWERK_MACHINE_PROTECT | MODWERK_MACHINE_LIST | MODWERK_MACHINE_SETUP_ALL | MODWERK_MACHINE_SETUP_PAGE,
    .defaults = defaults, .admit_track = admit, .track_page = track_page, .ui_tick = ui_tick,
    .leave = leave, .render = float_render,
    .source_kind = 1, // RUNTIME_EXECUTED. With no priced engine, the base refuses assignment.
    .reserved = {28}, // Measured on MKII (A03 medium pattern vs stock): +27.1 % mean frame interrupt, +27.0 % longest frame.
}, .page = setup_view, .knob = setup_knob}};
