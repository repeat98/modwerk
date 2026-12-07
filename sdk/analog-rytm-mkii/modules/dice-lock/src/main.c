// SPDX-License-Identifier: GPL-3.0-or-later
// DICE LOCK for the Analog Rytm MKII (OS 1.74): hold a parameter's knob and turn LEVEL. The
// parameter takes a random value on each step, written as a stock p-lock a couple of steps
// ahead of the sequencer, so the Rytm's own tempo, track speed and swing play it. Let go of the
// knob and the last bar's values stay as plain p-locks on every bar of the pattern; NO while
// the knob is held puts the locks back as they were.
//
// Any knob on the SRC, SMPL, FLTR, AMP and LFO pages; up to eight parameters keep their own dice.

#include <stdint.h>
#include "ar2-1.74.h"

#define DL_UI __attribute__((cold))

typedef unsigned long word_t;
typedef word_t (*word0_t)(void);
typedef word_t (*word1_t)(word_t);
typedef word_t (*word2_t)(word_t, word_t);
typedef unsigned (*is_key_held_t)(int key);
typedef int (*step_lock_set_t)(void *track, int step, int word, int value, int fine);
typedef int (*step_lock_get_t)(void *track, int step, int word, int unused);
typedef unsigned char (*step_test_t)(void *track, int step);   // stock sets the low byte only
typedef void (*step_make_t)(void *track, int step, int on);
typedef unsigned char (*step_flag_get_t)(void *track, int step, int mask);
typedef void (*step_flag_set_t)(void *track, int step, int mask, int on);
typedef int (*id_word_t)(int id);
typedef const int *(*page_info_t)(int page);
typedef int (*set_read_t)(void *set, int id);
typedef void (*notice_t)(void *self, void *info);
typedef void (*text_draw_t)(void *bmp, void *font, int x, int y, int centred, int a5,
                            const char *width, const char *fmt, ...);

#define PROJECT ((word0_t)PROJECT_SINGLETON_AT)
#define PROJECT_SEQ ((word1_t)PROJECT_SEQ_AT)
#define SELECTED_TRACK ((word1_t)SELECTED_TRACK_AT)
#define KIT_PARAM_SET ((word2_t)KIT_PARAM_SET_AT)
#define IS_KEY_HELD ((is_key_held_t)IS_KEY_HELD_AT)
#define PATTERN_OF ((word1_t)PATTERN_OF_AT)
#define PATTERN_TRACK ((word2_t)PATTERN_TRACK_AT)
#define STEP_LOCK_SET ((step_lock_set_t)STEP_LOCK_SET_AT)
#define STEP_LOCK_GET ((step_lock_get_t)STEP_LOCK_GET_AT)
#define STEP_AUDIBLE ((step_test_t)STEP_AUDIBLE_AT)
#define STEP_LOCK_TRIG ((step_test_t)STEP_LOCK_TRIG_AT)
#define STEP_MAKE_LOCK_TRIG ((step_make_t)STEP_MAKE_LOCK_TRIG_AT)
#define STEP_FLAG_GET ((step_flag_get_t)STEP_FLAG_GET_AT)
#define STEP_FLAG_SET ((step_flag_set_t)STEP_FLAG_SET_AT)
#define ID_FINE ((id_word_t)ID_FINE_AT)
#define PAGE_INFO ((page_info_t)PAGE_INFO_AT)
#define TEXT_DRAW ((text_draw_t)TEXT_DRAW_AT)
#define TEXT_FONT ((word1_t)TEXT_FONT_AT)

#define U8(a) (*(volatile unsigned char *)(a))
#define U16(a) (*(volatile unsigned short *)(a))
#define U32(a) (*(volatile unsigned long *)(a))

// Keys and events.
#define KEY_PUSH_A 0x70             // a knob's own button, A..H, 0x70..0x77
#define KEY_NO 0x45
#define KEY_YES 0x44
#define KEY_FUNC 0x80
#define KEY_FIX 0xb3
#define KEY_SAMPLER 0xb4
#define KEY_LFO 0x35
#define KEY_QPER 0xb1
#define KEY_TRK 0x86
#define KEY_RTRG 0x85
#define TRIG_KEYS 16
#define EV_KEY 12                   // key event + 12: the key
#define EV_FLAGS 16                 // + 16: bit 0 down, clear on the release; 8 a repeat
#define PRESSED 1
#define REPEAT 8
#define ENC_KNOB 12                 // encoder event + 12: 0..7 A..H, 8 LEVEL
#define ENC_COUNT 16                // + 16: the count after acceleration, may be 0
#define ENC_LEVEL 8
#define BRAIN_VIEWS 32              // brain + 32: the view manager
#define MANAGER_LIST 20
#define MANAGER_LAST 24
#define NODE_PREV 4
#define NODE_VIEW 8
#define CTRL_REDRAW 0x20

// The parameter this prototype takes.
// The sound pages: 0 SRC, 3 LFO, 4 and 5 SMPL, 6 FLTR, 7 AMP
#define TRACKS 12                   // the sound tracks; 12 is the FX track

// The parameter id table: 52 bytes a row, + 4 the sound's word, + 8 and + 12 the range.
#define ID_ROW 52
#define ID_WORD 4
#define ID_MIN 8
#define ID_MAX 12
#define ID_SHORT 48                 // the short name, as FRQ
#define SET_SOUND 0x18              // parameter set: its live sound's source
#define VT_LIVE 0x28                // source: the live sound
#define SOUND_MACHINE 0x68          // live sound: machine byte
#define KEY_PAGE_TRIG 0x30          // the page keys TRIG, SRC, SMPL, FLTR, AMP, LFO
#define KEY_PAGE_SRC 0x31
#define KEY_PAGE_LFO 0x35
#define MACHINE_PAGE 36             // a machine's SRC page: name, 8 ids
#define MACHINES_LAST 52
#define PAGE_SRC 0                  // the machine's page: it asks no page info

// The pattern and its locks.
#define PROJECT_KIT 352
#define VT_READ 0x28                // parameter set: read(set, id), 8.8
#define PATTERN_BYTES 85760
#define PATTERN_LENGTH 0x14eb3      // s16, the pattern's steps; 1 is INF
#define PATTERN_PER_TRACK 0x14eb9   // 1: each track has its own length and speed
#define PATTERN_SPEED 0x14eba
#define TRACK_BYTES 917
#define TRACK_LENGTH 709
#define TRACK_SCALE 849             // the PAD SCALE: 0xff chromatic, then IONIAN.. in the menu's order
#define TRACK_KEY 850               // its key, 0 C .. 11 B
#define TRACK_SPEED 711
#define PATTERN_LOCKS 44            // pattern track + 44: the pattern's locks
#define LOCKS_DATA 0x28             // locks: their live matrix
#define VT_NOTICE 16                // the locks' change notice
#define MATRIX_TRACK 5674           // bytes a track, 88 a step, 2 a word
#define MATRIX_STEP 88
#define MATRIX_FINE 5632            // + word: the row has fine bits
#define WORDS 42
#define STEP_COUNT 84                // step + 84: a long, how many words the step locks
#define ROWS 71                     // stock stores 72 rows and uses 71
#define STEPS 64                    // a track's steps at most
#define BAR 16                      // the loop: one bar of the track's steps

#define AMOUNT_MAX 8                // squares each side
#define CLICKS 2                    // LEVEL detents a square
#define CLICKS_ZERO 4               // detents to leave 0: the centre holds
#define DICE 256                    // a dice's full swing
#define PAGE_WINDOW 50              // ticks after a page key in which its compose asks its page
#define SPAN 4                      // smooth: a new dice every 4 steps, the steps between in a ramp
#define AHEAD 2                     // steps ahead of the step word that are rolled

// ---- State ----------------------------------------------------------------


static void *views;
static char *top_node;               // the top view's node, from top_view()
static int held_knob = -1;          // the knob whose button started the gesture
static int held_id;                 // its parameter id, with a lock word
static int open;                    // the window shows
static int amount;                  // -8..8: the depth; + stepped, - smooth, both around the knob
static int pending;                 // LEVEL turns the tick has not applied yet
static int clicks;                  // LEVEL detents toward the next square
static int cancelled;               // NO: the locks went back, nothing more this hold
static int full;                    // no room for a new lock row
static int rolling;                 // this hold has its target: LEVEL sets the depth
static int asking;                  // our own page_info call: not a compose
static unsigned ticks;
static int seen_page = -1, held_page = -1;   // the sound page on screen, and the hold's
static int src_shown;                // the SRC key was the last page key: SRC asks no page info
static int page_armed = 1;          // page info names the page: until boot's first page key, and
static unsigned page_until;         // for PAGE_WINDOW ticks around each page key
static int info_page = -1;          // the last page info asked, and when
static unsigned info_tick;
static char title[24] = "DICE LOCK";
static int redraw;

static void *trk;                   // the pattern track the hold writes
static int track, word, id, fine, lo, hi, base;
static int length;                  // the track's steps
static int bar;                     // the loop's steps: BAR, or the track's length if shorter
static int speed_num = 1, speed_den = 1;    // the track's speed against the pattern's
static short dice[BAR];             // each place's dice, -DICE..DICE: rolled while held, then kept
static int next_pos = -1;           // the next step to roll while held
static short saved_dice[BAR];       // the dice before this hold, for NO
static int saved_amount;
static int following;               // the locks follow the knob: base + dice x depth
static int saved_following;
static int follow_pattern;          // the pattern the follow belongs to
static short saved[STEPS];          // each step's lock before the hold, -1 none
static unsigned char saved_trig[STEPS / 8]; // the steps that had a trig or lock trig
static unsigned char made_trig[STEPS / 8];  // the lock trigs DICE LOCK made, kept like made_slide
static unsigned char saved_made_trig[STEPS / 8];
static short pre[STEPS];            // the parameter's locks before DICE LOCK first took it, -1 none
static signed char pre_fine;
static unsigned char made_slide[STEPS / 8]; // the slides smooth set where the step had none, kept
                                            // across holds on one track and pattern
static unsigned char saved_made_slide[STEPS / 8], saved_slide[STEPS / 8]; // before the hold, for NO
static signed char saved_fine;
static unsigned seed = 0x2545f491;
static int tuned;                   // the hold's parameter is a TUN: its values keep to the pad scale

// Each parameter DICE LOCK holds keeps its own slot, so YES, NO and the follow work on every one.
// The globals above are the working copy of one slot: load() before acting on it, store() after.
// While nothing is held, each tick looks at one slot only and copies nothing unless its knob moved.
#define SLOTS 8
struct slot {
    void *trk;
    int lo, hi, base, length, bar, amount;
    unsigned age;                   // when it was last stored: the oldest goes first when all are taken
    short track, word, id;
    signed char used, following, pattern, fine, pre_fine, tuned;
    short dice[BAR];
    short pre[STEPS];
    unsigned char made_trig[STEPS / 8], made_slide[STEPS / 8];
};
static struct slot slots[SLOTS];
static int cur = -1;                // the slot the globals hold
static int next_look;               // the slot the next tick looks at
static unsigned stores;

// ---- Stock -----------------------------------------------------------------

DL_UI static int key_held(int key) { return IS_KEY_HELD(key) != 0; }

DL_UI static int any_held(int first, int last_key)
{
    int k;
    for (k = first; k <= last_key; k++)
        if (key_held(k))
            return 1;
    return 0;
}

DL_UI static int selected_track(void)
{
    return (int)SELECTED_TRACK(PROJECT_SEQ(PROJECT()));
}

DL_UI static word_t top_view(void)
{
    char *sentinel, *node;
    if (!views)
        return 0;
    sentinel = (char *)views + MANAGER_LIST;
    node = *(char **)((char *)views + MANAGER_LAST);
    while (node && node != sentinel) {
        word_t vtable = **(word_t **)(node + NODE_VIEW);
        if (vtable != POPUP_VTABLE) {
            top_node = node;
            return vtable;
        }
        node = *(char **)(node + NODE_PREV);
    }
    return 0;
}

DL_UI static const char *id_row(int i) { return (const char *)ID_TABLE_AT + ID_ROW * i; }

DL_UI static int playing(void) { return U32(PLAYING_A_AT) && U32(PLAYING_B_AT); }

DL_UI static word_t live_pattern_data(void)
{
    int index = (signed char)U8(LIVE_PATTERN_AT);
    return index < 0 ? 0 : PATTERNS_AT + (word_t)PATTERN_BYTES * index;
}

// The speeds in eighths: 2X, 3/2X, 1X, 3/4X, 1/2X, 1/4X, 1/8X.
static const unsigned char speeds[7] = { 16, 12, 8, 6, 4, 2, 1 };

DL_UI static int speed_of(int code) { return code >= 0 && code < 7 ? speeds[code] : 8; }

// The track's steps: the pattern's length, or the track's own with a length per track. A track
// at its own speed also gives its speed against the pattern's (speed_num / speed_den), so the
// step word, which counts the pattern's steps, gives the track's.
DL_UI static int track_steps(word_t pattern, int t)
{
    int steps;
    speed_num = speed_den = 1;
    if (!pattern)
        return 0;
    if (U8(pattern + PATTERN_PER_TRACK) == 1) {
        speed_num = speed_of(U8(pattern + (word_t)TRACK_BYTES * t + TRACK_SPEED));
        speed_den = speed_of(U8(pattern + PATTERN_SPEED));
        steps = U8(pattern + (word_t)TRACK_BYTES * t + TRACK_LENGTH);
    } else
        steps = (short)U16(pattern + PATTERN_LENGTH);
    return steps <= 1 || steps > STEPS ? STEPS : steps;
}

DL_UI static char *matrix(void)
{
    void *locks = *(void **)((char *)trk + PATTERN_LOCKS);
    if (!locks)
        return 0;
    return (char *)(*(word_t (**)(void *))(*(word_t *)locks + LOCKS_DATA))(locks);
}

DL_UI static void locks_notice(void)
{
    void *locks = *(void **)((char *)trk + PATTERN_LOCKS);
    if (locks)
        (*(notice_t *)(*(word_t *)locks + VT_NOTICE))(locks, 0);
}

DL_UI static int row_used(const char *data, int t, int w)
{
    int s;
    for (s = 0; s < STEPS; s++)
        if (*(const short *)(data + MATRIX_TRACK * t + MATRIX_STEP * s + 2 * w) >= 0)
            return 1;
    return 0;
}

DL_UI static int matrix_rows(const char *data)
{
    int t, w, rows = 0;
    for (t = 0; t <= TRACKS; t++)
        for (w = 0; w < WORDS; w++)
            if (row_used(data, t, w))
                rows += 1 + (data[MATRIX_TRACK * t + MATRIX_FINE + w] != 0);
    return rows;
}

// ---- The roll ----------------------------------------------------------------

DL_UI static unsigned rnd(void)
{
    seed ^= U32(MUSIC_CLOCK_AT);
    seed = seed * 1664525u + 1013904223u;
    return seed >> 8;
}

DL_UI static int clamp(int v) { return v < lo ? lo : v > hi ? hi : v; }

// The PAD SCALE menu's scales, in its order after CHROMATIC, as the notes each holds (bit n:
// n semitones above the key). Music theory, written out here.
static const unsigned short scales[] = {
    0xab5, 0x6ad, 0x5ab, 0xad5, 0x6b5, 0x5ad, 0x56b,    // Ionian .. Locrian
    0x4a9, 0x295, 0xaad, 0x9ad, 0x555, 0x4e9, 0xfad,    // pentatonic minor, major, melodic and harmonic minor, whole tone, blues, combo minor
    0x973, 0x463, 0x4a3, 0x18d, 0x18b, 0x5b3, 0xb6d,    // Persian, Iwato, In-Sen, Hirajoshi, Pelog, Phrygian dominant, whole-half
    0x6db, 0x57b, 0x575, 0x55b, 0x6ab, 0xb55, 0x6d5,    // half-whole, Spanish, major Locrian, super Locrian, Dorian b2, Lydian augmented, dominant
    0x9b3, 0xcd9, 0x39b, 0x9cd, 0x673, 0xb39, 0x367,    // double harmonic, Lydian #2 #6, ultraphrygian, Hungarian minor, oriental, Ionian #2 #5, Locrian bb3 bb7
};

// TUN's value to the nearest note of the pattern's pad scale, counted from the knob's middle
// (no transposition), with the trig playing its own note. CHROMATIC leaves every semitone.
DL_UI static int in_scale(int v)
{
    word_t pattern = live_pattern_data();
    int scale, key, zero, semis, d;
    if (!pattern)
        return v;
    scale = U8(pattern + (word_t)TRACK_BYTES * track + TRACK_SCALE);
    key = U8(pattern + (word_t)TRACK_BYTES * track + TRACK_KEY);
    if (scale >= (int)(sizeof scales / sizeof scales[0]) || key > 11)
        return v;
    zero = ((lo + hi) / 2 + 0x80) & ~0xff;
    semis = (v - zero) >> 8;
    for (d = 0; d < 12; d++) {      // the nearest note, upward first, inside the range
        int up = semis + d, down = semis - d;
        if (zero + (up << 8) <= hi && scales[scale] >> (((up - key) % 12 + 12) % 12) & 1)
            return zero + (up << 8);
        if (zero + (down << 8) >= lo && scales[scale] >> (((down - key) % 12 + 12) % 12) & 1)
            return zero + (down << 8);
    }
    return v;
}

DL_UI static int quantise(int v)
{
    v = clamp((v + 0x80) & ~0xff);  // a whole step: semitones on TUN, never in between
    return tuned ? in_scale(v) : v;
}

// A place's distance from the knob: its dice times the depth. 8 squares swing half the range each
// way, so from the middle a dice of 1 reaches either end. The lock is the knob plus it, so the
// locks follow the knob wherever it goes.
DL_UI static int offset(int place)
{
    int depth = amount < 0 ? -amount : amount;
    return dice[place] * depth * ((hi - lo) / 2 / AMOUNT_MAX) / DICE;
}

DL_UI static void fill_all(void);

DL_UI static int at(int place) { return quantise(base + offset(place)); }

// A parameter's knob, inside its range.
DL_UI static int knob_of(int t, int i, int l, int h)
{
    void *set = (void *)KIT_PARAM_SET(PROJECT() + PROJECT_KIT, (word_t)t);
    int v = (*(set_read_t *)(*(word_t *)set + VT_READ))(set, i);
    return v < l ? l : v > h ? h : v;
}

DL_UI static int read_base(void) { return knob_of(track, id, lo, hi); }

// ---- The slots ----------------------------------------------------------------

DL_UI static void load(int k)
{
    struct slot *sl = &slots[k];
    int s;
    cur = k;
    trk = sl->trk;
    lo = sl->lo; hi = sl->hi; base = sl->base; length = sl->length; bar = sl->bar;
    amount = sl->amount;
    track = sl->track; word = sl->word; id = sl->id;
    following = sl->following; follow_pattern = sl->pattern;
    fine = sl->fine; pre_fine = sl->pre_fine; tuned = sl->tuned;
    for (s = 0; s < BAR; s++)
        dice[s] = sl->dice[s];
    for (s = 0; s < STEPS; s++)
        pre[s] = sl->pre[s];
    for (s = 0; s < STEPS / 8; s++) {
        made_trig[s] = sl->made_trig[s];
        made_slide[s] = sl->made_slide[s];
    }
}

DL_UI static void store(void)
{
    struct slot *sl;
    int s;
    if (cur < 0)
        return;
    sl = &slots[cur];
    sl->used = 1;
    sl->age = ++stores;
    sl->trk = trk;
    sl->lo = lo; sl->hi = hi; sl->base = base; sl->length = length; sl->bar = bar;
    sl->amount = amount;
    sl->track = (short)track; sl->word = (short)word; sl->id = (short)id;
    sl->following = (signed char)following; sl->pattern = (signed char)follow_pattern;
    sl->fine = (signed char)fine; sl->pre_fine = pre_fine; sl->tuned = (signed char)tuned;
    for (s = 0; s < BAR; s++)
        sl->dice[s] = dice[s];
    for (s = 0; s < STEPS; s++)
        sl->pre[s] = pre[s];
    for (s = 0; s < STEPS / 8; s++) {
        sl->made_trig[s] = made_trig[s];
        sl->made_slide[s] = made_slide[s];
    }
}

DL_UI static int live_pattern(void) { return (signed char)U8(LIVE_PATTERN_AT); }

// The slot of a parameter on a track in the playing pattern, -1 none.
DL_UI static int find_slot(int t, int w)
{
    int k;
    for (k = 0; k < SLOTS; k++)
        if (slots[k].used && slots[k].track == t && slots[k].word == w && slots[k].pattern == live_pattern())
            return k;
    return -1;
}

// A slot for a new parameter: a free one, else one no longer following, else the oldest. A
// following slot given up keeps its locks; they just stop following the knob.
DL_UI static int new_slot(void)
{
    int k, best = 0;
    for (k = 0; k < SLOTS; k++)
        if (!slots[k].used)
            return k;
    for (k = 0; k < SLOTS; k++)
        if (!slots[k].following)
            return k;
    for (k = 1; k < SLOTS; k++)
        if (slots[k].age < slots[best].age)
            best = k;
    return best;
}

DL_UI static int has_trig(int s) { return STEP_AUDIBLE(trk, s) || STEP_LOCK_TRIG(trk, s); }

DL_UI static void write_step(int s, int value)
{
    if (!has_trig(s)) {             // an empty step: a lock trig, so the sound moves on every step
        STEP_MAKE_LOCK_TRIG(trk, s, 1);
        made_trig[s >> 3] |= 1 << (s & 7);
    }
    STEP_LOCK_SET(trk, s, word, value, fine);
    // Smooth: the step slides to its value, so stock glides from lock to lock. Stepped: the
    // slides smooth set go again; a slide the musician set stays.
    if (amount < 0 && !STEP_FLAG_GET(trk, s, TRIG_SLIDE)) {
        STEP_FLAG_SET(trk, s, TRIG_SLIDE, 1);
        made_slide[s >> 3] |= 1 << (s & 7);
    } else if (amount > 0 && made_slide[s >> 3] >> (s & 7) & 1) {
        STEP_FLAG_SET(trk, s, TRIG_SLIDE, 0);
        made_slide[s >> 3] &= ~(1 << (s & 7));
    }
}

// A SRC knob's id: the machine's own SRC page, as stock's SRC view reads it (0x400d35b0): each
// machine places its parameters on the knobs in its own order.
DL_UI static int src_id(int knob)
{
    void *set = (void *)KIT_PARAM_SET(PROJECT() + PROJECT_KIT, (word_t)selected_track());
    word_t source = *(word_t *)((char *)set + SET_SOUND), sound;
    if (!source)
        return 0;
    sound = (*(word_t (**)(word_t))(*(word_t *)source + VT_LIVE))(source);
    if (!sound)
        return 0;
    {
        int machine = *(signed char *)(sound + SOUND_MACHINE);
        if (machine < 0 || machine > MACHINES_LAST)
            return 0;
        return ((const int *)(MACHINE_PAGES_AT + MACHINE_PAGE * machine))[1 + knob];
    }
}

// The knob's parameter id on this page, 0 when it has no lock word: a module's hidden id (sample-
// layer's TRANSIENT knobs) or none. Asked once, when LEVEL first turns.
DL_UI static int lockable_id(int page, int knob)
{
    const int *info;
    int i, w;
    asking = 1;
    info = page == PAGE_SRC ? 0 : PAGE_INFO(page);
    asking = 0;
    i = page == PAGE_SRC ? src_id(knob) : info ? info[1 + knob] : 0;
    if (i <= 0)
        return 0;
    w = *(const int *)(id_row(i) + ID_WORD);
    return w >= 0 && w < WORDS ? i : 0;
}

// The hold's first roll: what the locks were, and whether a new row fits.
DL_UI static int start(void)
{
    word_t project = PROJECT(), pattern;
    int same, k, t = selected_track(), i, w, is_tun;
    char *data;
    int s;
    if (t < 0 || t >= TRACKS)
        return 0;
    i = held_id;                    // found when the window opened: page info is asked once
    if (i <= 0)
        return 0;
    w = *(const int *)(id_row(i) + ID_WORD);
    {                               // the title: DICE LOCK and the parameter's short name
        const char *name = *(const char *const *)(id_row(i) + ID_SHORT), *tx = "DICE LOCK ";
        int n = 0;
        while (*tx)
            title[n++] = *tx++;
        is_tun = name && name[0] == 'T' && name[1] == 'U' && name[2] == 'N' && !name[3];
        while (name && *name && n < (int)sizeof title - 1)
            title[n++] = *name++;
        title[n] = 0;
    }
    if (w < 0 || w >= WORDS)
        return 0;
    // This parameter's slot: its dice, depth and first locks, or a new one.
    k = find_slot(t, w);
    if (k >= 0)
        load(k);
    else {
        cur = new_slot();
        following = 0;
        amount = 0;
        for (s = 0; s < STEPS / 8; s++)
            made_trig[s] = made_slide[s] = 0;
    }
    same = k >= 0 && following;
    track = t;
    word = w;
    id = i;
    tuned = is_tun;
    lo = *(const int *)(id_row(id) + ID_MIN);
    hi = *(const int *)(id_row(id) + ID_MAX);
    lo = lo < 0 ? 0 : lo;
    hi = hi > 0x7fff ? 0x7fff : hi;
    fine = ID_FINE(id) != 0;
    base = read_base();
    pattern = PATTERN_OF(project);
    trk = (void *)PATTERN_TRACK(pattern, (word_t)track);
    length = track_steps(live_pattern_data(), track);
    if (!trk || !length)
        return 0;
    bar = length < BAR ? length : BAR;
    data = matrix();
    if (!data)
        return 0;
    if (!row_used(data, track, word) && matrix_rows(data) + 1 + fine > ROWS) {
        full = 1;
        return 0;
    }
    saved_fine = data[MATRIX_TRACK * track + MATRIX_FINE + word];
    for (s = 0; s < STEPS; s++) {
        saved[s] = (short)STEP_LOCK_GET(trk, s, word, 0);
        if (s < length && has_trig(s))
            saved_trig[s >> 3] |= 1 << (s & 7);
        else
            saved_trig[s >> 3] &= ~(1 << (s & 7));
        saved_made_trig[s >> 3] = made_trig[s >> 3];
        saved_made_slide[s >> 3] = made_slide[s >> 3];
        if (s < length && STEP_FLAG_GET(trk, s, TRIG_SLIDE))
            saved_slide[s >> 3] |= 1 << (s & 7);
        else
            saved_slide[s >> 3] &= ~(1 << (s & 7));
    }
    // A parameter that follows keeps its depth; anything else starts at depth 0. The dice roll
    // anew either way: a hold searches, the release keeps what it found.
    saved_following = following;
    saved_amount = amount;
    for (s = 0; s < BAR; s++) {
        saved_dice[s] = dice[s];
    }
    fill_all();
    next_pos = -1;
    if (!same) {
        amount = 0;
        for (s = 0; s < STEPS; s++)
            pre[s] = saved[s];      // what NO + the knob gives back
        pre_fine = saved_fine;
    }
    following = 0;
    follow_pattern = live_pattern();
    store();
    return 1;
}

DL_UI static short new_dice(void) { return (short)((int)(rnd() % (2 * DICE + 1)) - DICE); }

// Smooth: from the anchor at place p, a new dice at the next anchor and a ramp to it. The next
// anchor is a step or more ahead and not yet played, so the line never jumps.
DL_UI static void ramp(int p)
{
    int n = p + SPAN >= bar ? bar - p : SPAN, q = (p + n) % bar, cur = dice[p], next = new_dice(), k;
    dice[q] = (short)next;
    for (k = 1; k < n; k++)
        dice[p + k] = (short)(cur + (next - cur) * k / n);
}

// Every place's dice at once, for the mode the depth's sign picks.
DL_UI static void fill_all(void)
{
    int s;
    if (amount >= 0) {
        for (s = 0; s < BAR; s++)
            dice[s] = new_dice();
        return;
    }
    dice[0] = new_dice();
    for (s = 0; s < bar; s += SPAN)
        ramp(s);
}

// While held and playing: each step two ahead of the step word gets a new dice, so every bar
// sounds different until the knob is let go.
DL_UI static void advance(void)
{
    int target, n, due;
    if (!playing()) {
        next_pos = -1;
        return;
    }
    target = ((int)U16(SEQ_STEP_AT) * speed_num / speed_den + AHEAD) % length;
    if (next_pos < 0)
        next_pos = target;
    due = (target - next_pos + length) % length;    // one past target: all written
    if (due > length / 2)
        return;
    for (n = 0; n <= due; n++) {
        int place = next_pos % bar;
        if (amount > 0)
            dice[place] = new_dice();
        else if (place % SPAN == 0)
            ramp(place);
        write_step(next_pos, at(next_pos % bar));
        next_pos = (next_pos + 1) % length;
    }
}

// Every step: the knob plus its place's distance. The knob let go, or the knob moved.
DL_UI static void rewrite(void)
{
    int s;
    for (s = 0; s < length; s++)
        write_step(s, at(s % bar));
}

// While nothing is held, one slot a tick: its knob moved (by hand, a kit reload, a snapshot), so
// every lock moves with it. Another pattern ends the follow. A knob that stayed costs one read.
DL_UI static void follow_next(void)
{
    struct slot *sl;
    int b;
    next_look = (next_look + 1) % SLOTS;
    sl = &slots[next_look];
    if (!sl->used || !sl->following)
        return;
    if (sl->pattern != live_pattern()) {
        sl->following = 0;
        return;
    }
    b = knob_of(sl->track, sl->id, sl->lo, sl->hi);
    if (b == sl->base)
        return;
    load(next_look);
    base = b;
    rewrite();
    store();
}

// Takes the step's lock off this word as stock's own clear does: the word to none, and one
// fewer in the step's count of locked words (left as it was, the step still counts a lock).
DL_UI static void unlock(char *data, int s)
{
    char *step = data + MATRIX_TRACK * track + MATRIX_STEP * s;
    short *w = (short *)(step + 2 * word);
    unsigned *count = (unsigned *)(step + STEP_COUNT);
    if (*w >= 0 && *count)
        --*count;
    *w = -1;
}

// NO: every step's lock as it was, and the lock trigs the hold made gone.
DL_UI static void restore(void)
{
    char *data = matrix();
    int s;
    if (!data)
        return;
    for (s = 0; s < STEPS; s++) {
        if (s < length) {           // each slide as it was before the hold
            int want = saved_slide[s >> 3] >> (s & 7) & 1;
            if (!STEP_FLAG_GET(trk, s, TRIG_SLIDE) != !want)
                STEP_FLAG_SET(trk, s, TRIG_SLIDE, want);
        }
        made_slide[s >> 3] = saved_made_slide[s >> 3];
        if ((made_trig[s >> 3] & ~saved_made_trig[s >> 3]) >> (s & 7) & 1)
            STEP_MAKE_LOCK_TRIG(trk, s, 0);     // the lock trigs this hold made
        made_trig[s >> 3] = saved_made_trig[s >> 3];
        if (saved[s] >= 0)
            STEP_LOCK_SET(trk, s, word, saved[s], fine);
        else
            unlock(data, s);
    }
    data[MATRIX_TRACK * track + MATRIX_FINE + word] = saved_fine;
    locks_notice();
    for (s = 0; s < BAR; s++)
        dice[s] = saved_dice[s];
    amount = saved_amount;
    following = saved_following;
    if (following) {                // the follow as it was, where the knob is now
        base = read_base();
        rewrite();
    }
    store();
}

DL_UI static void close_window(void)
{
    open = rolling = cancelled = full = pending = clicks = 0;
    held_knob = -1;
    redraw = 1;
}

// ---- Where the gesture may start ----------------------------------------------

DL_UI static int other_keys(void)
{
    return key_held(KEY_FUNC) || key_held(KEY_FIX) || key_held(KEY_SAMPLER) || key_held(KEY_LFO)
        || key_held(KEY_QPER) || key_held(KEY_TRK) || key_held(KEY_RTRG) || any_held(0, TRIG_KEYS - 1);
}

// The sound page on screen, -1 none. SRC asks no page info, so the SRC key marks it and any other
// page key, or page info right after one, clears it; pages 1 and 2 are asked but are not sound pages.
DL_UI static int sound_page_up(void)
{
    if (top_view() != PAGES_TOP_VTABLE)
        return -1;
    if (src_shown)
        return PAGE_SRC;
    return seen_page >= 3 && seen_page <= 7 ? seen_page : -1;
}

// A sound page's info, asked by each compose that draws it: that page is on screen.
const int *dice_lock_page_info(int page)
{
    // Only the compose around a page key tells the page: stock asks other pages' info at
    // other times too (an LFO's page while SRC shows), and those must not move it.
    if (asking)
        return 0;
    info_page = page;
    info_tick = ticks;
    if (page_armed || (int)(page_until - ticks) >= 0) {
        seen_page = page;
        src_shown = 0;
    }
    return 0;
}

// The knob held: the first knob button down, -1 none.
DL_UI static int knob_held(void)
{
    int k;
    for (k = 0; k < 8; k++)
        if (key_held(KEY_PUSH_A + k))
            return k;
    return -1;
}

// Asked first (order 1) and never answering, so no module's answer hides a page from us: the
// sound pages 1..7, and 12..19, where modules add theirs (ENGINE behind SMPL, a page behind LFO).
// A module page on screen is no sound page, so the window stays shut there.
struct core_page_fn { int page; const int *(*info)(int page); };
#define FN(p) { p, dice_lock_page_info }
const struct core_page_fn dice_lock_fns[] = {
    FN(1), FN(2), FN(3), FN(4), FN(5), FN(6), FN(7),
    FN(12), FN(13), FN(14), FN(15), FN(16), FN(17), FN(18), FN(19),
};

// ---- Hooks ---------------------------------------------------------------------


int dice_lock_enc(void *brain, void *event)
{
    int knob = *(int *)((char *)event + ENC_KNOB), count;
    views = *(void **)((char *)brain + BRAIN_VIEWS);
    if (knob != ENC_LEVEL)
        return 0;
    if (!open) {
        if (knob_held() < 0 || other_keys() || sound_page_up() < 0
            || selected_track() < 0 || selected_track() >= TRACKS)
            return 0;
        held_id = lockable_id(sound_page_up(), knob_held());
        if (!held_id)
            return 0;               // nothing to lock: LEVEL stays stock's, no window
        open = 1;
        held_knob = knob_held();
        held_page = sound_page_up();
        title[9] = 0;               // DICE LOCK until the hold finds its parameter
    }
    count = *(int *)((char *)event + ENC_COUNT);
    if (!cancelled && count) {
        int dir = count > 0 ? 1 : -1;
        if ((clicks > 0) != (dir > 0))
            clicks = 0;             // a turn back starts again
        clicks += dir;
        if (clicks * dir >= (amount + pending == 0 ? CLICKS_ZERO : CLICKS)) {
            pending += dir;
            clicks = 0;
        }
    }
    redraw = 1;
    return 1;                       // LEVEL never reaches the track level while the knob is held
}

static int no_swallowed, push_swallowed;

// The knob's parameter on this track holds DICE LOCK's locks: its slot, loaded, or -1.
DL_UI static int ours(int knob)
{
    int page = sound_page_up(), k_id, k;
    if (page < 0)
        return -1;
    k_id = lockable_id(page, knob);
    if (!k_id)
        return -1;
    k = find_slot(selected_track(), *(const int *)(id_row(k_id) + ID_WORD));
    if (k < 0 || !slots[k].following)
        return -1;
    load(k);
    return k;
}

// NO held, a knob pressed: DICE LOCK leaves the parameter. Its locks go back to what the musician
// had before, and the slides it made go. Its lock trigs go too, unless another parameter DICE
// LOCK holds on the track still locks those steps: that one takes them over.
DL_UI static int clear(int knob)
{
    char *data;
    int s, k, heir = -1;
    if ((k = ours(knob)) < 0 || !(data = matrix()))
        return 0;
    for (s = 0; s < SLOTS; s++)
        if (s != k && slots[s].used && slots[s].following && slots[s].track == track
            && slots[s].pattern == follow_pattern)
            heir = s;
    for (s = 0; s < STEPS; s++) {
        if (made_slide[s >> 3] >> (s & 7) & 1) {
            if (heir >= 0 && slots[heir].amount < 0)
                slots[heir].made_slide[s >> 3] |= 1 << (s & 7);    // the other one glides too
            else
                STEP_FLAG_SET(trk, s, TRIG_SLIDE, 0);
        }
        if (made_trig[s >> 3] >> (s & 7) & 1) {
            if (heir >= 0)
                slots[heir].made_trig[s >> 3] |= 1 << (s & 7);
            else
                STEP_MAKE_LOCK_TRIG(trk, s, 0);
        }
        if (pre[s] >= 0)
            STEP_LOCK_SET(trk, s, word, pre[s], fine);
        else
            unlock(data, s);
    }
    data[MATRIX_TRACK * track + MATRIX_FINE + word] = pre_fine;
    locks_notice();
    slots[k].used = 0;
    slots[k].following = 0;
    cur = -1;
    return 1;
}

// YES held, a knob pressed: when its parameter on this track holds DICE LOCK's locks, new dice at
// the same depth, at once, with no window. Anything else: stock's.
DL_UI static int reroll(int knob)
{
    if (ours(knob) < 0 || !amount)
        return 0;
    fill_all();
    base = read_base();
    rewrite();
    store();
    return 1;
}

int dice_lock_key(void *brain, void *event)
{
    int key = *(int *)((char *)event + EV_KEY);
    unsigned flags = *(unsigned *)((char *)event + EV_FLAGS);
    views = *(void **)((char *)brain + BRAIN_VIEWS);
    if ((flags & PRESSED) && key >= KEY_PAGE_TRIG && key <= KEY_PAGE_LFO) {
        src_shown = key == KEY_PAGE_SRC;
        // Stock may draw the new page before this key reaches us, or after: an info just
        // before the key counts, and one just after. SRC asks none.
        seen_page = !src_shown && info_page >= 0 && ticks - info_tick <= PAGE_WINDOW ? info_page : -1;
        page_armed = 0;
        page_until = src_shown ? ticks - 1 : ticks + PAGE_WINDOW;
    }
    if (key >= KEY_PUSH_A && key < KEY_PUSH_A + 8) {
        if (flags & PRESSED) {
            if (!open && ((key_held(KEY_YES) && reroll(key - KEY_PUSH_A))
                          || (key_held(KEY_NO) && clear(key - KEY_PUSH_A)))) {
                push_swallowed = key;
                return 1;
            }
        } else if (key == push_swallowed) {
            push_swallowed = 0;
            return 1;
        }
    }
    if (key != KEY_NO)
        return 0;
    if (!(flags & PRESSED)) {
        if (no_swallowed) {
            no_swallowed = 0;
            return 1;
        }
        return 0;
    }
    if (!open)
        return 0;
    if (!(flags & REPEAT) && !cancelled) {
        if (rolling)
            restore();
        rolling = 0;
        cancelled = 1;
        open = 0;
        redraw = 1;
    }
    no_swallowed = 1;
    return 1;
}

void dice_lock_tick(void *ctrl)
{
    ticks++;
    if (held_knob >= 0 && !key_held(KEY_PUSH_A + held_knob)) {
        if (rolling && !cancelled) {
            following = 1;          // the knob let go: the locks stay and follow the knob
            store();
        }
        close_window();
    } else if (open && !rolling && !cancelled && !full) {
        if (start())
            rolling = 1;
    }
    if (!open)
        follow_next();
    if (rolling && !cancelled) {
        int b = read_base(), changed = 0;
        if (pending) {              // the depth: the same dice, deeper or shallower, live
            int was = amount;
            amount += pending;
            pending = 0;
            amount = amount > AMOUNT_MAX ? AMOUNT_MAX : amount < -AMOUNT_MAX ? -AMOUNT_MAX : amount;
            changed = amount != was;
            if (amount && (!was || (was > 0) != (amount > 0)))
                fill_all();         // stepped and smooth: dice of the new kind
        }
        if (b != base) {            // the knob moved while held: the locks move with it
            base = b;
            changed = 1;
        }
        if (changed)
            rewrite();
        if (amount)
            advance();
    }
    if (redraw || open) {
        ((volatile unsigned char *)ctrl)[CTRL_REDRAW] = 1;   // a byte
        redraw = 0;
    }
}


// ---- The window --------------------------------------------------------------

static unsigned *bm_words;
static int bm_w, bm_stride;

static void bm_put(int x, int y, int on)    // y from the top
{
    unsigned bit, *w;
    int r = 63 - y;
    if (x < 0 || x >= bm_w || y < 0 || y > 63)
        return;
    bit = 0x80000000u >> (r & 31);
    w = bm_words + x * bm_stride + (r >> 5);
    *w = on ? *w | bit : *w & ~bit;
}

static void bm_fill(int x0, int y0, int x1, int y1, int on)
{
    int x, y;
    for (x = x0; x <= x1; x++)
        for (y = y0; y <= y1; y++)
            bm_put(x, y, on);
}

static void bm_flip(int x0, int y0, int x1, int y1)
{
    int x, y;
    for (x = x0; x <= x1; x++)
        for (y = y0; y <= y1; y++) {
            int r = 63 - y;
            bm_words[x * bm_stride + (r >> 5)] ^= 0x80000000u >> (r & 31);
        }
}

static int screen_dark(void)        // the screen saver: stock drew nothing
{
    int i, n = bm_stride * bm_w;
    for (i = 0; i < n; i++)
        if (bm_words[i])
            return 0;
    return 1;
}

static void label(void *bmp, int x, int bottom, int centred, const char *s)
{
    TEXT_DRAW(bmp, (void *)TEXT_FONT(TEXT_CTX_AT), x, 63 - bottom, centred, 0, s, "%s", s);
}

#define BOX_X0 8                    // 5 pixels between the outer squares and the frame
#define BOX_X1 119
#define BOX_Y0 14
#define BOX_Y1 49
#define HEAD_H 9
#define SQ 5                        // a square's side
#define SQ_GAP 1
#define ROW_Y 30                    // the squares' top row

void dice_lock_draw(void *bmp, void *ctrl)
{
    int i, cx = (BOX_X0 + BOX_X1 + 1) / 2;
    const char *line;
    (void)ctrl;
    if (!open)
        return;
    bm_w = *(int *)((char *)bmp + 4);
    bm_stride = *(int *)((char *)bmp + 12);
    bm_words = *(unsigned **)((char *)bmp + 16);
    if (bm_w < 128 || *(int *)((char *)bmp + 8) < 64 || screen_dark())
        return;
    bm_fill(BOX_X0 - 1, BOX_Y0 - 1, BOX_X1 + 1, BOX_Y1 + 1, 0);
    bm_fill(BOX_X0, BOX_Y0, BOX_X1, BOX_Y1, 1);
    bm_fill(BOX_X0 + 1, BOX_Y0 + 1, BOX_X1 - 1, BOX_Y1 - 1, 0);
    label(bmp, cx, BOX_Y0 + HEAD_H - 3, 1, title);
    bm_flip(BOX_X0 + 1, BOX_Y0 + 1, BOX_X1 - 1, BOX_Y0 + HEAD_H - 1);
    // The centre mark, then 8 squares each side: right fills for +, left for -.
    bm_fill(cx - 1, ROW_Y - 2, cx, ROW_Y + SQ + 1, 1);
    for (i = 0; i < AMOUNT_MAX; i++) {
        int xr = cx + 3 + i * (SQ + SQ_GAP), xl = cx - 4 - SQ + 1 - i * (SQ + SQ_GAP);
        bm_fill(xr, ROW_Y, xr + SQ - 1, ROW_Y + SQ - 1, 1);
        bm_fill(xl, ROW_Y, xl + SQ - 1, ROW_Y + SQ - 1, 1);
        if (!(amount > i))
            bm_fill(xr + 1, ROW_Y + 1, xr + SQ - 2, ROW_Y + SQ - 2, 0);
        if (!(-amount > i))
            bm_fill(xl + 1, ROW_Y + 1, xl + SQ - 2, ROW_Y + SQ - 2, 0);
    }
    if (full)
        line = "LOCK MEM FULL!";
    else if (!amount)
        line = "TURN LEVEL";
    else
        line = amount > 0 ? "STEPPED" : "SMOOTH";
    label(bmp, cx, BOX_Y1 - 3, 1, line);
}
